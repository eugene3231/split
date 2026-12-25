import type { Person, Receipt } from '@shared/types';
import { describeTreat } from '@features/split-workspace/logic/claim';

/** "Alice's treat" for each treated item on a receipt, by item id. */
export function resolveTreatNotes(
  { items }: Pick<Receipt, 'items'>,
  people: Person[],
): Map<string, string> {
  return new Map(
    items.flatMap((item) => {
      const note = describeTreat(item.assignment, people);
      return note === null ? [] : [[item.id, note] as const];
    }),
  );
}
