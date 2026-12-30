import { useShallow } from 'zustand/shallow';
import { useReceiptStore } from '@features/split-workspace/stores/receiptStore';
import { resolveDiscountedAmountCents } from '@features/split-workspace/logic/split/pricing';
import { SAMPLE_PEOPLE, SAMPLE_RECEIPT } from '../logic/sampleReceipt';

/** Workspace receipts with priced items, or a sample receipt when there are none. */
export function useShareableReceipts() {
  const { people, receipts, payerMobile } = useReceiptStore(
    useShallow((state) => ({
      people: state.people,
      receipts: state.receipts,
      payerMobile: state.payerMobile,
    })),
  );

  const priced = receipts.filter((r) => r.items.some((item) => resolveDiscountedAmountCents(item)));

  if (priced.length === 0 || people.length === 0) {
    return { receipts: [SAMPLE_RECEIPT], people: SAMPLE_PEOPLE, payerMobile: '', isSample: true };
  }
  return { receipts: priced, people: people.map((p) => p.name), payerMobile, isSample: false };
}
