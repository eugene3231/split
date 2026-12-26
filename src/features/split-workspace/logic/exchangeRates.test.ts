import { describe, expect, it } from 'vitest';
import { computeSplit } from '@features/split-workspace/logic/split/split';
import {
  amountCharge,
  disabledCharge,
  makeItem,
  makeReceipt,
  makeSplit,
} from '../../../tests/integration/testHelpers';
import type { SplitLine } from '@shared/types';
import {
  convertSplitResult,
  getEffectiveRate,
} from '@features/split-workspace/logic/exchangeRates';
import { equalShares } from '@features/split-workspace/logic/assignment';
import { centsByPerson } from '@features/split-workspace/logic/split/amounts';

const rates: Record<string, number> = {
  SGD: 1,
  USD: 1.35,
  THB: 0.038,
  JPY: 0.009,
};

function line(itemId: string, amountCents: number): SplitLine {
  return { itemId, name: itemId, amountCents };
}

describe('getEffectiveRate', () => {
  it('uses override when provided', () => {
    expect(getEffectiveRate('USD', rates, 1.5)).toBe(1.5);
  });

  it('uses rates map when no override', () => {
    expect(getEffectiveRate('USD', rates, null)).toBe(1.35);
  });

  it("falls back to the currency's own rate when no live rate has loaded", () => {
    expect(getEffectiveRate('EUR', {}, null)).toBe(1.48);
    expect(getEffectiveRate('SGD', {}, null)).toBe(1);
  });

  it('ignores override of 0 (treats as null)', () => {
    // override of 0 is invalid, should fall through to rates map
    expect(getEffectiveRate('USD', rates, 0)).toBe(1.35);
  });
});

