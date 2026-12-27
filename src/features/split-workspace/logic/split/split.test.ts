import { describe, expect, it } from 'vitest';
import { computeSplit } from '@features/split-workspace/logic/split/split';
import { convertSplitResult } from '@features/split-workspace/logic/exchangeRates';
import { NOBODY, equalShares } from '@features/split-workspace/logic/assignment';
import { centsByPerson } from '@features/split-workspace/logic/split/amounts';
import {
  amountCharge,
  makeItem,
  makeReceipt,
  percentCharge,
} from '../../../../tests/integration/testHelpers';

const alice = { id: 'alice', name: 'Alice' };
const bob = { id: 'bob', name: 'Bob' };
const cara = { id: 'cara', name: 'Cara' };

describe('computeSplit', () => {
  it('caps a receipt discount at its subtotal before currency conversion', () => {
    const receipt = makeReceipt({
      items: [makeItem({ amountInput: '10.00', assignment: equalShares(['alice']) })],
      discount: amountCharge('20.00'),
    });

    const split = computeSplit(receipt, [alice]);
    const converted = convertSplitResult(split, 'USD', 'SGD', { USD: 1.35, SGD: 1 });

    expect(split.totals.chargeCents.discount).toBe(1000);
    expect(split.totals.totalCents).toBe(0);
    expect(converted.totals.chargeCents.discount).toBe(1350);
    expect(converted.totals.chargeCents.gst).toBe(0);
    expect(converted.totals.totalCents).toBe(0);
  });

  it('falls back to Untitled item for items with no name', () => {
    const receipt = makeReceipt({
      items: [makeItem({ name: '   ', assignment: equalShares(['alice']) })],
    });

    const split = computeSplit(receipt, [alice]);

    expect(split.byPerson.alice.lines[0]?.name).toBe('Untitled item');
  });

  it('skips zero-net-amount items (fully discounted)', () => {
    const assignment = equalShares(['alice']);
    const receipt = makeReceipt({
      items: [
        makeItem({ name: 'Free item', discountPercentInput: '100', assignment }),
        makeItem({ name: 'Paid item', amountInput: '10.00', assignment }),
      ],
    });

    const split = computeSplit(receipt, [alice]);

    expect(split.totals.subtotalCents).toBe(1000);
    expect(split.byPerson.alice.lines).toHaveLength(1);
    expect(split.byPerson.alice.lines[0]?.name).toBe('Paid item');
  });

  it('leaves out an item nobody in the split is on', () => {
    const receipt = makeReceipt({
      items: [
        makeItem({ amountInput: '5.00', assignment: equalShares(['alice']) }),
        makeItem({ amountInput: '10.00', assignment: equalShares(['missing']) }),
        makeItem({ amountInput: '2.00', assignment: NOBODY }),
        makeItem({ amountInput: '', assignment: equalShares(['missing']) }),
      ],
    });

    const split = computeSplit(receipt, [alice]);

    expect(split.totals.subtotalCents).toBe(500);
    expect(split.totals.totalCents).toBe(500);
    expect(split.byPerson.alice.subtotalCents).toBe(500);
    expect(split.byPerson.alice.lines).toHaveLength(1);
  });

  it('distributes charges equally when all subtotals are zero', () => {
    const receipt = makeReceipt({ items: [], serviceCharge: amountCharge('10.00') });

    const split = computeSplit(receipt, [alice, bob]);

    expect(split.totals.subtotalCents).toBe(0);
    expect(split.totals.chargeCents.service).toBe(1000);
    expect(split.byPerson.alice.totalCents).toBe(500);
    expect(split.byPerson.bob.totalCents).toBe(500);
    expect(split.totals.totalCents).toBe(1000);
  });

  it('keeps a fixed charge on the people with items when a discount takes the whole subtotal', () => {
    const receipt = makeReceipt({
      items: [makeItem({ amountInput: '20.00', assignment: equalShares(['alice', 'bob']) })],
      discount: percentCharge('100'),
      serviceCharge: amountCharge('3.00'),
    });

    const split = computeSplit(receipt, [alice, bob, cara]);

    expect(centsByPerson(split, 'total')).toEqual({ alice: 150, bob: 150, cara: 0 });
  });

  it('adds rounding after tax, split evenly between everyone on the receipt', () => {
    const receipt = makeReceipt({
      items: [
        makeItem({ amountInput: '30.00', assignment: equalShares(['alice']) }),
        makeItem({ amountInput: '10.00', assignment: equalShares(['bob']) }),
      ],
      gst: percentCharge('9'),
      roundingInput: '0.41',
    });

    const split = computeSplit(receipt, [alice, bob, cara]);

    expect(split.totals.chargeCents.gst).toBe(360);
    expect(split.totals.chargeCents.rounding).toBe(41);
    expect(centsByPerson(split, 'rounding')).toEqual({ alice: 21, bob: 20, cara: 0 });
    expect(split.totals.totalCents).toBe(4401);
    expect(centsByPerson(split, 'total')).toEqual({ alice: 3291, bob: 1110, cara: 0 });
  });

  it('keeps rounding as its own line through currency conversion', () => {
    const receipt = makeReceipt({
      items: [makeItem({ amountInput: '10.00', assignment: equalShares(['alice']) })],
      roundingInput: '1.00',
    });

    const converted = convertSplitResult(computeSplit(receipt, [alice]), 'USD', 'SGD', {
      USD: 1.35,
    });

    expect(converted.totals.chargeCents.rounding).toBe(135);
    expect(converted.byPerson.alice.chargeCents.rounding).toBe(135);
    expect(converted.totals.totalCents).toBe(1485);
  });
});
