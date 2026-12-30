import type { Person } from '@shared/types';
import { PersonAvatar } from '@features/split-workspace/components/shared/PersonAvatar';
import { cn } from '@shared/utils/cn';
import { Icon } from '@features/split-workspace/components/shared/Icon';

interface Props {
  person: Person;
  colorIndex: number;
  isLeaving: boolean;
  onRemove: () => void;
  onLeft: () => void;
}

/** Only the × removes someone. On the Items step a tap on a name picks that person. */
export function PersonRow({ person, colorIndex, isLeaving, onRemove, onLeft }: Props) {
  return (
    <li
      data-testid={`person-row-${person.id}`}
      onAnimationEnd={(event) => {
        if (event.target === event.currentTarget && event.animationName === 'row-out') onLeft();
      }}
      className={cn(
        'flex h-14 items-center gap-3 overflow-hidden pr-1.5 pl-4 md:pr-2.5 md:pl-5',
        isLeaving ? 'motion-safe:animate-row-out' : 'motion-safe:animate-row-in',
      )}
    >
      <PersonAvatar name={person.name} colorIndex={colorIndex} className="h-8 w-8" />
      <span title={person.name} className="min-w-0 flex-1 truncate font-semibold text-on-surface">
        {person.name}
      </span>
      <button
        type="button"
        data-testid={`remove-person-${person.id}`}
        aria-label={`Remove ${person.name}`}
        disabled={isLeaving}
        onClick={onRemove}
        className="flex size-11 shrink-0 items-center justify-center rounded-xl text-outline transition-colors hover:bg-error-container/50 hover:text-error focus-visible:text-error"
      >
        <Icon name="close" aria-hidden className="text-xl!" />
      </button>
    </li>
  );
}
