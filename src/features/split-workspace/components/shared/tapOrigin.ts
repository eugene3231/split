import { useEffect } from 'react';

export interface Point {
  x: number;
  y: number;
}

let lastTap: Point | null = null;
const followers = new Set<HTMLElement>();

/** Where the last tap landed, in viewport coordinates. */
export function getLastTap(): Point | null {
  return lastTap;
}

function clickPoint(event: MouseEvent): Point | null {
  // A click made with the keyboard has no position of its own.
  if (event.detail > 0) return { x: event.clientX, y: event.clientY };
  if (!(event.target instanceof Element)) return null;
  const { left, top, width, height } = event.target.getBoundingClientRect();
  return { x: left + width / 2, y: top + height / 2 };
}

function recordTap(event: MouseEvent) {
  const point = clickPoint(event);
  if (!point) return;
  lastTap = point;
  followers.forEach(placeAtLastTap);
}

function placeAtLastTap({ style }: HTMLElement) {
  if (!lastTap) return;
  style.setProperty('--tap-x', `${lastTap.x}px`);
  style.setProperty('--tap-y', `${lastTap.y}px`);
}

/**
 * A ref for an element whose CSS starts from the last tap. It keeps `--tap-x` and `--tap-y` on that
 * element alone: they are inherited, so on the page root every tap would restyle the whole page.
 */
export function followTap(element: HTMLElement | null) {
  if (!element) return;
  followers.add(element);
  placeAtLastTap(element);
  return () => {
    followers.delete(element);
  };
}

/** Lets motion start where the user tapped. Listens in the capture phase, ahead of React. */
export function useTapOrigin() {
  useEffect(() => {
    document.addEventListener('click', recordTap, { capture: true });
    return () => document.removeEventListener('click', recordTap, { capture: true });
  }, []);
}
