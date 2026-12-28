import { z } from 'zod';
import type {
  Change,
  ConfirmedOp,
  GroupId,
  OpId,
  PendingOp,
  UserId,
} from '@features/group-ledger/domain/types';
import { confirmedOpSchema, idSchemas, parseChange } from '@features/group-ledger/logic/codec';
import { newOpId } from '@features/group-ledger/logic/ids';
import { jsonStorage, lenientArray, parseJson } from '@shared/logic/jsonStorage';

export interface OutboxOp {
  id: OpId;
  order: number;
  at: string;
  change: unknown;
}

const outboxOpSchema: z.ZodType<OutboxOp> = z.object({
  id: idSchemas.opId,
  order: z.number().int().nonnegative(),
  at: z.string(),
  change: z.unknown(),
});

export interface DeviceLog {
  /**
   * In `seq` order from 1 with no gaps. Read from storage each time, unless the log did not fit:
   * then this tab holds the whole of it in memory for as long as storage stays as it was.
   */
  confirmed(): ConfirmedOp[];
  /** Every op of this phone that no stored log holds yet, in the order this phone made them. */
  outbox(): OutboxOp[];
  /** The outbox without the ops the server confirmed that only wait for room to store the log. */
  unsent(): OutboxOp[];
  pending(): PendingOp[];
  /**
   * Stored before it returns, so the op survives a reload that comes before any network call.
   * When storage is full it is kept in memory instead, and counted by `unstored` until confirmed.
   */
  appendPending(change: Change): PendingOp;
  /** Unsent ops held only in memory because storage was full. A reload would lose them. */
  unstored(): number;
  /**
   * Takes ops the server confirmed. Pending ops retire once a log that holds them is stored, so a
   * phone too full to store it keeps them. Safe to repeat.
   *
   * It reads the stored log and writes it back in one synchronous step, but two tabs are two
   * processes, so one tab's write can still leave out a page the other just wrote. The engine
   * hears that as a `storage` event with a shorter log and pulls again.
   */
  confirm(ops: readonly ConfirmedOp[]): void;
  /** Tries again to store a log that did not fit. True when it now is stored. */
  storeAgain(): boolean;
  /** Forgets pending ops the server will never take. */
  drop(opIds: readonly OpId[]): void;
  /** The user this phone last entered the group as: created it or joined it on the server. */
  memberAs(): UserId | null;
  setMemberAs(userId: UserId): void;
  /** Whether a storage key belongs to this log, for hearing another tab's writes. */
  owns(key: string | null): boolean;
  /** Removes the group from this phone, pending ops included. */
  clear(): void;
}

function withoutGaps(ops: readonly ConfirmedOp[]): ConfirmedOp[] {
  const sorted = [...ops].sort((a, b) => a.seq - b.seq);
  const firstGap = sorted.findIndex((op, index) => op.seq !== index + 1);
  return firstGap === -1 ? sorted : sorted.slice(0, firstGap);
}

function storageKeys(prefix: string): string[] {
  try {
    return Object.keys(window.localStorage).filter((key) => key.startsWith(prefix));
  } catch {
    return [];
  }
}

function readKey(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function removeKey(key: string): void {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Storage is blocked, so nothing was stored under the key.
  }
}

