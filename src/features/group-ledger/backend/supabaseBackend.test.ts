import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import { createSupabaseBackend } from '@features/group-ledger/backend/supabaseBackend';
import {
  createdOp,
  newGroup,
  pendingOp,
} from '@features/group-ledger/backend/testing/backendContract';

const anonymous = { id: 'u-anon', is_anonymous: true };
const linked = { id: 'u-ana', is_anonymous: false, email: 'ana@example.com' };
const noError = { error: null };

function fakeChannel(topic: string, options: unknown) {
  let onMessage: (message: { payload: unknown }) => void = () => {};
  let onStatus: (status: string) => void = () => {};
  const channel = {
    topic,
    options,
    open: true,
    on(_type: 'broadcast', _filter: { event: 'ops' }, callback: typeof onMessage) {
      onMessage = callback;
      return channel;
    },
    subscribe(callback: typeof onStatus) {
      onStatus = callback;
      return channel;
    },
    send: (payload: unknown) => onMessage({ payload }),
    status: (status: string) => onStatus(status),
  };
  return channel;
}

function fakeClient(user: typeof anonymous | typeof linked | null = anonymous) {
  const channels: ReturnType<typeof fakeChannel>[] = [];
  let onAuth: (event: string, session: { user: { id: string } } | null) => void = () => {};
  const auth = {
    onAuthStateChange: vi.fn((callback: typeof onAuth) => {
      onAuth = callback;
    }),
    getSession: vi.fn(async () => ({ data: { session: user && { user } }, ...noError })),
    signInAnonymously: vi.fn(async () => ({ data: { user: anonymous }, ...noError })),
    updateUser: vi.fn(async (): Promise<{ error: unknown }> => noError),
    signInWithOtp: vi.fn(async (): Promise<{ error: unknown }> => noError),
    verifyOtp: vi.fn<
      (args: { type: string }) => Promise<{ data: { user: unknown }; error: unknown }>
    >(async () => ({ data: { user: linked }, ...noError })),
    signOut: vi.fn(async (): Promise<{ error: unknown }> => noError),
  };
  const client = {
    auth,
    rpc: vi.fn(async (): Promise<{ data: unknown; error: unknown }> => ({
      data: null,
      ...noError,
    })),
    channel: vi.fn((topic: string, options: unknown) => {
      const channel = fakeChannel(topic, options);
      channels.push(channel);
      return channel;
    }),
    removeChannel: vi.fn(async (channel: ReturnType<typeof fakeChannel>) => {
      channel.open = false;
      channel.status('CLOSED');
    }),
  };
  return {
    auth,
    channels,
    openTopics: () => channels.filter(({ open }) => open).map(({ topic }) => topic),
    signIn: (userId: string | null) =>
      onAuth(userId ? 'SIGNED_IN' : 'SIGNED_OUT', userId ? { user: { id: userId } } : null),
    client,
    backend: createSupabaseBackend(client as unknown as SupabaseClient),
  };
}

const fetchFailed = { message: 'TypeError: Failed to fetch', code: '' };

