import { useState } from 'react';
import type { AssignmentCommand } from '@features/split-workspace/logic/assignmentInteraction';
import type { ClaimPerson, ClaimSection } from '@features/split-workspace/logic/claim';
import type { SlideDirection } from '@features/split-workspace/hooks/useSlideDirection';
import { ClaimItemRow } from './ClaimItemRow';
import { ReceiptClaimSection } from './ReceiptClaimSection';
import { ReceiptPersonHeading } from './ReceiptPersonHeading';
import { ReceiptSelectAllAction } from './ReceiptSelectAllAction';

interface Props {
  sections: ClaimSection[];
  activePerson: ClaimPerson;
  people: ClaimPerson[];
  direction: SlideDirection;
  onCommand: (receiptId: string, itemId: string, command: AssignmentCommand) => void;
}

export function PersonClaimList({ sections, activePerson, people, direction, onCommand }: Props) {
  // Kept with the person it was opened for, so it closes when the turn moves on.
  const [adjusting, setAdjusting] = useState<{ personId: string; itemId: string } | null>(null);

  return sections.map((section) => (
    <ReceiptClaimSection
      key={section.receiptId}
      receiptId={section.receiptId}
      name={section.name}
      leading={
        <ReceiptSelectAllAction
          section={section}
          personId={activePerson.id}
          personName={activePerson.shortName}
        />
      }
      heading={
        <ReceiptPersonHeading section={section} person={activePerson} direction={direction} />
      }
    >
      {section.items.map((item) => {
        const adjust = () => setAdjusting({ personId: activePerson.id, itemId: item.id });
        const apply = (command: AssignmentCommand) =>
          onCommand(section.receiptId, item.id, command);
        return (
          <ClaimItemRow
            key={item.id}
            item={item}
            personName={activePerson.shortName}
            isAdjusting={adjusting?.personId === activePerson.id && adjusting.itemId === item.id}
            onAdjust={adjust}
            onToggle={() => {
              adjust();
              apply({
                type: 'toggle-person',
                personId: activePerson.id,
                checked: !item.claimedByActive,
              });
            }}
            onStepShare={(step) => apply({ type: 'step-share', personId: activePerson.id, step })}
            onSetShare={(input) => apply({ type: 'set-share', personId: activePerson.id, input })}
            onSplitEvenly={() =>
              apply({ type: 'split-evenly', personIds: people.map((person) => person.id) })
            }
            onTakeAlone={() => apply({ type: 'only-person', personId: activePerson.id })}
            onTreat={() => apply({ type: 'treat', personId: activePerson.id })}
          />
        );
      })}
    </ReceiptClaimSection>
  ));
}
