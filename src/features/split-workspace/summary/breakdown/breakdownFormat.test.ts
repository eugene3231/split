import { describe, expect, it } from 'vitest';
import {
  formatChargeAmount,
  formatConversionLines,
  formatItemAmount,
} from '@features/split-workspace/summary/breakdown/breakdownFormat';
import type { BreakdownConversion } from '@features/split-workspace/summary/breakdown/types';

describe('currency conversion copy', () => {
  const conversion: BreakdownConversion = {
    amountCents: 1352,
    rate: 1.35,
    fromCurrency: 'USD',
    toCurrency: 'SGD',
    showRate: true,
  };

  it('renders the allocated SGD cents supplied by the shared breakdown, then the rate', () => {
    expect(formatConversionLines(conversion)).toEqual(['≈ $13.52', '1 SGD = 0.74074 USD']);
  });

  it('leaves the rate out when the breakdown already shows it above', () => {
    expect(formatConversionLines({ ...conversion, showRate: false })).toEqual(['≈ $13.52']);
  });
});

describe('breakdown amounts', () => {
  it('writes an item in the currency it was billed in', () => {
    const row = { kind: 'item', id: 'tea', label: 'Tea', amountCents: 350 } as const;
    expect(formatItemAmount({ ...row, currency: 'MYR' })).toBe('RM3.50');
  });

  it('signs a charge by whether it adds to the total or comes off it', () => {
    const row = { kind: 'charge', label: 'x', amountCents: 120, currency: 'SGD' } as const;
    expect(formatChargeAmount({ ...row, charge: 'service', sign: 'plus' })).toBe('+$1.20');
    expect(formatChargeAmount({ ...row, charge: 'discount', sign: 'minus' })).toBe('−$1.20');
  });
});
