import type { SupabaseClient } from '@supabase/supabase-js';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { MemberId } from '@features/group-ledger/domain/types';
import { createSupabaseBackend } from '@features/group-ledger/backend/supabaseBackend';
import {
  createdOp,
  newGroup,
  pendingOp,
} from '@features/group-ledger/backend/testing/backendContract';
import {
  createPgliteProject,
  type PgliteProject,
} from '@features/group-ledger/backend/testing/pgliteSupabase';
import { openDeviceLog } from '@features/group-ledger/sync/deviceLog';
import { createGroupSync } from '@features/group-ledger/sync/groupSync';

// The real SQL, adapter and engine. Only the network between them is ours, so it can lose, repeat
// and reorder what the database tells phones.

let project: PgliteProject;

beforeAll(async () => {
  project = await createPgliteProject();
}, 60_000);
afterAll(() => project.close());
beforeEach(() => window.localStorage.clear());

const putMember = (name: string) => ({
  kind: 'member.put' as const,
  member: { id: `m-${name}` as MemberId, name, paynowMobile: null, archived: false },
});

async function phone() {
  const { userId, client } = await project.client();
  let hear: (message: { payload: unknown }) => void = () => {};
  let onStatus: (status: string) => void = () => {};
  const pulls = { count: 0 };
  const channel = {
    on(_type: string, _filter: unknown, callback: typeof hear) {
      hear = callback;
      return channel;
    },
    subscribe(callback: typeof onStatus) {
      onStatus = callback;
      return channel;
    },
  };
  const wired = {
    ...client,
    auth: {
      ...client.auth,
      onAuthStateChange: (callback: (event: string, session: unknown) => void) =>
        callback('INITIAL_SESSION', { user: { id: userId } }),
    },
    from: (table: string) => {
      pulls.count += 1;
      return client.from(table);
    },
    channel: () => channel,
    removeChannel: async () => {},
  } as unknown as SupabaseClient;
  return {
    userId,
    pulls,
    backend: createSupabaseBackend(wired),
    hear: (payload: unknown) => hear({ payload }),
    rejoin: () => onStatus('SUBSCRIBED'),
  };
}

async function groupOf(count: number) {
  const group = newGroup();
  const phones = await Promise.all(Array.from({ length: count }, phone));
  await phones[0].backend.publishGroup(group, createdOp());
  const members = phones.map(({ userId, backend, ...rest }) => ({
    ...rest,
    userId,
    backend,
    engine: createGroupSync({
      group: { ...group, createdHere: false },
      backend,
      log: openDeviceLog(userId, group.groupId),
    }),
  }));
  await Promise.all(members.map(({ engine }) => engine.syncNow()));
  await project.takeBroadcasts();
  for (const { pulls } of members) pulls.count = 0;
  const serverLog = async () => {
    const pulled = await phones[0].backend.pull(group.groupId, 0);
    if (!pulled.ok) throw new Error('Could not read the log.');
    return pulled.value.ops;
  };
  return { group, members, serverLog };
}

/** Repeatable, so a failing seed fails again. */
function random(seed: number) {
  let state = seed;
  return () => (state = (state * 48271) % 2147483647) / 2147483647;
}

const idle = () => new Promise((resolve) => setTimeout(resolve, 20));

describe('pokes that carry their op', () => {
  it('cost a phone no pull for each next change, and one for a gap or a push of several', async () => {
    const { group, members, serverLog } = await groupOf(2);
    const [ana, ben] = members;
    const pushAndTell = async (count: number) => {
      await ana.backend.push(
        group.groupId,
        Array.from({ length: count }, () => pendingOp()),
      );
      const told = await project.takeBroadcasts();
      return told.find(({ topic }) => topic === `user:${ben.userId}`)?.payload;
    };
    const pullsFor = async (payloads: unknown[]) => {
      ben.pulls.count = 0;
      payloads.forEach(ben.hear);
      await idle();
      expect(ben.engine.getSnapshot().log.confirmed).toEqual(await serverLog());
      return ben.pulls.count;
    };

    const inOrder = await pullsFor([await pushAndTell(1), await pushAndTell(1)]);
    const again = await pushAndTell(1);
    const repeated = await pullsFor([again, again]);
    await pushAndTell(1);
    const afterGap = await pullsFor([await pushAndTell(1)]);
    const several = await pullsFor([await pushAndTell(50)]);

    expect({ inOrder, repeated, afterGap, several }).toEqual({
      inOrder: 0,
      repeated: 0,
      afterGap: 1,
      several: 1,
    });
    for (const { engine } of members) engine.dispose();
  }, 30_000);

  it.each([1, 2, 3])(
    'leave every phone with the server log when lost, late, repeated or out of order (seed %i)',
    async (seed) => {
      const { members, serverLog } = await groupOf(3);
      const next = random(seed * 7919);
      const waiting: { to: string; payload: unknown }[] = [];

      for (let step = 0; step < 40; step += 1) {
        const { engine, rejoin } = members[Math.floor(next() * 3)];
        const roll = next();
        const several = roll < 0.1 ? 3 : 1;
        if (roll < 0.7) {
          for (let i = 0; i < several; i += 1) engine.submit(putMember(`${step}-${i}`));
        } else if (roll < 0.8) rejoin();
        if (next() < 0.8) await idle();

        for (const { topic, payload } of await project.takeBroadcasts()) {
          waiting.push({ to: topic, payload });
        }
        while (waiting.length > 0 && next() < 0.75) {
          const at = next() < 0.7 ? 0 : Math.floor(next() * waiting.length);
          const { to, payload } = waiting[at];
          if (next() > 0.1) waiting.splice(at, 1);
          if (next() < 0.1) continue;
          members.find(({ userId }) => to === `user:${userId}`)?.hear(payload);
        }

        const server = await serverLog();
        for (const { engine: each } of members) {
          const { confirmed } = each.getSnapshot().log;
          expect(confirmed).toEqual(server.slice(0, confirmed.length));
        }
      }

      for (const { rejoin } of members) rejoin();
      for (let round = 0; round < 3; round += 1) {
        await Promise.all(members.map(({ engine }) => engine.syncNow()));
      }
      const server = await serverLog();
      for (const { engine } of members) {
        expect(engine.getSnapshot().log.confirmed).toEqual(server);
        expect(engine.getSnapshot().log.pending).toEqual([]);
        engine.dispose();
      }
    },
    30_000,
  );
});
