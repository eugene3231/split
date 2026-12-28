import { act, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { setFakeOffline } from '@features/group-ledger/backend/fakeBackend';
import { newGroup } from '@features/group-ledger/backend/testing/backendContract';
import { useAccountStore } from '@features/group-ledger/sync/accountStore';
import { createGroup } from '@features/group-ledger/sync/createGroup';
import { forgetGroup, groupSyncFor } from '@features/group-ledger/sync/groupSync';
import { useJoinedGroupsStore } from '@features/group-ledger/sync/joinedGroupsStore';

beforeEach(() => {
  for (const group of useJoinedGroupsStore.getState().groups) forgetGroup(group.groupId);
  window.localStorage.clear();
  useAccountStore.setState({ session: null, emailSignIn: { step: 'idle' }, failure: null });
  setFakeOffline(false);
});

describe('groupSyncFor', () => {
  it('keeps the home list name in step with the log, which a restored group arrives without', () => {
    const groupId = createGroup({ name: 'Trip', currency: 'SGD', myName: 'Ana', friendNames: [] });
    useJoinedGroupsStore.getState().setName(groupId, '');

    act(() => {
      groupSyncFor(groupId)?.submit({ kind: 'group.renamed', name: 'Bali trip' });
    });

    expect(useJoinedGroupsStore.getState().groups[0].name).toBe('Bali trip');
  });

  it('stores a log that did not fit once another group is forgotten in the same tab', async () => {
    const setItem = Storage.prototype.setItem;
    const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (
      this: Storage,
      key: string,
      value: string,
    ) {
      if (key.endsWith(':confirmed')) throw new DOMException('full', 'QuotaExceededError');
      setItem.call(this, key, value);
    });
    const [kept, forgotten] = ['Kept', 'Forgotten'].map((name) =>
      createGroup({ name, currency: 'SGD', myName: 'Ana', friendNames: [] }),
    );
    groupSyncFor(forgotten);
    await groupSyncFor(kept)?.syncNow();
    const pending = groupSyncFor(kept)?.getSnapshot().sync.pending;
    full.mockRestore();

    forgetGroup(forgotten);

    expect(pending).toBeGreaterThan(0);
    expect(groupSyncFor(kept)?.getSnapshot().sync.pending).toBe(0);
  });

  it('teaches the account who this phone is from the first sync that reaches the server', async () => {
    const { groupId, inviteCode } = newGroup();
    useJoinedGroupsStore.getState().add({ groupId, inviteCode, createdHere: true, name: 'Soon' });

    groupSyncFor(groupId);

    await waitFor(() => expect(useAccountStore.getState().session).not.toBeNull());
  });
});