describe('convertSplitResult', () => {
  it.each([
    ['0.01', '0.01', { a: 2, b: 1 }, { a: 2, b: 0 }],
    ['10.01', '20.01', { a: 1352, b: 1351 }, { a: 1352, b: 1350 }],
  ])(
    'keeps a fully discounted person nonnegative at %s per item',
    (amount, discount, subtotalByPerson, discountByPerson) => {
      const native = computeSplit(
        makeReceipt({
          items: ['a', 'b'].map((id) =>
            makeItem({
              id,
              amountInput: amount,
              assignment: equalShares([id]),
            }),
          ),
          discount: amountCharge(discount),
          serviceCharge: disabledCharge,
          gst: disabledCharge,
        }),
        [
          { id: 'a', name: 'A' },
          { id: 'b', name: 'B' },
        ],
      );
      const converted = convertSplitResult(native, 'USD', 'SGD', rates);
      expect(centsByPerson(converted, 'total')).toEqual({ a: 0, b: 1 });
      expect(centsByPerson(converted, 'subtotal')).toEqual(subtotalByPerson);
      expect(centsByPerson(converted, 'discount')).toEqual(discountByPerson);
    },
  );

  it('repairs multiple deficits from multiple donors without changing discount recipients', () => {
    const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j'];
    const native = computeSplit(
      makeReceipt({
        items: ids.map((id) =>
          makeItem({
            id,
            amountInput: '0.01',
            assignment: equalShares([id]),
          }),
        ),
        discount: amountCharge('0.05'),
        serviceCharge: disabledCharge,
        gst: disabledCharge,
      }),
      ids.map((id) => ({ id, name: id })),
    );
    const converted = convertSplitResult(native, 'USD', 'SGD', rates);
    expect(centsByPerson(converted, 'subtotal')).toEqual({
      a: 2,
      b: 2,
      c: 1,
      d: 1,
      e: 1,
      f: 2,
      g: 2,
      h: 1,
      i: 1,
      j: 1,
    });
    expect(centsByPerson(converted, 'discount')).toEqual({
      a: 2,
      b: 2,
      c: 1,
      d: 1,
      e: 1,
      f: 0,
      g: 0,
      h: 0,
      i: 0,
      j: 0,
    });
    expect(centsByPerson(converted, 'total')).toEqual({
      a: 0,
      b: 0,
      c: 0,
      d: 0,
      e: 0,
      f: 2,
      g: 2,
      h: 1,
      i: 1,
      j: 1,
    });
    for (const id of ids) {
      expect(
        converted.byPerson[id].lines.reduce((total, item) => total + (item.amountCents ?? 0), 0),
      ).toBe(converted.byPerson[id].subtotalCents);
    }
  });

  it('returns the same result unchanged when currencies are identical', () => {
    const split = makeSplit({ p1: { subtotalCents: 500 } });
    const result = convertSplitResult(split, 'SGD', 'SGD', rates);
    expect(result).toBe(split);
  });

  it('converts all monetary fields from USD to SGD', () => {
    // $10.00 of food, $1.00 service and $1.00 tax, shared evenly
    const split = makeSplit({
      p1: { subtotalCents: 500, service: 50, gst: 50, lines: [line('a', 500)] },
      p2: { subtotalCents: 500, service: 50, gst: 50, lines: [line('b', 500)] },
    });

    const result = convertSplitResult(split, 'USD', 'SGD', rates);

    // 1 USD = 1.35 SGD
    expect(result.totals.subtotalCents).toBe(1350);
    expect(result.totals.totalCents).toBe(1620);
    expect(result.totals.chargeCents.service).toBe(135);
    expect(result.totals.chargeCents.gst).toBe(135);
    expect(centsByPerson(result, 'subtotal')).toEqual({ p1: 675, p2: 675 });
    // The tied service cent goes to p1, so the tied tax cent goes to p2.
    expect(centsByPerson(result, 'service')).toEqual({ p1: 68, p2: 67 });
    expect(centsByPerson(result, 'gst')).toEqual({ p1: 67, p2: 68 });
    expect(centsByPerson(result, 'total')).toEqual({ p1: 810, p2: 810 });
  });

  it('converts the receipt once and allocates its rounding cent across people', () => {
    const split = makeSplit({
      p1: { subtotalCents: 1001, lines: [line('a', 1001)] },
      p2: { subtotalCents: 1001, lines: [line('b', 1001)] },
    });

    const converted = convertSplitResult(split, 'USD', 'SGD', rates);

    expect(converted.totals.totalCents).toBe(2703);
    expect(centsByPerson(converted, 'total')).toEqual({ p1: 1352, p2: 1351 });
    expect(converted.byPerson.p1.lines[0].amountCents).toBe(1352);
    expect(converted.byPerson.p2.lines[0].amountCents).toBe(1351);
  });

  it('balances categories and item lines through discounts, service, and GST', () => {
    const split = makeSplit({
      p1: {
        subtotalCents: 1002,
        discount: 1,
        service: 1,
        gst: 1,
        lines: [line('discounted', 1001), line('small', 1)],
      },
      p2: { subtotalCents: 1001, discount: 1, service: 1, lines: [line('other', 1001)] },
    });

    const converted = convertSplitResult(split, 'USD', 'SGD', rates);

    expect(converted.totals.totalCents).toBe(2705);
    expect(converted.totals.subtotalCents).toBe(2704);
    expect(converted.totals.chargeCents.discount).toBe(3);
    expect(converted.totals.chargeCents.service).toBe(3);
    expect(converted.totals.chargeCents.gst).toBe(1);
    expect(converted.byPerson.p1.lines.map((item) => item.amountCents)).toEqual([1352, 1]);
  });

  it('applies user override rate to the conversion', () => {
    const split = makeSplit({ p1: { subtotalCents: 1000 } });
    const result = convertSplitResult(split, 'USD', 'SGD', rates, 1.5);
    // 1000 cents * 1.5 = 1500 SGD cents
    expect(result.totals.subtotalCents).toBe(1500);
    expect(result.totals.totalCents).toBe(1500);
  });
});
