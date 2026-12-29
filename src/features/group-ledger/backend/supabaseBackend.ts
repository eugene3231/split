import {
  createClient,
  type RealtimeChannel,
  type SupabaseClient,
  type User,
} from '@supabase/supabase-js';
import { z } from 'zod';
import type { ConfirmedOp, GroupId, UserId } from '@features/group-ledger/domain/types';
import { changeText, PULL_PAGE_SIZE } from '@features/group-ledger/backend/limits';
import type {
  BackendFailure,
  LedgerBackend,
  OutgoingOp,
  Result,
  Session,
} from '@features/group-ledger/backend/port';
import { confirmedOpSchema, idSchemas } from '@features/group-ledger/logic/codec';

type EmailMode = 'link' | 'sign-in';

const SESSION_LOCK = 'split.session';

interface ServerError {
  message: string;
  name?: string;
  code?: string;
  status?: number;
}

function ok<T>(value: T): Result<T> {
  return { ok: true, value };
}

function fail(failure: BackendFailure): { ok: false; failure: BackendFailure } {
  return { ok: false, failure };
}

const UNREADABLE = fail({
  kind: 'failed',
  message: 'The server sent a reply that could not be read.',
});

/** supabase-js reports a dropped connection as an error value whose text is the fetch error. */
function isNetworkError(error: ServerError): boolean {
  return (
    error.name === 'AuthRetryableFetchError' ||
    error.status === 0 ||
    /failed to fetch|fetch failed|networkerror|load failed|network request failed/i.test(
      error.message,
    )
  );
}

function toFailure(error: ServerError): BackendFailure {
  if (isNetworkError(error)) return { kind: 'offline' };
  if (error.message.includes('not_a_member')) return { kind: 'not-a-member' };
  if (error.message.includes('invite_not_found')) return { kind: 'invite-not-found' };
  return { kind: 'failed', message: error.message };
}

function thrown(error: unknown): { ok: false; failure: BackendFailure } {
  return fail(toFailure({ message: error instanceof Error ? error.message : String(error) }));
}

function toSession(user: User): Session {
  return {
    userId: user.id as UserId,
    account:
      user.is_anonymous || !user.email
        ? { kind: 'anonymous' }
        : { kind: 'linked', email: user.email },
  };
}

const pushReplySchema = z.object({
  accepted: z.array(idSchemas.opId),
  rejected: z.array(z.string().nullable()).transform((ids) =>
    ids.flatMap((id) => {
      const parsed = idSchemas.opId.safeParse(id);
      return parsed.success ? [parsed.data] : [];
    }),
  ),
});

const myGroupsReplySchema = z.array(
  z
    .object({ group_id: idSchemas.groupId, invite_code: idSchemas.inviteCode })
    .transform((row) => ({ groupId: row.group_id, inviteCode: row.invite_code })),
);

const opRowSchema = z.preprocess(
  (row) => (isRecord(row) ? { ...row, userId: row.user_id } : row),
  confirmedOpSchema,
);

/**
 * What the server tells each member after a push: which group's log grew, and how far. A push of
 * one small change comes with the op. One that can't be read is left out, and the phone pulls.
 */
const pokeSchema = z.object({
  payload: z.object({
    group: idSchemas.groupId,
    seq: z.number(),
    op: opRowSchema.optional().catch(undefined),
  }),
});

/**
 * An op as `append_ops` and `create_group` take it. The change goes as text, so the server counts
 * the bytes this phone counted rather than those of its own jsonb rendering, which spaces things apart.
 */
