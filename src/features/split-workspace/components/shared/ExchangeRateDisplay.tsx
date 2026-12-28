import { getEffectiveRate } from '@features/split-workspace/logic/exchangeRates';
import { useState } from 'react';
import { BASE_CURRENCY, type CurrencyCode } from '@shared/constants';
import { useReceiptStore } from '@features/split-workspace/stores/receiptStore';
import { useCurrencyStore } from '@features/split-workspace/stores/currencyStore';
import { formatExchangeRate } from '@shared/logic/core/money';
import {
  flipRateDirection,
  parseRateInput,
  resolveReadableRateDirection,
  type RateDirection,
} from '@features/split-workspace/logic/exchangeRateDisplay';

interface Props {
  receiptId: string;
  currency: CurrencyCode;
  exchangeRateOverride: number | null;
}

export function ExchangeRateDisplay({ receiptId, currency, exchangeRateOverride }: Props) {
  const patchReceipt = useReceiptStore((s) => s.patchReceipt);
  const exchangeRates = useCurrencyStore((s) => s.exchangeRates);
  const [isFlipped, setIsFlipped] = useState(false);
  // The rate and direction as they were when the field opened, so a live rate that arrives
  // during the edit does not change either.
  const [editing, setEditing] = useState<{ direction: RateDirection; rate: number } | null>(null);
  // Null until something is typed, so opening the field and leaving it keeps the rate as it was.
  const [typedRate, setTypedRate] = useState<string | null>(null);

  const effectiveRate = getEffectiveRate(currency, exchangeRates, exchangeRateOverride);
  const isOverridden = exchangeRateOverride !== null;
  const readableDirection = resolveReadableRateDirection(effectiveRate);
  const restingDirection = isFlipped ? flipRateDirection(readableDirection) : readableDirection;
  const direction = editing?.direction ?? restingDirection;
  const [fromCurrency, toCurrency, shownRate] =
    direction === 'forward'
      ? [currency, BASE_CURRENCY, effectiveRate]
      : [BASE_CURRENCY, currency, 1 / effectiveRate];

  const startEditing = () => {
    setTypedRate(null);
    setEditing({ direction, rate: shownRate });
  };

  const commitEdit = () => {
    const forwardRate = typedRate === null ? null : parseRateInput(typedRate, direction);
    if (forwardRate !== null) {
      patchReceipt(receiptId, { exchangeRateOverride: forwardRate });
    }
    setEditing(null);
  };

  const resetToAuto = () => {
    patchReceipt(receiptId, { exchangeRateOverride: null });
    setEditing(null);
  };

  const inputClass =
    'w-20 bg-surface-container border border-primary rounded px-1 text-on-surface text-xs focus:outline-none';
  const buttonClass =
    'font-semibold text-on-surface hover:text-primary transition-colors underline decoration-dashed px-1 py-0.5 rounded border border-transparent hover:border-outline-variant';

  return (
    <div className="flex items-center gap-2 text-xs text-on-surface-variant">
      <span className="material-symbols-outlined text-sm">currency_exchange</span>
      <span className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => setIsFlipped((flipped) => !flipped)}
          aria-label={`Show the rate as 1 ${toCurrency} in ${fromCurrency}`}
          className="rounded transition-colors hover:text-on-surface"
        >
          1 {fromCurrency} =
        </button>
        {editing ? (
          <input
            type="number"
            step="any"
            min="0"
            value={typedRate ?? editing.rate.toFixed(6).replace(/\.?0+$/, '')}
            onChange={(e) => setTypedRate(e.target.value)}
            onBlur={commitEdit}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitEdit();
              if (e.key === 'Escape') setEditing(null);
            }}
            className={inputClass}
            autoFocus
          />
        ) : (
          <button type="button" onClick={startEditing} className={buttonClass}>
            {formatExchangeRate(shownRate)} {toCurrency}
          </button>
        )}
      </span>
      {isOverridden ? (
        <>
          <span className="rounded bg-warning-container px-1.5 py-0.5 text-xs font-semibold text-on-warning-container">
            Manual
          </span>
          <button
            type="button"
            onClick={resetToAuto}
            className="text-xs text-on-surface-variant transition-colors hover:text-primary"
            title="Reset to auto rate"
          >
            <span className="material-symbols-outlined text-sm">refresh</span>
          </button>
        </>
      ) : (
        <span className="rounded bg-secondary-container/50 px-1.5 py-0.5 text-xs font-semibold text-on-secondary-container">
          Auto
        </span>
      )}
    </div>
  );
}
