import { create } from 'zustand';
import {
  loadExchangeRates,
  saveExchangeRates,
} from '@features/split-workspace/logic/exchangeRateStorage';
import {
  fetchExchangeRates,
  type ExchangeRatesResult,
} from '@features/split-workspace/api/exchangeRateApi';

type CurrencyStore = {
  exchangeRates: Record<string, number>;
  /** A failed request keeps the rates there are. */
  fetchAndSetExchangeRates: (replyLimitMs: number) => Promise<ExchangeRatesResult>;
};

export const useCurrencyStore = create<CurrencyStore>((set) => ({
  exchangeRates: loadExchangeRates() ?? {},

  fetchAndSetExchangeRates: async (replyLimitMs) => {
    const result = await fetchExchangeRates(replyLimitMs);
    if (result.kind === 'loaded') {
      saveExchangeRates(result.rates);
      set({ exchangeRates: result.rates });
    }
    return result;
  },
}));
