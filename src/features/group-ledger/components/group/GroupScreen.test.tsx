import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MyGroup } from '@features/group-ledger/hooks/useGroup';
import { ActivityScreen } from '@features/group-ledger/components/activity/ActivityScreen';
import { asEntryId, asLocalDate } from '@features/group-ledger/logic/ids';
import { postReceipt } from '@features/group-ledger/logic/post';
import { computeBalances } from '@features/group-ledger/logic/balances';
import { describeActivity, describeEntryRow } from '@features/group-ledger/logic/describe';
import {
  ana,
  anaPhone,
  ben,
  confirmed,
  created,
  fold,
  makeExpense,
  makeLog,
  makeMember,
  makeTransfer,
  pending,
  put,
} from '@features/group-ledger/logic/testHelpers';
import type { Change, PendingOp } from '@features/group-ledger/domain/types';
import { navigate } from '@shared/routing';
import { makeItem, makeReceipt } from '../../../../tests/integration/testHelpers';
import { GroupScreen } from './GroupScreen';

vi.mock('@features/group-ledger/logic/describe', async (importActual) => {
  const actual = await importActual<typeof import('@features/group-ledger/logic/describe')>();
  return {
    ...actual,
    describeEntryRow: vi.fn(actual.describeEntryRow),
    describeActivity: vi.fn(actual.describeActivity),
  };
});

const rowsDrawn = vi.mocked(describeEntryRow);

function expense(index: number): Change {
  const day = String(1 + (index % 28)).padStart(2, '0');
  const entry = makeExpense(`e${index}`, { [ana]: 500, [ben]: 500 }, { date: `2026-10-${day}` });
  return { kind: 'entry.put', entry, base: null };
}

/** The app keeps the actions for as long as the log is the same. */
const ACT = {} as MyGroup['act'];

function groupWith(changes: Change[], waiting: PendingOp[] = []): MyGroup {
  const setUp: Change[] = [
    created,
    put(makeMember(ana)),
    put(makeMember(ben)),
    { kind: 'member.claimed', memberId: ana },
  ];
  const log = makeLog(
    [...setUp, ...changes].map((change, index) => confirmed(index + 1, change, anaPhone)),
    waiting,
  );
  const ledger = fold(log);
  return {
    status: 'ready',
    ledger: { ...ledger, me: ana },
    inviteCode: log.inviteCode,
    balances: computeBalances(ledger),
    transfers: [],
    sync: {
      state: 'idle',
      pending: waiting.length,
      lastSyncedAt: null,
      rejected: [],
      outboxStuck: false,
      unstored: 0,
    },
    act: ACT,
  };
}

/** Longer than what a screen draws first. */
const LONG = 45;
const groupOf = (expenses: number) =>
  groupWith(Array.from({ length: expenses }, (_, index) => expense(index)));

/** By selector, because a query by role takes seconds on a list this long. */
const entryLinks = () => [...document.querySelectorAll('a[href^="/g/group-1/e/"]')];
const activityRows = () => document.querySelectorAll('main li');

beforeEach(() => {
  act(() => navigate({ kind: 'group', groupId: 'group-1' }));
  rowsDrawn.mockClear();
  vi.mocked(describeActivity).mockClear();
});

afterEach(() => {
  vi.useRealTimers();
  window.history.replaceState(null, '', '/');
});