describe('supabase backend sessions', () => {
  it('answers from the stored session without signing in again', async () => {
    const { auth, backend } = fakeClient(linked);

    const session = await backend.session();

    expect(session).toEqual({
      ok: true,
      value: { userId: 'u-ana', account: { kind: 'linked', email: 'ana@example.com' } },
    });
    expect(auth.signInAnonymously).not.toHaveBeenCalled();
  });

  it('signs a new phone in anonymously once, however many calls arrive together', async () => {
    const { auth, backend } = fakeClient(null);

    const [first, second] = await Promise.all([backend.session(), backend.myGroups()]);

    expect(first).toEqual({
      ok: true,
      value: { userId: 'u-anon', account: { kind: 'anonymous' } },
    });
    expect(second.ok).toBe(false);
    expect(auth.signInAnonymously).toHaveBeenCalledTimes(1);
  });

  it('makes one anonymous user for a new phone when two of its tabs start together', async () => {
    let held = Promise.resolve();
    const request = vi.fn((_name: string, work: () => Promise<unknown>) => {
      const turn = held.then(work);
      held = turn.then(
        () => undefined,
        () => undefined,
      );
      return turn;
    });
    vi.stubGlobal('navigator', { locks: { request } });
    const stored: { user: { id: string; is_anonymous: boolean } | null } = { user: null };
    let made = 0;
    function tab() {
      const { auth, backend } = fakeClient(null);
      auth.getSession.mockImplementation(async () => ({
        data: { session: stored.user && { user: stored.user } } as never,
        ...noError,
      }));
      auth.signInAnonymously.mockImplementation(async () => {
        await new Promise((resolve) => setTimeout(resolve, 1));
        made += 1;
        stored.user = { id: `u-anon-${made}`, is_anonymous: true };
        return { data: { user: stored.user as never }, ...noError };
      });
      return backend;
    }

    const [home, group] = await Promise.all([tab().session(), tab().session()]);
    vi.unstubAllGlobals();

    expect(made).toBe(1);
    expect(home).toEqual(group);
    expect(request).toHaveBeenCalledWith('split.session', expect.any(Function));
  });

  it('reads a dropped connection as offline, from Auth and from the database', async () => {
    const offlinePhone = fakeClient(null);
    offlinePhone.auth.signInAnonymously.mockResolvedValue({
      data: { user: null as never },
      error: { name: 'AuthRetryableFetchError', message: 'Load failed', status: 0 } as never,
    });
    const signedIn = fakeClient();
    signedIn.client.rpc.mockResolvedValue({ data: null, error: fetchFailed });

    expect(await offlinePhone.backend.session()).toEqual({
      ok: false,
      failure: { kind: 'offline' },
    });
    expect(await signedIn.backend.push(newGroup().groupId, [pendingOp()])).toEqual({
      ok: false,
      failure: { kind: 'offline' },
    });
  });

  it('reads a thrown error as a failure rather than letting it escape', async () => {
    const { auth, backend } = fakeClient();
    auth.getSession.mockRejectedValue(new Error('storage is broken'));

    expect(await backend.session()).toEqual({
      ok: false,
      failure: { kind: 'failed', message: 'storage is broken' },
    });
  });

  it('signs out of this phone only', async () => {
    const { auth, backend } = fakeClient(linked);

    const signedOut = await backend.signOut();

    expect(signedOut).toEqual({ ok: true, value: undefined });
    expect(auth.signOut).toHaveBeenCalledWith({ scope: 'local' });
  });
});

describe('supabase backend email sign-in', () => {
  it('attaches a new email to the anonymous user and verifies it as an email change', async () => {
    const { auth, backend } = fakeClient();

    const started = await backend.startEmailSignIn('ana@example.com');
    const verified = await backend.verifyEmailCode('ana@example.com', '123456');

    expect(started).toEqual({ ok: true, value: { mode: 'link' } });
    expect(auth.updateUser).toHaveBeenCalledWith({ email: 'ana@example.com' });
    expect(auth.signInWithOtp).not.toHaveBeenCalled();
    expect(auth.verifyOtp.mock.calls).toEqual([
      [{ email: 'ana@example.com', token: '123456', type: 'email_change' }],
    ]);
    expect(verified).toMatchObject({ ok: true, value: { userId: 'u-ana' } });
  });

  it('sends a sign-in code when the email already has an account', async () => {
    const { auth, backend } = fakeClient();
    auth.updateUser.mockResolvedValue({
      error: {
        code: 'email_exists',
        message: 'A user with this email has already been registered',
      },
    });

    const started = await backend.startEmailSignIn('ana@example.com');
    await backend.verifyEmailCode('ana@example.com', '123456');

    expect(started).toEqual({ ok: true, value: { mode: 'sign-in' } });
    expect(auth.signInWithOtp).toHaveBeenCalledWith({
      email: 'ana@example.com',
      options: { shouldCreateUser: false },
    });
    expect(auth.verifyOtp.mock.calls).toEqual([
      [{ email: 'ana@example.com', token: '123456', type: 'email' }],
    ]);
  });

  it('never changes the email of a phone that already has an account', async () => {
    const { auth, backend } = fakeClient(linked);

    const started = await backend.startEmailSignIn('other@example.com');

    expect(started).toEqual({ ok: true, value: { mode: 'sign-in' } });
    expect(auth.updateUser).not.toHaveBeenCalled();
  });

  it('stops when attaching the email fails for another reason', async () => {
    const { auth, backend } = fakeClient();
    auth.updateUser.mockResolvedValue({
      error: { code: 'over_email_send_rate_limit', message: 'Slow down' },
    });

    const started = await backend.startEmailSignIn('ana@example.com');

    expect(started).toEqual({ ok: false, failure: { kind: 'failed', message: 'Slow down' } });
    expect(auth.signInWithOtp).not.toHaveBeenCalled();
  });

  it('tries both kinds of code after a reload forgot which one was sent', async () => {
    const { auth, backend } = fakeClient();
    auth.verifyOtp.mockResolvedValueOnce({
      data: { user: null },
      error: { code: 'otp_expired', message: 'Token has expired or is invalid' },
    });

    const verified = await backend.verifyEmailCode('ana@example.com', '123456');

    expect(auth.verifyOtp.mock.calls.map(([args]) => args.type)).toEqual(['email_change', 'email']);
    expect(verified.ok).toBe(true);
  });

  it('reports a refused code, and does not try again when the phone is offline', async () => {
    const refused = fakeClient();
    refused.auth.verifyOtp.mockResolvedValue({
      data: { user: null },
      error: { code: 'otp_expired', message: 'Token has expired or is invalid' },
    });
    const offline = fakeClient();
    offline.auth.verifyOtp.mockResolvedValue({ data: { user: null }, error: fetchFailed });

    expect(await refused.backend.verifyEmailCode('ana@example.com', '000000')).toEqual({
      ok: false,
      failure: { kind: 'failed', message: 'Token has expired or is invalid' },
    });
    expect(await offline.backend.verifyEmailCode('ana@example.com', '000000')).toEqual({
      ok: false,
      failure: { kind: 'offline' },
    });
    expect(offline.auth.verifyOtp).toHaveBeenCalledTimes(1);
  });
});

