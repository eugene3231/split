import { cn } from '@shared/utils/cn';

interface Props {
  receiptId: string;
  leftCount: number;
  className?: string;
}

export function ReceiptLeftPill({ receiptId, leftCount, className }: Props) {
  if (leftCount === 0) return null;
  return (
    <span
      data-testid={`claim-section-left-${receiptId}`}
      className={cn(
        'shrink-0 rounded-full bg-warning-container px-2.5 py-1 text-xs font-bold text-on-warning-container tabular-nums',
        className,
      )}
    >
      {leftCount} left
    </span>
  );
}
