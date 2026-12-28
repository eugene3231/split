import { fetchUntilSilent } from '@features/group-ledger/backend/fetchUntilSilent';

const REFRESH_LOCK = 'split.refresh';
const FIRST_WAIT_MS = 200;
const LAST_WAIT_MS = 10_000;
/** How long to wait for another tab's refresh before asking anyway: that tab may be frozen. */
const OTHER_TAB_MS = 10_000;
const TOO_MANY_REQUESTS = 429;

export interface PatientRefresh {
  /** The `fetch` for the Supabase client. */
  fetch: typeof fetch;
  /** What `work` gives, or null once a refresh it is held up by has found no network. */
  unlessLost<T>(work: Promise<T>): Promise<T | null>;
  /** Runs `work` with auth-js hearing of a lost network at once, for a call that must end offline. */
  withoutPatience<T>(work: () => Promise<T>): Promise<T>;
}

function refreshTokenIn(json: unknown): string | null {
  if (typeof json !== 'string') return null;
  try {
    const parsed: unknown = JSON.parse(json);
    return typeof parsed === 'object' &&
      parsed !== null &&
      'refresh_token' in parsed &&
      typeof parsed.refresh_token === 'string'
      ? parsed.refresh_token
      : null;
  } catch {
    return null;
  }
}

function readStored(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/**
 * auth-js checks `expires_at`, the server's time, against this phone's clock. On a fast clock every
 * sign-in looks expired and is refreshed on every call; on a slow one it is used after the server
 * stopped taking it. Without `expires_at`, auth-js counts `expires_in` from now on this clock.
 */
async function fetchOnThisClock(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const reply = await fetchUntilSilent(input, init);
  if (!reply.ok || !String(input).includes('/auth/v1/')) return reply;
  const body: unknown = await reply
    .clone()
    .json()
    .catch(() => null);
  if (typeof body !== 'object' || body === null || !('expires_at' in body)) return reply;
  return new Response(JSON.stringify({ ...body, expires_at: undefined }), reply);
}

async function oneRefreshAtATime<T>(work: () => Promise<T>): Promise<T> {
  if (!navigator.locks) return work();
  const stuck = new AbortController();
  const timer = setTimeout(() => stuck.abort(), OTHER_TAB_MS);
  try {
    return await navigator.locks.request(REFRESH_LOCK, { signal: stuck.signal }, () => {
      clearTimeout(timer);
      return work();
    });
  } catch (error) {
    if (stuck.signal.aborted) return work();
    throw error;
  }
}

/**
 * Keeps a lost network from auth-js, which gives up on a token refresh after about 25 s and then
 * answers every caller with that failure for another 60 s, signal or not. A refresh that finds no
 * network is sent again when the phone comes online, or after a growing wait. So is one the server
 * was too busy for: auth-js ends the session on a 429, and an anonymous user can never sign in
 * again. Any other error goes to auth-js as it came.
 */
export function createPatientRefresh(storageKey: string): PatientRefresh {
  let lost = false;
  let hurried = 0;
  let endWait = () => {};
  /** The stored session a refresh began with. Null when the browser keeps none in storage. */
  let began: string | null = null;
  const onLost = new Set<() => void>();

  /**
   * A tab that slept can hold a token another tab replaced long ago, and Supabase ends the whole
   * session when it sees one. The stored session is the answer then. Once another tab has
   * signed out, nothing is sent and the answer is the session the refresh began with. auth-js sees
   * that storage changed and drops it. An error would make it remove a session or keep trying.
   */
  async function send(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
    const stored = readStored(storageKey);
    const current = refreshTokenIn(stored);
    const sending = refreshTokenIn(init?.body);
    if (sending === null) return fetchOnThisClock(input, init);
    if (current !== null && current !== sending) return new Response(stored);
    if (stored === null && refreshTokenIn(began) === sending) return new Response(began);
    return fetchOnThisClock(input, init);
  }

  function wait(ms: number): Promise<void> {
    return new Promise((resolve) => {
      const timer = setTimeout(resolve, ms);
      endWait = () => {
        clearTimeout(timer);
        resolve();
      };
    });
  }

  async function refresh(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
    began = readStored(storageKey) ?? began;
    let waitMs = FIRST_WAIT_MS;
    const onOnline = () => {
      waitMs = FIRST_WAIT_MS;
      endWait();
    };
    window.addEventListener('online', onOnline);
    try {
      for (;;) {
        try {
          const reply = await oneRefreshAtATime(() => send(input, init));
          if (reply.status !== TOO_MANY_REQUESTS) return reply;
          waitMs = LAST_WAIT_MS;
          throw new TypeError('Too many requests');
        } catch (error) {
          if (hurried > 0) throw error;
        }
        lost = true;
        for (const tell of onLost) tell();
        const thisWait = waitMs;
        waitMs = Math.min(waitMs * 2, LAST_WAIT_MS);
        await wait(thisWait);
      }
    } finally {
      lost = false;
      window.removeEventListener('online', onOnline);
    }
  }

  return {
    fetch: (input, init) =>
      String(input).includes('/token?grant_type=refresh_token')
        ? refresh(input, init)
        : fetchOnThisClock(input, init),

    unlessLost(work) {
      return new Promise((resolve, reject) => {
        const tell = () => resolve(null);
        onLost.add(tell);
        // A stored session that needs no refresh answers before this timer.
        if (lost) setTimeout(tell);
        work.then(resolve, reject).finally(() => onLost.delete(tell));
      });
    },

    async withoutPatience(work) {
      hurried += 1;
      endWait();
      try {
        return await work();
      } finally {
        hurried -= 1;
      }
    },
  };
}
