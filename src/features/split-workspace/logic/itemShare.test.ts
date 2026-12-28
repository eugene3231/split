import { describe, expect, it } from 'vitest';
import type { EditableItem } from '@shared/types';
import { makeAssignment } from './assignment';
import {
  allocateItemShares,
  formatShareFraction,
  parseShareInput,
  resolvePersonShare,
  setPersonShare,
  stepPersonShare,
} from './itemShare';

function buildItem(
  shares: Record<string, number>,
  unassignedShare = 0,
  amountInput = '12.00',
): EditableItem {
  return {
    id: 'i1',
    name: 'Garlic bread',
    amountInput,
    discountPercentInput: '',
    assignment: makeAssignment(shares, unassignedShare),
  };
}

function sharesOf(item: EditableItem, priceCents = 1200) {
  return allocateItemShares(priceCents, item.assignment);
}

describe('allocateItemShares', () => {
  it('charges claimants only their slice and leaves the unassigned share out', () => {
    expect(allocateItemShares(1200, makeAssignment({ a: 1 }, 1))).toEqual({ a: 600 });
    expect(allocateItemShares(1000, makeAssignment({ a: 1, b: 1 }, 1))).toEqual({
      a: 334,
      b: 333,
    });
  });

  it('gives a spare cent to a person before the unassigned share, whatever their id', () => {
    expect(allocateItemShares(1, makeAssignment({ zoe: 1 }, 1))).toEqual({ zoe: 1 });
    expect(allocateItemShares(1, makeAssignment({ alice: 1 }, 1))).toEqual({ alice: 1 });
  });
});

describe('resolvePersonShare', () => {
  it('shows an equal three-way split as 1/3 that can go either way', () => {
    const share = resolvePersonShare(buildItem({ a: 1, b: 1, c: 1 }), 'a', 1200);

    expect(share).toEqual({
      label: '1/3',
      amountCents: 400,
      canIncrease: true,
      canDecrease: true,
    });
  });

  it('lets + go from a half to the whole item', () => {
    const share = resolvePersonShare(buildItem({ a: 1, b: 1 }), 'a', 1200);

    expect(share).toMatchObject({ label: '1/2', canIncrease: true });
  });

  it('labels a solo item All with + disabled, 2/5 as a fraction and an odd typed split as a percent', () => {
    expect(resolvePersonShare(buildItem({ a: 1 }), 'a', 1200)).toMatchObject({
      label: 'All',
      canIncrease: false,
      canDecrease: true,
    });
    expect(resolvePersonShare(buildItem({ a: 1476, b: 2214 }), 'a', 3690)).toMatchObject({
      label: '2/5',
    });
    expect(resolvePersonShare(buildItem({ a: 37, b: 63 }), 'a', 1200)?.label).toBe('37%');
  });

  it('returns null for someone who is not on the item', () => {
    expect(resolvePersonShare(buildItem({ a: 1 }), 'b', 1200)).toBeNull();
  });
});

describe('stepPersonShare', () => {
  it('halves a solo item and leaves the other half unassigned', () => {
    const next = stepPersonShare(buildItem({ a: 1 }), 'a', 'decrease');

    expect(next.assignment).toEqual({ shares: { a: 1 }, unassignedShare: 1 });
    expect(sharesOf(next)).toEqual({ a: 600 });
  });

  it('takes a solo item back to whole and clears the unassigned share', () => {
    const half = buildItem({ a: 1 }, 1);

    const next = stepPersonShare(half, 'a', 'increase');

    expect(next.assignment).toEqual({ shares: { a: 1 }, unassignedShare: 0 });
  });

  it('gives Alice half of a three-way item and splits the rest between the others', () => {
    const next = stepPersonShare(buildItem({ a: 1, b: 1, c: 1 }), 'a', 'increase');

    expect(next.assignment.shares).toEqual({ a: 2, b: 1, c: 1 });
    expect(sharesOf(next)).toEqual({ a: 600, b: 300, c: 300 });
  });

  it('shrinks Alice to a quarter and keeps the unassigned share in proportion', () => {
    const item = buildItem({ a: 1, b: 1 }, 1);

    const next = stepPersonShare(item, 'a', 'decrease');

    expect(next.assignment).toEqual({ shares: { a: 2, b: 3 }, unassignedShare: 3 });
  });

  it('snaps a typed share to the next step in the direction tapped', () => {
    const item = buildItem({ a: 37, b: 63 });

    expect(resolvePersonShare(stepPersonShare(item, 'a', 'decrease'), 'a', 1200)?.label).toBe(
      '1/3',
    );
    expect(resolvePersonShare(stepPersonShare(item, 'a', 'increase'), 'a', 1200)?.label).toBe(
      '1/2',
    );
  });

  it('takes everyone else off the item when Alice steps up from a half to the whole', () => {
    const next = stepPersonShare(buildItem({ a: 1, b: 1 }), 'a', 'increase');

    expect(next.assignment).toEqual({ shares: { a: 1 }, unassignedShare: 0 });
    expect(sharesOf(next)).toEqual({ a: 1200 });
  });

  it('keeps stepping down past 1/10', () => {
    const tenth = buildItem({ a: 1 }, 9);

    expect(resolvePersonShare(stepPersonShare(tenth, 'a', 'decrease'), 'a', 1200)?.label).toBe(
      '1/11',
    );
  });

  it('stops before a slice worth less than a cent', () => {
    const fifth = buildItem({ a: 1 }, 4);

    expect(resolvePersonShare(fifth, 'a', 5)?.canDecrease).toBe(false);
    expect(resolvePersonShare(fifth, 'a', 6)?.canDecrease).toBe(true);
  });
});