export function openDeviceLog(
  profile: string,
  groupId: GroupId,
  now: () => string = () => new Date().toISOString(),
): DeviceLog {
  const prefix = `split:g:${profile}:${groupId}:`;
  const outPrefix = `${prefix}out:`;
  const confirmedKey = `${prefix}confirmed`;
  const confirmedSchema = lenientArray(confirmedOpSchema);
  const memberKey = `${prefix}member`;
  const memberStore = jsonStorage('localStorage', memberKey, idSchemas.userId);
  const orderStore = jsonStorage(
    'localStorage',
    `split:g:${profile}:order`,
    z.number().int().nonnegative(),
  );
  const unsaved = new Map<OpId, PendingOp>();
  /**
   * The whole confirmed log when it did not fit, and what storage held when the write failed. A
   * different `text` is another tab's write, which wins. `member` tells a group another tab forgot
   * from one that never had any log stored: both leave `text` null.
   */
  let overflow: { ops: ConfirmedOp[]; text: string | null; member: string | null } | null = null;

  /** The confirmed log, given the `text` storage holds for it now. */
  function logOver(text: string | null): ConfirmedOp[] {
    if (overflow?.text === text && overflow.member === readKey(memberKey)) return overflow.ops;
    overflow = null;
    return text === null ? [] : withoutGaps(parseJson(text, confirmedSchema) ?? []);
  }

  const confirmed = () => logOver(readKey(confirmedKey));

  /** `text` is what storage held when `ops` was worked out from it. */
  function store(ops: ConfirmedOp[], text: string | null): boolean {
    try {
      window.localStorage.setItem(confirmedKey, JSON.stringify(ops));
    } catch {
      overflow = { ops, text, member: readKey(memberKey) };
      return false;
    }
    overflow = null;
    const stored = new Set<string>(ops.map((op) => op.id));
    for (const key of storageKeys(outPrefix)) {
      if (stored.has(key.slice(outPrefix.length))) removeKey(key);
    }
    for (const id of unsaved.keys()) if (stored.has(id)) unsaved.delete(id);
    return true;
  }

  function outbox(): OutboxOp[] {
    const stored = storageKeys(outPrefix).flatMap((key) => {
      const raw = window.localStorage.getItem(key);
      const op = raw === null ? null : parseJson(raw, outboxOpSchema);
      return op === null ? [] : [op];
    });
    const storedIds = new Set(stored.map((op) => op.id));
    return [...stored, ...[...unsaved.values()].filter((op) => !storedIds.has(op.id))].sort(
      (a, b) => a.order - b.order || a.id.localeCompare(b.id),
    );
  }

  function unsent(): OutboxOp[] {
    const queued = outbox();
    if (overflow === null || queued.length === 0) return queued;
    const onServer = new Set(confirmed().map((op) => op.id));
    return queued.filter((op) => !onServer.has(op.id));
  }

  function pending(): PendingOp[] {
    return outbox().flatMap((op) => {
      const change = parseChange(op.change);
      return change === null ? [] : [{ ...op, change }];
    });
  }

  return {
    confirmed,
    outbox,
    unsent,
    pending,
    unstored: () => (unsaved.size === 0 ? 0 : unsent().filter((op) => unsaved.has(op.id)).length),

    appendPending(change) {
      const lastOrder = Math.max(orderStore.load() ?? 0, ...outbox().map((op) => op.order));
      const op: PendingOp = {
        id: newOpId(),
        order: lastOrder + 1,
        at: now(),
        change,
      };
      orderStore.save(op.order);
      try {
        window.localStorage.setItem(`${outPrefix}${op.id}`, JSON.stringify(op));
      } catch {
        unsaved.set(op.id, op);
      }
      return op;
    },

    confirm(ops) {
      if (ops.length === 0) return;
      const text = readKey(confirmedKey);
      const bySeq = new Map(logOver(text).map((op) => [op.seq, op]));
      for (const op of ops) bySeq.set(op.seq, op);
      store(withoutGaps([...bySeq.values()]), text);
    },

    storeAgain() {
      if (overflow === null) return false;
      const { ops } = overflow;
      const text = readKey(confirmedKey);
      return logOver(text) === ops && store(ops, text);
    },

    drop(opIds) {
      for (const id of opIds) {
        removeKey(`${outPrefix}${id}`);
        unsaved.delete(id);
      }
    },

    memberAs: () => memberStore.load(),
    setMemberAs: (userId) => memberStore.save(userId),

    owns: (key) => key !== null && key.startsWith(prefix),

    clear() {
      for (const key of storageKeys(prefix)) removeKey(key);
      unsaved.clear();
      overflow = null;
    },
  };
}
