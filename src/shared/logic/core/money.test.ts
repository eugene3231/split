import { describe, expect, it } from 'vitest';
import { CURRENCY_CODES } from '@shared/constants';
import {
  formatCurrencyFromCents,
  formatExchangeRate,
  formatMoneyInput,
  formatPercentInput,
  parseCurrencyToCents,
  toNullableNumber,
} from '@shared/logic/core/money';

it('keeps every currency a saved draft may be in', () => {
  expect(CURRENCY_CODES).toHaveLength(16);
});

describe('formatCurrencyFromCents', () => {
  it('formats dollars with their symbol', () => {
    expect(formatCurrencyFromCents(1000, 'SGD')).toBe('$10.00');
  });

  it('formats a known non-USD currency with its symbol', () => {
    expect(formatCurrencyFromCents(100000, 'THB')).toBe('฿1,000.00');
  });

  it('formats zero correctly', () => {
    expect(formatCurrencyFromCents(0, 'USD')).toBe('US$0.00');
  });

  it('groups thousands', () => {
    expect(formatCurrencyFromCents(123450, 'SGD')).toBe('$1,234.50');
  });

  it('writes rupiah in whole units, rounding away fractions of a rupiah', () => {
    expect(formatCurrencyFromCents(13500000, 'IDR')).toBe('Rp135,000');
    expect(formatCurrencyFromCents(736749, 'IDR')).toBe('Rp7,367');
  });

  it('drops minor units for currencies that have none, such as yen', () => {
    expect(formatCurrencyFromCents(120000, 'JPY')).toBe('¥1,200');
  });
});

describe('formatMoneyInput', () => {
  it('groups rupiah without decimals', () => {
    expect(formatMoneyInput('71750.00', 'IDR')).toBe('71,750');
  });

  it('pads dollars to cents and groups thousands', () => {
    expect(formatMoneyInput('1234.5', 'SGD')).toBe('1,234.50');
  });

  it('keeps cents typed into a whole-unit currency', () => {
    expect(formatMoneyInput('71750.5', 'IDR')).toBe('71,750.5');
  });

  it('reads an amount that is already grouped', () => {
    expect(formatMoneyInput('1,206,500', 'IDR')).toBe('1,206,500');
  });

  it('leaves empty and non-numeric input alone', () => {
    expect(formatMoneyInput('', 'SGD')).toBe('');
    expect(formatMoneyInput('abc', 'SGD')).toBe('abc');
  });
});

describe('formatPercentInput', () => {
  it('drops trailing zeros', () => {
    expect(formatPercentInput('9.00')).toBe('9');
    expect(formatPercentInput('10.50')).toBe('10.5');
  });

  it('rounds to two decimals', () => {
    expect(formatPercentInput('8.125')).toBe('8.13');
  });

  it('leaves empty input alone', () => {
    expect(formatPercentInput('')).toBe('');
  });
});

describe('formatExchangeRate', () => {
  it('groups large rates and keeps five significant digits on small ones', () => {
    expect(formatExchangeRate(12650)).toBe('12,650');
    expect(formatExchangeRate(1 / 12650)).toBe('0.000079051');
    expect(formatExchangeRate(1.298701)).toBe('1.2987');
  });
});

describe('parseCurrencyToCents', () => {
  it.each([
    ['12,50', 1250],
    ['12,5', 1250],
    ['-0,75', -75],
    ['1.234,50', 123450],
  ])('reads %s with a decimal comma', (input, cents) => {
    expect(parseCurrencyToCents(input)).toBe(cents);
  });

  it.each([
    ['1,250', 125000],
    ['1,206,500', 120650000],
    ['1,234.50', 123450],
  ])('reads the commas in %s as grouping', (input, cents) => {
    expect(parseCurrencyToCents(input)).toBe(cents);
  });
});

describe('toNullableNumber', () => {
  it('returns number for comma-separated number string', () => {
    expect(toNullableNumber('1,234.56')).toBe(1234.56);
  });

  it('returns null for empty string', () => {
    expect(toNullableNumber('')).toBeNull();
  });

  it('returns null for non-numeric string', () => {
    expect(toNullableNumber('abc')).toBeNull();
  });

  it('returns number for actual number input', () => {
    expect(toNullableNumber(42)).toBe(42);
  });

  it('returns null for Infinity', () => {
    expect(toNullableNumber(Infinity)).toBeNull();
  });
});
