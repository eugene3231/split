import { cn } from '@shared/utils/cn';
import type { ClaimPerson } from '@features/split-workspace/logic/claim';
import { PersonAvatar } from '@features/split-workspace/components/shared/PersonAvatar';
import { CountUpAmount } from '@features/split-workspace/components/shared/CountUpAmount';
import { prefersMotion } from '@features/split-workspace/components/shared/motion';
import type { CurrencyCode } from '@shared/constants';

interface Props {
  people: ClaimPerson[];
  onSelect: (personId: string) => void;
  layout: 'row' | 'column';
  currency: CurrencyCode;
  className?: string;
}

function scrollIntoRail(element: HTMLButtonElement | null) {
  element?.scrollIntoView?.({
    behavior: prefersMotion() ? 'smooth' : 'auto',
    block: 'nearest',
    inline: 'center',
  });
}

export function ClaimPeopleRail({ people, onSelect, layout, currency, className }: Props) {
  return (
    <div
      role="group"
      aria-label="Whose items"
      className={cn('flex gap-2', layout === 'column' && 'flex-col', className)}
    >
      {people.map((person) => (
        <button
          key={person.id}
          ref={person.isActive ? scrollIntoRail : undefined}
          type="button"
          title={person.name}
          aria-pressed={person.isActive}
          data-testid={`claim-person-${person.id}`}
          onClick={() => onSelect(person.id)}
          className={cn(
            'flex shrink-0 items-center gap-3 rounded-xl py-1.5 pr-3.5 pl-1.5 text-left transition-[background-color,scale] active:scale-95',
            layout === 'column' && 'w-full',
            person.isActive
              ? layout === 'row'
                ? 'bg-surface-container-lowest shadow-[0_1px_2px_rgb(27_33_48/0.08),0_6px_14px_-4px_rgb(27_33_48/0.14)]'
                : 'bg-surface-container'
              : 'text-on-surface-variant hover:bg-on-surface/5 hover:text-on-surface',
          )}
        >
          <PersonAvatar name={person.name} colorIndex={person.colorIndex} className="h-8 w-8" />
          <span className="min-w-12 flex-1 leading-tight">
            <span
              className={cn(
                'block truncate text-sm',
                person.isActive ? 'font-bold' : 'font-semibold',
                layout === 'row' && 'max-w-32',
              )}
            >
              {layout === 'row' ? person.shortName : person.name}
            </span>
            <CountUpAmount
              cents={person.totalCents}
              currency={currency}
              className="block text-xs text-on-surface-variant tabular-nums"
            />
          </span>
        </button>
      ))}
    </div>
  );
}
