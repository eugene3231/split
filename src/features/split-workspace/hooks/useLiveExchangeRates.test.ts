import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useCurrencyStore } from '@features/split-workspace/stores/currencyStore';
import { useLiveExchangeRates } from './useLiveExchangeRates';

const MINUTE_MS = 60_000;

const request = vi.fn<typeof fetch>();
const answerWithRates = async () => Response.json({ result: 'success', rates: { JPY: 115 } });
let visibility: DocumentVisibilityState;

const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const signalReturns = () => act(async () => void window.dispatchEvent(new Event('online')));
const setVisibility = (state: DocumentVisibilityState) =>
  act(async () => {
    visibility = state;
    document.dispatchEvent(new Event('visibilitychange'));
  });

async function openApp() {
  const view = renderHook(() => useLiveExchangeRates());
  await pass(0);
  return view;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(Math, 'random').mockReturnValue(0);
  visibility = 'visible';
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility);
  request.mockReset().mockRejectedValue(new TypeError('Failed to fetch'));
  vi.stubGlobal('fetch', request);
  useCurrencyStore.setState({ exchangeRates: {} });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('useLiveExchangeRates', () => {
  it('sends one request and no more when it is answered', async () => {
    request.mockImplementation(answerWithRates);
    await openApp();

    await signalReturns();
    await setVisibility('hidden');
    await setVisibility('visible');
    await pass(60 * MINUTE_MS);

    expect(request).toHaveBeenCalledTimes(1);
    expect(useCurrencyStore.getState().exchangeRates.JPY).toBe(1 / 115);
  });

  it('asks again 5 seconds after a failure, and stops once the rates are in', async () => {
    await openApp();
    request.mockImplementation(answerWithRates);

    await pass(4_999);
    expect(request).toHaveBeenCalledTimes(1);
    await pass(1);
    expect(useCurrencyStore.getState().exchangeRates.JPY).toBe(1 / 115);

    await pass(60 * MINUTE_MS);
    await signalReturns();
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('slows down to one request every 5 minutes while the service stays down', async () => {
    await openApp();

    await pass(315_000);
    expect(request).toHaveBeenCalledTimes(7);
    await pass(60 * MINUTE_MS);
    expect(request).toHaveBeenCalledTimes(7 + 12);
  });

  it('waits longer for each answer, from 10 seconds up to a minute', async () => {
    const limit = vi.spyOn(AbortSignal, 'timeout');
    await openApp();

    await pass(75_000);

    expect(limit.mock.calls.flat()).toEqual([10_000, 20_000, 40_000, 60_000, 60_000]);
  });

  it('asks at once when the signal returns, and soon again if that fails', async () => {
    await openApp();
    await pass(10 * MINUTE_MS);
    request.mockClear();

    await signalReturns();
    expect(request).toHaveBeenCalledTimes(1);
    await pass(5_000);
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('does not ask twice at once when the signal returns during a request', async () => {
    request.mockReturnValue(new Promise(() => {}));
    await openApp();

    await signalReturns();

    expect(request).toHaveBeenCalledTimes(1);
  });

  it('sends nothing from a hidden tab, and asks when the user comes back', async () => {
    await openApp();
    await setVisibility('hidden');

    await pass(60 * MINUTE_MS);
    await signalReturns();
    expect(request).toHaveBeenCalledTimes(1);

    await setVisibility('visible');
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('sends nothing for 20 minutes after a 429, whatever the user does', async () => {
    request.mockImplementation(async () => new Response('', { status: 429 }));
    await openApp();

    await signalReturns();
    await setVisibility('hidden');
    await setVisibility('visible');
    await pass(20 * MINUTE_MS - 1);
    expect(request).toHaveBeenCalledTimes(1);

    await pass(1);
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('stops asking when the workspace closes', async () => {
    const { unmount } = await openApp();

    unmount();
    await pass(60 * MINUTE_MS);
    await signalReturns();

    expect(request).toHaveBeenCalledTimes(1);
  });
});
