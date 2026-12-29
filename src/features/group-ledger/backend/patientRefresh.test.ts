import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GroupId, InviteCode, UserId } from '@features/group-ledger/domain/types';
import type { LedgerBackend } from '@features/group-ledger/backend/port';
import { createPatientRefresh } from '@features/group-ledger/backend/patientRefresh';
import { connectSupabaseBackend } from '@features/group-ledger/backend/supabaseBackend';
import { openDeviceLog } from '@features/group-ledger/sync/deviceLog';
import { createGroupSync, type GroupSync } from '@features/group-ledger/sync/groupSync';

const URL_OF_PROJECT = 'https://project.example.test';
/** Where every phone already keeps its session. A new name here signs all of them out. */
const SESSION_KEY = 'sb-project-auth-token';
const REUSE_MS = 10_000;
const HOUR_S = 3600;
const group = { groupId: 'g-1' as GroupId, inviteCode: 'code' as InviteCode, createdHere: false };

type Reply = 'ok' | 'reply-lost' | 'never' | 'login-page' | number;

/**
 * Supabase Auth's rules for a refresh token: it works once. Sent again within 10 s, or as the
 * parent of the active token, it gives the active token back. Any other reuse ends the session.
 */
function authServer() {
  const parents = new Map<string, { parent: string | null; usedAt: number | null }>();
  const server = {
    online: true,
    ended: false,
    active: 'token-0',
    refreshes: [] as string[],
    signUps: 0,
    pushed: [] as string[],
    inFlight: 0,
    mostInFlight: 0,
    replyToRefresh: 'ok' as Reply,
    refreshMs: 0,
    /** How far this phone's clock is ahead of the server's. */
    phoneAheadMs: 0,
    /** What the database says to a call made with the access token of `token-0`. */
    refusesFirstToken: null as string | null,
    rotate(token: string): Response {
      const used = parents.get(token);
      if (!used || server.ended) return refused('refresh_token_not_found');
      if (used.usedAt === null) {
        used.usedAt = Date.now();
        const child = `token-${parents.size}`;
        parents.set(child, { parent: token, usedAt: null });
        server.active = child;
      } else if (
        parents.get(server.active)?.parent !== token &&
        Date.now() - used.usedAt >= REUSE_MS
      ) {
        server.ended = true;
        return refused('refresh_token_already_used');
      }
      return json(200, onServerClock(session(server.active, 'u-ana')));
    },
  };
  const onServerClock = (made: ReturnType<typeof session>) => ({
    ...made,
    expires_at: made.expires_at - server.phoneAheadMs / 1000,
  });
  parents.set('token-0', { parent: null, usedAt: null });

  async function answer(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
    if (!server.online) throw new TypeError('Failed to fetch');
    const url = String(input);
    const body = JSON.parse(typeof init?.body === 'string' ? init.body : '{}');
    if (url.includes('grant_type=refresh_token')) {
      server.refreshes.push(body.refresh_token);
      server.inFlight += 1;
      server.mostInFlight = Math.max(server.mostInFlight, server.inFlight);
      try {
        const reply = server.replyToRefresh;
        if (reply === 'never') return await neverAnswered(init);
        await new Promise((resolve) => setTimeout(resolve, server.refreshMs));
        if (reply === 'login-page') return new Response('<h1>Cafe Wifi</h1>', { status: 200 });
        if (typeof reply === 'number') return refused('unexpected_failure', reply);
        const rotated = server.rotate(body.refresh_token);
        if (reply === 'reply-lost') throw new TypeError('Failed to fetch');
        return rotated;
      } finally {
        server.inFlight -= 1;
      }
    }
    if (url.includes('/signup')) {
      server.signUps += 1;
      parents.set('token-new', { parent: null, usedAt: null });
      server.active = 'token-new';
      return json(200, onServerClock(session('token-new', 'u-new')));
    }
    const bearer = new Headers(init?.headers).get('Authorization');
    if (server.refusesFirstToken !== null && bearer === 'Bearer access-for-token-0') {
      return json(401, { code: 'PGRST303', message: server.refusesFirstToken });
    }
    if (url.includes('/append_ops')) {
      const ids = body.p_ops.map((op: { id: string }) => op.id);
      server.pushed.push(...ids);
      return json(200, { accepted: ids, rejected: [] });
    }
    return json(200, []);
  }

  vi.stubGlobal('fetch', vi.fn(answer));
  return server;
}

