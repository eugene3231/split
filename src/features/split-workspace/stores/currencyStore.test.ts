// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useCurrencyStore } from '@features/split-workspace/stores/currencyStore';
import * as exchangeRateApi from '@features/split-workspace/api/exchangeRateApi';
import * as exchangeRateStorage from '@features/split-workspace/logic/exchangeRateStorage';

describe('currencyStore', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('fetchAndSetExchangeRates updates store when API returns rates', async () => {
    const mockRates = { SGD: 1, USD: 1.35 };
    vi.spyOn(exchangeRateApi, 'fetchExchangeRates').mockResolvedValue({
      kind: 'loaded',
      rates: mockRates,
    });
    vi.spyOn(exchangeRateStorage, 'saveExchangeRates').mockImplementation(() => {});

    await useCurrencyStore.getState().fetchAndSetExchangeRates(10_000);

    expect(useCurrencyStore.getState().exchangeRates).toEqual(mockRates);
    expect(exchangeRateStorage.saveExchangeRates).toHaveBeenCalledWith(mockRates);
  });

  it('fetchAndSetExchangeRates does not update store when the request fails', async () => {
    vi.spyOn(exchangeRateApi, 'fetchExchangeRates').mockResolvedValue({
      kind: 'failed',
      holdMs: 0,
    });
    const originalRates = { ...useCurrencyStore.getState().exchangeRates };

    await useCurrencyStore.getState().fetchAndSetExchangeRates(10_000);

    expect(useCurrencyStore.getState().exchangeRates).toEqual(originalRates);
  });
});
