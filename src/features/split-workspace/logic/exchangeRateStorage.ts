import { z } from 'zod';
import { LOCAL_STORAGE_EXCHANGE_RATES_KEY } from '@features/split-workspace/constants';
import { jsonStorage } from './jsonStorage';

const exchangeRatesSchema = z.object({ rates: z.record(z.string(), z.number().positive()) });

const exchangeRatesStorage = jsonStorage(
  'localStorage',
  LOCAL_STORAGE_EXCHANGE_RATES_KEY,
  exchangeRatesSchema,
);

export function saveExchangeRates(rates: Record<string, number>): void {
  exchangeRatesStorage.save({ rates });
}

export function loadExchangeRates(): Record<string, number> | null {
  return exchangeRatesStorage.load()?.rates ?? null;
}
