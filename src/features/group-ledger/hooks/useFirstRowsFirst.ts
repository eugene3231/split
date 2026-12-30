import { useDeferredValue } from 'react';
import type { MyGroup } from '@features/group-ledger/hooks/useGroup';
import { browserRestoresScroll } from '@shared/routing';

/** More rows than a tall screen holds. */
const FIRST_ROWS = 40;

/**
 * The group with only the first rows of a long list, then all of them right after, so a screen
 * shows without waiting for the rows far below it. When the browser is about to restore the
 * scroll position, on Back or a reload, they all come at once, or the page would be too short.
 *
 * Draw the list in a `memo` component, so a change draws it once, in the background.
 */
export function useFirstRowsFirst(group: MyGroup, list: 'entries' | 'activity'): MyGroup {
  const { ledger } = group;
  const atOnce = ledger[list].length <= FIRST_ROWS || browserRestoresScroll();
  return useDeferredValue(
    group,
    atOnce ? group : { ...group, ledger: { ...ledger, [list]: ledger[list].slice(0, FIRST_ROWS) } },
  );
}
