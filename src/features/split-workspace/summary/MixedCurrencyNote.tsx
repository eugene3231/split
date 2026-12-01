import { BASE_CURRENCY, type CurrencyCode } from '@shared/constants';

interface Props {
  currencies: CurrencyCode[];
}

export function MixedCurrencyNote({ currencies }: Props) {
  return (
    <p className="flex items-center gap-1.5 text-xs text-on-surface-variant">
      <span aria-hidden="true" className="material-symbols-outlined text-sm">
        info
      </span>
      Totals are converted to {BASE_CURRENCY} because your receipts mix{' '}
      {new Intl.ListFormat('en', { type: 'conjunction' }).format(currencies)}.
    </p>
  );
}
