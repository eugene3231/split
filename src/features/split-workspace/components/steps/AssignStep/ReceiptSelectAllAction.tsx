import { useState } from 'react';
import { Checkbox } from 'radix-ui';
import type { ClaimSection } from '@features/split-workspace/logic/claim';
import { useReceiptStore } from '@features/split-workspace/stores/receiptStore';
import { setPersonOnEveryItem } from '@features/split-workspace/logic/assignmentInteraction';
import { ConfirmDialog } from '@features/split-workspace/components/shared/ConfirmDialog';
import { ClaimCheckMark } from './ClaimCheckMark';

interface Props {
  section: ClaimSection;
  personId: string;
  personName: string;
}

export function ReceiptSelectAllAction({ section, personId, personName }: Props) {
  const updateItems = useReceiptStore((state) => state.updateItems);
  const setSelected = (selected: boolean) =>
    updateItems(section.receiptId, (items) => setPersonOnEveryItem(items, personId, selected));
  const [confirming, setConfirming] = useState(false);
  const checked =
    section.activeSelection === 'some' ? 'indeterminate' : section.activeSelection === 'all';

  const deselectAll = () => {
    setSelected(false);
    setConfirming(false);
  };

  return (
    <>
      <Checkbox.Root
        aria-label={`Select all items on ${section.name}`}
        checked={checked}
        disabled={section.items.every((item) => item.isLocked)}
        onCheckedChange={(next) => {
          if (next === true) setSelected(true);
          else if (section.activeHasCustomShare) setConfirming(true);
          else deselectAll();
        }}
        className="flex h-full w-full items-center justify-center"
      >
        <ClaimCheckMark checked={checked} />
      </Checkbox.Root>
      {confirming && (
        <ConfirmDialog
          title="Deselect all items?"
          confirmLabel="Deselect all"
          onCancel={() => setConfirming(false)}
          onConfirm={deselectAll}
        >
          This removes {personName} from every item on {section.name}, including the shares you set
          for them.
        </ConfirmDialog>
      )}
    </>
  );
}
