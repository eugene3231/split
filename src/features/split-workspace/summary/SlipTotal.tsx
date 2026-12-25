import type { CSSProperties } from 'react';
import { cn } from '@shared/utils/cn';

interface Props {
  children: string;
  className?: string;
}

/** The total on a slip. It shrinks rather than run off the paper, so set
 *  `--fit-size` and `--fit-inset` as `fit-total` describes. */
export function SlipTotal({ children, className }: Props) {
  return (
    <span
      className={cn(
        'font-headline fit-total leading-none font-bold tracking-tight tabular-nums',
        className,
      )}
      style={{ '--chars': children.length } as CSSProperties}
    >
      {children}
    </span>
  );
}
