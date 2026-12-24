import { prefersMotion } from '@features/split-workspace/components/shared/motion';

const TEAR_MS = 800;
const DROP_PX = 48;

interface PieceBox {
  left: number;
  top: number;
}

export interface JoinedOffset {
  x: number;
  y: number;
  /** Which way the piece tips as it comes away: -1 left, 1 right. */
  tilt: -1 | 0 | 1;
}

/** How far each piece moves to close the gaps between them, so they read as one sheet. */
export function joinedOffsets(
  boxes: PieceBox[],
  columnGap: number,
  rowGap: number,
): JoinedOffset[] {
  const lefts = [...new Set(boxes.map((box) => box.left))].sort((a, b) => a - b);
  const tops = [...new Set(boxes.map((box) => box.top))].sort((a, b) => a - b);
  const middle = (lefts.length - 1) / 2;

  return boxes.map((box) => {
    const column = lefts.indexOf(box.left);
    const row = tops.indexOf(box.top);
    const fromMiddle = lefts.length > 1 ? column - middle : row % 2 === 0 ? -1 : 1;
    return {
      x: lefts.length > 1 ? (middle - column) * columnGap : 0,
      y: row === 0 ? 0 : -row * rowGap,
      tilt: Math.sign(fromMiddle) as JoinedOffset['tilt'],
    };
  });
}

/** Feeds the pieces out as one sheet, then tears them into place. Returns how to stop it. */
export function tearApart(sheet: HTMLElement | null): (() => void) | undefined {
  if (!sheet || !prefersMotion()) return undefined;

  const pieces = [...sheet.children];
  const { columnGap, rowGap } = getComputedStyle(sheet);
  const offsets = joinedOffsets(
    pieces.map((piece) => piece.getBoundingClientRect()),
    parseFloat(columnGap) || 0,
    parseFloat(rowGap) || 0,
  );

  const animations = pieces.map((piece, index) => {
    const { x, y, tilt } = offsets[index];
    const joined = `translate(${x}px, ${y}px)`;
    return piece.animate?.(
      [
        { transform: `translate(${x}px, ${y - DROP_PX}px)`, opacity: 0, easing: 'ease-out' },
        { transform: joined, opacity: 1, offset: 0.34 },
        { transform: joined, offset: 0.42, easing: 'cubic-bezier(0.2, 0.8, 0.3, 1)' },
        {
          transform: `translate(${-x * 0.6}px, ${10}px) rotate(${tilt}deg)`,
          offset: 0.7,
          easing: 'ease-in-out',
        },
        { transform: 'none', opacity: 1 },
      ],
      { duration: TEAR_MS, fill: 'backwards' },
    );
  });

  return () => animations.forEach((animation) => animation?.cancel());
}
