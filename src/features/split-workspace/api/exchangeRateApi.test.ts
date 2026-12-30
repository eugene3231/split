// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchExchangeRates } from './exchangeRateApi';

const FAILED = { kind: 'failed', holdMs: 0 };

async function fetchLoadedRates() {
  const result = await fetchExchangeRates(10_000);
  if (result.kind !== 'loaded') throw new Error('The rates did not load');
  return result.rates;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('fetchExchangeRates', () => {
  it('returns a rates map when the API responds successfully', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          result: 'success',
          // Rates from the API are expressed as "1 SGD = X foreign"
          // The function inverts them to "1 foreign = X SGD"
          rates: {
            SGD: 1,
            USD: 0.74, // 1 SGD = 0.74 USD → 1 USD = 1/0.74 ≈ 1.35 SGD
            THB: 26.3, // 1 SGD = 26.3 THB → 1 THB = 1/26.3 ≈ 0.038 SGD
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const rates = await fetchLoadedRates();

    expect(rates['SGD']).toBe(1);
    expect(rates['USD']).toBeCloseTo(1 / 0.74, 5);
    expect(rates['THB']).toBeCloseTo(1 / 26.3, 5);
  });

  it('fails when the API returns a non-ok status', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response('', { status: 500 }));

    expect(await fetchExchangeRates(10_000)).toEqual(FAILED);
  });

  it('fails when the API response is not a success result', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ result: 'error', 'error-type': 'invalid-key' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    expect(await fetchExchangeRates(10_000)).toEqual(FAILED);
  });

  it('fails when fetch throws (network error)', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new TypeError('Failed to fetch'));

    expect(await fetchExchangeRates(10_000)).toEqual(FAILED);
  });

  it('fails on malformed JSON', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response('{broken', { status: 200 }));

    expect(await fetchExchangeRates(10_000)).toEqual(FAILED);
  });

  it('always includes SGD: 1 regardless of what the API returns', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          result: 'success',
          rates: { USD: 0.74 }, // no SGD entry
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const rates = await fetchLoadedRates();
    expect(rates['SGD']).toBe(1);
  });

  it('skips rate entries that are zero or non-finite', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        // Written as text because JSON.stringify turns Infinity into null; 1e999 parses to Infinity.
        '{"result":"success","rates":{"SGD":1,"USD":0,"EUR":1e999,"GBP":0.58}}',
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const rates = await fetchLoadedRates();
    expect(rates['USD']).toBeUndefined();
    expect(rates['EUR']).toBeUndefined();
    expect(rates['GBP']).toBeCloseTo(1 / 0.58, 5);
  });

  it('gives up on a request that is never answered', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(
      (_url, init) =>
        new Promise((_resolve, reject) =>
          init?.signal?.addEventListener('abort', () => reject(init.signal?.reason)),
        ),
    );

    expect(await fetchExchangeRates(1)).toEqual(FAILED);
  });

  it.each<[string, number, string | null, number]>([
    ['20 minutes after a 429 that names no wait', 429, null, 20 * 60_000],
    ['20 minutes after a 429 that names a shorter wait', 429, '30', 20 * 60_000],
    ['an hour after a 429 that asks for one', 429, '3600', 60 * 60_000],
    ['20 minutes after a 429 that names a date', 429, 'Tue, 29 Dec 2026 00:30:21 GMT', 1_200_000],
    ['two minutes after a 503 that asks for them', 503, '120', 2 * 60_000],
    ['at most a day, however long the service asks for', 503, '99999999', 24 * 60 * 60_000],
  ])('holds for %s', async (_, status, retryAfter, holdMs) => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response('', { status, headers: retryAfter ? { 'Retry-After': retryAfter } : {} }),
    );

    expect(await fetchExchangeRates(10_000)).toEqual({ kind: 'failed', holdMs });
  });
});
