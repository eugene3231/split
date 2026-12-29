import { PGlite } from '@electric-sql/pglite';
import type { SupabaseClient } from '@supabase/supabase-js';
import { newUuid } from '@features/group-ledger/logic/ids';

const migrations = import.meta.glob<string>('/supabase/migrations/*.sql', {
  query: '?raw',
  import: 'default',
  eager: true,
});

const SUPABASE_BASELINE = `
  create role anon nologin;
  create role authenticated nologin;
  create schema auth;
  create table auth.users (id uuid primary key);
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
  $$;
  grant usage on schema auth, public to anon, authenticated;
  alter default privileges in schema public grant all on tables to anon, authenticated;
  alter default privileges in schema public grant execute on functions to anon, authenticated;
  create publication supabase_realtime;
`;

/** The part of Realtime's own schema that broadcast from the database uses, as v2.196.2 has it. */
const REALTIME_BASELINE = `
  create schema realtime;
  create table realtime.messages (
    id uuid not null default gen_random_uuid(),
    topic text not null,
    extension text not null,
    payload jsonb,
    event text,
    private boolean default false,
    inserted_at timestamp not null default timezone('utc', clock_timestamp()),
    primary key (id, inserted_at)
  ) partition by range (inserted_at);
  create table realtime.messages_today partition of realtime.messages default;
  alter table realtime.messages enable row level security;
  -- Realtime sends what it reads in the write-ahead log: every committed insert, even of a row that
  -- is gone again by then.
  create table realtime.told (like realtime.messages);
  create function realtime.tell() returns trigger language plpgsql security definer as $$
  begin
    insert into realtime.told select new.*;
    return null;
  end;
  $$;
  create trigger tell after insert on realtime.messages for each row execute function realtime.tell();
  grant usage on schema realtime to anon, authenticated;
  grant select, insert, update on realtime.messages to anon, authenticated;
  create function realtime.topic() returns text language sql stable as $$
    select nullif(current_setting('realtime.topic', true), '')::text
  $$;
  create function realtime.send(payload jsonb, event text, topic text, private boolean default true)
  returns void language plpgsql as $$
  begin
    execute format('set local realtime.topic to %L', topic);
    insert into realtime.messages (payload, event, topic, private, extension)
    values (payload, event, topic, private, 'broadcast');
  exception when others then
    raise warning 'WarnSendingBroadcastMessage: %', sqlerrm;
  end;
  $$;
`;

const POKES_MIGRATION = '/supabase/migrations/20261229000000_broadcast_pokes.sql';

/**
 * Runs the pokes migration and those after it as a role that is not a superuser, as on a hosted project, after
 * `change` has altered what that role may do. Gives the error that stopped it, or null.
 */
export async function installPokesAfter(change: string): Promise<string | null> {
  const db = new PGlite();
  try {
    await db.exec(SUPABASE_BASELINE);
    await db.exec(REALTIME_BASELINE);
    for (const path of Object.keys(migrations).sort()) {
      if (path < POKES_MIGRATION) await db.exec(migrations[path]);
    }
    await db.exec(`
      create role project_owner;
      grant usage on schema realtime, auth to project_owner;
      grant usage, create on schema public to project_owner;
      alter table realtime.messages owner to project_owner;
      alter table public.groups owner to project_owner;
      alter table public.ops owner to project_owner;
      alter publication supabase_realtime owner to project_owner;
      ${change};
      set role project_owner;
    `);
    for (const path of Object.keys(migrations).sort()) {
      if (path >= POKES_MIGRATION) await db.exec(migrations[path]);
    }
    return null;
  } catch (error) {
    return (error as Error).message;
  } finally {
    await db.close();
  }
}

type Role = 'anon' | 'authenticated';
type RpcShape = 'nothing' | 'value' | 'rows';

const RPC_SHAPES: Record<string, RpcShape> = {
  create_group: 'nothing',
  join_group: 'value',
  append_ops: 'value',
  my_groups: 'rows',
};

interface Reply {
  data: unknown;
  error: { message: string; code: string } | null;
}

function literal(value: unknown): string {
  if (typeof value === 'number') return String(value);
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  return `'${text.replaceAll("'", "''")}'`;
}

export interface Broadcast {
  topic: string;
  event: string;
  payload: unknown;
  private: boolean;
}

