import type { ReceiptSplit } from '@shared/types';
import { BASE_CURRENCY, type CurrencyCode } from '@shared/constants';
import { parseCurrencyToCents } from '@shared/logic/core/money';
import { resolveDiscountedAmountCents } from '@features/split-workspace/logic/split/pricing';
import { isNonEmpty, type NonEmptyArray } from '@features/split-workspace/logic/nonEmpty';

/** A receipt has something on it once it has a total, a priced item, a charge or a printed total. */
function isBilled({ receipt, split }: ReceiptSplit): boolean {
  return (
    split.totals.totalCents !== 0 ||
    Object.values(split.totals.chargeCents).some((cents) => cents !== 0) ||
    (parseCurrencyToCents(receipt.receiptTotalInput) ?? 0) !== 0 ||
    receipt.items.some((item) => (resolveDiscountedAmountCents(item) ?? 0) !== 0)
  );
}

/**
 * The receipts the bill's totals are made of. A receipt left blank says nothing about the bill,
 * its currency included. Every receipt counts while all of them are blank.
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
