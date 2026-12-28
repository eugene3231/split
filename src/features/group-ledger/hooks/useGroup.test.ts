import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Change, GroupId } from '@features/group-ledger/domain/types';
import { deviceProfile } from '@features/group-ledger/backend/createBackend';
import { createFakeBackend, setFakeOffline } from '@features/group-ledger/backend/fakeBackend';
import { createLocalStorageServer } from '@features/group-ledger/backend/fakeServer';
import { newGroup, pendingOp } from '@features/group-ledger/backend/testing/backendContract';
import { computeBalances } from '@features/group-ledger/logic/balances';
import { foldLedger } from '@features/group-ledger/logic/fold';
import { settleUp } from '@features/group-ledger/logic/settleUp';
import { postWeights } from '@features/group-ledger/logic/post';
import { asLocalDate, newEntryId } from '@features/group-ledger/logic/ids';
import { useAccountStore } from '@features/group-ledger/sync/accountStore';
import { createGroup } from '@features/group-ledger/sync/createGroup';
import { openDeviceLog } from '@features/group-ledger/sync/deviceLog';
import { forgetGroup } from '@features/group-ledger/sync/groupSync';
import { useJoinedGroupsStore } from '@features/group-ledger/sync/joinedGroupsStore';
import { useGroup, type GroupView, type ReadyGroup } from './useGroup';

function ready(view: GroupView): ReadyGroup {
  if (view.status !== 'ready') throw new Error(`the group is ${view.status}`);
  return view;
}

function dinner(group: ReadyGroup, cents: number) {
  const [me, ...friends] = group.ledger.members.map((member) => member.id);
  const entry = postWeights(
    {
      id: newEntryId(),
      title: 'Dinner',
      date: asLocalDate('2026-11-19'),
      currency: 'SGD',
      rate: 1,
      payment: { payer: me, others: {} },
    },
    cents,
    Object.fromEntries([me, ...friends].map((id) => [id, 1])),
  );
  if (entry === null) throw new Error('dinner did not post');
  return entry;
}

/** Opens a synced group with one dinner of $30 that Ana paid for herself and Ben. */
async function openLunch() {
  const groupId = createGroup({
    name: 'Lunch',
    currency: 'SGD',
    myName: 'Ana',
    friendNames: ['Ben'],
  });
  const { result } = renderHook(() => useGroup(groupId));
  act(() => ready(result.current).act.addExpense(dinner(ready(result.current), 3000)));
  await synced(result);
  return { groupId, result };
}

interface View {
  current: GroupView;
}

const syncedAt = ({ current }: View) =>
  'sync' in current && current.sync.pending === 0 && current.sync.state === 'idle'
    ? current.sync.lastSyncedAt
    : null;

const synced = (view: View) => waitFor(() => expect(syncedAt(view)).not.toBeNull());

async function comeBackToTheApp(view: View) {
  const before = syncedAt(view);
  await new Promise((resolve) => setTimeout(resolve, 2));
  act(() => void document.dispatchEvent(new Event('visibilitychange')));
  await waitFor(() => {
    expect(syncedAt(view)).not.toBeNull();
    expect(syncedAt(view)).not.toBe(before);
  });
}

async function friendSends(groupId: GroupId, change: Change) {
  const friend = createFakeBackend({
    server: createLocalStorageServer(),
    profile: 'ben',
    isOnline: () => true,
  });
  const held = useJoinedGroupsStore.getState().groups.find((group) => group.groupId === groupId);
  if (held === undefined) throw new Error('the group is not held');
  await friend.joinGroup(held.inviteCode);
  await friend.push(groupId, [pendingOp(change)]);
}

function otherTabWrites(groupId: GroupId, text: string) {
  const key = `split:g:${deviceProfile()}:${groupId}:confirmed`;
  window.localStorage.setItem(key, text);
  act(() => void window.dispatchEvent(new StorageEvent('storage', { key, newValue: text })));
}

/** What a phone that just opened the group from the same storage would work out. */
function workedOutAfresh(groupId: GroupId) {
  const log = openDeviceLog(deviceProfile(), groupId);
  const held = { groupId, inviteCode: newGroup().inviteCode };
  const ledger = foldLedger(
    { ...held, confirmed: log.confirmed(), pending: log.pending() },
    useAccountStore.getState().session?.userId ?? null,
  );
  if (ledger === null) throw new Error('the stored log has no group');
  const balances = computeBalances(ledger);
  return { ledger, balances, transfers: settleUp(balances) };
}

beforeEach(() => {
  for (const group of useJoinedGroupsStore.getState().groups) forgetGroup(group.groupId);
  window.localStorage.clear();
  useAccountStore.setState({ session: null, emailSignIn: { step: 'idle' }, failure: null });
  setFakeOffline(false);
});

afterEach(() => setFakeOffline(false));

