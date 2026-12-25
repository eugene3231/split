import type { Receipt } from '@shared/types';

/** Nothing typed or scanned yet: no item has a name or an amount, and there is no printed total. */
export function isBlankReceipt({
  items,
  receiptTotalInput,
}: Pick<Receipt, 'items' | 'receiptTotalInput'>): boolean {
  return (
    !receiptTotalInput.trim() &&
    items.every((item) => !item.name.trim() && !item.amountInput.trim())
  );
}

/** Whether a charge or rounding adds to the bill, which a blank receipt can still have. */
export function hasCharges(receipt: Receipt): boolean {
  return (
    [receipt.discount, receipt.serviceCharge, receipt.gst, receipt.tip].some(
      (charge) => charge.enabled,
    ) || receipt.roundingInput.trim() !== ''
  );
}