describe('supabase backend replies', () => {
  it('reads the names the SQL functions raise', async () => {
    const { client, backend } = fakeClient();
    client.rpc.mockResolvedValueOnce({
      data: null,
      error: { message: 'not_a_member', code: 'P0001' },
    });
    client.rpc.mockResolvedValueOnce({
      data: null,
      error: { message: 'invite_not_found', code: 'P0001' },
    });
    client.rpc.mockResolvedValueOnce({
      data: null,
      error: { message: 'group_exists', code: 'P0001' },
    });
    const group = newGroup();

    expect(await backend.push(group.groupId, [])).toEqual({
      ok: false,
      failure: { kind: 'not-a-member' },
    });
    expect(await backend.joinGroup(group.inviteCode)).toEqual({
      ok: false,
      failure: { kind: 'invite-not-found' },
    });
    expect(await backend.publishGroup(group, createdOp())).toEqual({
      ok: false,
      failure: { kind: 'failed', message: 'group_exists' },
    });
  });

  it('fails rather than trusting a reply of the wrong shape', async () => {
    const { client, backend } = fakeClient();
    client.rpc.mockResolvedValue({ data: { accepted: 'all of them' }, ...noError });

    const pushed = await backend.push(newGroup().groupId, [pendingOp()]);

    expect(pushed).toMatchObject({ ok: false, failure: { kind: 'failed' } });
  });

  it('leaves out a rejected op that had no id', async () => {
    const { client, backend } = fakeClient();
    client.rpc.mockResolvedValue({ data: { accepted: [], rejected: [null, 'op-1'] }, ...noError });

    const pushed = await backend.push(newGroup().groupId, [pendingOp()]);

    expect(pushed).toEqual({ ok: true, value: { accepted: [], rejected: ['op-1'] } });
  });
});

