import { useDeferredValue } from 'react';
import type { MyLedger } from '@features/group-ledger/domain/types';
import { browserRestoresScroll } from '@shared/routing';

/** More rows than a tall screen holds. */
const FIRST_ROWS = 40;

/**
 * The ledger with only the first rows of a long list, then all of them right after, so a screen
 * shows without waiting for the rows far below it. When the browser is about to restore the
 * scroll position, on Back or a reload, they all come at once, or the page would be too short.
 *
 * Draw the list, or each of its rows, in a `memo` component, so a change draws it once, in the
 * background.
 */
export function useFirstRowsFirst(ledger: MyLedger, list: 'entries' | 'activity'): MyLedger {
  const atOnce = ledger[list].length <= FIRST_ROWS || browserRestoresScroll();
  return useDeferredValue(
    ledger,
    atOnce ? ledger : { ...ledger, [list]: ledger[list].slice(0, FIRST_ROWS) },
  );
}
