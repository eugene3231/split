/**
 * What the device log promises for any order of steps, with two tabs on one phone whose storage
 * fills up and is freed. `DEVICE_LOG_RUNS=20000 pnpm test:unit deviceLog.properties` runs it longer.
 */
import fc from 'fast-check';
import { afterEach, expect, it, vi } from 'vitest';
import type {
  Change,
  ConfirmedOp,
  GroupId,
  OpId,
  UserId,
} from '@features/group-ledger/domain/types';
import { openDeviceLog, type DeviceLog } from '@features/group-ledger/sync/deviceLog';

const numRuns = Number(import.meta.env.DEVICE_LOG_RUNS ?? 300);
const groupId = 'g-1' as GroupId;
const ana = 'u-ana' as UserId;
const LOG_KEY = 'split:g:ana:g-1:confirmed';
const setItem = Storage.prototype.setItem;

const tab = fc.nat({ max: 1 });
const few = fc.nat({ max: 4 });
const stepArb = fc.oneof(
  { weight: 4, arbitrary: fc.record({ kind: fc.constant('append' as const), tab }) },
  { weight: 3, arbitrary: fc.record({ kind: fc.constant('push' as const), tab, count: few }) },
  { weight: 4, arbitrary: fc.record({ kind: fc.constant('friend writes' as const), count: few }) },
  {
    weight: 12,
    arbitrary: fc.record({
      kind: fc.constant('confirm' as const),
      tab,
      /** Where the page starts, from the end of this tab's log. Past it leaves a gap. */
      from: fc.integer({ min: -4, max: 1 }),
      count: few,
      /** Another tab writes an earlier or longer log between this tab's read and its write. */
      cutIn: fc.option(few, { freq: 6 }),
    }),
  },
  { weight: 1, arbitrary: fc.record({ kind: fc.constant('refused' as const), tab }) },
  { weight: 4, arbitrary: fc.record({ kind: fc.constant('fill' as const), left: fc.nat(300) }) },
  { weight: 1, arbitrary: fc.record({ kind: fc.constant('free' as const) }) },
  { weight: 3, arbitrary: fc.record({ kind: fc.constant('store again' as const), tab }) },
  {
    weight: 2,
    arbitrary: fc.record({ kind: fc.constant('other tab stores' as const), pick: few }),
  },
  { weight: 1, arbitrary: fc.record({ kind: fc.constant('same text again' as const) }) },
  { weight: 1, arbitrary: fc.record({ kind: fc.constant('forget' as const), tab }) },
  { weight: 1, arbitrary: fc.record({ kind: fc.constant('rejoin' as const), tab }) },
);
/** `look`: whether both tabs read their logs after the step, since reading can itself matter. */
const stepsArb = fc.array(fc.record({ step: stepArb, look: fc.nat(3).map((n) => n === 0) }), {
  minLength: 20,
  maxLength: 80,
});

const ids = (ops: readonly { id: string }[]) => ops.map((op) => op.id);
const rename = (name: string): Change => ({ kind: 'group.renamed', name });
const storedText = () => window.localStorage.getItem(LOG_KEY);
const storedLog = () => JSON.parse(storedText() ?? '[]') as ConfirmedOp[];

afterEach(() => {
  vi.restoreAllMocks();
});

