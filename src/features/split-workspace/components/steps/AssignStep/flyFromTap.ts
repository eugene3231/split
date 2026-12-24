import { prefersMotion } from '@features/split-workspace/components/shared/motion';
import { getLastTap } from '@features/split-workspace/components/shared/tapOrigin';

const FLIGHT_MS = 460;
const ARC_PX = 28;

/** Ref for an avatar that just joined an item: it flies there from the tap that added it. */
export function flyFromTap(element: HTMLElement | null) {
  const tap = getLastTap();
  if (!element || !tap || !prefersMotion()) return;

  const { left, top, height } = element.getBoundingClientRect();
  const x = tap.x - left;
  const y = tap.y - (top + height / 2);
  element.animate?.(
    [
      { transform: `translate(${x}px, ${y}px) scale(2)`, opacity: 1 },
      { transform: `translate(${x / 2}px, ${y / 2 - ARC_PX}px) scale(1.7)`, opacity: 1 },
      { transform: 'none', opacity: 1 },
    ],
    { duration: FLIGHT_MS, easing: 'cubic-bezier(0.3, 0, 0.2, 1)' },
  );
}
