import { useRef } from 'react';
import type { ReactNode, RefObject } from 'react';
import { AlertDialog } from 'radix-ui';
import { cn } from '@shared/utils/cn';

interface ConfirmDialogProps {
  title: string;
  children: ReactNode;
  confirmLabel: string;
  tone?: 'danger' | 'primary';
  /** Takes focus on close when what opened the dialog is gone by then, as a menu item is. */
  returnFocusRef?: RefObject<HTMLElement | null>;
  onCancel: () => void;
  onConfirm: () => void;
}

export function ConfirmDialog({
  title,
  children,
  confirmLabel,
  tone = 'primary',
  returnFocusRef,
  onCancel,
  onConfirm,
}: ConfirmDialogProps) {
  const openerRef = useRef<Element | null>(null);

  return (
    <AlertDialog.Root open onOpenChange={(open) => !open && onCancel()}>
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="fixed inset-0 z-[70] bg-on-surface/40 motion-safe:animate-fade-in" />
        <AlertDialog.Content
          // Radix returns focus to its own Trigger, which this dialog does not have.
          onOpenAutoFocus={() => {
            openerRef.current = document.activeElement;
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            const target = returnFocusRef?.current ?? openerRef.current;
            if (target instanceof HTMLElement) target.focus();
          }}
          className="fixed top-1/2 left-1/2 z-[70] w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-outline-variant bg-surface-container-lowest p-6 text-on-surface shadow-xl motion-safe:animate-rise-in"
        >
          <AlertDialog.Title className="font-headline text-xl font-bold">{title}</AlertDialog.Title>
          <AlertDialog.Description asChild>
            <div className="mt-3 text-sm text-on-surface-variant">{children}</div>
          </AlertDialog.Description>
          <div className="mt-6 flex justify-end gap-3">
            <AlertDialog.Cancel className="rounded-xl border border-outline-variant px-4 py-2 text-sm font-semibold transition-colors hover:bg-surface-container-high">
              Cancel
            </AlertDialog.Cancel>
            {/* A plain button: Action would also close, which reports a cancel. */}
            <button
              type="button"
              onClick={onConfirm}
              className={cn(
                'rounded-xl px-4 py-2 text-sm font-semibold transition-opacity hover:opacity-90',
                tone === 'danger' ? 'bg-error text-on-error' : 'bg-primary text-on-primary',
              )}
            >
              {confirmLabel}
            </button>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