it('shows only what the server confirmed, follows every write by another tab, and loses no change', () => {
  let limit = Infinity;
  let cutIn: string | null = null;
  let logFitted = true;
  const used = () =>
    Object.keys(window.localStorage).reduce(
      (sum, key) => sum + key.length + (window.localStorage.getItem(key)?.length ?? 0),
      0,
    );
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (
    this: Storage,
    key: string,
    value: string,
  ) {
    if (cutIn !== null && key === LOG_KEY) {
      setItem.call(this, key, cutIn);
      cutIn = null;
    }
    const before = this.getItem(key);
    const freed = before === null ? 0 : key.length + before.length;
    const fits = used() - freed + key.length + value.length <= limit;
    if (key === LOG_KEY) logFitted = fits;
    if (!fits) {
      throw new DOMException('full', 'QuotaExceededError');
    }
    setItem.call(this, key, value);
  });

  const heldInMemory = { count: 0 };
  fc.assert(
    fc.property(stepsArb, (steps) => {
      window.localStorage.clear();
      limit = Infinity;
      const tabs: DeviceLog[] = [openDeviceLog('ana', groupId), openDeviceLog('ana', groupId)];
      tabs[0].setMemberAs(ana);
      const server: ConfirmedOp[] = [];
      const onServer = () => new Set(ids(server));
      /** Every change made and neither refused nor forgotten, with the tab that made it. */
      const made = new Map<OpId, DeviceLog>();
      const everStored = new Set<string>();
      const pastTexts: string[] = [];
      /** The stored text each tab's last write failed over, and null after one that worked. */
      const failedOver: ({ text: string | null } | null)[] = [null, null];
      let forgotten = false;

      const serverTakes = (id: OpId, userId: UserId) =>
        server.push({ id, seq: server.length + 1, at: '', change: rename(id), userId });

      function takeStep(step: (typeof steps)[number]['step']) {
        switch (step.kind) {
          case 'append':
            made.set(tabs[step.tab].appendPending(rename('mine')).id, tabs[step.tab]);
            return;
          case 'push':
            for (const { id } of tabs[step.tab].unsent().slice(0, step.count)) {
              if (!onServer().has(id)) serverTakes(id, ana);
            }
            return;
          case 'friend writes':
            for (let n = 0; n < step.count; n++) {
              serverTakes(`friend-${server.length}` as OpId, 'u-ben' as UserId);
            }
            return;
          case 'confirm': {
            const log = tabs[step.tab];
            const from = Math.max(0, log.confirmed().length + step.from);
            const page = server.slice(from, from + step.count);
            if (page.length === 0) return;
            const text = storedText();
            const other = step.cutIn === null ? undefined : pastTexts.at(-1 - step.cutIn);
            cutIn = other ?? null;
            log.confirm(page);
            cutIn = null;
            failedOver[step.tab] = logFitted ? null : { text };
            return;
          }
          case 'refused': {
            const refused = tabs[step.tab].unsent().find((op) => !onServer().has(op.id));
            if (!refused) return;
            for (const log of tabs) log.drop([refused.id]);
            made.delete(refused.id);
            return;
          }
          case 'fill':
            limit = used() + step.left;
            return;
          case 'free':
            limit = Infinity;
            return;
          case 'store again': {
            const before = storedLog().length;
            const stored = tabs[step.tab].storeAgain();
            expect(storedLog().length).toBeGreaterThanOrEqual(before);
            if (stored || limit === Infinity) {
              expect(ids(tabs[step.tab].confirmed())).toEqual(ids(storedLog()));
            }
            return;
          }
          case 'other tab stores': {
            const text = pastTexts.at(-1 - step.pick);
            if (text !== undefined && !forgotten) setItem.call(window.localStorage, LOG_KEY, text);
            return;
          }
          case 'same text again': {
            const text = storedText();
            if (text !== null) setItem.call(window.localStorage, LOG_KEY, text);
            return;
          }
          case 'forget':
            tabs[step.tab].clear();
            for (const log of tabs) log.drop([...made.keys()]);
            made.clear();
            forgotten = true;
            return;
          case 'rejoin':
            tabs[step.tab].setMemberAs(ana);
            forgotten = tabs[step.tab].memberAs() === null;
        }
      }

      for (const { step, look } of steps) {
        if (forgotten && step.kind === 'confirm') continue;
        takeStep(step);
        const text = storedText();
        if (text !== null && text !== pastTexts.at(-1)) pastTexts.push(text);
        for (const id of ids(storedLog())) everStored.add(id);

        const queued = tabs.map((log) => new Set(ids(log.outbox())));
        for (const [id, log] of made) {
          expect(queued[tabs.indexOf(log)].has(id) || everStored.has(id)).toBe(true);
        }
        if (!look) continue;
        for (const [index, log] of tabs.entries()) {
          const unsent = ids(log.unsent());
          const taken = onServer();
          expect(unsent).toEqual(
            expect.arrayContaining([...queued[index]].filter((id) => !taken.has(id))),
          );
          const shown = log.confirmed();
          expect(shown.map((op) => op.seq)).toEqual(shown.map((_, n) => n + 1));
          expect(ids(shown)).toEqual(ids(server.slice(0, shown.length)));
          if (forgotten) expect(shown).toEqual([]);
          if (shown.length !== storedLog().length) {
            heldInMemory.count += 1;
            expect(shown.length).toBeGreaterThan(storedLog().length);
            expect(failedOver[index]).toEqual({ text });
          }
        }
      }
    }),
    { numRuns },
  );
  expect(heldInMemory.count).toBeGreaterThan(numRuns);
}, 600_000);
