import { BASE_CURRENCY, type CurrencyCode } from '@shared/constants';
import { Icon } from '@features/split-workspace/components/shared/Icon';

interface Props {
  currencies: CurrencyCode[];
}

export function MixedCurrencyNote({ currencies }: Props) {
  return (
    <p className="flex items-center gap-1.5 text-xs text-on-surface-variant">
      <Icon name="info" aria-hidden className="text-sm" />
      Totals are converted to {BASE_CURRENCY} because your receipts mix{' '}
      {new Intl.ListFormat('en', { type: 'conjunction' }).format(currencies)}.
    </p>
  );
}
