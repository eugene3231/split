import type { Ledger, MemberId } from '@features/group-ledger/domain/types';

/** A member's place in the group, which picks their colour. */
export function memberColorIndex(ledger: Ledger, memberId: MemberId): number {
  return Math.max(
    ledger.members.findIndex((member) => member.id === memberId),
    0,
  );
}
