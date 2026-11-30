import type { Receipt, ReceiptSplit, SplitResult } from '@shared/types';
import { BASE_CURRENCY, type CurrencyCode } from '@shared/constants';
import { consolidateSplits } from '@features/split-workspace/logic/split/split';
import {
  convertSplitResult,
  getEffectiveRate,
} from '@features/split-workspace/logic/exchangeRates';
import { resolveTotalsCurrency, selectBilled } from '@features/split-workspace/logic/split/billed';
import { mapNonEmpty, type NonEmptyArray } from '@features/split-workspace/logic/nonEmpty';

/** Amounts as the summary shows them, beside the same amounts in the base currency. */
export interface ViewAmounts {
  /** In the displayed currency. */
  split: SplitResult;
  /** In the base currency, for PayNow amounts and the "≈" lines. */
  baseSplit: SplitResult;
  currency: CurrencyCode;
  /**
   * What one unit of the billed currency is worth in the base currency. Null when billed in
   * the base currency, or when the receipts do not share one rate.
   */
  rate: number | null;
}

export interface ReceiptView extends ViewAmounts {
  receipt: Receipt;
  /** The receipt's name, or "Receipt 2" for one that has none. */
  name: string;
}

export interface SummaryTab {
  id: string;
  name: string;
}

export interface SummaryView {
  /** Every billed receipt combined, or one receipt on its own. */
  scope: 'all' | 'one';
  receipts: NonEmptyArray<ReceiptView>;
  /** Everything in `receipts` added up. */
  total: ViewAmounts;
  /** Each currency the receipts were billed in, in receipt order. */
  billedCurrencies: CurrencyCode[];
  /** The receipts the summary offers: the billed ones, or all of them while none is billed. */
  tabs: NonEmptyArray<SummaryTab>;
  /** The tab that is showing: a receipt id from `tabs`, or `'total'` for them combined. */
  activeTab: string;
}

export interface ResolveSummaryViewInput {
  receiptSplits: NonEmptyArray<ReceiptSplit>;
  /** Every receipt added up in the base currency. */
  consolidated: SplitResult;
  exchangeRates: Record<string, number>;
  /**
   * A receipt id, or anything else (by convention `'total'`) for every receipt combined. An id
   * the summary does not offer, such as a receipt since left blank, also shows them combined.
   */
  activeTab: string;
  showBaseCurrency: boolean;
}

export function resolveSummaryView({
  receiptSplits,
  consolidated,
  exchangeRates,
  activeTab,
  showBaseCurrency,
}: ResolveSummaryViewInput): SummaryView {
  const billed = selectBilled(receiptSplits);
  const receipts = mapNonEmpty(billed, (receiptSplit) =>
    // Numbered by its place among every receipt, so a name matches the other steps.
    resolveReceiptView(
      receiptSplit,
      receiptSplits.indexOf(receiptSplit),
      exchangeRates,
      showBaseCurrency,
    ),
  );
  const tabs = mapNonEmpty(receipts, ({ receipt, name }) => ({ id: receipt.id, name }));

  // One billed receipt is the whole bill, whichever tab was asked for.
  const only =
    receipts.length === 1 ? receipts[0] : receipts.find((r) => r.receipt.id === activeTab);
  if (only) {
    return {
      scope: 'one',
      receipts: [only],
      total: only,
      billedCurrencies: [only.receipt.currency],
      tabs,
      activeTab: only.receipt.id,
    };
  }

  const billedCurrencies = [...new Set(receipts.map(({ receipt }) => receipt.currency))];
  const currency = showBaseCurrency ? BASE_CURRENCY : resolveTotalsCurrency(billed);
  const sharesOneRate =
    billedCurrencies.length === 1 && new Set(receipts.map(({ rate }) => rate)).size === 1;

  return {
    scope: 'all',
    receipts,
    total: {
      split:
        currency === BASE_CURRENCY
          ? consolidated
          : consolidateSplits(billed, exchangeRates, currency),
      baseSplit: consolidated,
      currency,
      rate: sharesOneRate ? receipts[0].rate : null,
    },
    billedCurrencies,
    tabs,
    activeTab: 'total',
  };
}

/** The one receipt showing; null when several are combined. */
export function soleReceipt(view: SummaryView): Receipt | null {
  return view.scope === 'one' ? view.receipts[0].receipt : null;
}

function resolveReceiptView(
  { receipt, split }: ReceiptSplit,
  index: number,
  exchangeRates: Record<string, number>,
  showBaseCurrency: boolean,
): ReceiptView {
  const baseSplit = convertSplitResult(
    split,
    receipt.currency,
    BASE_CURRENCY,
    exchangeRates,
    receipt.exchangeRateOverride,
  );
  return {
    receipt,
    name: receipt.name || `Receipt ${index + 1}`,
    split: showBaseCurrency ? baseSplit : split,
    baseSplit,
    currency: showBaseCurrency ? BASE_CURRENCY : receipt.currency,
    rate:
      receipt.currency === BASE_CURRENCY
        ? null
        : getEffectiveRate(receipt.currency, exchangeRates, receipt.exchangeRateOverride),
  };
}
