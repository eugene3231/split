import { BASE_CURRENCY } from '@shared/constants';

/** From https://www.exchangerate-api.com/docs/free: a 429 blocks the IP address for 20 minutes. */
const RATE_LIMIT_MS = 20 * 60_000;
/** `setTimeout` fires at once when asked to wait more than 24 days. */
const LONGEST_HOLD_MS = 24 * 60 * 60_000;

export type ExchangeRatesResult =
  | {
      kind: 'loaded';
      /** What one unit of each currency is worth in the base currency. */
      rates: Record<string, number>;
    }
  | {
      kind: 'failed';
      /** How long the service wants no further request, or 0 when it did not say. */
      holdMs: number;
    };

const FAILED: ExchangeRatesResult = { kind: 'failed', holdMs: 0 };

export async function fetchExchangeRates(replyLimitMs: number): Promise<ExchangeRatesResult> {
  try {
    const response = await fetch(`https://open.er-api.com/v6/latest/${BASE_CURRENCY}`, {
      signal: AbortSignal.timeout(replyLimitMs),
    });
    if (!response.ok) return { kind: 'failed', holdMs: readHoldMs(response) };

    const data: unknown = await response.json();
    if (!isRecord(data) || data.result !== 'success' || !isRecord(data.rates)) return FAILED;

    // The API returns "1 base = X foreign", so invert to get "1 foreign = X base".
    const ratesMap: Record<string, number> = {};
    for (const [code, rate] of Object.entries(data.rates)) {
      const numRate = typeof rate === 'number' ? rate : Number(rate);
      if (Number.isFinite(numRate) && numRate > 0) {
        ratesMap[code] = 1 / numRate;
      }
    }
    ratesMap[BASE_CURRENCY] = 1;

    return { kind: 'loaded', rates: ratesMap };
  } catch {
    return FAILED;
  }
}

function readHoldMs(response: Response): number {
  const askedMs = Number(response.headers.get('Retry-After')) * 1000 || 0;
  const leastMs = response.status === 429 ? RATE_LIMIT_MS : 0;
  return Math.min(Math.max(askedMs, leastMs), LONGEST_HOLD_MS);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
