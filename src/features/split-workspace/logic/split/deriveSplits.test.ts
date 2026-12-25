import { describe, expect, it } from 'vitest';
import type { Receipt } from '@shared/types';
import { deriveSplits, type Splits } from '@features/split-workspace/logic/split/deriveSplits';
import { selectBilled } from '@features/split-workspace/logic/split/billed';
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
  const billedIds = (receiptSplits: Splits['receiptSplits']) =>
    selectBilled(receiptSplits).map(({ receipt }) => receipt.id);
  const makeMyr = (id: string, amountInput: string, exchangeRateOverride: number | null = null) =>
    makeReceipt({
      id,
      currency: 'MYR',
      exchangeRateOverride,
      items: [makeItem({ amountInput, assignment: equalShares(['alice']) })],
    });

  it('totals in the billed currency when the only other receipt is blank', () => {
    const { receiptSplits, totals } = deriveSplits(
      people,
      [blank, makeMyr('kl', '16.00')],
      myrRates,
    );

    expect(billedIds(receiptSplits)).toEqual(['kl']);
    expect(totals.currency).toBe('MYR');
    expect(totals.split.byPerson.alice.totalCents).toBe(1600);
    expect(totals.split.totals.totalCents).toBe(1600);
  });

  it('counts a receipt whose priced item nobody has yet', () => {
    const unclaimed = makeReceipt({ id: 'kl', currency: 'MYR', items: [makeItem({})] });
    const { receiptSplits, totals } = deriveSplits(people, [blank, unclaimed], myrRates);

    expect(billedIds(receiptSplits)).toEqual(['kl']);
    expect(totals.currency).toBe('MYR');
  });

  it('counts a receipt that has only a fixed charge, so its currency mixes with the other', () => {
    const corkage = makeReceipt({ id: 'corkage', serviceCharge: amountCharge('2.00') });
    const { receiptSplits, totals } = deriveSplits(
      people,
      [corkage, makeMyr('kl', '16.00')],
      myrRates,
    );

    expect(billedIds(receiptSplits)).toEqual(['corkage', 'kl']);
    expect(totals.currency).toBe('SGD');
    // 2.00 SGD shared evenly, plus Alice's 16.00 MYR at 0.3.
    expect(totals.split.byPerson.alice.totalCents).toBe(580);
    expect(totals.split.byPerson.bob.totalCents).toBe(100);
  });

  it('falls back to the base currency when receipts are billed in different currencies', () => {
    const { totals, consolidated } = deriveSplits(people, receipts, myrRates);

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

    const both = deriveSplits(people, [blank, blankMyr], myrRates);
    expect(billedIds(both.receiptSplits)).toEqual(['blank', 'blank-myr']);
    expect(both.totals.currency).toBe('SGD');
    expect(deriveSplits(people, [blankMyr], myrRates).totals.currency).toBe('MYR');
  });
});

describe('a receipt whose total is zero', () => {
  const billedIds = (...all: NonEmptyArray<Receipt>) =>
    selectBilled(deriveSplits(people, all, rates).receiptSplits).map(({ receipt }) => receipt.id);

  it('is still billed while it has a printed total to check against', () => {
    const unfinished = makeReceipt({ id: 'unfinished', receiptTotalInput: '20.00' });

    expect(billedIds(unfinished, lunch)).toEqual(['unfinished', 'lunch']);
  });

  it('is still billed when its charges cancel out', () => {
    const cancelled = makeReceipt({
      id: 'cancelled',
      serviceCharge: amountCharge('0.02'),
      gst: amountCharge('-0.02'),
    });

    expect(billedIds(cancelled, lunch)).toEqual(['cancelled', 'lunch']);
  });
});
