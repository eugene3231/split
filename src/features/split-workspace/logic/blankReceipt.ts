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
