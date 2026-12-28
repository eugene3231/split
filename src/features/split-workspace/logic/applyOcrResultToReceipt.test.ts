import { describe, expect, it } from 'vitest';
import type { OcrResponse } from '@shared/types';
import {
  defaultDiscountState,
  defaultGstState,
  defaultServiceChargeState,
} from '@features/split-workspace/constants';
import { makeItem, makeReceipt } from '../../../tests/integration/testHelpers';
import type { Receipt } from '@shared/types';
import {
  buildReceiptOcrReplacement,
  hasDataScanReplaces,
  wouldScanLoseEdits,
} from './applyOcrResultToReceipt';

describe('buildReceiptOcrReplacement', () => {
  it('maps OCR items into unclaimed workspace items and applies detected charges and total', () => {
    const payload: OcrResponse = {
      items: [{ description: 'Laksa', amount: 12.5 }],
      subtotal: 12.5,
      total: 13.63,
      detected: {
        serviceCharge: {
          enabled: true,
          amount: null,
          percent: 10,
          confidence: 0.8,
          source: 'gemini',
        },
        gst: {
          enabled: true,
          amount: 1.13,
          percent: null,
          confidence: 0.9,
          source: 'receipt',
        },
      },
      warnings: [],
    };

    const patch = buildReceiptOcrReplacement(payload);

    expect(patch.items).toHaveLength(1);
    expect(patch.items[0]).toMatchObject({
      name: 'Laksa',
      amountInput: '12.50',
      discountPercentInput: '',
      assignment: { shares: {}, unassignedShare: 0 },
    });
    expect(patch.serviceCharge).toMatchObject({
      enabled: true,
      mode: 'percent',
      percentInput: '10',
      detectedConfidence: 0.8,
      detectedSource: 'gemini',
    });
    expect(patch.gst).toMatchObject({
      enabled: true,
      mode: 'amount',
      amountInput: '1.13',
      detectedConfidence: 0.9,
      detectedSource: 'receipt',
    });
    expect(patch.receiptTotalInput).toBe('13.63');
  });

  it('uses fresh charge defaults and an empty total when extraction omits them', () => {
    const payload: OcrResponse = {
      items: [{ description: 'Laksa', amount: 12.5 }],
      subtotal: null,
      total: null,
      detected: {
        serviceCharge: {
          enabled: false,
          amount: null,
          percent: null,
          confidence: null,
          source: 'none',
        },
        gst: {
          enabled: false,
          amount: null,
          percent: null,
          confidence: null,
          source: 'none',
        },
      },
      warnings: ['No confident line items'],
    };

    const patch = buildReceiptOcrReplacement(payload);

    expect(patch.discount).toEqual(defaultDiscountState);
    expect(patch.discount).not.toBe(defaultDiscountState);
    expect(patch.serviceCharge).toEqual({ ...defaultServiceChargeState, enabled: false });
    expect(patch.serviceCharge).not.toBe(defaultServiceChargeState);
    expect(patch.gst).toEqual({ ...defaultGstState, enabled: false });
    expect(patch.gst).not.toBe(defaultGstState);
    expect(patch.receiptTotalInput).toBe('');
  });
});

describe('hasDataScanReplaces', () => {
  const blankItem = () => makeItem({ name: '', amountInput: '' });
  const untouched = (overrides: Partial<Receipt> = {}) =>
    makeReceipt({
      items: [blankItem()],
      discount: { ...defaultDiscountState },
      serviceCharge: { ...defaultServiceChargeState },
      gst: { ...defaultGstState },
      ...overrides,
    });

  it('has nothing to replace on a receipt nobody has filled in', () => {
    expect(hasDataScanReplaces(untouched())).toBe(false);
  });

  it('does not count blank rows, spaces, or what a scan leaves alone', () => {
    const receipt = untouched({
      items: [blankItem(), makeItem({ name: '  ', amountInput: ' ' })],
      receiptTotalInput: ' ',
      name: 'Dinner in Bangkok',
      currency: 'THB',
      exchangeRateOverride: 0.04,
      receiptFile: new File(['a'], 'a.jpg'),
    });
    expect(hasDataScanReplaces(receipt)).toBe(false);
  });

  it.each<[string, Partial<Receipt>]>([
    [
      'who had a row whose name and price were cleared',
      {
        items: [
          makeItem({
            name: '',
            amountInput: '',
            assignment: { shares: { dana: 1 }, unassignedShare: 0 },
          }),
        ],
      },
    ],
    [
      'where a default charge was found on the receipt',
      { gst: { ...defaultGstState, detectedSource: 'GST 9%', detectedConfidence: 0.9 } },
    ],
    ['a named item', { items: [blankItem(), makeItem({ name: 'Laksa', amountInput: '' })] }],
    ['a priced item', { items: [makeItem({ name: '', amountInput: '5.00' })] }],
    [
      'an item discount',
      { items: [makeItem({ name: '', amountInput: '', discountPercentInput: '20' })] },
    ],
    ['a printed total', { receiptTotalInput: '12.50' }],
    ['rounding', { roundingInput: '0.02' }],
    ['a discount', { discount: { ...defaultDiscountState, enabled: true, percentInput: '5' } }],
    [
      'service charge turned off',
      { serviceCharge: { ...defaultServiceChargeState, enabled: false } },
    ],
    ['a changed GST rate', { gst: { ...defaultGstState, percentInput: '8' } }],
    ['GST as an amount', { gst: { ...defaultGstState, mode: 'amount', amountInput: '1.20' } }],
  ])('has something to replace after entering %s', (_name, overrides) => {
    expect(hasDataScanReplaces(untouched(overrides))).toBe(true);
  });
});

describe('wouldScanLoseEdits', () => {
  const blank = () =>
    makeReceipt({
      items: [makeItem({ name: '', amountInput: '' })],
      discount: { ...defaultDiscountState },
      serviceCharge: { ...defaultServiceChargeState },
      gst: { ...defaultGstState },
    });

  it.each<[string, Partial<Receipt>]>([
    ['an item', { items: [makeItem({ name: 'Laksa', amountInput: '' })] }],
    ['a charge turned off', { gst: { ...defaultGstState, enabled: false } }],
    ['a printed total', { receiptTotalInput: '12.50' }],
    ['rounding', { roundingInput: '0.02' }],
  ])('would lose %s entered during the scan', (_, edit) => {
    const before = blank();
    expect(wouldScanLoseEdits(before, { ...before, ...edit })).toBe(true);
  });

  it.each<[string, Partial<Receipt>]>([
    ['an item was typed and deleted', { items: [makeItem({ name: '', amountInput: '' })] }],
    ['a charge was turned off and on', { gst: { ...defaultGstState } }],
    ['only the name and currency changed', { name: 'Dinner', currency: 'JPY' }],
  ])('would lose nothing when %s', (_, edit) => {
    const before = blank();
    expect(wouldScanLoseEdits(before, { ...before, ...edit })).toBe(false);
  });

  it('may replace the items the user agreed to replace, but not one changed after that', () => {
    const before = { ...blank(), items: [makeItem({ name: 'Laksa' }), makeItem({ name: 'Teh' })] };

    expect(wouldScanLoseEdits(before, { ...before, items: [...before.items] })).toBe(false);
    expect(
      wouldScanLoseEdits(before, {
        ...before,
        items: [before.items[0], { ...before.items[1], amountInput: '3.00' }],
      }),
    ).toBe(true);
  });
});
