import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GroupId, InviteCode } from '@features/group-ledger/domain/types';
import { fetchUntilSilent } from '@features/group-ledger/backend/fetchUntilSilent';
import { connectSupabaseBackend } from '@features/group-ledger/backend/supabaseBackend';

const URL_OF_PROJECT = 'https://project.example.test';
const OFFLINE = { ok: false, failure: { kind: 'offline' } };

const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);

/** A server that sends one piece of its reply every `everyMs`, and stops after `pieces`. */
function serve({ firstAfterMs = 0, everyMs = 0, pieces = 1, ends = true }) {
  const asked = vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
    const { signal } = init ?? {};
    return new Promise<Response>((resolve, reject) => {
      signal?.addEventListener('abort', () => reject(signal.reason));
      setTimeout(() => {
        const body = new ReadableStream<Uint8Array>({
          async start(stream) {
            signal?.addEventListener('abort', () => stream.error(signal.reason));
            for (let piece = 0; piece < pieces; piece += 1) {
              await new Promise((sent) => setTimeout(sent, everyMs));
              stream.enqueue(new TextEncoder().encode('x'));
            }
            if (ends) stream.close();
          },
        });
        resolve(new Response(body, { status: 200 }));
      }, firstAfterMs);
    });
  });
  vi.stubGlobal('fetch', asked);
  return asked;
}

const HOUR_S = 3_600;

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-29T10:00:00Z') });
  localStorage.setItem(
    'sb-project-auth-token',
    JSON.stringify({
      access_token: 'access',
      refresh_token: 'refresh',
      token_type: 'bearer',
      expires_in: HOUR_S,
      expires_at: Date.now() / 1000 + HOUR_S,
      user: { id: 'u-ana', is_anonymous: true },
    }),
  );
});

afterEach(() => {
  localStorage.clear();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('a server that goes silent', () => {
  it.each([
    { call: 'joining', run: 'joinGroup' as const },
    { call: 'reading a group', run: 'pull' as const },
  ])('ends $call as no signal after 30 s, asked once', async ({ run }) => {
    const asked = serve({ firstAfterMs: 10 * HOUR_S * 1_000 });
    const backend = connectSupabaseBackend(URL_OF_PROJECT, 'anon');
    const result =
      run === 'pull' ? backend.pull('g-1' as GroupId, 0) : backend.joinGroup('code' as InviteCode);
    let ended = false;
    void result.then(() => (ended = true));

    await pass(29_000);
    const early = ended;
    await pass(1_500);

    expect(early).toBe(false);
    expect(await result).toEqual(OFFLINE);
    expect(asked).toHaveBeenCalledOnce();
  });

  it('ends a reply that stops half way', async () => {
    serve({ pieces: 3, everyMs: 20_000, ends: false });

    const reply = expect(fetchUntilSilent(URL_OF_PROJECT)).rejects.toThrow('Failed to fetch');
    await pass(60_000 + 30_000);

    await reply;
  });
});

describe('a server or a link that is only slow', () => {
  it('waits for a reply that keeps coming, however long it takes', async () => {
    serve({ pieces: 30, everyMs: 20_000 });

    const reply = fetchUntilSilent(URL_OF_PROJECT);
    await pass(30 * 20_000);

    expect(await (await reply).text()).toBe('x'.repeat(30));
  });

  it('gives a big upload the time it needs to leave the phone', async () => {
    serve({ firstAfterMs: 300_000 });

    const reply = fetchUntilSilent(URL_OF_PROJECT, {
      method: 'POST',
      body: 'x'.repeat(2_000_000),
    });
    await pass(300_100);

    expect((await reply).status).toBe(200);
  });
});
