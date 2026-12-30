import { PGlite } from '@electric-sql/pglite';
import type { SupabaseClient } from '@supabase/supabase-js';
import { newUuid } from '@features/group-ledger/logic/ids';

const migrations = import.meta.glob<string>('/supabase/migrations/*.sql', {
  query: '?raw',
  import: 'default',
  eager: true,
});

/** The parts of a query plan that say how many rows of a table were looked at. */
interface PlanNode {
  'Relation Name'?: string;
  'Actual Rows': number;
  'Actual Loops': number;
  'Rows Removed by Filter'?: number;
  Plans?: PlanNode[];
}

function rowsReadBy(node: PlanNode): number {
  const here = node['Relation Name']
    ? (node['Actual Rows'] + (node['Rows Removed by Filter'] ?? 0)) * node['Actual Loops']
    : 0;
  return (node.Plans ?? []).reduce((sum, child) => sum + rowsReadBy(child), here);
}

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

export interface PgliteProject {
  /** How many table rows the server looks at to answer a signed-in user, shown to them or not. */
  rowsRead(userId: string, query: string): Promise<number>;
  client(): Promise<{ userId: string; client: SupabaseClient }>;
  sql(userId: string, role: Role, query: string): Promise<Reply>;
  /** Runs a statement as the project's owner. */
  owner<T>(query: string): Promise<T[]>;
  close(): Promise<void>;
}

export async function createPgliteProject(): Promise<PgliteProject> {
  const db = new PGlite();
  await db.exec(SUPABASE_BASELINE);
  for (const path of Object.keys(migrations).sort()) {
    await db.exec(migrations[path]);
  }

  async function sql(userId: string, role: Role, query: string): Promise<Reply> {
    try {
      const data = await db.transaction(async (tx) => {
        await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [userId]);
        await tx.exec(`set local role ${role}`);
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

  async function rowsRead(userId: string, query: string): Promise<number> {
    return db.transaction(async (tx) => {
      await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [userId]);
      // A table this small is quicker to read whole, so an index is used only if it must be.
      await tx.exec('set local role authenticated; set local enable_seqscan = off');
      const explained = await tx.query<{ 'QUERY PLAN': { Plan: PlanNode }[] }>(
        `explain (analyze, format json) ${query}`,
      );
      return rowsReadBy(explained.rows[0]['QUERY PLAN'][0].Plan);
    });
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
    rowsRead,
    async client() {
      const userId = newUuid();
      await db.query('insert into auth.users (id) values ($1)', [userId]);
      const user = { id: userId, is_anonymous: true };
      const client = {
        auth: { getSession: async () => ({ data: { session: { user } }, error: null }) },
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
    close: () => db.close(),
  };
}
