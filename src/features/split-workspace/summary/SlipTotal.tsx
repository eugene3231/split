import type { CSSProperties } from 'react';
import { cn } from '@shared/utils/cn';

interface Props {
  children: string;
  className?: string;
}

/** The stressed total on a slip. It shrinks rather than run off the paper, so set
 *  `--fit-size` and `--fit-inset` as `fit-total` describes. */
export function SlipTotal({ children, className }: Props) {
  return (
    <span
      className={cn('double-height fit-total leading-[0.85]', className)}
      style={{ '--chars': children.length } as CSSProperties}
    >
      {children}
    </span>
  );
}
