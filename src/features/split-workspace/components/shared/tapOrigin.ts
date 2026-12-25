import { useEffect } from 'react';

export interface Point {
  x: number;
  y: number;
}

let lastTap: Point | null = null;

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
  const { style } = document.documentElement;
  style.setProperty('--tap-x', `${point.x}px`);
  style.setProperty('--tap-y', `${point.y}px`);
}

/** Lets motion start where the user tapped. Listens in the capture phase, ahead of React. */
export function useTapOrigin() {
  useEffect(() => {
    document.addEventListener('click', recordTap, { capture: true });
    return () => document.removeEventListener('click', recordTap, { capture: true });
  }, []);
}
