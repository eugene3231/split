import type { ReceiptSplit } from '@shared/types';
import { BASE_CURRENCY, type CurrencyCode } from '@shared/constants';
import { resolveDiscountedAmountCents } from '@features/split-workspace/logic/split/pricing';
import { isNonEmpty, type NonEmptyArray } from '@features/split-workspace/logic/nonEmpty';

/** A receipt charges something once an item has a price, or a fixed charge gives it a total. */
function isBilled({ receipt, split }: ReceiptSplit): boolean {
  return (
    split.totals.totalCents !== 0 ||
    receipt.items.some((item) => (resolveDiscountedAmountCents(item) ?? 0) !== 0)
  );
}

/**
 * The receipts the bill's totals are made of. A receipt left blank says nothing about the bill,
 * its currency included. Every receipt counts while none of them charges anything.
 */
export function selectBilled(
  receiptSplits: NonEmptyArray<ReceiptSplit>,
): NonEmptyArray<ReceiptSplit> {
  const billed = receiptSplits.filter(isBilled);
  return isNonEmpty(billed) ? billed : receiptSplits;
}

/** Totals stay as billed when every receipt shares a currency, and are converted otherwise. */
export function resolveTotalsCurrency(billed: NonEmptyArray<ReceiptSplit>): CurrencyCode {
  const [{ receipt: first }, ...rest] = billed;
  return rest.every(({ receipt }) => receipt.currency === first.currency)
    ? first.currency
    : BASE_CURRENCY;
}
