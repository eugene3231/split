import { shallow } from 'zustand/vanilla/shallow';
import { applyChargeDetection } from '@features/split-workspace/logic/split/charges';
import type { ChargeState, EditableItem, OcrResponse, Receipt } from '@shared/types';
import { createDefaultItem } from '@features/split-workspace/logic/assignment';
import { hasReceiptSelections } from '@features/split-workspace/logic/evenSplit';
import {
  defaultDiscountState,
  defaultGstState,
  defaultServiceChargeState,
} from '@features/split-workspace/constants';

const REPLACED_FIELDS = [
  'items',
  'discount',
  'serviceCharge',
  'gst',
  'receiptTotalInput',
  'roundingInput',
] as const;

export type ReceiptOcrReplacement = Pick<Receipt, (typeof REPLACED_FIELDS)[number]>;

/** A scanned line starts with nobody on it, like an item typed in by hand. */
function createItemFromOcr(item: OcrResponse['items'][number]): EditableItem {
  return {
    ...createDefaultItem(),
    name: item.description,
    amountInput: item.amount.toFixed(2),
  };
}

function isChargeChanged(charge: ChargeState, defaultCharge: ChargeState): boolean {
  return (
    charge.enabled !== defaultCharge.enabled ||
    charge.mode !== defaultCharge.mode ||
    charge.amountInput !== defaultCharge.amountInput ||
    charge.percentInput !== defaultCharge.percentInput ||
    charge.detectedSource !== defaultCharge.detectedSource ||
    charge.detectedConfidence !== defaultCharge.detectedConfidence
  );
}

/** Whether a scan would overwrite something, typed in or from an earlier scan. */
export function hasDataScanReplaces(receipt: ReceiptOcrReplacement): boolean {
  const inputs = [
    receipt.receiptTotalInput,
    receipt.roundingInput,
    ...receipt.items.flatMap((item) => [item.name, item.amountInput, item.discountPercentInput]),
  ];
  return (
    inputs.some((input) => input.trim() !== '') ||
    hasReceiptSelections(receipt.items) ||
    isChargeChanged(receipt.discount, defaultDiscountState) ||
    isChargeChanged(receipt.serviceCharge, defaultServiceChargeState) ||
    isChargeChanged(receipt.gst, defaultGstState)
  );
}

/** Whether a scan that began on `before` would overwrite something entered since. */
export function wouldScanLoseEdits(
  before: ReceiptOcrReplacement,
  now: ReceiptOcrReplacement,
): boolean {
  const isEdited = REPLACED_FIELDS.some((field) => !shallow(before[field], now[field]));
  return isEdited && hasDataScanReplaces(now);
}

export function buildReceiptOcrReplacement(payload: OcrResponse): ReceiptOcrReplacement {
  return {
    items: payload.items.map(createItemFromOcr),
    discount: { ...defaultDiscountState },
    serviceCharge: applyChargeDetection(defaultServiceChargeState, payload.detected.serviceCharge),
    gst: applyChargeDetection(defaultGstState, payload.detected.gst),
    receiptTotalInput: payload.total !== null ? payload.total.toFixed(2) : '',
    roundingInput: '',
  };
}
