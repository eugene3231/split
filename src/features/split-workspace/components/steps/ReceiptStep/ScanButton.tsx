import type { Ref } from 'react';
import { cn } from '@shared/utils/cn';
import { OUTLINED_BUTTON, SOLID_BUTTON } from './buttonStyles';

interface Props {
  ref?: Ref<HTMLButtonElement>;
  onClick: () => void;
  isScanning: boolean;
  loadingMessage: string;
  hasApiKey: boolean;
  /** This photo has been read once, so reading it again is no longer the next step. */
  isScanned: boolean;
  className?: string;
}

export function ScanButton({
  ref,
  onClick,
  isScanning,
  loadingMessage,
  hasApiKey,
  isScanned,
  className,
}: Props) {
  if (isScanning) {
    return (
      <button
        ref={ref}
        type="button"
        data-testid="scan-receipt-btn"
        disabled
        className={cn(
          'relative flex cursor-not-allowed flex-col items-center justify-center gap-2 overflow-hidden rounded-xl bg-surface-container-high px-4 py-4 text-on-surface-variant opacity-50',
          className,
        )}
      >
        <span
          aria-hidden
          data-testid="scan-shimmer"
          className="absolute inset-0 hidden bg-linear-to-r from-transparent via-white/60 to-transparent motion-safe:block motion-safe:animate-scan-sweep"
        />
        <span aria-hidden="true" className="material-symbols-outlined animate-spin text-xl">
          progress_activity
        </span>
        <span className="text-center text-xs font-semibold">{loadingMessage || 'Scanning…'}</span>
      </button>
    );
  }

  return (
    // The scroll margins clear the app bar and the bottom bar.
    <button
      ref={ref}
      type="button"
      data-testid="scan-receipt-btn"
      onClick={onClick}
      className={cn(
        'flex min-h-11 scroll-mt-[calc(var(--app-bar-height)+1rem)] scroll-mb-32 items-center justify-center gap-2 rounded-xl px-3 text-sm font-semibold whitespace-nowrap transition-all active:scale-[0.98]',
        isScanned ? OUTLINED_BUTTON : cn(SOLID_BUTTON, 'min-h-12'),
        className,
      )}
    >
      <span
        aria-hidden="true"
        className={cn('material-symbols-outlined text-xl', isScanned && 'max-sm:hidden!')}
      >
        {hasApiKey ? 'document_scanner' : 'key'}
      </span>
      {!hasApiKey && 'Add Gemini key to scan'}
      {hasApiKey && (isScanned ? 'Scan again' : 'Scan receipt')}
    </button>
  );
}
