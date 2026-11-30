import { describe, expect, it } from 'vitest';
import type { Receipt } from '@shared/types';
import { deriveSplits } from '@features/split-workspace/logic/split/deriveSplits';
import { equalShares } from '@features/split-workspace/logic/assignment';
import type { NonEmptyArray } from '@features/split-workspace/logic/nonEmpty';
import { amountCharge, makeItem, makeReceipt } from '../../../../tests/integration/testHelpers';

const people = [
  { id: 'alice', name: 'Alice' },
  { id: 'bob', name: 'Bob' },
];
const rates = { SGD: 1, USD: 1.35 };

const lunch = makeReceipt({
  id: 'lunch',
  items: [makeItem({ amountInput: '10.00', assignment: equalShares(['alice']) })],
});
const dinner = makeReceipt({
  id: 'dinner',
  currency: 'USD',
  items: [makeItem({ amountInput: '20.00', assignment: equalShares(['alice', 'bob']) })],
});
const receipts: NonEmptyArray<Receipt> = [lunch, dinner];

describe('deriveSplits', () => {
  it('pairs each receipt with its own split, in the currency it was billed in', () => {
    const { receiptSplits } = deriveSplits(people, receipts, rates);

    expect(receiptSplits.map(({ receipt }) => receipt)).toEqual([lunch, dinner]);
    expect(receiptSplits[0].split.byPerson.alice.totalCents).toBe(1000);
    expect(receiptSplits[1].split.byPerson.bob.totalCents).toBe(1000);
  });

  it('adds every receipt up in the base currency', () => {
    const { consolidated } = deriveSplits(people, receipts, rates);

    // Alice: 10.00 SGD + 10.00 USD at 1.35. Bob: 10.00 USD at 1.35.
    expect(consolidated.byPerson.alice.totalCents).toBe(2350);
    expect(consolidated.byPerson.bob.totalCents).toBe(1350);
    expect(consolidated.totals.totalCents).toBe(3700);
  });

  it('hands every caller the same result until an input changes', () => {
    const first = deriveSplits(people, receipts, rates);

    expect(deriveSplits(people, receipts, rates)).toBe(first);
    expect(deriveSplits(people, receipts, { ...rates, USD: 1.4 })).not.toBe(first);
    expect(deriveSplits([...people], receipts, rates)).not.toBe(first);
    expect(deriveSplits(people, [lunch, dinner], rates)).not.toBe(first);
  });
});

describe('deriveSplits — the totals currency', () => {
  const myrRates = { SGD: 1, MYR: 0.3, USD: 1.35 };
  const blank = makeReceipt({ id: 'blank' });
  const makeMyr = (id: string, amountInput: string, exchangeRateOverride: number | null = null) =>
    makeReceipt({
      id,
      currency: 'MYR',
      exchangeRateOverride,
      items: [makeItem({ amountInput, assignment: equalShares(['alice']) })],
    });

  it('totals in the billed currency when the only other receipt is blank', () => {
    const { billed, totals } = deriveSplits(people, [blank, makeMyr('kl', '16.00')], myrRates);

    expect(billed.map(({ receipt }) => receipt.id)).toEqual(['kl']);
    expect(totals.currency).toBe('MYR');
    expect(totals.split.byPerson.alice.totalCents).toBe(1600);
    expect(totals.split.totals.totalCents).toBe(1600);
  });

  it('counts a receipt whose priced item nobody has yet', () => {
    const unclaimed = makeReceipt({ id: 'kl', currency: 'MYR', items: [makeItem({})] });
    const { billed, totals } = deriveSplits(people, [blank, unclaimed], myrRates);

    expect(billed.map(({ receipt }) => receipt.id)).toEqual(['kl']);
    expect(totals.currency).toBe('MYR');
  });

  it('counts a receipt that has only a fixed charge, so its currency mixes with the other', () => {
    const corkage = makeReceipt({ id: 'corkage', serviceCharge: amountCharge('2.00') });
    const { billed, totals } = deriveSplits(people, [corkage, makeMyr('kl', '16.00')], myrRates);

    expect(billed.map(({ receipt }) => receipt.id)).toEqual(['corkage', 'kl']);
    expect(totals.currency).toBe('SGD');
    // 2.00 SGD shared evenly, plus Alice's 16.00 MYR at 0.3.
    expect(totals.split.byPerson.alice.totalCents).toBe(580);
    expect(totals.split.byPerson.bob.totalCents).toBe(100);
  });

  it('falls back to the base currency when receipts are billed in different currencies', () => {
    const { billed, totals, consolidated } = deriveSplits(people, receipts, myrRates);

    expect(billed).toHaveLength(2);
    expect(totals.currency).toBe('SGD');
    expect(totals.split).toBe(consolidated);
  });

  it('adds two receipts in one foreign currency as billed, whatever rate each one has', () => {
    const { totals } = deriveSplits(
      people,
      [makeMyr('kl', '16.00', 0.25), makeMyr('penang', '4.01', 0.4)],
      myrRates,
    );

    expect(totals.currency).toBe('MYR');
    expect(totals.split.byPerson.alice.totalCents).toBe(2001);
    expect(totals.split.totals.totalCents).toBe(2001);
  });

  it('uses every receipt while nothing is billed yet', () => {
    const blankMyr = makeReceipt({ id: 'blank-myr', currency: 'MYR' });

    expect(deriveSplits(people, [blank, blankMyr], myrRates).billed).toHaveLength(2);
    expect(deriveSplits(people, [blank, blankMyr], myrRates).totals.currency).toBe('SGD');
    expect(deriveSplits(people, [blankMyr], myrRates).totals.currency).toBe('MYR');
  });
});
