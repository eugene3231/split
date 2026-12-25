import { formatCurrencyFromCents } from '@shared/logic/core/money';
import { CheckIcon } from './CheckIcon';
import type {
  Reconciliation,
  ReconciliationFix,
} from '@features/split-workspace/logic/reconciliation';
import type { CurrencyCode } from '@shared/constants';

interface Props {
  reconciliation: Reconciliation;
  currency: CurrencyCode;
  onApplyFix: (fix: ReconciliationFix) => void;
}

export function ReconciliationNotice({ reconciliation, currency, onApplyFix }: Props) {
  const { cents: reconciliationCents, fix } = reconciliation;
  if (reconciliationCents === null) return null;

  const isMatch = reconciliationCents === 0;
  const isOver = reconciliationCents > 0;

  if (isMatch) {
    return (
      <p className="flex items-center justify-end gap-1.5 text-sm font-semibold text-secondary">
        <CheckIcon className="h-4 w-4 motion-safe:animate-pop-in" />
        Totals match!
      </p>
    );
  }

  // Stacked in the receipt step's narrow panel; one row where the summary gives it the width.
  return (
    <div className="@container">
      <div className="flex flex-col gap-3 rounded-xl bg-error-container/45 px-3.5 py-3 @2xl:flex-row @2xl:items-center @2xl:justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full bg-error text-on-error">
            <span aria-hidden="true" className="material-symbols-outlined text-base!">
              priority_high
            </span>
          </div>
          <div className="min-w-0">
            <p className="text-sm leading-tight font-semibold text-on-error-container">
              Mismatch found ({formatCurrencyFromCents(Math.abs(reconciliationCents), currency)})
            </p>
            <p className="mt-0.5 text-xs text-on-error-container/80">
              {isOver
                ? 'Computed total is lower than receipt.'
                : 'Computed total is higher than receipt.'}
            </p>
          </div>
        </div>
        {/* The discount button stays up even when no discount can close the gap (#193). */}
        <button
          type="button"
          data-testid={isOver ? 'add-rounding-reconcile-btn' : 'apply-discount-reconcile-btn'}
          onClick={() => {
            if (fix) onApplyFix(fix);
          }}
          className="min-h-10 w-full rounded-lg bg-on-error-container px-4 py-2 text-sm font-semibold text-on-primary transition-opacity hover:opacity-90 @2xl:w-auto @2xl:whitespace-nowrap"
        >
          {isOver
            ? `Add ${formatCurrencyFromCents(reconciliationCents, currency)} as rounding`
            : 'Apply a discount to match'}
        </button>
      </div>
    </div>
  );
}
