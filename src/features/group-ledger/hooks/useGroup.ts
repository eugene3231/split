import { useMemo, useSyncExternalStore } from 'react';
import type {
  Cents,
  GroupId,
  InviteCode,
  Ledger,
  MemberId,
  MyLedger,
  Transfer,
} from '@features/group-ledger/domain/types';
import { computeBalances } from '@features/group-ledger/logic/balances';
import { foldLedger } from '@features/group-ledger/logic/fold';
import { settleUp } from '@features/group-ledger/logic/settleUp';
import { useAccountStore } from '@features/group-ledger/sync/accountStore';
import { groupActions, type GroupActions } from '@features/group-ledger/sync/groupActions';
import {
  groupSyncFor,
  type GroupSnapshot,
  type GroupSync,
  type SyncStatus,
} from '@features/group-ledger/sync/groupSync';
import { useJoinedGroupsStore } from '@features/group-ledger/sync/joinedGroupsStore';

export interface ReadyGroup {
  status: 'ready';
  ledger: Ledger;
  inviteCode: InviteCode;
  /** Group cents per member: positive is owed money. */
  balances: Record<MemberId, Cents>;
  transfers: Transfer[];
  sync: SyncStatus;
  act: GroupActions;
}

/** A ready group whose phone has said which member it is. */
export interface MyGroup extends ReadyGroup {
  ledger: MyLedger;
}

export function isMine(group: ReadyGroup): group is MyGroup {
  return group.ledger.me !== null;
}

export type GroupView =
  /** This phone does not hold the group. */
  | { status: 'missing' }
  /** Held, but the op that creates it has not arrived yet. */
  | { status: 'loading'; sync: SyncStatus }
  /** Held, never loaded, and the invite code no longer opens it. */
  | { status: 'not-a-member'; sync: SyncStatus }
  | ReadyGroup;

const noSubscription = () => () => {};
const noSnapshot = () => null;

export function useGroup(groupId: GroupId): GroupView {
  const held = useJoinedGroupsStore((state) =>
    state.groups.some((group) => group.groupId === groupId),
  );
  const self = useAccountStore((state) => state.session?.userId ?? null);
  const engine: GroupSync | null = held ? groupSyncFor(groupId) : null;
  const snapshot: GroupSnapshot | null = useSyncExternalStore(
    engine?.subscribe ?? noSubscription,
    engine?.getSnapshot ?? noSnapshot,
  );
  const log = snapshot?.log ?? null;
  // A sync publishes its status twice, mostly with the same log. A log that changed is a new object.
  const derived = useMemo(() => {
    const ledger = log && foldLedger(log, self);
    if (!engine || !ledger) return null;
    const balances = computeBalances(ledger);
    return {
      ledger,
      balances,
      transfers: settleUp(balances),
      act: groupActions(engine.submit),
    };
  }, [engine, log, self]);

  if (!engine || !snapshot) return { status: 'missing' };
  if (derived === null) {
    return snapshot.sync.state === 'not-a-member'
      ? { status: 'not-a-member', sync: snapshot.sync }
      : { status: 'loading', sync: snapshot.sync };
  }
  return {
    status: 'ready',
    ...derived,
    inviteCode: snapshot.log.inviteCode,
    sync: snapshot.sync,
  };
}