const neverAnswered = (init?: RequestInit) =>
  new Promise<Response>((_, reject) => {
    init?.signal?.addEventListener('abort', () => reject(init.signal?.reason));
  });

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

const refused = (code: string, status = 400) => json(status, { error_code: code, msg: code });

function session(refreshToken: string, userId: string, expiresInS = HOUR_S) {
  return {
    access_token: `access-for-${refreshToken}`,
    refresh_token: refreshToken,
    token_type: 'bearer',
    expires_in: expiresInS,
    expires_at: Math.floor(Date.now() / 1000) + expiresInS,
    user: { id: userId, is_anonymous: true },
  };
}

const store = (stored: unknown) => localStorage.setItem(SESSION_KEY, JSON.stringify(stored));
const storedUser = (): string | undefined =>
  JSON.parse(localStorage.getItem(SESSION_KEY) ?? 'null')?.user.id;
const storedToken = (): string | undefined =>
  JSON.parse(localStorage.getItem(SESSION_KEY) ?? 'null')?.refresh_token;

/** Web Locks as the browser has them. jsdom has none. */
function webLocks() {
  const queues = new Map<string, Promise<unknown>>();
  function request(
    name: string,
    optionsOrWork: { signal?: AbortSignal } | (() => Promise<unknown>),
    maybeWork?: () => Promise<unknown>,
  ) {
    const work = typeof optionsOrWork === 'function' ? optionsOrWork : maybeWork;
    const signal = typeof optionsOrWork === 'function' ? undefined : optionsOrWork.signal;
    const turn = queues.get(name) ?? Promise.resolve();
    const gaveUp = new Promise<never>((_, reject) => {
      signal?.addEventListener('abort', () => reject(new DOMException('gave up', 'AbortError')));
    });
    const done = Promise.race([turn, gaveUp]).then(() => work?.());
    queues.set(
      name,
      turn.then(() => done).catch(() => undefined),
    );
    return done;
  }
  vi.stubGlobal('navigator', { onLine: true, locks: { request } });
  return { request };
}

const engines: GroupSync[] = [];

function openTab(): { backend: LedgerBackend; engine: GroupSync } {
  const backend = connectSupabaseBackend(URL_OF_PROJECT, 'anon');
  const log = openDeviceLog('main', group.groupId);
  log.setMemberAs('u-ana' as UserId);
  const engine = createGroupSync({ group, backend, log });
  engines.push(engine);
  return { backend, engine };
}

const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);