function toWire({ id, at, change }: OutgoingOp) {
  return { id, at, change: changeText(change) };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/** Long enough that a server closing channels because it is over its limits is not asked again at once. */
const REOPEN_AFTER_MS = 10_000;

/**
 * One channel for the whole phone, on the signed-in user's own topic, open while any group
 * listens. The server picks who hears a poke as it writes the ops, so joining or leaving a group
 * needs no new channel. It follows the client's auth events for as long as the client lives,
 * because the user can change with the channel open: here, or in another tab.
 */
function listenForPokes(client: SupabaseClient): LedgerBackend['subscribe'] {
  const listeners = new Set<{
    groupId: GroupId;
    onPoke: (seq: number | null, op?: ConfirmedOp) => void;
  }>();
  let signedInAs: string | null = null;
  let open: { userId: string; channel: RealtimeChannel } | null = null;

  function join(userId: string) {
    const channel = client.channel(`user:${userId}`, { config: { private: true } });
    open = { userId, channel };
    channel
      .on('broadcast', { event: 'ops' }, (message) => {
        const poke = pokeSchema.safeParse(message);
        for (const { groupId, onPoke } of listeners) {
          if (!poke.success) onPoke(null);
          else if (poke.data.payload.group === groupId) {
            onPoke(poke.data.payload.seq, poke.data.payload.op);
          }
        }
      })
      .subscribe((status) => {
        // Every (re)join pokes every group, because pokes sent while the socket was down are gone.
        if (status === 'SUBSCRIBED') for (const { onPoke } of listeners) onPoke(null);
        // The client rejoins after a lost connection, but not after the server closes the channel.
        if (status === 'CLOSED' && open?.channel === channel) {
          open = null;
          setTimeout(follow, REOPEN_AFTER_MS);
        }
      });
  }

  /** Makes the open channel the one the signed-in user and the listeners need, or none. */
  function follow() {
    const wanted = listeners.size > 0 ? signedInAs : null;
    if ((open?.userId ?? null) === wanted) return;
    const left = open;
    open = null;
    if (left) void client.removeChannel(left.channel);
    if (wanted !== null) join(wanted);
  }

  client.auth.onAuthStateChange((_event, session) => {
    signedInAs = session?.user.id ?? null;
    follow();
  });

  return (groupId, onPoke) => {
    const listener = { groupId, onPoke };
    listeners.add(listener);
    follow();
    return () => {
      listeners.delete(listener);
      follow();
    };
  };
}

export function createSupabaseBackend(client: SupabaseClient): LedgerBackend {
  const emailModes = new Map<string, EmailMode>();
  let loadingSession: Promise<Result<Session>> | null = null;

  /**
   * Every tab of a phone shares one stored session. Without the lock, two tabs that both find
   * none each make an anonymous user, the later one replaces the earlier in storage, and
   * whatever the earlier one already did (joined a group, picked a member) is left with a user
   * this phone can never be again.
   */
  function oneTabAtATime<T>(work: () => Promise<T>): Promise<T> {
    if (typeof navigator !== 'undefined' && navigator.locks) {
      return navigator.locks.request(SESSION_LOCK, work);
    }
    return work();
  }

  function loadSession(): Promise<Result<Session>> {
    return oneTabAtATime(getOrSignInAnonymously);
  }

  async function getOrSignInAnonymously(): Promise<Result<Session>> {
    try {
      const stored = await client.auth.getSession();
      if (stored.error) return fail(toFailure(stored.error));
      if (stored.data.session) return ok(toSession(stored.data.session.user));

      const signedIn = await client.auth.signInAnonymously();
      if (signedIn.error) return fail(toFailure(signedIn.error));
      return signedIn.data.user ? ok(toSession(signedIn.data.user)) : UNREADABLE;
    } catch (error) {
      return thrown(error);
    }
  }

  function session(): Promise<Result<Session>> {
    loadingSession ??= loadSession().finally(() => {
      loadingSession = null;
    });
    return loadingSession;
  }

  async function rpc<T>(
    name: string,
    args: Record<string, unknown>,
    reply: z.ZodType<T>,
  ): Promise<Result<T>> {
    const signedIn = await session();
    if (!signedIn.ok) return signedIn;
    try {
      const { data, error } = await client.rpc(name, args);
      if (error) return fail(toFailure(error));
      const parsed = reply.safeParse(data);
      return parsed.success ? ok(parsed.data) : UNREADABLE;
    } catch (error) {
      return thrown(error);
    }
  }

  return {
    session,

    async startEmailSignIn(email) {
      const signedIn = await session();
      if (!signedIn.ok) return signedIn;
      try {
        // Auth has no "is this email taken" call that an anonymous user may make. Attaching the
        // email answers it: `email_exists` means it already has an account, so sign in to that.
        if (signedIn.value.account.kind === 'anonymous') {
          const linked = await client.auth.updateUser({ email });
          if (!linked.error) {
            emailModes.set(email, 'link');
            return ok({ mode: 'link' });
          }
          if (linked.error.code !== 'email_exists') return fail(toFailure(linked.error));
        }
        const sent = await client.auth.signInWithOtp({
          email,
          options: { shouldCreateUser: false },
        });
        if (sent.error) return fail(toFailure(sent.error));
        emailModes.set(email, 'sign-in');
        return ok({ mode: 'sign-in' });
      } catch (error) {
        return thrown(error);
      }
    },

    async verifyEmailCode(email, code) {
      const mode = emailModes.get(email);
      const types =
        mode === 'link'
          ? (['email_change'] as const)
          : mode === 'sign-in'
            ? (['email'] as const)
            : (['email_change', 'email'] as const);
      let failure: BackendFailure = { kind: 'failed', message: 'That code is not right.' };
      try {
        for (const type of types) {
          const verified = await client.auth.verifyOtp({ email, token: code, type });
          if (!verified.error && verified.data.user) {
            emailModes.delete(email);
            return ok(toSession(verified.data.user));
          }
          if (verified.error) failure = toFailure(verified.error);
          if (failure.kind === 'offline') break;
        }
        return fail(failure);
      } catch (error) {
        return thrown(error);
      }
    },

    async signOut() {
      try {
        const { error } = await client.auth.signOut({ scope: 'local' });
        return error ? fail(toFailure(error)) : ok(undefined);
      } catch (error) {
        return thrown(error);
      }
    },

    myGroups: () => rpc('my_groups', {}, myGroupsReplySchema),

    async publishGroup(group, firstOp) {
      const created = await rpc(
        'create_group',
        {
          p_group_id: group.groupId,
          p_invite_code: group.inviteCode,
          p_first_op: toWire(firstOp),
        },
        z.unknown(),
      );
      return created.ok ? ok(undefined) : created;
    },

    async joinGroup(inviteCode) {
      const groupId = await rpc('join_group', { p_invite_code: inviteCode }, idSchemas.groupId);
      return groupId.ok ? ok({ groupId: groupId.value, inviteCode }) : groupId;
    },

    push: (groupId, ops) =>
      rpc('append_ops', { p_group_id: groupId, p_ops: ops.map(toWire) }, pushReplySchema),

    async pull(groupId, afterSeq) {
      const signedIn = await session();
      if (!signedIn.ok) return signedIn;
      try {
        // Row level security returns no rows, and no error, to someone outside the group.
        const { data, error } = await client
          .from('ops')
          .select('id, seq, at, change, user_id')
          .eq('group_id', groupId)
          .gt('seq', afterSeq)
          .order('seq', { ascending: true })
          .limit(PULL_PAGE_SIZE + 1);
        if (error) return fail(toFailure(error));
        const rows = z.array(opRowSchema).safeParse(data);
        if (!rows.success) return UNREADABLE;
        return ok({
          ops: rows.data.slice(0, PULL_PAGE_SIZE),
          more: rows.data.length > PULL_PAGE_SIZE,
        });
      } catch (error) {
        return thrown(error);
      }
    },

    subscribe: listenForPokes(client),
  };
}

export function connectSupabaseBackend(url: string, anonKey: string): LedgerBackend {
  return createSupabaseBackend(
    createClient(url, anonKey, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
    }),
  );
}
