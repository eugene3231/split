import { ToggleGroup } from 'radix-ui';
import type { ChargeState } from '@shared/types';
import type { CurrencyCode } from '@shared/constants';
import { ChargeToggle } from '@features/split-workspace/components/shared/ChargeToggle';
import {
  TIP_PERCENTS,
  selectedTipPercent,
  type TipGuidance,
} from '@features/split-workspace/logic/tipGuidance';

interface Props {
  tip: ChargeState;
  onChange: (next: ChargeState) => void;
  guidance: TipGuidance;
  currency: CurrencyCode;
}

export function TipControl({ tip, onChange, guidance, currency }: Props) {
  const handleChange = (next: ChargeState) => {
    const isSwitchedOnBlank =
      next.enabled && !tip.enabled && next.mode === 'percent' && next.percentInput.trim() === '';
    onChange(isSwitchedOnBlank ? { ...next, percentInput: guidance.suggestedPercent } : next);
  };

  return (
    <div>
      <ChargeToggle label="Tip" value={tip} onChange={handleChange} currency={currency} />

      {tip.enabled && (
        <div className="mt-1 space-y-2">
          <ToggleGroup.Root
            type="single"
            aria-label="Common tips"
            value={selectedTipPercent(tip) ?? ''}
            onValueChange={(percent) =>
              percent && onChange({ ...tip, mode: 'percent', percentInput: percent })
            }
            className="grid grid-cols-4 rounded-xl bg-surface-container p-0.5 sm:p-1"
          >
            {TIP_PERCENTS.map((percent) => (
              <ToggleGroup.Item
                key={percent}
                value={percent}
                className="h-9 rounded-lg text-xs font-bold text-on-surface-variant tabular-nums transition-colors hover:text-on-surface data-[state=on]:bg-surface-container-lowest data-[state=on]:text-on-surface data-[state=on]:shadow-sm sm:h-8"
              >
                {percent}%
              </ToggleGroup.Item>
            ))}
          </ToggleGroup.Root>
          <p className="text-xs text-on-surface-variant" data-testid="tip-hint">
            {guidance.hint}
          </p>
        </div>
      )}
    </div>
  );
}
