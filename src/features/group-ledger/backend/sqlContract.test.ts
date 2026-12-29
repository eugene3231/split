import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createSupabaseBackend } from '@features/group-ledger/backend/supabaseBackend';
import {
  createdOp,
  describeBackendContract,
  newGroup,
  pendingOp,
} from '@features/group-ledger/backend/testing/backendContract';
import {
  createPgliteProject,
  installPokesAfter,
  type PgliteProject,
} from '@features/group-ledger/backend/testing/pgliteSupabase';
import { newUuid } from '@features/group-ledger/logic/ids';

let project: PgliteProject;

beforeAll(async () => {
  project = await createPgliteProject();
}, 60_000);

afterAll(async () => {
  await project.close();
});

describeBackendContract('the migration, through the Supabase adapter', async () => ({
  phone: async () => createSupabaseBackend((await project.client()).client),
}));

describe('what the migration lets a client do to the tables', () => {
  async function groupWithOneOp() {
    const ana = await project.client();
    const backend = createSupabaseBackend(ana.client);
    const group = newGroup();
    await backend.publishGroup(group, createdOp());
    return { ana, group };
  }

  const countOps = (groupId: string) =>
    `select count(*)::int as data from public.ops where group_id = '${groupId}'`;

  it('lets a member read the ops and an outsider read none', async () => {
    const { ana, group } = await groupWithOneOp();
    const eve = await project.client();

    const asMember = await project.sql(ana.userId, 'authenticated', countOps(group.groupId));
    const asOutsider = await project.sql(eve.userId, 'authenticated', countOps(group.groupId));

    expect(asMember.data).toBe(1);
    expect(asOutsider.data).toBe(0);
  });

  it('rejects a change that is not the text of a JSON object, without failing the ops around it', async () => {
    const { ana, group } = await groupWithOneOp();
    const at = '2026-11-19T10:00:00.000Z';
    const ops = [
      { id: newUuid(), at, change: '{"kind":"group.renamed"' },
      { id: newUuid(), at, change: '[1]' },
      { id: newUuid(), at, change: { kind: 'group.renamed', name: 'sent as an object' } },
      { id: newUuid(), at },
      { id: newUuid(), at, change: '{"kind":"group.renamed","name":"fine"}' },
    ];

    const appended = await project.sql(
      ana.userId,
      'authenticated',
      `select public.append_ops('${group.groupId}', '${JSON.stringify(ops)}') as data`,
    );

    expect(appended.error).toBeNull();
    expect(appended.data).toEqual({
      accepted: [ops[4].id],
      rejected: ops.slice(0, 4).map((op) => op.id),
    });
  });

  it('lets no client call the function that takes the author as an argument', async () => {
    const { ana, group } = await groupWithOneOp();
    const op = JSON.stringify({ ...pendingOp(), change: '{"kind":"group.renamed","name":"x"}' });

    const inserted = await project.sql(
      ana.userId,
      'authenticated',
      `select public.insert_op('${group.groupId}', gen_random_uuid(), 99, '${op}') as data`,
    );

    expect(inserted.error?.message).toMatch(/permission denied/);
  });

  it('lets no client write an op directly, so none can pick a seq or an author', async () => {
    const { ana, group } = await groupWithOneOp();

    const inserted = await project.sql(
      ana.userId,
      'authenticated',
      `insert into public.ops (group_id, seq, id, change, user_id, at)
       values ('${group.groupId}', 99, gen_random_uuid(), '{}', gen_random_uuid(), now())`,
    );
    const updated = await project.sql(
      ana.userId,
      'authenticated',
      `update public.ops set change = '{}' where group_id = '${group.groupId}'`,
    );
    const deleted = await project.sql(ana.userId, 'authenticated', 'delete from public.ops');
    const truncated = await project.sql(ana.userId, 'authenticated', 'truncate public.ops');

    expect(inserted.error?.message).toMatch(/permission denied/);
    expect(updated.error?.message).toMatch(/permission denied/);
    expect(deleted.error?.message).toMatch(/permission denied/);
    expect(truncated.error?.message).toMatch(/permission denied/);
  });

  it('lets no client add itself to a group or move a group head', async () => {
    const { group } = await groupWithOneOp();
    const eve = await project.client();

    const joined = await project.sql(
      eve.userId,
      'authenticated',
      `insert into public.memberships (group_id, user_id) values ('${group.groupId}', '${eve.userId}')`,
    );
    const listed = await project.sql(
      eve.userId,
      'authenticated',
      'select count(*)::int as data from public.memberships',
    );
    const moved = await project.sql(
      eve.userId,
      'authenticated',
      'update public.groups set head = 0',
    );

    expect(joined.error?.message).toMatch(/permission denied/);
    expect(listed.error?.message).toMatch(/permission denied/);
    expect(moved.error?.message).toMatch(/permission denied/);
  });

  it('gives a signed-out client no tables and no functions', async () => {
    const { ana, group } = await groupWithOneOp();

    const read = await project.sql(ana.userId, 'anon', countOps(group.groupId));
    const joined = await project.sql(
      ana.userId,
      'anon',
      `select public.join_group('${group.inviteCode}') as data`,
    );
    const appended = await project.sql(
      ana.userId,
      'anon',
      `select public.append_ops('${group.groupId}', '[]') as data`,
    );

    expect(read.error?.message).toMatch(/permission denied/);
    expect(joined.error?.message).toMatch(/permission denied/);
    expect(appended.error?.message).toMatch(/permission denied/);
  });

  it('keeps the log when the account that wrote it is deleted', async () => {
    const { ana, group } = await groupWithOneOp();
    const ben = await project.client();
    await createSupabaseBackend(ben.client).joinGroup(group.inviteCode);

    await project.owner(`delete from auth.users where id = '${ana.userId}'`);
    const asBen = await project.sql(ben.userId, 'authenticated', countOps(group.groupId));

    expect(asBen.data).toBe(1);
  });
});