describe('useGroup', () => {
  it('says a group this phone does not hold is missing', () => {
    const { result } = renderHook(() => useGroup(newGroup().groupId));

    expect(result.current).toEqual({ status: 'missing' });
  });

  it('opens a group made with no signal, with me claimed and the changes waiting', () => {
    setFakeOffline(true);
    const groupId = createGroup({
      name: 'Japan 2026',
      currency: 'SGD',
      myName: 'Ana',
      friendNames: ['Ben'],
    });

    const { result } = renderHook(() => useGroup(groupId));

    const group = ready(result.current);
    expect(group.ledger.name).toBe('Japan 2026');
    expect(group.ledger.members.map((member) => member.name)).toEqual(['Ana', 'Ben']);
    expect(group.ledger.me).toBe(group.ledger.members[0].id);
    expect(group.sync.pending).toBe(4);
  });

  it('recomputes balances and settle-up as expenses are added, removed and put back', async () => {
    const groupId = createGroup({
      name: 'Lunch',
      currency: 'SGD',
      myName: 'Ana',
      friendNames: ['Ben'],
    });
    const { result } = renderHook(() => useGroup(groupId));
    const [ana, ben] = ready(result.current).ledger.members.map((member) => member.id);
    const entry = dinner(ready(result.current), 3000);

    act(() => ready(result.current).act.addExpense(entry));
    expect(ready(result.current).balances).toEqual({ [ana]: 1500, [ben]: -1500 });
    expect(ready(result.current).transfers).toEqual([{ from: ben, to: ana, cents: 1500 }]);

    const rev = ready(result.current).ledger.entries[0].rev;
    let removedBy = rev;
    act(() => {
      removedBy = ready(result.current).act.removeEntry(entry.id, rev);
    });
    expect(ready(result.current).ledger.entries).toEqual([]);

    act(() => ready(result.current).act.editEntry(entry, removedBy));
    expect(ready(result.current).ledger.activity[0].what.kind).toBe('entry-restored');

    act(() => ready(result.current).act.markPaid(ready(result.current).transfers[0]));
    expect(ready(result.current).balances).toEqual({ [ana]: 0, [ben]: 0 });
    await waitFor(() => expect(ready(result.current).sync.pending).toBe(0));
  });

  it('stays as it is when the group is only marked as opened', () => {
    const groupId = createGroup({
      name: 'Lunch',
      currency: 'SGD',
      myName: 'Ana',
      friendNames: ['Ben'],
    });
    const { result } = renderHook(() => useGroup(groupId));
    const before = result.current;

    act(() => useJoinedGroupsStore.getState().markOpened(groupId));

    expect(result.current).toBe(before);
  });

  it('works nothing out again when coming back to the app brings nothing', async () => {
    const { result } = await openLunch();
    const before = ready(result.current);

    await comeBackToTheApp(result);

    const after = ready(result.current);
    expect(after).not.toBe(before);
    expect(after.ledger).toBe(before.ledger);
    expect(after.balances).toBe(before.balances);
    expect(after.transfers).toBe(before.transfers);
    expect(after.act).toBe(before.act);
  });

  it("shows a friend's changes, an expense and then a new name, on coming back", async () => {
    const { groupId, result } = await openLunch();
    const [ana, ben] = ready(result.current).ledger.members;
    const theirs = dinner(ready(result.current), 1000);

    await friendSends(groupId, { kind: 'entry.put', entry: theirs, base: null });
    await comeBackToTheApp(result);
    expect(ready(result.current).balances).toEqual({ [ana.id]: 2000, [ben.id]: -2000 });
    expect(ready(result.current).transfers).toEqual([{ from: ben.id, to: ana.id, cents: 2000 }]);

    await friendSends(groupId, { kind: 'member.put', member: { ...ben, name: 'Benny' } });
    await friendSends(groupId, { kind: 'group.renamed', name: 'Lunch club' });
    await comeBackToTheApp(result);
    expect(ready(result.current).ledger.name).toBe('Lunch club');
    expect(ready(result.current).ledger.members.map((member) => member.name)).toEqual([
      'Ana',
      'Benny',
    ]);
    expect(ready(result.current)).toMatchObject(workedOutAfresh(groupId));
  });

  it('follows another tab that writes a shorter log, one it cannot read, then the whole log', async () => {
    const { groupId, result } = await openLunch();
    const [ana, ben] = ready(result.current).ledger.members.map((member) => member.id);
    setFakeOffline(true);
    const whole = openDeviceLog(deviceProfile(), groupId).confirmed();

    otherTabWrites(groupId, JSON.stringify(whole.slice(0, -1)));
    expect(ready(result.current).balances).toEqual({ [ana]: 0, [ben]: 0 });

    otherTabWrites(groupId, '{not json');
    expect(result.current.status).toBe('loading');

    otherTabWrites(groupId, JSON.stringify(whole));
    expect(ready(result.current).balances).toEqual({ [ana]: 1500, [ben]: -1500 });
    expect(ready(result.current)).toMatchObject(workedOutAfresh(groupId));
  });

  it('no longer says who I am once I sign out', async () => {
    const { groupId, result } = await openLunch();
    expect(ready(result.current).ledger.me).toBe(ready(result.current).ledger.members[0].id);

    await act(() => useAccountStore.getState().signOut());

    expect(ready(result.current).ledger.me).toBeNull();
    expect(ready(result.current)).toMatchObject(workedOutAfresh(groupId));
  });

  it('shows nothing of a group taken off this phone, and what the server holds once it is back', async () => {
    const { groupId, result } = await openLunch();
    const { inviteCode } = ready(result.current);
    const [ana, ben] = ready(result.current).ledger.members.map((member) => member.id);
    const theirs = dinner(ready(result.current), 1000);

    act(() => forgetGroup(groupId));
    expect(result.current).toEqual({ status: 'missing' });

    act(() =>
      useJoinedGroupsStore
        .getState()
        .add({ groupId, inviteCode, createdHere: false, name: 'Lunch' }),
    );
    await friendSends(groupId, { kind: 'entry.put', entry: theirs, base: null });
    await comeBackToTheApp(result);
    expect(ready(result.current).balances).toEqual({ [ana]: 2000, [ben]: -2000 });
  });

  it('waits for a held group whose log has not arrived', () => {
    const { groupId, inviteCode } = newGroup();
    useJoinedGroupsStore.getState().add({ groupId, inviteCode, createdHere: true, name: 'Soon' });

    const { result } = renderHook(() => useGroup(groupId));

    expect(result.current.status).toBe('loading');
  });
});
