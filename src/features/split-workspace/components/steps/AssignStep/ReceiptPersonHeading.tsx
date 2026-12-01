import type { ClaimPerson, ClaimSection } from '@features/split-workspace/logic/claim';
import type { SlideDirection } from '@features/split-workspace/hooks/useSlideDirection';
import { PersonAvatar } from '@features/split-workspace/components/shared/PersonAvatar';
import { SlideIn } from '@features/split-workspace/components/shared/SlideIn';
import { ReceiptLeftPill } from './ReceiptLeftPill';

interface Props {
  section: ClaimSection;
  person: ClaimPerson;
  direction: SlideDirection;
}

/** Whose items the rows tick, kept beside them by the sticky receipt header. */
export function ReceiptPersonHeading({ section, person, direction }: Props) {
  const title = `${person.shortName}'s items`;

  return (
    <SlideIn
      key={person.id}
      direction={direction}
      data-testid={`claim-heading-${section.receiptId}`}
      className="min-w-0 flex-1"
    >
      <div className="flex items-center gap-1.5">
        <PersonAvatar
          name={person.name}
          colorIndex={person.colorIndex}
          className="h-5 w-5 text-[11px]"
        />
        <h2
          aria-label={`${title} on ${section.name}`}
          title={title}
          className="min-w-0 truncate font-headline text-[0.9375rem] leading-5 font-bold sm:text-lg sm:leading-5"
        >
          {title}
        </h2>
      </div>
      <div className="flex items-center gap-1.5">
        <span className="min-w-0 truncate text-xs text-on-surface-variant">{section.name}</span>
        <ReceiptLeftPill
          receiptId={section.receiptId}
          leftCount={section.leftCount}
          className="px-2 py-0 text-[11px] leading-4"
        />
      </div>
    </SlideIn>
  );
}
