import { describe, expect, it } from 'vitest';
import {
  parseDiscountPercent,
  resolveDiscountedAmountCents,
} from '@features/split-workspace/logic/split/pricing';
import { makeItem } from '../../../../tests/integration/testHelpers';

describe('parseDiscountPercent', () => {
  it('returns 0 for empty/invalid values and clamps valid range', () => {
    expect(parseDiscountPercent('')).toBe(0);
    expect(parseDiscountPercent('abc')).toBe(0);
    expect(parseDiscountPercent('-5')).toBe(0);
    expect(parseDiscountPercent('12.5')).toBe(12.5);
    expect(parseDiscountPercent('120')).toBe(100);
  });
});

describe('resolveDiscountedAmountCents', () => {
  it('returns null when amount cannot be parsed', () => {
    expect(resolveDiscountedAmountCents(makeItem({ amountInput: '' }))).toBeNull();
  });

  it('computes discounted net cents with rounding', () => {
    expect(
      resolveDiscountedAmountCents(
        makeItem({
          amountInput: '10.01',
          discountPercentInput: '12.5',
        }),
      ),
    ).toBe(876);
  });

  it('counts a negative price as nothing', () => {
    expect(resolveDiscountedAmountCents(makeItem({ amountInput: '-5.00' }))).toBe(0);
  });
});
