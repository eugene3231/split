import { formatCurrencyFromCents } from '@shared/logic/core/money';
import type { OverviewItemRow } from '@features/split-workspace/summary/overview/types';

/** The line under an item's name, which the table and the image both print. */
export function formatItemDetail({ priceCents, currency, note }: OverviewItemRow): string {
  const price = formatCurrencyFromCents(priceCents, currency);
  return note ? `${price} · ${note}` : price;
}
