import { applyChargeDetection } from '@features/split-workspace/logic/split/charges';
import type { ChargeState, EditableItem, OcrResponse, Receipt } from '@shared/types';
import { createId } from '@shared/logic/core/id';
import { NOBODY } from '@features/split-workspace/logic/assignment';
import {
  defaultDiscountState,
  defaultGstState,
  defaultServiceChargeState,
} from '@features/split-workspace/constants';

export type ReceiptOcrReplacement = Pick<
  Receipt,
  'items' | 'discount' | 'serviceCharge' | 'gst' | 'receiptTotalInput' | 'roundingInput'
>;

/** A scanned line starts with nobody on it, like an item typed in by hand. */
function createItemFromOcr(item: OcrResponse['items'][number]): EditableItem {
  return {
    id: createId(),
    name: item.description,
    amountInput: item.amount.toFixed(2),
    discountPercentInput: '',
    assignment: NOBODY,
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
    receipt.items.some((item) => Object.keys(item.assignment.shares).length > 0) ||
    isChargeChanged(receipt.discount, defaultDiscountState) ||
    isChargeChanged(receipt.serviceCharge, defaultServiceChargeState) ||
    isChargeChanged(receipt.gst, defaultGstState)
  );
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
