import type { CSSProperties } from 'react';
import type { ClaimChip } from '@features/split-workspace/logic/claim';
import { CheckIcon } from '@features/split-workspace/components/shared/CheckIcon';
import { PersonAvatar } from '@features/split-workspace/components/shared/PersonAvatar';
import { personColor } from '@shared/utils/personColors';
import { cn } from '@shared/utils/cn';

interface Props {
  chip: ClaimChip;
  disabled: boolean;
  onToggle: () => void;
  testId: string;
}

/** A faint tint and an outline in the person's colour. Tailwind can't build either from a runtime hex. */
function selectedStyle(color: string): CSSProperties {
  return {
    backgroundColor: `color-mix(in oklab, ${color} 8%, var(--color-surface-container-lowest))`,
    borderColor: `color-mix(in oklab, ${color} 55%, transparent)`,
  };
}

/** Fills its grid cell, so a tap that adds or changes an amount never moves another chip. */
export function PersonChip({ chip, disabled, onToggle, testId }: Props) {
  const { person, selected } = chip;
  const color = personColor(person.colorIndex);

  return (
    <button
      type="button"
      title={person.name}
      aria-pressed={selected}
      disabled={disabled}
      data-testid={testId}
      onClick={onToggle}
      className={cn(
        'flex h-12 min-w-0 items-center gap-2 rounded-xl border py-1 pr-2 pl-1 text-left transition-colors',
        selected
          ? 'text-on-surface'
          : 'border-surface-container-highest bg-surface-container-lowest text-on-surface-variant enabled:hover:border-outline-variant enabled:hover:text-on-surface disabled:opacity-40',
      )}
      style={selected ? selectedStyle(color) : undefined}
    >
      <PersonAvatar
        name={person.name}
        colorIndex={person.colorIndex}
        className="h-8 w-8 shrink-0"
      />
      <span className="min-w-0 flex-1 leading-tight">
        <span className="block truncate text-sm font-semibold">{person.shortName}</span>
        {chip.selected && (
          <span className="block truncate text-xs text-on-surface-variant tabular-nums motion-safe:animate-fade-in">
            {chip.amountLabel}
          </span>
        )}
      </span>
      {selected && (
        <span className="shrink-0 motion-safe:animate-pop-in" style={{ color }}>
          <CheckIcon className="h-4 w-4" />
        </span>
      )}
    </button>
  );
}
