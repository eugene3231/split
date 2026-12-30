import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { MyGroup } from '@features/group-ledger/hooks/useGroup';
import { navigate, useRoute } from '@shared/routing';
import { useFirstRowsFirst } from './useFirstRowsFirst';

function groupOf(rows: number): MyGroup {
  return {
    ledger: { entries: Array.from({ length: rows }, (_, index) => index) },
  } as unknown as MyGroup;
}

/** How many rows each draw got, from the first on. */
function rowsPerDraw(rows: number): number[] {
  const drawn: number[] = [];
  const group = groupOf(rows);
  renderHook(() => {
    drawn.push(useFirstRowsFirst(group, 'entries').ledger.entries.length);
  });
  return drawn;
}

const openFromHome = () => act(() => navigate({ kind: 'group', groupId: 'g1' }));

afterEach(() => window.history.replaceState(null, '', '/'));

describe('useFirstRowsFirst', () => {
  it('opens a long list with 40 rows, then hands over all of them', () => {
    openFromHome();

    expect(rowsPerDraw(900)).toEqual([40, 900]);
  });

  it('opens a short list whole', () => {
    openFromHome();

    expect(rowsPerDraw(39)[0]).toBe(39);
  });

  it('gives every row at once on Back, so the browser can restore the scroll position', () => {
    const { unmount } = renderHook(() => useRoute());
    openFromHome();
    act(() => {
      window.dispatchEvent(new PopStateEvent('popstate'));
    });

    expect(rowsPerDraw(900)[0]).toBe(900);
    unmount();
  });
});
