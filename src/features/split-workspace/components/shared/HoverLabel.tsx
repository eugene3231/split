import type { ReactNode } from 'react';
import { cn } from '@shared/utils/cn';
import { useLongPress } from './useLongPress';

interface Props {
  label: string;
  testId?: string;
  children: ReactNode;
}

/** Shows a label above its children on hover or a tap, or on a long press on touch screens. */
export function HoverLabel({ label, testId, children }: Props) {
  const { pressed, toggle, handlers } = useLongPress();

  return (
    <span
      className="relative flex select-none [-webkit-touch-callout:none]"
      {...handlers}
      onClick={toggle}
    >
      {children}
      <span
        aria-hidden
        data-testid={testId}
        className={cn(
          'pointer-events-none absolute bottom-full left-1/2 z-10 mb-1.5 -translate-x-1/2 rounded-lg bg-inverse-surface px-2 py-1 text-xs font-semibold whitespace-nowrap text-inverse-on-surface opacity-0',
          pressed && 'opacity-100',
        )}
      >
        {label}
      </span>
    </span>
  );
}