describe('a long group', () => {
  it('ends up with every expense on the page, newest first', () => {
    const group = groupOf(LONG);
    render(<GroupScreen group={group} />);

    expect(entryLinks().map((link) => link.getAttribute('href'))).toEqual(
      group.ledger.entries.map(({ entry }) => `/g/group-1/e/${entry.id}`),
    );
    expect(entryLinks()).toHaveLength(LONG);
  });

  it('draws no expense again when a sheet opens or closes', () => {
    render(<GroupScreen group={groupOf(LONG)} />);
    rowsDrawn.mockClear();

    fireEvent.click(screen.getByRole('button', { name: 'Add expense' }));
    expect(screen.getByRole('dialog', { name: 'Add an expense' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    expect(rowsDrawn).not.toHaveBeenCalled();
  });

  it('stops calling a day today once the day is over', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 9, 28, 23, 59) });
    render(<GroupScreen group={groupOf(LONG)} />);
    expect(screen.getByText('Today')).toBeInTheDocument();

    vi.setSystemTime(new Date(2026, 9, 29, 0, 1));
    fireEvent.click(screen.getByRole('button', { name: 'Add expense' }));

    expect(screen.queryByText('Today')).not.toBeInTheDocument();
    expect(screen.getByText('Yesterday')).toBeInTheDocument();
  });

  it("draws each expense once when a friend's change arrives", () => {
    const { rerender } = render(<GroupScreen group={groupOf(LONG)} />);
    rowsDrawn.mockClear();

    rerender(<GroupScreen group={groupOf(LONG + 1)} />);

    expect(entryLinks()).toHaveLength(LONG + 1);
    expect(rowsDrawn).toHaveBeenCalledTimes(LONG + 1);
  });

  it('draws no expense again when a sync brings nothing', () => {
    const group = groupOf(LONG);
    const { rerender } = render(<GroupScreen group={group} />);
    rowsDrawn.mockClear();

    rerender(<GroupScreen group={{ ...group, sync: { ...group.sync, state: 'syncing' } }} />);
    rerender(<GroupScreen group={{ ...group, sync: { ...group.sync, state: 'offline' } }} />);

    expect(screen.getByRole('status')).toHaveTextContent('Offline');
    expect(rowsDrawn).not.toHaveBeenCalled();
  });

  it('brings the ages in the activity up to date after a sync, drawing only the rows whose words change', () => {
    // The changes were made one second apart, the last at 10:00:06.
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-11-19T10:01:00Z') });
    const group = groupOf(2);
    const { rerender } = render(<ActivityScreen group={group} />);
    expect(screen.getAllByText('just now')).toHaveLength(6);
    vi.mocked(describeActivity).mockClear();
    const sync = () =>
      rerender(<ActivityScreen group={{ ...group, sync: { ...group.sync, state: 'syncing' } }} />);

    sync();
    expect(describeActivity).not.toHaveBeenCalled();

    vi.setSystemTime(new Date('2026-11-19T10:01:02Z'));
    sync();
    expect(screen.getAllByText('1 min ago')).toHaveLength(2);
    expect(screen.getAllByText('just now')).toHaveLength(4);
    expect(new Set(vi.mocked(describeActivity).mock.calls.map(([{ opId }]) => opId))).toEqual(
      new Set(['c1', 'c2']),
    );

    vi.setSystemTime(new Date('2026-11-19T10:05:30Z'));
    sync();
    expect(screen.getAllByText('5 min ago')).toHaveLength(6);
  });

  it('shows all of its activity, and draws each row once when a change arrives', () => {
    const { rerender } = render(<ActivityScreen group={groupOf(LONG)} />);
    expect(activityRows()).toHaveLength(LONG + 4);
    vi.mocked(describeActivity).mockClear();
    const next = groupOf(LONG + 1);

    rerender(<ActivityScreen group={next} />);

    expect(activityRows()).toHaveLength(LONG + 5);
    const undoable = next.ledger.activity.filter((activity) => activity.undo).length;
    expect(describeActivity).toHaveBeenCalledTimes(LONG + 5 + undoable);
  });
});

/** The words a row shows, icons and avatars left out. */
function wordsShownIn(link: Element): string {
  const words: string[] = [];
  const walker = document.createTreeWalker(link, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const text = walker.currentNode;
    if (!text.parentElement?.closest('[aria-hidden]')) words.push(text.textContent ?? '');
  }
  return words.join(' ');
}

describe('an expense row', () => {
  const receipt = postReceipt(
    {
      id: asEntryId('receipt'),
      title: 'Ramen',
      date: asLocalDate('2026-11-19'),
      currency: 'SGD',
      rate: 1,
      payment: { payer: ben, others: {} },
    },
    makeReceipt({
      items: [makeItem({ assignment: { shares: { [ana]: 1 }, unassignedShare: 0 } })],
    }),
    [makeMember(ana), makeMember(ben)],
  );
  const entries = {
    'an expense I paid': makeExpense('Taxi', { [ana]: 500, [ben]: 500 }),
    'an expense in another currency': makeExpense(
      'Lunch',
      { [ana]: 900, [ben]: 900 },
      { currency: 'JPY', rate: 0.009, payer: ben },
    ),
    'an expense several people paid': makeExpense(
      'Hotel',
      { [ana]: 500, [ben]: 500 },
      { others: { [ben]: 400 } },
    ),
    'an expense I am not in': makeExpense('Gift', { [ben]: 500 }, { payer: ben }),
    'an expense with no title': makeExpense('blank', { [ana]: 500, [ben]: 500 }, { title: '' }),
    'a receipt': receipt,
    'a payment': makeTransfer('paid', ben, ana, 1250),
  };

  it.each(Object.entries(entries))('is named by the words it shows: %s', (_, entry) => {
    if (entry === null) throw new Error('the receipt did not post');
    const change: Change = { kind: 'entry.put', entry, base: null };

    for (const group of [groupWith([change]), groupWith([], [pending(1, change)])]) {
      const { unmount } = render(<GroupScreen group={group} />);
      const [link] = entryLinks();
      expect(link.getAttribute('aria-label')).toBe(wordsShownIn(link));
      expect(link.getAttribute('aria-label')).not.toBe('');
      unmount();
    }
  });

  it('says so when it waits to sync', () => {
    const paid: Change = {
      kind: 'entry.put',
      entry: makeTransfer('t', ben, ana, 1250),
      base: null,
    };
    render(<GroupScreen group={groupWith([], [pending(1, paid)])} />);

    expect(entryLinks()[0]).toHaveAccessibleName(
      'Ben paid you Waiting to sync $12.50 you got $12.50',
    );
  });
});