describe('setPersonShare', () => {
  it('takes a typed amount out of the others in proportion', () => {
    const next = setPersonShare(buildItem({ a: 1, b: 1, c: 1 }), 'a', {
      kind: 'amount',
      cents: 600,
    });

    expect(sharesOf(next)).toEqual({ a: 600, b: 300, c: 300 });
  });

  it('turns a typed percent into the matching amount', () => {
    const next = setPersonShare(buildItem({ a: 1, b: 1 }), 'a', {
      kind: 'percent',
      value: 25,
    });

    expect(sharesOf(next)).toEqual({ a: 300, b: 900 });
  });

  it('leaves the rest of a solo item unassigned when Alice types less than the price', () => {
    const next = setPersonShare(buildItem({ a: 1 }), 'a', {
      kind: 'amount',
      cents: 500,
    });

    expect(next.assignment).toEqual({ shares: { a: 5 }, unassignedShare: 7 });
    expect(sharesOf(next)).toEqual({ a: 500 });
  });

  it('takes someone off the item when their share is typed down to zero', () => {
    const next = setPersonShare(buildItem({ a: 1, b: 1 }), 'a', {
      kind: 'amount',
      cents: 0,
    });

    expect(next.assignment).toEqual({ shares: { b: 1 }, unassignedShare: 0 });
  });

  it('caps a typed amount at the item price', () => {
    const next = setPersonShare(buildItem({ a: 1, b: 1 }), 'a', {
      kind: 'amount',
      cents: 5000,
    });

    expect(next.assignment).toEqual({ shares: { a: 1 }, unassignedShare: 0 });
    expect(sharesOf(next)).toEqual({ a: 1200 });
  });

  it.each([
    ['amount', { kind: 'amount', cents: 800 }, { a: 800, b: 200 }],
    ['percent', { kind: 'percent', value: 40 }, { a: 400, b: 600 }],
  ] as const)('takes a typed %s out of the discounted price', (_, input, expected) => {
    const item = { ...buildItem({ a: 1, b: 1 }, 0, '20.00'), discountPercentInput: '50' };

    expect(sharesOf(setPersonShare(item, 'a', input), 1000)).toEqual(expected);
  });

  it('accepts a typed fraction', () => {
    const next = setPersonShare(buildItem({ a: 1 }), 'a', {
      kind: 'fraction',
      divisor: 3,
    });

    expect(sharesOf(next)).toEqual({ a: 400 });
  });

  it('ignores an amount or percent on an item without a price', () => {
    const item = buildItem({ a: 1, b: 1 }, 0, '');

    expect(setPersonShare(item, 'a', { kind: 'amount', cents: 100 })).toBe(item);
  });
});

describe('parseShareInput', () => {
  it('reads amounts, percents and unit fractions', () => {
    expect(parseShareInput('8.50')).toEqual({ kind: 'amount', cents: 850 });
    expect(parseShareInput('$8.50')).toEqual({ kind: 'amount', cents: 850 });
    expect(parseShareInput(' 40 % ')).toEqual({ kind: 'percent', value: 40 });
    expect(parseShareInput('1/3')).toEqual({ kind: 'fraction', divisor: 3 });
    expect(parseShareInput('8,50')).toEqual({ kind: 'amount', cents: 850 });
    expect(parseShareInput('12,5%')).toEqual({ kind: 'percent', value: 12.5 });
  });

  it('rejects blank or unreadable input', () => {
    expect(parseShareInput('')).toBeNull();
    expect(parseShareInput('lots')).toBeNull();
    expect(parseShareInput('abc%')).toBeNull();
    expect(parseShareInput('%')).toBeNull();
  });

  it('reads spaced fractions, longer currency prefixes and zero', () => {
    expect(parseShareInput('1 / 12')).toEqual({ kind: 'fraction', divisor: 12 });
    expect(parseShareInput('S$8.50')).toEqual({ kind: 'amount', cents: 850 });
    expect(parseShareInput('0')).toEqual({ kind: 'amount', cents: 0 });
    expect(parseShareInput('0%')).toEqual({ kind: 'percent', value: 0 });
  });

  it('rejects negatives and anything around a fraction', () => {
    expect(parseShareInput('-2')).toBeNull();
    expect(parseShareInput('-5%')).toBeNull();
    expect(parseShareInput('21/3')).toBeNull();
    expect(parseShareInput('1/3 each')).toBeNull();
  });
});

describe('formatShareFraction', () => {
  it('reduces small fractions and falls back to a percent', () => {
    expect(formatShareFraction(3, 3)).toBe('All');
    expect(formatShareFraction(3, 12)).toBe('1/4');
    expect(formatShareFraction(4, 6)).toBe('2/3');
    expect(formatShareFraction(1, 11)).toBe('1/11');
    expect(formatShareFraction(2, 11)).toBe('18%');
  });
});
