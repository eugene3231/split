import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Change, GroupId } from '@features/group-ledger/domain/types';
import { deviceProfile } from '@features/group-ledger/backend/createBackend';
import { createFakeBackend, FAKE_EMAIL_CODE } from '@features/group-ledger/backend/fakeBackend';
import { createLocalStorageServer } from '@features/group-ledger/backend/fakeServer';
import type { JoinedGroup } from '@features/group-ledger/backend/port';
import {
  createdOp,
  newGroup,
  pendingOp,
} from '@features/group-ledger/backend/testing/backendContract';
import { useAccountStore } from '@features/group-ledger/sync/accountStore';
import { openDeviceLog } from '@features/group-ledger/sync/deviceLog';
import { forgetGroup, groupSyncFor, ledgerBackend } from '@features/group-ledger/sync/groupSync';
import { useJoinedGroupsStore } from '@features/group-ledger/sync/joinedGroupsStore';

const EMAIL = 'ana@example.com';
const offline = { ok: false, failure: { kind: 'offline' } } as const;
const comeHome = () => useAccountStore.getState().load();
const renamed = (name: string): Change => ({ kind: 'group.renamed', name });

function friend() {
  return createFakeBackend({
    server: createLocalStorageServer(),
    profile: 'ben',
    isOnline: () => true,
  });
}

function engineFor(groupId: GroupId) {
  const engine = groupSyncFor(groupId);
  if (!engine) throw new Error('The group was not held.');
  return engine;
}

/** Makes `count` groups on this phone, links an email, and comes home once so all is in step. */
async function linkedPhoneWith(count: number): Promise<JoinedGroup[]> {
  const groups = Array.from({ length: count }, newGroup);
  for (const group of groups) {
    useJoinedGroupsStore.getState().add({ ...group, createdHere: true, name: 'Japan 2026' });
    const engine = engineFor(group.groupId);
    engine.submit({ kind: 'group.created', name: 'Japan 2026', currency: 'SGD' });
    await engine.syncNow();
  }
  await useAccountStore.getState().load();
  await useAccountStore.getState().startEmailSignIn(EMAIL);
  await useAccountStore.getState().verifyEmailCode(FAKE_EMAIL_CODE);
  await comeHome();
  return groups;
}

/** Counts what the phone asks the server for from here on. */
function countCalls() {
  const backend = ledgerBackend();
  const pull = vi.spyOn(backend, 'pull');
  const join = vi.spyOn(backend, 'joinGroup');
  const list = vi.spyOn(backend, 'myGroups');
  return {
    pull,
    join,
    list,
    pulled: () => pull.mock.calls.map(([groupId]) => groupId).sort(),
  };
}

const idsOf = (groups: JoinedGroup[]) => groups.map((group) => group.groupId).sort();
const homeNames = () => useJoinedGroupsStore.getState().groups.map((group) => group.name);

