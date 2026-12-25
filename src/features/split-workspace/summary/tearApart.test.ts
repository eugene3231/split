import { afterEach, describe, expect, it, vi } from 'vitest';
import { joinedOffsets, tearApart } from './tearApart';

const allowMotion = (matches: boolean) => vi.stubGlobal('matchMedia', () => ({ matches }));

describe('joinedOffsets', () => {
  it('closes the gaps toward the middle of a row, and tips the outer pieces away', () => {
    const row = [0, 420, 840].map((left) => ({ left, top: 0 }));

    expect(joinedOffsets(row, 20, 28)).toEqual([
      { x: 20, y: 0, tilt: -1 },
      { x: 0, y: 0, tilt: 0 },
      { x: -20, y: 0, tilt: 1 },
    ]);
  });

  it('closes a column upward, and tips its pieces to alternate sides', () => {
    const column = [0, 300, 600].map((top) => ({ left: 0, top }));

    expect(joinedOffsets(column, 20, 28)).toEqual([
      { x: 0, y: 0, tilt: -1 },
      { x: 0, y: -28, tilt: 1 },
      { x: 0, y: -56, tilt: -1 },
    ]);
  });

  it('leaves one person’s piece where it is', () => {
    expect(joinedOffsets([{ left: 0, top: 0 }], 20, 28)).toEqual([{ x: 0, y: 0, tilt: -1 }]);
  });
});

describe('tearApart', () => {
  afterEach(() => vi.unstubAllGlobals());

  function sheetOf(count: number) {
    const sheet = document.createElement('div');
    const cancel = vi.fn();
    const animate = vi.fn(() => ({ cancel }) as unknown as Animation);
    for (let index = 0; index < count; index += 1) {
      const piece = document.createElement('div');
      piece.animate = animate;
      sheet.append(piece);
    }
    return { sheet, animate, cancel };
  }

  it('moves every piece, and stops them all when the summary closes', () => {
    allowMotion(true);
    const { sheet, animate, cancel } = sheetOf(3);

    const stop = tearApart(sheet);
    expect(animate).toHaveBeenCalledTimes(3);

    stop?.();
    expect(cancel).toHaveBeenCalledTimes(3);
  });

  it('leaves the pieces in place when motion is not allowed', () => {
    allowMotion(false);
    const { sheet, animate } = sheetOf(3);

    tearApart(sheet);

    expect(animate).not.toHaveBeenCalled();
  });
});
