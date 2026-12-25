import { useLayoutEffect, useRef } from 'react';
import { formatCurrencyFromCents } from '@shared/logic/core/money';
import { prefersMotion } from './motion';
import type { CurrencyCode } from '@shared/constants';

const DURATION_MS = 400;

interface Props {
  cents: number;
  currency: CurrencyCode;
  className?: string;
}

/** An amount that counts from its last value to the new one instead of jumping. For one person's
 *  amount only: give it a `key` when the person can change, or it counts from someone else's. */
export function CountUpAmount({ cents, currency, className }: Props) {
  const ref = useRef<HTMLSpanElement>(null);
  const shownCents = useRef(cents);

  // Layout effect, so the count covers the new amount before the browser paints it.
  useLayoutEffect(() => {
    const element = ref.current;
    const from = shownCents.current;
    if (!element || from === cents || !prefersMotion()) {
      shownCents.current = cents;
      return;
    }

    const show = (value: number) => {
      shownCents.current = value;
      element.dataset.counting = formatCurrencyFromCents(value, currency);
    };
    show(from);
    let start: number | null = null;
    let frame = 0;
    const tick = (now: number) => {
      // Timed from the first frame: performance.now() can already be ahead of a frame's own time.
      start ??= now;
      const progress = Math.min(1, (now - start) / DURATION_MS);
      if (progress === 1) {
        shownCents.current = cents;
        delete element.dataset.counting;
        return;
      }
      show(Math.round(from + (cents - from) * (1 - (1 - progress) ** 3)));
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(frame);
      delete element.dataset.counting;
    };
  }, [cents, currency]);

  return (
    <span ref={ref} className={className}>
      {formatCurrencyFromCents(cents, currency)}
    </span>
  );
}
