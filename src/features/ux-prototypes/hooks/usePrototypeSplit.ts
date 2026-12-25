import { useState } from 'react';
import { computeSplit } from '@features/split-workspace/logic/split/split';
import {
  PROTOTYPE_CHARGES,
  countUnassigned,
  setAssignees,
  toEditableItems,
  toggleAssignee,
  type PrototypeReceipt,
} from '@features/ux-prototypes/logic/prototypeReceipt';

export function usePrototypeSplit(receipt: PrototypeReceipt) {
  const [assignments, setAssignments] = useState(receipt.initialAssignments);

  const split = computeSplit(
    { items: toEditableItems(receipt.items, assignments), ...PROTOTYPE_CHARGES },
    receipt.people,
  );

  return {
    receiptName: receipt.name,
    people: receipt.people,
    items: receipt.items,
    assignments,
    split,
    unassignedCount: countUnassigned(receipt.items, assignments),
    toggle: (itemId: string, personId: string) =>
      setAssignments((current) => toggleAssignee(current, itemId, personId)),
    assign: (itemId: string, personIds: string[]) =>
      setAssignments((current) => setAssignees(current, itemId, personIds)),
  };
}