function signalReturns(server: ReturnType<typeof authServer>) {
  server.online = true;
  window.dispatchEvent(new Event('online'));
}

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-29T10:00:00Z') });
  localStorage.clear();
  store(session('token-0', 'u-ana', -HOUR_S));
  vi.stubGlobal(
    'WebSocket',
    class {
      readyState = 0;
      close() {}
      send() {}
    },
  );
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  for (const engine of engines.splice(0)) engine.dispose();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('a phone whose sign-in expired while it had no signal', () => {
  it.each([20_000, 60_000, 100_000])(
    'sends its change as soon as signal returns after %i ms',
    async (outageMs) => {
      const server = authServer();
      server.online = false;
      const { engine } = openTab();
      const opId = engine.submit({ kind: 'group.renamed', name: 'Japan 2026' });
      await pass(outageMs);
      const offline = engine.getSnapshot().sync.state;

      signalReturns(server);
      await pass(100);

      expect(offline).toBe('offline');
      expect(server.pushed).toEqual([opId]);
      expect(server.refreshes).toEqual(['token-0']);
      expect(server.signUps).toBe(0);
      expect(storedUser()).toBe('u-ana');
    },
  );

  it('sends its change within ten seconds when the browser never says it is online again', async () => {
    const server = authServer();
    server.online = false;
    const { engine } = openTab();
    const opId = engine.submit({ kind: 'group.renamed', name: 'Japan 2026' });
    await pass(100_000);

    server.online = true;
    await pass(10_100);

    expect(server.pushed).toEqual([opId]);
  });

  it('tries again soon when the first try after coming online fails too', async () => {
    const server = authServer();
    server.online = false;
    const { engine } = openTab();
    const opId = engine.submit({ kind: 'group.renamed', name: 'Japan 2026' });
    await pass(60_000);
    window.dispatchEvent(new Event('online'));
    await pass(50);

    server.online = true;
    await pass(500);

    expect(server.pushed).toEqual([opId]);
  });

  it('says it is offline at the first failed try', async () => {
    authServer().online = false;

    const session = await connectSupabaseBackend(URL_OF_PROJECT, 'anon').session();

    expect(session).toEqual({ ok: false, failure: { kind: 'offline' } });
  });

  it('waits for a refresh that is only slow, and sends it once', async () => {
    const server = authServer();
    server.refreshMs = 20_000;

    const session = connectSupabaseBackend(URL_OF_PROJECT, 'anon').session();
    await pass(20_100);

    expect(await session).toMatchObject({ ok: true, value: { userId: 'u-ana' } });
    expect(server.refreshes).toEqual(['token-0']);
  });

  it('signs out when asked, and not later when signal returns', async () => {
    const server = authServer();
    server.online = false;
    const { backend } = openTab();
    await pass(60_000);

    const signedOut = backend.signOut();
    await pass(30_000);

    expect(await signedOut).toEqual({ ok: false, failure: { kind: 'offline' } });
    expect(localStorage.getItem(SESSION_KEY)).toBeNull();
  });

  it('leaves nothing running once the refresh is answered and the group is closed', async () => {
    const server = authServer();
    server.online = false;
    const { engine } = openTab();
    await pass(60_000);
    signalReturns(server);
    await pass(100);
    engine.dispose();
    const sent = vi.mocked(fetch).mock.calls.length;

    window.dispatchEvent(new Event('online'));
    await pass(30_000);

    expect(vi.mocked(fetch).mock.calls).toHaveLength(sent);
  });
});

describe('who the phone is after a refresh goes wrong', () => {
  it('still refreshes when the browser keeps no session in storage', async () => {
    const server = authServer();
    localStorage.clear();

    const reply = createPatientRefresh(SESSION_KEY).fetch(
      `${URL_OF_PROJECT}/auth/v1/token?grant_type=refresh_token`,
      { method: 'POST', body: JSON.stringify({ refresh_token: 'token-0' }) },
    );
    await pass(100);

    expect((await reply).status).toBe(200);
    expect(server.refreshes).toEqual(['token-0']);
  });

  it('stays the same user when the reply to a refresh is lost and it asks again later', async () => {
    const server = authServer();
    server.replyToRefresh = 'reply-lost';
    openTab();
    await pass(100);
    server.online = false;
    await pass(60_000);

    server.replyToRefresh = 'ok';
    signalReturns(server);
    await pass(100);

    expect(new Set(server.refreshes)).toEqual(new Set(['token-0']));
    expect(server.ended).toBe(false);
    expect(server.signUps).toBe(0);
    expect([storedUser(), storedToken()]).toEqual(['u-ana', 'token-1']);
  });

  it('stays the same user while the server is too busy to refresh, and asks it gently', async () => {
    const server = authServer();
    server.replyToRefresh = 429;
    const { engine } = openTab();
    const opId = engine.submit({ kind: 'group.renamed', name: 'Japan 2026' });
    await pass(60_000);
    const tries = server.refreshes.length;
    const meanwhile = storedUser();

    server.replyToRefresh = 'ok';
    await pass(10_100);

    expect(meanwhile).toBe('u-ana');
    expect(tries).toBeLessThanOrEqual(7);
    expect(server.pushed).toEqual([opId]);
    expect(server.signUps).toBe(0);
    expect(storedUser()).toBe('u-ana');
  });

  it('stays the same user when a wifi login page answers instead of the server', async () => {
    const server = authServer();
    server.replyToRefresh = 'login-page';
    const { engine } = openTab();
    const opId = engine.submit({ kind: 'group.renamed', name: 'Japan 2026' });
    await pass(30_000);

    server.replyToRefresh = 'ok';
    await pass(120_000);

    expect(server.pushed).toEqual([opId]);
    expect(server.signUps).toBe(0);
    expect(storedUser()).toBe('u-ana');
  });

  it('signs out when asked while the server is too busy to refresh', async () => {
    const server = authServer();
    server.replyToRefresh = 429;
    const { backend } = openTab();
    await pass(15_000);

    const signedOut = backend.signOut();
    await pass(30_000);

    expect(await signedOut).toEqual({ ok: false, failure: { kind: 'offline' } });
    expect(storedUser()).not.toBe('u-ana');
  });

  it('stays the same user when a refresh is never answered, and asks again', async () => {
    const server = authServer();
    server.replyToRefresh = 'never';
    const { engine } = openTab();
    const opId = engine.submit({ kind: 'group.renamed', name: 'Japan 2026' });
    await pass(31_000);
    const state = engine.getSnapshot().sync.state;

    server.replyToRefresh = 'ok';
    await pass(31_000);

    expect(state).toBe('offline');
    expect(server.pushed).toEqual([opId]);
    expect(server.signUps).toBe(0);
    expect([storedUser(), storedToken()]).toEqual(['u-ana', 'token-1']);
  });

  it('hands a refused refresh to auth-js at once, which ends the session', async () => {
    const server = authServer();
    server.ended = true;

    const session = connectSupabaseBackend(URL_OF_PROJECT, 'anon').session();
    await pass(100);

    expect(server.refreshes).toEqual(['token-0']);
    expect(await session).toMatchObject({ ok: true, value: { userId: 'u-new' } });
    expect(server.signUps).toBe(1);
  });

  it('keeps its session through a server error, which auth-js handles itself', async () => {
    const server = authServer();
    server.replyToRefresh = 503;
    openTab();
    await pass(30_000);
    const tries = server.refreshes.length;
    server.replyToRefresh = 'ok';
    await pass(120_000);

    expect(tries).toBe(8);
    expect(server.signUps).toBe(0);
    expect(storedUser()).toBe('u-ana');
  });

  it('never sends a token another tab replaced while this one slept', async () => {
    const server = authServer();
    server.online = false;
    const { backend } = openTab();
    await pass(1_000);
    server.rotate('token-0');
    await pass(HOUR_S * 1000);
    server.rotate('token-1');
    store(session('token-2', 'u-ana'));

    signalReturns(server);
    await pass(100);

    expect(server.refreshes).toEqual([]);
    expect(server.ended).toBe(false);
    expect(await backend.session()).toMatchObject({ ok: true, value: { userId: 'u-ana' } });
  });
});

