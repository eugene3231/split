import { afterEach, describe, expect, it, vi } from 'vitest';
import type { GroupId } from '@features/group-ledger/domain/types';
import { reconnectAfterMs } from '@features/group-ledger/backend/reconnectAfterMs';
import { connectSupabaseBackend } from '@features/group-ledger/backend/supabaseBackend';

vi.mock('@features/group-ledger/backend/reconnectAfterMs', async (importActual) => {
  const actual =
    await importActual<typeof import('@features/group-ledger/backend/reconnectAfterMs')>();
  return { reconnectAfterMs: vi.fn(actual.reconnectAfterMs) };
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('the wait before the realtime socket tries again', () => {
  it.each([
    { tries: 1, shortest: 750, longest: 1_250 },
    { tries: 2, shortest: 1_500, longest: 2_500 },
    { tries: 3, shortest: 3_750, longest: 6_250 },
    { tries: 4, shortest: 7_500, longest: 12_500 },
    { tries: 500, shortest: 7_500, longest: 12_500 },
  ])('is $shortest to $longest ms before try $tries', ({ tries, shortest, longest }) => {
    vi.spyOn(Math, 'random').mockReturnValueOnce(0).mockReturnValueOnce(1);

    expect([reconnectAfterMs(tries), reconnectAfterMs(tries)]).toEqual([shortest, longest]);
  });

  it('spreads a thousand phones evenly over the five seconds around ten', () => {
    const perSecond = [0, 0, 0, 0, 0];
    for (let phone = 0; phone < 1_000; phone += 1) {
      vi.spyOn(Math, 'random').mockReturnValue(phone / 1_000);
      perSecond[Math.floor((reconnectAfterMs(4) - 7_500) / 1_000)] += 1;
    }

    expect(perSecond).toEqual([200, 200, 200, 200, 200]);
  });

  it('is asked for by the library before every try, while the server is down', async () => {
    vi.useFakeTimers();
    vi.mocked(reconnectAfterMs).mockClear();
    vi.stubGlobal(
      'WebSocket',
      class {
        readyState = 3;
        onclose?: (event: { code: number }) => void;
        constructor() {
          setTimeout(() => this.onclose?.({ code: 1006 }));
        }
        close() {}
        send() {}
      },
    );
    vi.stubGlobal('fetch', async () => {
      throw new TypeError('Failed to fetch');
    });

    const stop = connectSupabaseBackend('https://project.example.test', 'anon').subscribe(
      'g-1' as GroupId,
      vi.fn(),
    );
    await vi.advanceTimersByTimeAsync(60_000);
    stop();

    expect(vi.mocked(reconnectAfterMs).mock.calls.slice(0, 5)).toEqual([[1], [2], [3], [4], [5]]);
  });
});
