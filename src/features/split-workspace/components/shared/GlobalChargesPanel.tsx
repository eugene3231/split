import type { Receipt } from '@shared/types';
import { ChargeToggle } from '@features/split-workspace/components/shared/ChargeToggle';
import { TipControl } from '@features/split-workspace/components/shared/TipControl';
import { resolveTipGuidance } from '@features/split-workspace/logic/tipGuidance';
import { SummaryTotals } from '@features/split-workspace/components/shared/SummaryTotals';
import { ReconciliationNotice } from '@features/split-workspace/components/shared/ReconciliationNotice';
import { formatMoneyAmount, formatMoneyInput, getCurrencySymbol } from '@shared/logic/core/money';
import { FormattedNumberInput } from '@features/split-workspace/components/shared/FormattedNumberInput';
import { useReceiptStore } from '@features/split-workspace/stores/receiptStore';
import {
  computeReceiptTotals,
  resolveReconciliation,
} from '@features/split-workspace/logic/reconciliation';

interface Props {
  receipt: Receipt;
}

export function GlobalChargesPanel({ receipt }: Props) {
  const people = useReceiptStore((state) => state.people);
  const patchReceipt = useReceiptStore((state) => state.patchReceipt);
  const { id, discount, serviceCharge, gst, tip, currency } = receipt;
  const hasPrintedTotal = receipt.receiptTotalInput.trim() !== '';

  // Below xl the card spans the page, so the switches and the totals sit side by side.
  return (
    <section
      aria-labelledby="receipt-charges-heading"
      className="surface-card p-5 md:p-6 md:max-xl:grid md:max-xl:grid-cols-2 md:max-xl:gap-x-10 xl:sticky xl:top-[calc(var(--app-bar-height)+1.5rem)]"
    >
      <h2
        id="receipt-charges-heading"
        className="mb-3 font-headline text-lg leading-tight font-bold text-on-surface md:max-xl:col-span-2"
      >
        Charges
      </h2>

      <div className="space-y-2">
        <ChargeToggle
          label="Bill discount"
          value={discount}
          onChange={(next) => patchReceipt(id, { discount: next })}
          currency={currency}
        />
        <ChargeToggle
          label="Service Charge"
          value={serviceCharge}
          onChange={(next) => patchReceipt(id, { serviceCharge: next })}
          currency={currency}
        />
        <ChargeToggle
          label="GST / Tax"
          value={gst}
          onChange={(next) => patchReceipt(id, { gst: next })}
          currency={currency}
        />
        <TipControl
          tip={tip}
          onChange={(next) => patchReceipt(id, { tip: next })}
          guidance={resolveTipGuidance({ partySize: people.length, serviceCharge })}
          currency={currency}
        />
      </div>

      <div className="mt-4 space-y-3 border-t border-surface-container-high pt-4 md:max-xl:mt-0 md:max-xl:border-t-0 md:max-xl:pt-3">
        <SummaryTotals
          totals={computeReceiptTotals(receipt, people)}
          charges={receipt}
          currency={currency}
          onRemoveRounding={() => patchReceipt(id, { roundingInput: '' })}
        />
        {/* Under the total and on its right edge, so the two amounts can be compared at a glance. */}
        <div className="flex items-center justify-between gap-3">
          <label
            htmlFor="receipt-total-new"
            className="min-w-0 text-base leading-tight font-semibold text-on-surface"
          >
            Printed total
            {!hasPrintedTotal && (
              <span className="mt-0.5 block text-xs font-normal text-on-surface-variant">
                From the receipt, to check the items against.
              </span>
            )}
          </label>
          <div className="-mr-2.5 flex h-11 w-36 shrink-0 items-center gap-1 field px-2.5">
            <span className="text-sm text-on-surface-variant">{getCurrencySymbol(currency)}</span>
            <FormattedNumberInput
              id="receipt-total-new"
              data-testid="receipt-total-input"
              value={receipt.receiptTotalInput}
              format={(input) => formatMoneyInput(input, currency)}
              onValueChange={(value) => patchReceipt(id, { receiptTotalInput: value })}
              placeholder={formatMoneyAmount(0, currency)}
              className="w-full min-w-0 flex-1 border-none bg-transparent text-right font-headline text-xl font-bold text-on-surface tabular-nums outline-none placeholder:text-outline"
            />
          </div>
        </div>

        <ReconciliationNotice
          reconciliation={resolveReconciliation(receipt, people)}
          currency={currency}
          onApplyFix={(fix) => patchReceipt(id, fix)}
        />
      </div>
    </section>
  );
}
