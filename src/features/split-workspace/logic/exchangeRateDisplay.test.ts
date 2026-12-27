import { describe, expect, it } from 'vitest';
import {
  flipRateDirection,
  parseRateInput,
  resolveReadableRateDirection,
} from './exchangeRateDisplay';

describe('parseRateInput', () => {
  it('parses forward rate input directly', () => {
    expect(parseRateInput('1.35', 'forward')).toBeCloseTo(1.35);
  });

  it('converts reverse rate input to forward rate', () => {
    expect(parseRateInput('0.5', 'reverse')).toBeCloseTo(2);
  });

  it('returns null for non-numeric input', () => {
    expect(parseRateInput('abc', 'forward')).toBeNull();
  });

  it('returns null for zero or negative input', () => {
    expect(parseRateInput('0', 'forward')).toBeNull();
    expect(parseRateInput('-1.5', 'forward')).toBeNull();
  });
});

describe('resolveReadableRateDirection', () => {
  it('shows a weak currency as SGD to it, so the number is not a tiny fraction', () => {
    expect(resolveReadableRateDirection(1 / 12650)).toBe('reverse');
  });

  it('shows a strong currency as it to SGD', () => {
    expect(resolveReadableRateDirection(1.3)).toBe('forward');
  });
});

describe('flipRateDirection', () => {
  it('swaps between the two directions', () => {
    expect(flipRateDirection('forward')).toBe('reverse');
    expect(flipRateDirection('reverse')).toBe('forward');
  });
});