describe('a phone whose clock is wrong', () => {
  it.each([
    { clock: '2 h fast', aheadMin: 120 },
    { clock: 'a day fast', aheadMin: 1_440 },
    { clock: '5 min slow', aheadMin: -5 },
    { clock: 'a day slow', aheadMin: -1_440 },
  ])('refreshes only when its hour is up, on a clock $clock', async ({ aheadMin }) => {
    const server = authServer();
    server.phoneAheadMs = aheadMin * 60_000;
    localStorage.clear();
    const backend = connectSupabaseBackend(URL_OF_PROJECT, 'anon');
    for (let call = 0; call < 5; call += 1) {
      const session = backend.session();
      await pass(1_000);
      await session;
    }
    const early = [...server.refreshes];
    await pass(HOUR_S * 1000);

    expect(early).toEqual([]);
    expect(server.refreshes).toEqual(['token-new']);
    expect(server.signUps).toBe(1);
  });
});

describe('a phone whose clock was set back after it signed in', () => {
  const goodFor = (minutes: number) => ({
    ...session('token-0', 'u-ana'),
    expires_at: Math.floor(Date.now() / 1000) + minutes * 60,
  });

  it('refreshes by itself when the sign-in seems to last longer than any does', async () => {
    const server = authServer();
    store(goodFor(180));
    openTab();
    await pass(HOUR_S * 500);

    expect(server.refreshes).toEqual(['token-0']);
    expect([storedUser(), storedToken()]).toEqual(['u-ana', 'token-1']);
  });

  it('refreshes once and sends its change when the server says the sign-in ran out', async () => {
    const server = authServer();
    server.refusesFirstToken = 'JWT expired';
    store(goodFor(35));
    const { engine } = openTab();
    const opId = engine.submit({ kind: 'group.renamed', name: 'Japan 2026' });
    await pass(10_000);

    expect(server.pushed).toEqual([opId]);
    expect(server.refreshes).toEqual(['token-0']);
    expect(server.signUps).toBe(0);
    expect(storedUser()).toBe('u-ana');
  });

  it('ends the session when the server refuses to refresh it too', async () => {
    const server = authServer();
    server.refusesFirstToken = 'JWT expired';
    server.ended = true;
    store(goodFor(35));
    openTab();
    await pass(10_000);

    expect(server.refreshes).toEqual(['token-0']);
    expect(storedUser()).toBe('u-new');
  });

  it('does not refresh when the server refuses a call for another reason', async () => {
    const server = authServer();
    server.refusesFirstToken = 'permission denied';
    store(goodFor(35));
    openTab();
    await pass(60_000);

    expect(server.refreshes).toEqual([]);
    expect([storedUser(), storedToken()]).toEqual(['u-ana', 'token-0']);
  });
});