export interface PgliteProject {
  client(): Promise<{ userId: string; client: SupabaseClient }>;
  /** `before` runs first in the same transaction, as the same role. */
  sql(userId: string, role: Role, query: string, before?: string): Promise<Reply>;
  /** Runs a statement as the project's owner. */
  owner<T>(query: string): Promise<T[]>;
  /** What the database has told phones since this was last asked, in the order it was written. */
  takeBroadcasts(): Promise<Broadcast[]>;
  /** What Realtime allows on a private channel, worked out as it does when a phone joins one. */
  channelRights(
    userId: string,
    role: Role,
    topic: string,
    extension?: 'broadcast' | 'presence',
  ): Promise<{ hear: boolean; send: boolean }>;
  close(): Promise<void>;
}

export async function createPgliteProject(): Promise<PgliteProject> {
  const db = new PGlite();
  await db.exec(SUPABASE_BASELINE);
  await db.exec(REALTIME_BASELINE);
  for (const path of Object.keys(migrations).sort()) {
    await db.exec(migrations[path]);
  }

  async function sql(userId: string, role: Role, query: string, before = ''): Promise<Reply> {
    try {
      const data = await db.transaction(async (tx) => {
        await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [userId]);
        await tx.exec(`set local role ${role}; ${before}`);
        const result = await tx.query<{ data: unknown }>(query);
        return result.rows[0]?.data ?? null;
      });
      return { data, error: null };
    } catch (error) {
      const { message, code } = error as { message: string; code?: string };
      return { data: null, error: { message, code: code ?? '' } };
    }
  }

  function rpc(userId: string, name: string, args: Record<string, unknown>): Promise<Reply> {
    const call = `public.${name}(${Object.entries(args)
      .map(([key, value]) => `${key} => ${literal(value)}`)
      .join(', ')})`;
    const query = {
      nothing: `select null as data from (select ${call}) done`,
      value: `select to_jsonb(${call}) as data`,
      rows: `select coalesce(jsonb_agg(to_jsonb(r)), '[]'::jsonb) as data from ${call} r`,
    }[RPC_SHAPES[name]];
    return sql(userId, 'authenticated', query);
  }

  function select(userId: string, table: string, columns: string) {
    const where: string[] = [];
    let tail = '';
    const builder = {
      eq(column: string, value: unknown) {
        where.push(`${column} = ${literal(value)}`);
        return builder;
      },
      gt(column: string, value: unknown) {
        where.push(`${column} > ${literal(value)}`);
        return builder;
      },
      order(column: string) {
        tail += ` order by ${column}`;
        return builder;
      },
      limit(count: number) {
        tail += ` limit ${count}`;
        return builder;
      },
      then<T>(resolve: (reply: Reply) => T) {
        const rows = `select ${columns} from public.${table} where ${where.join(' and ') || 'true'}${tail}`;
        return sql(
          userId,
          'authenticated',
          `select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) as data from (${rows}) t`,
        ).then(resolve);
      },
    };
    return builder;
  }

  return {
    async client() {
      const userId = newUuid();
      await db.query('insert into auth.users (id) values ($1)', [userId]);
      const user = { id: userId, is_anonymous: true };
      const client = {
        auth: {
          getSession: async () => ({ data: { session: { user } }, error: null }),
          onAuthStateChange: () => undefined,
        },
        rpc: (name: string, args: Record<string, unknown>) => rpc(userId, name, args),
        from: (table: string) => ({
          select: (columns: string) => select(userId, table, columns),
        }),
      };
      return { userId, client: client as unknown as SupabaseClient };
    },
    sql,
    async owner<T>(query: string) {
      return (await db.query<T>(query)).rows;
    },
    async takeBroadcasts() {
      const sent = await db.query<Broadcast>(
        `select topic, event, payload, private from realtime.told order by payload -> 'seq', topic`,
      );
      await db.query('delete from realtime.told');
      return sent.rows;
    },
    async channelRights(userId, role, topic, extension = 'broadcast') {
      const asPhone = `select set_config('request.jwt.claim.sub', '${userId}', true),
        set_config('realtime.topic', ${literal(topic)}, true), set_config('role', '${role}', true)`;
      const row = `(topic, extension) values (${literal(topic)}, '${extension}')`;
      let hear = false;
      await db.transaction(async (tx) => {
        await tx.exec(`insert into realtime.messages ${row}; ${asPhone}`);
        const probe = await tx.query('select 1 from realtime.messages where extension = $1', [
          extension,
        ]);
        hear = probe.rows.length > 0;
        await tx.rollback();
      });
      const sent = await sql(
        userId,
        role,
        `insert into realtime.messages ${row}`,
        `set local realtime.topic to ${literal(topic)}`,
      );
      return { hear, send: sent.error === null };
    },
    close: () => db.close(),
  };
}
