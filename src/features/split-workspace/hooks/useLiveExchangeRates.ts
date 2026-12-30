import { useEffect } from 'react';
import { useCurrencyStore } from '@features/split-workspace/stores/currencyStore';

const FIRST_RETRY_MS = 5_000;
const LAST_RETRY_MS = 5 * 60_000;
const LONGEST_REPLY_LIMIT_MS = 60_000;

/**
 * Asks for live rates once. Only if that fails does it ask again: on a slowing timer, and at once
 * when the signal or the user comes back. A hidden tab never asks again.
 */
export function useLiveExchangeRates(): void {
  const fetchAndSetExchangeRates = useCurrencyStore((state) => state.fetchAndSetExchangeRates);

  useEffect(() => {
    const finished = new AbortController();
    let retryMs = FIRST_RETRY_MS;
    let retryTimer: number | undefined;
    let isAsking = false;
    let isHeld = false;

    const ask = async () => {
      window.clearTimeout(retryTimer);
      isAsking = true;
      // Grows from 10 seconds, so a network that is only slow gets its answer in the end.
      const result = await fetchAndSetExchangeRates(Math.min(retryMs * 2, LONGEST_REPLY_LIMIT_MS));
      isAsking = false;
      if (result.kind === 'loaded') return finished.abort();
      if (finished.signal.aborted) return;

      isHeld = result.holdMs > 0;
      // Phones that failed together do not ask again together.
      const waitMs = Math.max(result.holdMs, retryMs) * (1 + Math.random() / 4);
      retryMs = Math.min(retryMs * 2, LAST_RETRY_MS);
      retryTimer = window.setTimeout(() => {
        isHeld = false;
        askAgain();
      }, waitMs);
    };
    const askAgain = () => {
      if (isAsking || isHeld || document.visibilityState === 'hidden') return;
      void ask();
    };
    const askOnSignal = () => {
      retryMs = FIRST_RETRY_MS;
      askAgain();
    };

    window.addEventListener('online', askOnSignal, { signal: finished.signal });
    document.addEventListener('visibilitychange', askAgain, { signal: finished.signal });
    void ask();
    return () => {
      finished.abort();
      window.clearTimeout(retryTimer);
    };
  }, [fetchAndSetExchangeRates]);
}