beforeEach(() => {
  for (const group of useJoinedGroupsStore.getState().groups) forgetGroup(group.groupId);
  window.localStorage.clear();
  useAccountStore.setState({ session: null, emailSignIn: { step: 'idle' }, failure: null });
  // No group hears from the server by itself, as when every message is lost.
  vi.spyOn(ledgerBackend(), 'subscribe').mockReturnValue(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('coming home, signed in with an email', () => {
  it('asks the server once, whatever the number of groups, when nothing is new', async () => {
    await linkedPhoneWith(5);
    const calls = countCalls();

    await comeHome();
    await comeHome();

    expect(calls.list).toHaveBeenCalledTimes(2);
    expect(calls.pull).not.toHaveBeenCalled();
    expect(calls.join).not.toHaveBeenCalled();
  });

  it('brings in a change whose message never came, and pulls that group alone', async () => {
    const [quiet, busy] = await linkedPhoneWith(2);
    const ben = friend();
    await ben.joinGroup(busy.inviteCode);
    await ben.push(busy.groupId, [pendingOp(renamed('Osaka 2026'))]);
    const calls = countCalls();

    await comeHome();

    expect(calls.pulled()).toEqual([busy.groupId]);
    expect(homeNames()).toEqual(['Japan 2026', 'Osaka 2026']);
    expect(engineFor(quiet.groupId).getSnapshot().log.confirmed).toHaveLength(1);
    expect(engineFor(busy.groupId).getSnapshot().log.confirmed).toHaveLength(2);
  });

  it('adds a group the account joined on another phone', async () => {
    await linkedPhoneWith(1);
    const ben = friend();
    const elsewhere = newGroup();
    await ben.publishGroup(elsewhere, createdOp());
    await ben.push(elsewhere.groupId, [pendingOp(renamed('Friday lunch'))]);
    const otherPhone = friend();
    await otherPhone.verifyEmailCode(EMAIL, FAKE_EMAIL_CODE);
    await otherPhone.joinGroup(elsewhere.inviteCode);
    const calls = countCalls();

    await comeHome();

    expect(new Set(calls.pulled())).toEqual(new Set([elsewhere.groupId]));
    expect(homeNames()).toEqual(['Japan 2026', 'Friday lunch']);
  });

  it('syncs a group the server does not list, such as one it no longer has the user in', async () => {
    const [listed, unlisted] = await linkedPhoneWith(2);
    const calls = countCalls();
    calls.list.mockResolvedValue({ ok: true, value: [{ ...listed, head: 1 }] });

    await comeHome();

    expect(calls.pulled()).toEqual([unlisted.groupId]);
  });

  it('syncs every group when the server is too old to say how long the logs are', async () => {
    const groups = await linkedPhoneWith(3);
    const calls = countCalls();
    calls.list.mockResolvedValue({
      ok: true,
      value: groups.map((group) => ({ ...group, head: null })),
    });

    await comeHome();

    expect(calls.pulled()).toEqual(idsOf(groups));
  });

  it('syncs every group when the list cannot be read', async () => {
    const groups = await linkedPhoneWith(3);
    const calls = countCalls();
    calls.list.mockResolvedValue({ ok: false, failure: { kind: 'failed', message: 'boom' } });

    await comeHome();

    expect(calls.pulled()).toEqual(idsOf(groups));
  });

  it('syncs every group when it cannot tell who the phone is once the list has come', async () => {
    const groups = await linkedPhoneWith(3);
    const calls = countCalls();
    const session = await ledgerBackend().session();
    vi.spyOn(ledgerBackend(), 'session')
      .mockResolvedValueOnce(session)
      .mockResolvedValueOnce(offline);

    await comeHome();

    expect(calls.pulled()).toEqual(idsOf(groups));
  });

  it('tries again only the groups an earlier visit failed to sync', async () => {
    const groups = await linkedPhoneWith(3);
    const [, second] = groups;
    const calls = countCalls();
    calls.list.mockResolvedValueOnce({ ok: false, failure: { kind: 'failed', message: 'boom' } });
    calls.pull.mockResolvedValueOnce({ ok: true, value: { ops: [], more: false } });
    calls.pull.mockResolvedValueOnce(offline);
    await comeHome();
    expect(engineFor(second.groupId).getSnapshot().sync.state).toBe('offline');
    calls.pull.mockClear();

    await comeHome();

    expect(calls.pulled()).toEqual([second.groupId]);
    expect(engineFor(second.groupId).getSnapshot().sync.state).toBe('idle');
  });

  it('enters every group as the new user before a sign-out ends', async () => {
    const groups = await linkedPhoneWith(3);
    const before = useAccountStore.getState().session?.userId;
    const calls = countCalls();

    await useAccountStore.getState().signOut();

    const after = useAccountStore.getState().session?.userId;
    expect(after).not.toBe(before);
    expect(calls.join).toHaveBeenCalledTimes(3);
    for (const { groupId } of groups) {
      expect(openDeviceLog(deviceProfile(), groupId).memberAs()).toBe(after);
      expect(engineFor(groupId).getSnapshot().sync.state).toBe('idle');
    }
  });

  it('finds the user changed by another tab while it asked for the list', async () => {
    const [group] = await linkedPhoneWith(1);
    const otherTab = createFakeBackend({
      server: createLocalStorageServer(),
      profile: deviceProfile(),
      isOnline: () => true,
    });
    const calls = countCalls();
    calls.list.mockImplementationOnce(async () => {
      await otherTab.signOut();
      return { ok: true, value: [{ ...group, head: 1 }] };
    });

    await comeHome();

    const now = await otherTab.session();
    expect(now.ok && useAccountStore.getState().session?.userId).toBe(now.ok && now.value.userId);
    expect(openDeviceLog(deviceProfile(), group.groupId).memberAs()).toBe(
      now.ok && now.value.userId,
    );
  });
});