it('leaves auth-js to its own memory when the browser lets nothing be stored', () => {
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new DOMException('full', 'QuotaExceededError');
  });

  expect(createPatientRefresh(SESSION_KEY).storage).toBeUndefined();
});

describe('two tabs of a phone without signal', () => {
  it('sends nothing for a session another tab signed out of, and does not bring it back', async () => {
    webLocks();
    const server = authServer();
    server.online = false;
    const home = openTab();
    const trip = openTab();
    await pass(60_000);
    void home.backend.signOut();
    await pass(30_000);
    const afterSignOut = localStorage.getItem(SESSION_KEY);

    signalReturns(server);
    await pass(60_000);

    expect(afterSignOut).toBeNull();
    expect(server.refreshes).toEqual([]);
    expect(server.signUps).toBe(1);
    expect(storedUser()).toBe('u-new');
    expect(await trip.backend.session()).toMatchObject({ ok: true, value: { userId: 'u-new' } });
  });

  it('keeps the user another tab made after signing out', async () => {
    const server = authServer();
    server.online = false;
    const { backend } = openTab();
    await pass(60_000);
    localStorage.removeItem(SESSION_KEY);
    await pass(500);
    store(session('token-new', 'u-new'));

    signalReturns(server);
    await pass(60_000);

    expect(server.refreshes).toEqual([]);
    expect(server.signUps).toBe(0);
    expect([storedUser(), storedToken()]).toEqual(['u-new', 'token-new']);
    expect(await backend.session()).toMatchObject({ ok: true, value: { userId: 'u-new' } });
  });

  it('sends and removes nothing when the other tab signs out while this one waits its turn', async () => {
    const locks = webLocks();
    void locks.request('split.refresh', () => new Promise(() => {}));
    const server = authServer();
    openTab();
    await pass(5_000);
    localStorage.removeItem(SESSION_KEY);
    const removed = vi.spyOn(Storage.prototype, 'removeItem');
    await pass(10_000);

    expect(server.refreshes).toEqual([]);
    expect(removed).not.toHaveBeenCalledWith(SESSION_KEY);
    expect(storedUser()).not.toBe('u-ana');
  });

  it('stops at a sign-out between two tries that the server answered with an error', async () => {
    const server = authServer();
    server.replyToRefresh = 503;
    openTab();
    await pass(1_000);
    const tries = server.refreshes.length;
    localStorage.removeItem(SESSION_KEY);
    server.replyToRefresh = 'ok';
    await pass(60_000);

    expect(tries).toBeGreaterThan(0);
    expect(server.refreshes).toHaveLength(tries);
    expect(storedUser()).not.toBe('u-ana');
  });

  it('sends one refresh at a time when signal returns to both', async () => {
    webLocks();
    const server = authServer();
    server.online = false;
    server.refreshMs = 300;
    const home = openTab();
    const trip = openTab();
    await pass(60_000);

    signalReturns(server);
    await pass(2_000);

    expect(server.mostInFlight).toBe(1);
    expect(server.ended).toBe(false);
    expect(await home.backend.session()).toEqual(await trip.backend.session());
    expect(storedUser()).toBe('u-ana');
  });

  it('goes on alone after ten seconds when the other tab froze in the middle of a refresh', async () => {
    const locks = webLocks();
    void locks.request('split.refresh', () => new Promise(() => {}));
    const server = authServer();
    const { engine } = openTab();
    const opId = engine.submit({ kind: 'group.renamed', name: 'Japan 2026' });

    await pass(9_000);
    const early = [...server.refreshes];
    await pass(1_500);

    expect(early).toEqual([]);
    expect(server.pushed).toContain(opId);
  });
});
