import type { ReactNode } from 'react';
import { ReceiptSharingAction } from './ReceiptSharingAction';

interface Props {
  receiptId: string;
  name: string;
  /** What sits left of the heading, in the same column as each row's leading mark. */
  leading: ReactNode;
  heading: ReactNode;
  children: ReactNode;
}

export function ReceiptClaimSection({ receiptId, name, leading, heading, children }: Props) {
  return (
    <section
      aria-label={name}
      data-testid={`claim-section-${receiptId}`}
      className="slip shadow-[0_10px_24px_-10px_rgb(27_33_48/0.14)]"
    >
      <div className="sticky top-(--app-bar-height) z-10 flex flex-wrap items-center justify-between gap-2 rounded-t-md border-b border-surface-container-high bg-surface-container-lowest px-4 pt-3 pb-2">
        <span className="-mr-0.5 -ml-1.5 flex h-9 w-9 shrink-0 items-center justify-center md:-ml-2.5">
          {leading}
        </span>
        {heading}
        <ReceiptSharingAction receiptId={receiptId} />
      </div>
      <ul className="divide-y divide-surface-container-high px-4">{children}</ul>
    </section>
  );
}
