import { useEffect, useState } from 'react';
import type { Person } from '@shared/types';
import type { SummaryDetail } from '@features/split-workspace/summary/breakdown/types';
import { useCurrencyStore } from '@features/split-workspace/stores/currencyStore';
import { useReceiptStore } from '@features/split-workspace/stores/receiptStore';
import { generatePaynowQrDataUrls, normalizeMobile } from '@features/payments';
import { resolveSummaryBreakdown } from '@features/split-workspace/summary/breakdown/summaryBreakdown';
import { resolveSummaryOverview } from '@features/split-workspace/summary/overview/summaryOverview';
import { resolveSummaryView, soleReceipt } from '@features/split-workspace/summary/summaryView';
import { useSplits } from '@features/split-workspace/hooks/useSplits';
import { centsByPerson } from '@features/split-workspace/logic/split/amounts';
import {
  resolveReconciliation,
  type Reconciliation,
} from '@features/split-workspace/logic/reconciliation';

/** The combined tab checks no printed total: each receipt has its own. */
const NOTHING_TO_RECONCILE: Reconciliation = { cents: null, fix: null };

export type PayNowCodesStatus = 'generating' | 'ready' | 'unavailable' | 'failed';

function useQrDataUrls(
  people: Person[],
  /** What each person owes, in the base currency PayNow is paid in. */
  owedCents: Record<string, number>,
  mobile: string | null,
): { urls: Record<string, string>; status: PayNowCodesStatus | null } {
  const [qrResult, setQrResult] = useState<{
    key: string;
    urls: Record<string, string>;
  } | null>(null);

  const qrKey = JSON.stringify([mobile, people.map((person) => [person.id, owedCents[person.id]])]);
  const completedQrKey = qrResult?.key;

  useEffect(() => {
    if (completedQrKey === qrKey) return;
    let cancelled = false;
    generatePaynowQrDataUrls(people, owedCents, mobile ?? '').then(
      (urls) => {
        if (!cancelled) setQrResult({ key: qrKey, urls });
      },
      () => {
        if (!cancelled) setQrResult({ key: qrKey, urls: {} });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [completedQrKey, mobile, people, qrKey, owedCents]);

  const completed = qrResult?.key === qrKey;
  const urls = completed ? qrResult.urls : {};
  const recipients = people.filter((person) => owedCents[person.id] > 0);
  if (!mobile) return { urls, status: null };
  if (recipients.length === 0) return { urls, status: 'unavailable' };
  if (!completed) return { urls, status: 'generating' };
  return { urls, status: recipients.every((person) => urls[person.id]) ? 'ready' : 'failed' };
}

type UseSummaryModelProps = {
  activeTab: string;
  showBaseCurrency: boolean;
  /** How much each person's card spells out. */
  detail?: SummaryDetail;
};

export type SummaryModel = ReturnType<typeof useSummaryModel>;

export function useSummaryModel({
  activeTab,
  showBaseCurrency,
  detail = 'their-items',
}: UseSummaryModelProps) {
  const people = useReceiptStore((s) => s.people);
  const receipts = useReceiptStore((s) => s.receipts);
  const renameReceipt = useReceiptStore((s) => s.renameReceipt);
  // Not the text itself, so typing the number leaves the cards alone until it is complete.
  const mobile = useReceiptStore((s) => normalizeMobile(s.payerMobile));
  const exchangeRates = useCurrencyStore((s) => s.exchangeRates);
  const splits = useSplits();

  const view = resolveSummaryView({
    ...splits,
    exchangeRates,
    activeTab,
    showBaseCurrency,
  });
  const receipt = soleReceipt(view);
  const reconciliation = receipt ? resolveReconciliation(receipt, people) : NOTHING_TO_RECONCILE;

  const { urls: qrDataUrls, status: payNowStatus } = useQrDataUrls(
    people,
    centsByPerson(view.total.baseSplit, 'total'),
    mobile,
  );
  const summaryBreakdown = resolveSummaryBreakdown({ people, view, qrDataUrls, detail });
  const summaryOverview = resolveSummaryOverview({ people, view });

  return {
    people,
    receipts,
    renameReceipt,
    reconciliation,
    view,
    payNowStatus,
    summaryBreakdown,
    summaryOverview,
  };
}