describe('supabase backend pokes', () => {
  const trip = newGroup().groupId;
  const lunch = newGroup().groupId;

  /** A phone listening to two groups, and what its client was asked to do with channels. */
  function listeningPhone() {
    const phone = fakeClient();
    const heard: Array<[string, number | null]> = [];
    const leaveTrip = phone.backend.subscribe(trip, (seq) => heard.push(['trip', seq]));
    const leaveLunch = phone.backend.subscribe(lunch, (seq) => heard.push(['lunch', seq]));
    const takeHeard = () => heard.splice(0);
    return { ...phone, leaveTrip, leaveLunch, takeHeard };
  }

  it('hears every group on one private channel of the signed-in user, and pokes the group each message names', () => {
    const { channels, signIn, takeHeard } = listeningPhone();

    signIn('u-ana');
    channels[0].status('SUBSCRIBED');
    const onJoin = takeHeard();
    channels[0].send({ group: lunch, seq: 7 });
    channels[0].send({ group: newGroup().groupId, seq: 9 });
    const onPush = takeHeard();
    channels[0].send({ unreadable: true });

    expect(channels.map(({ topic, options }) => [topic, options])).toEqual([
      ['user:u-ana', { config: { private: true } }],
    ]);
    expect(onJoin).toEqual([
      ['trip', null],
      ['lunch', null],
    ]);
    expect(onPush).toEqual([['lunch', 7]]);
    expect(takeHeard()).toEqual([
      ['trip', null],
      ['lunch', null],
    ]);
  });

  it('hands on the op a poke carries as a pull would give it, and drops one it cannot read', () => {
    const { backend, channels, signIn } = fakeClient();
    const onPoke = vi.fn();
    backend.subscribe(trip, onPoke);
    signIn('u-ana');
    const row = { id: 'op-1', seq: 2, at: '2026-11-19T10:00:00+00:00', user_id: 'u-ben' };
    const change = { kind: 'group.renamed', name: 'Japan' };

    for (const op of [{ ...row, change }, undefined, 'op-1', { ...row, seq: '2', change }]) {
      channels[0].send({ group: trip, seq: 2, op });
    }

    const { user_id: userId, ...rest } = row;
    expect(onPoke.mock.calls).toEqual([
      [2, { ...rest, change, userId }],
      [2, undefined],
      [2, undefined],
      [2, undefined],
    ]);
  });

  it('pokes every group again on each rejoin, and not when a join fails', () => {
    const { channels, signIn, takeHeard } = listeningPhone();
    signIn('u-ana');

    channels[0].status('CHANNEL_ERROR');
    channels[0].status('TIMED_OUT');
    const whileFailing = takeHeard();
    channels[0].status('SUBSCRIBED');
    channels[0].status('SUBSCRIBED');

    expect(whileFailing).toEqual([]);
    expect(takeHeard()).toHaveLength(4);
  });

  it('follows the user: keeps the channel for the same one, changes it for another, closes it on sign-out', () => {
    const { openTopics, channels, signIn } = listeningPhone();
    const seen = [openTopics()];

    for (const user of ['u-anon', 'u-anon', 'u-ana', null, 'u-anon']) {
      signIn(user);
      seen.push(openTopics());
    }

    expect(seen).toEqual([
      [],
      ['user:u-anon'],
      ['user:u-anon'],
      ['user:u-ana'],
      [],
      ['user:u-anon'],
    ]);
    expect(channels).toHaveLength(3);
  });

  it('holds a channel only while a group listens', () => {
    const { backend, openTopics, channels, signIn, leaveTrip, leaveLunch } = listeningPhone();
    leaveTrip();
    leaveLunch();
    signIn('u-ana');
    const beforeAnyGroup = openTopics();

    const leave = backend.subscribe(trip, vi.fn());
    const leaveOther = backend.subscribe(lunch, vi.fn());
    leave();
    const withOneLeft = openTopics();
    leaveOther();
    const withNoneLeft = openTopics();
    backend.subscribe(trip, vi.fn());

    expect(beforeAnyGroup).toEqual([]);
    expect(withOneLeft).toEqual(['user:u-ana']);
    expect(withNoneLeft).toEqual([]);
    expect(openTopics()).toEqual(['user:u-ana']);
    expect(channels).toHaveLength(2);
  });

  it('opens the channel again ten seconds after the server closes it', () => {
    vi.useFakeTimers();
    try {
      const { channels, signIn } = listeningPhone();
      signIn('u-ana');
      channels[0].status('SUBSCRIBED');

      channels[0].status('CLOSED');
      vi.advanceTimersByTime(9_999);
      const tooSoon = channels.length;
      vi.advanceTimersByTime(1);

      expect(tooSoon).toBe(1);
      expect(channels.map(({ topic }) => topic)).toEqual(['user:u-ana', 'user:u-ana']);
    } finally {
      vi.useRealTimers();
    }
  });
});