describe('who the migration tells about new ops', () => {
  async function groupOfTwo() {
    await project.takeBroadcasts();
    const ana = await project.client();
    const ben = await project.client();
    const group = newGroup();
    const anaPhone = createSupabaseBackend(ana.client);
    await anaPhone.publishGroup(group, createdOp());
    const founded = await project.takeBroadcasts();
    await createSupabaseBackend(ben.client).joinGroup(group.inviteCode);
    const poke = (userId: string, seq: number, op?: unknown) => ({
      topic: `user:${userId}`,
      event: 'ops',
      payload: { group: group.groupId, seq, ...(op ? { op } : {}) },
      private: true,
    });
    /** The op at `seq` as PostgREST gives it to a pull. */
    const row = async (seq: number) =>
      (
        await project.owner<{ row: unknown }>(
          `select to_jsonb(o) as row from (select id, seq, at, change, user_id from public.ops
           where group_id = '${group.groupId}' and seq = ${seq}) o`,
        )
      )[0].row;
    const byTopic = (a: { topic: string }, b: { topic: string }) => (a.topic < b.topic ? -1 : 1);
    const both = (seq: number, op?: unknown) =>
      [poke(ana.userId, seq, op), poke(ben.userId, seq, op)].sort(byTopic);
    return { ana, ben, anaPhone, group, founded, poke, row, both };
  }

  it('tells each member once for a push of several, and says only the group and its new head', async () => {
    const { anaPhone, group, both } = await groupOfTwo();
    const outsider = await project.client();
    await createSupabaseBackend(outsider.client).publishGroup(newGroup(), createdOp());
    await project.takeBroadcasts();

    await anaPhone.push(group.groupId, [pendingOp(), pendingOp(), pendingOp()]);

    expect(await project.takeBroadcasts()).toEqual(both(4));
  });

  const keptByRealtime = async () =>
    (await project.owner<{ payload: unknown }>('select payload from realtime.messages')).map(
      ({ payload }) => payload,
    );
  const ofBytes = (count: number) => ({
    kind: 'x',
    p: 'y'.repeat(count - `{"p": "", "kind": "x"}`.length),
  });

  it('sends a push of one along with the op, the same as a pull gives it, and keeps no copy', async () => {
    const { anaPhone, group, row, both } = await groupOfTwo();
    await project.owner('delete from realtime.messages');

    await anaPhone.push(group.groupId, [pendingOp()]);

    expect(await project.takeBroadcasts()).toEqual(both(2, await row(2)));
    expect(await keptByRealtime()).toEqual([]);
  });

  it('leaves out an op over 8 kB', async () => {
    const { anaPhone, group, row, both } = await groupOfTwo();

    for (const bytes of [8192, 8193]) {
      await anaPhone.push(group.groupId, [{ ...pendingOp(), change: ofBytes(bytes) }]);
    }

    expect(await project.takeBroadcasts()).toEqual([...both(2, await row(2)), ...both(3)]);
  });

  it.each([
    [
      'may no longer delete them',
      `create function realtime.keep() returns trigger language plpgsql as $$ begin raise 'no'; end $$;
       create trigger keep before delete on realtime.messages for each row execute function realtime.keep()`,
      'drop function realtime.keep cascade',
    ],
    [
      'cannot find them to delete',
      `alter table realtime.messages alter inserted_at set default '2020-01-01'`,
      `alter table realtime.messages alter inserted_at set default timezone('utc', clock_timestamp())`,
    ],
  ])(
    'sends the poke without the op when it %s, and keeps no copy',
    async (_what, breakIt, mend) => {
      const { anaPhone, group, poke, ana, ben } = await groupOfTwo();
      await project.owner('delete from realtime.messages');

      for (const statement of breakIt.split(/(?<=\$\$);/)) await project.owner(statement);
      await anaPhone.push(group.groupId, [pendingOp()]);
      await project.owner(mend);

      const plain = [poke(ana.userId, 2), poke(ben.userId, 2)];
      expect(await project.takeBroadcasts()).toEqual(expect.arrayContaining(plain));
      const kept = await keptByRealtime();
      expect(kept).toEqual(plain.map(({ payload }) => payload));
    },
  );

  it('writes the time as a pull does when the sender asks for another time zone', async () => {
    const { ana, group, row, both } = await groupOfTwo();
    const { id, at, change } = pendingOp();
    const ops = JSON.stringify([{ id, at, change: JSON.stringify(change) }]);

    await project.sql(
      ana.userId,
      'authenticated',
      `select public.append_ops('${group.groupId}', '${ops}') as data
       from (select set_config('timezone', 'Asia/Tokyo', true)) zone`,
    );

    expect(await project.takeBroadcasts()).toEqual(both(2, await row(2)));
  });

  it('lets a user who reaches the messages table read only rows sent to them', async () => {
    const { ana, ben, anaPhone, group } = await groupOfTwo();
    await anaPhone.push(group.groupId, [pendingOp(), pendingOp()]);
    const readAs = async (userId: string, topic: string) =>
      (
        await project.sql(
          userId,
          'authenticated',
          `select coalesce(jsonb_agg(distinct topic), '[]') as data from realtime.messages`,
          `set local realtime.topic to '${topic}'`,
        )
      ).data;

    expect(await readAs(ben.userId, `user:${ben.userId}`)).toEqual([`user:${ben.userId}`]);
    expect(await readAs(ben.userId, `user:${ana.userId}`)).toEqual([]);
  });

  it('tells the phone that makes a group about its first op', async () => {
    const { ana, founded, poke, row } = await groupOfTwo();

    expect(founded).toEqual([poke(ana.userId, 1, await row(1))]);
  });

  it('tells nobody about a push that adds nothing', async () => {
    const { anaPhone, group } = await groupOfTwo();
    const op = pendingOp();
    await anaPhone.push(group.groupId, [op]);
    await project.takeBroadcasts();

    const again = await anaPhone.push(group.groupId, [op]);
    const none = await anaPhone.push(group.groupId, []);

    expect([again.ok, none.ok]).toEqual([true, true]);
    expect(await project.takeBroadcasts()).toEqual([]);
  });

  it('stops telling a member who was removed, and starts again once they are back', async () => {
    const { ana, ben, anaPhone, group, poke, row, both } = await groupOfTwo();
    await project.owner(`delete from public.memberships where user_id = '${ben.userId}'`);

    await anaPhone.push(group.groupId, [pendingOp()]);
    const whileOut = await project.takeBroadcasts();
    await createSupabaseBackend(ben.client).joinGroup(group.inviteCode);
    await anaPhone.push(group.groupId, [pendingOp()]);

    expect(whileOut).toEqual([poke(ana.userId, 2, await row(2))]);
    expect(await project.takeBroadcasts()).toEqual(both(3, await row(3)));
  });

  it('lets a signed-in phone hear its own topic and no other, and send on none', async () => {
    const { userId: ana } = await project.client();
    const { userId: ben } = await project.client();
    const topics = [
      `user:${ben}`,
      `user:${ana.toUpperCase()}`,
      `USER:${ana}`,
      `user:${ana}:ops`,
      ` user:${ana}`,
      `user:${ana} `,
      `user:${ben},user:${ana}`,
      `user:%`,
      'user:',
      ana,
      '',
    ];

    const others = await Promise.all(
      topics.map((topic) => project.channelRights(ana, 'authenticated', topic)),
    );

    expect(await project.channelRights(ana, 'authenticated', `user:${ana}`)).toEqual({
      hear: true,
      send: false,
    });
    expect(others).toEqual(topics.map(() => ({ hear: false, send: false })));
    expect(await project.channelRights(ana, 'authenticated', `user:${ana}`, 'presence')).toEqual({
      hear: false,
      send: false,
    });
    expect(await project.channelRights(ana, 'anon', `user:${ana}`)).toEqual({
      hear: false,
      send: false,
    });
  });

  it('sends nothing for a client that calls the send function itself', async () => {
    const { userId: ana } = await project.client();
    const { userId: ben } = await project.client();
    await project.takeBroadcasts();

    for (const topic of [`user:${ana}`, `user:${ben}`]) {
      await project.sql(
        ana,
        'authenticated',
        `select realtime.send('{}', 'ops', '${topic}', true)`,
      );
    }

    expect(await project.takeBroadcasts()).toEqual([]);
  });

  it('no longer publishes the ops themselves', async () => {
    expect(await project.owner('select tablename from pg_publication_tables')).toEqual([]);
  });

  it('pins the search path of every function', async () => {
    const loose = await project.owner(
      `select proname from pg_proc where pronamespace = 'public'::regnamespace
       and not coalesce('search_path=""' = any(proconfig), false)`,
    );

    expect(loose).toEqual([]);
  });

  it.each([
    [
      'its send function',
      'alter function realtime.send rename to gone',
      'alter function realtime.gone rename to send',
    ],
    ['its schema', 'alter schema realtime rename to gone', 'alter schema gone rename to realtime'],
  ])('takes a push all the same when Realtime is missing %s', async (_what, breakIt, mend) => {
    const { anaPhone, group } = await groupOfTwo();
    const op = pendingOp();

    await project.owner(breakIt);
    const pushed = await anaPhone.push(group.groupId, [op]);
    const pulled = await anaPhone.pull(group.groupId, 1);
    await project.owner(mend);

    expect(pushed).toEqual({ ok: true, value: { accepted: [op.id], rejected: [] } });
    expect(pulled.ok && pulled.value.ops.map(({ id, seq }) => [id, seq])).toEqual([[op.id, 2]]);
  });
});

describe('installing the poke migrations', () => {
  it('works for a project owner who is not a superuser', async () => {
    expect(await installPokesAfter('')).toBeNull();
  }, 60_000);

  it.each([
    ['write a message', 'revoke insert on realtime.messages from project_owner'],
    ['get past row level security', 'alter table realtime.messages force row level security'],
    ['call its send', 'revoke execute on function realtime.send from public'],
  ])(
    'stops, rather than lose every poke in silence, when the owner may not %s',
    async (_what, change) => {
      expect(await installPokesAfter(change)).toMatch(
        /phones would never hear of new changes: project_owner may not write/,
      );
    },
    60_000,
  );
  it('stops, rather than keep what people wrote, when the owner may not delete a message', async () => {
    const error = await installPokesAfter('revoke delete on realtime.messages from project_owner');

    expect(error).toMatch(/project_owner may not delete/);
  }, 60_000);
});
