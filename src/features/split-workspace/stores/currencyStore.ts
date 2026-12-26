import { create } from 'zustand';
import {
  loadExchangeRates,
  saveExchangeRates,
} from '@features/split-workspace/logic/exchangeRateStorage';
import { fetchExchangeRates } from '@features/split-workspace/api/exchangeRateApi';

type CurrencyStore = {
  exchangeRates: Record<string, number>;
  fetchAndSetExchangeRates: () => Promise<void>;
};

export const useCurrencyStore = create<CurrencyStore>((set) => ({
  exchangeRates: loadExchangeRates() ?? {},

  fetchAndSetExchangeRates: async () => {
    const fetched = await fetchExchangeRates();
    if (fetched) {
      saveExchangeRates(fetched);
      set({ exchangeRates: fetched });
    }
  },
}));
