import { useId, useRef } from 'react';
import { cn } from '@shared/utils/cn';
import type { SummaryExportState } from './useSummaryExport';

interface PrimaryExportButtonProps {
  exportState: SummaryExportState;
  canShareImage: boolean;
  onShare: () => void;
  onDownload: () => void;
}

/**
 * The summary's primary action. It sits in the bottom bar, where other steps put Continue.
 * It shares the image where the browser can, and saves it where it cannot.
 */
export function PrimaryExportButton({
  exportState,
  canShareImage,
  onShare,
  onDownload,
}: PrimaryExportButtonProps) {
  const busy = exportState.kind === 'busy' ? exportState.action : null;
  return (
    <button
      type="button"
      data-testid={canShareImage ? 'export-share-image-btn' : 'export-save-image-btn'}
      onClick={canShareImage ? onShare : onDownload}
      disabled={busy !== null}
      aria-live="polite"
      className="flex shrink-0 items-center justify-center gap-1.5 rounded-2xl bg-white px-5 py-3 text-sm font-semibold text-primary transition-all active:scale-95 disabled:opacity-60"
    >
      <span aria-hidden="true" className="material-symbols-outlined text-lg">
        {canShareImage ? 'share' : 'image'}
      </span>
      {canShareImage ? shareLabel(exportState) : saveLabel(busy)}
    </button>
  );
}

function shareLabel(exportState: SummaryExportState): string {
  if (exportState.kind === 'share-ready') return 'Tap to share';
  if (exportState.kind === 'busy' && exportState.action === 'share') return 'Preparing…';
  return 'Share';
}

function saveLabel(busy: string | null): string {
  return busy === 'download' ? 'Generating…' : 'Save image';
}

interface Props {
  exportState: SummaryExportState;
  text: string;
  /** Left out where saving is already the primary action. */
  onDownload?: () => void;
  onCopy: () => void;
  onPreview?: () => void;
  className?: string;
}

/** The button that failed is in the bottom bar, and on a phone this sits below every card. */
function scrollIntoView(element: HTMLElement | null) {
  element?.scrollIntoView?.({ block: 'center' });
}

export function ExportActions({
  exportState,
  text,
  onDownload,
  onCopy,
  onPreview,
  className,
}: Props) {
  const textId = useId();
  const textRef = useRef<HTMLTextAreaElement>(null);
  const busy = exportState.kind === 'busy' ? exportState.action : null;
  const isCopied = exportState.kind === 'copied';
  const error =
    exportState.kind === 'error' || exportState.kind === 'manual-copy' ? exportState.message : null;

  const secondaryClass =
    'flex min-w-0 flex-1 items-center justify-center gap-2 rounded-xl border border-outline-variant bg-surface-container-lowest px-4 py-2.5 text-sm font-semibold text-on-surface transition-colors hover:border-outline hover:bg-surface-container-low disabled:opacity-60';

  return (
    <div className={cn('flex flex-col gap-2', className)}>
      <div className="flex gap-2">
        <button
          type="button"
          data-testid="export-copy-text-btn"
          onClick={onCopy}
          disabled={busy !== null}
          aria-live="polite"
          className={secondaryClass}
        >
          <span aria-hidden="true" className="material-symbols-outlined text-lg">
            {isCopied ? 'check' : 'content_copy'}
          </span>
          {isCopied ? 'Copied!' : busy === 'copy' ? 'Copying…' : 'Copy text'}
        </button>
        {onDownload && (
          <button
            type="button"
            data-testid="export-save-image-btn"
            onClick={onDownload}
            disabled={busy !== null}
            className={secondaryClass}
          >
            <span aria-hidden="true" className="material-symbols-outlined text-lg">
              image
            </span>
            {saveLabel(busy)}
          </button>
        )}
        {import.meta.env.DEV && onPreview && (
          <button
            type="button"
            onClick={onPreview}
            disabled={busy !== null}
            className={secondaryClass}
          >
            <span aria-hidden="true" className="material-symbols-outlined text-lg">
              preview
            </span>
            {busy === 'preview' ? 'Generating…' : 'Preview'}
          </button>
        )}
      </div>
      {error && (
        <p ref={scrollIntoView} id={`${textId}-error`} role="alert" className="text-sm text-error">
          {error}
        </p>
      )}
      {exportState.kind === 'manual-copy' && (
        <div className="space-y-2 rounded-xl border border-outline-variant/30 p-3">
          <label htmlFor={textId} className="block text-sm font-semibold text-on-surface">
            Split text
          </label>
          <textarea
            id={textId}
            ref={textRef}
            value={text}
            readOnly
            rows={5}
            spellCheck={false}
            aria-describedby={`${textId}-error`}
            onFocus={(event) => event.currentTarget.select()}
            className="w-full rounded-lg border border-outline-variant/30 bg-surface px-3 py-2 text-sm text-on-surface outline-none focus:ring-2 focus:ring-primary"
          />
          <button
            type="button"
            onClick={() => {
              textRef.current?.focus();
              textRef.current?.select();
            }}
            className="rounded-lg bg-surface-container-high px-3 py-2 text-sm font-semibold text-primary transition-colors hover:bg-surface-container-highest"
          >
            Select text
          </button>
        </div>
      )}
    </div>
  );
}
