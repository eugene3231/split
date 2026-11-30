import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { flushSync } from 'react-dom';
import { useShallow } from 'zustand/shallow';
import { ConfirmDialog } from '@features/split-workspace/components/shared/ConfirmDialog';
import { hasDataScanReplaces } from '@features/split-workspace/logic/applyOcrResultToReceipt';
import {
  selectActiveReceipt,
  useReceiptStore,
} from '@features/split-workspace/stores/receiptStore';
import { useScanStore, getScanState } from '@features/receipt-scanner/stores/scanStore';
import { useGeminiStore } from '@features/split-workspace/stores/geminiStore';
import { prefersMotion } from '@features/split-workspace/components/shared/motion';
import { Dialog } from 'radix-ui';
import { cn } from '@shared/utils/cn';

const OUTLINED_BUTTON =
  'border border-outline-variant bg-surface-container-lowest text-on-surface hover:bg-surface-container-low';
const SOLID_BUTTON = 'bg-primary text-on-primary hover:bg-primary-container';

interface Props {
  onReceiptFileSelected: (file: File | null) => void;
  onScanReceipt: () => void;
}

export function ReceiptImportActions({ onReceiptFileSelected, onScanReceipt }: Props) {
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [scanToConfirm, setScanToConfirm] = useState<{ receiptId: string; file: File } | null>(
    null,
  );
  const scanButtonRef = useRef<HTMLButtonElement>(null);

  const hasApiKey = useGeminiStore((s) => s.geminiApiKeyInput.trim().length > 0);
  // Not useShallow: a File has no keys of its own, so any two of them look equal to it.
  const receiptFile = useReceiptStore(
    (s) => s.receipts.find((r) => r.id === s.activeReceiptId)?.receiptFile ?? null,
  );
  const activeReceiptId = useReceiptStore((s) => s.activeReceiptId);
  const scan = useScanStore(
    useShallow((s) => {
      const ss = getScanState(s.scanStateByReceipt, activeReceiptId);
      return {
        isScanning: ss.isScanning,
        photo: ss.photo,
        scanError: ss.scanError,
        loadingMessage: ss.loadingMessage,
      };
    }),
  );
  const setShowApiKeyModal = useGeminiStore((s) => s.setShowApiKeyModal);

  const previewUrl = useMemo(
    () => (receiptFile?.type.startsWith('image/') ? URL.createObjectURL(receiptFile) : null),
    [receiptFile],
  );

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    const file = input.files?.[0] ?? null;
    input.value = '';
    setIsFullscreen(false);
    // The scan button is only on the page once there is a file.
    flushSync(() => onReceiptFileSelected(file));
    scanButtonRef.current?.scrollIntoView?.({
      behavior: prefersMotion() ? 'smooth' : 'auto',
      block: 'nearest',
    });
  };

  const handleScanClick = () => {
    if (!hasApiKey) {
      setShowApiKeyModal(true);
      return;
    }
    if (receiptFile && hasDataScanReplaces(selectActiveReceipt(useReceiptStore.getState()))) {
      setScanToConfirm({ receiptId: activeReceiptId, file: receiptFile });
      return;
    }
    onScanReceipt();
  };

  // The answer is only good for the receipt and photo the question was asked about.
  const isConfirmingScan =
    scanToConfirm?.receiptId === activeReceiptId && scanToConfirm.file === receiptFile;
  const isScanned = receiptFile !== null && scan.photo === 'read';
  const fileNote = () => {
    if (scan.isScanning && scan.photo) return 'Reading the items and charges.';
    if (isScanned) return 'Items filled in. Check them below.';
    return `${previewUrl ? 'Photo' : 'File'} added. Scan it to fill in the items.`;
  };

  return (
    <div className="space-y-4 surface-card p-4 md:p-5">
      <p role="status" className="sr-only">
        {receiptFile && `${receiptFile.name}. ${fileNote()}`}
      </p>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
        <div className="min-w-0">
          <h2 className="font-headline text-lg leading-tight font-bold text-on-surface">
            Scan a receipt
          </h2>
          <p className="mt-0.5 text-sm text-on-surface-variant">
            Gemini reads the items and charges for you.
          </p>
        </div>

        <div className="grid shrink-0 grid-cols-2 gap-2">
          <label
            className={cn(
              'flex h-11 cursor-pointer items-center justify-center gap-2 rounded-xl px-3 text-sm font-semibold transition-colors focus-within:ring-2 focus-within:ring-primary/30 focus-within:ring-offset-2',
              receiptFile ? OUTLINED_BUTTON : SOLID_BUTTON,
            )}
          >
            <span aria-hidden="true" className="material-symbols-outlined text-xl">
              upload_file
            </span>
            {receiptFile ? 'Replace' : 'Upload'}
            <input
              type="file"
              accept="image/*,application/pdf"
              data-testid="receipt-file-input"
              className="sr-only"
              onChange={handleFileChange}
            />
          </label>
          <label
            className={cn(
              'flex h-11 cursor-pointer items-center justify-center gap-2 rounded-xl px-3 text-sm font-semibold transition-colors focus-within:ring-2 focus-within:ring-primary/30',
              OUTLINED_BUTTON,
            )}
          >
            <span aria-hidden="true" className="material-symbols-outlined text-xl">
              photo_camera
            </span>
            Take photo
            <input
              type="file"
              accept="image/*"
              capture="environment"
              className="sr-only"
              onChange={handleFileChange}
            />
          </label>
        </div>
      </div>

      {receiptFile && (
        <div className="space-y-3 border-t border-surface-container-high pt-4">
          <div className="flex items-start gap-3 sm:gap-4">
            {previewUrl ? (
              <button
                type="button"
                onClick={() => setIsFullscreen(true)}
                className="h-36 w-28 flex-shrink-0 cursor-pointer overflow-hidden rounded-xl bg-surface-container ring-1 ring-outline-variant transition-all hover:ring-2 hover:ring-primary sm:h-44 sm:w-36"
              >
                <img
                  src={previewUrl}
                  alt="Receipt preview"
                  className="h-full w-full object-cover object-top"
                />
              </button>
            ) : (
              <span
                aria-hidden="true"
                className="material-symbols-outlined flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-xl bg-surface-container text-on-surface-variant"
              >
                description
              </span>
            )}
            <div className="min-w-0 flex-1 space-y-1 pt-1">
              {previewUrl ? (
                <button
                  type="button"
                  onClick={() => setIsFullscreen(true)}
                  aria-label={`Open fullscreen preview of ${receiptFile.name}`}
                  className="block max-w-full cursor-pointer truncate text-left text-sm font-semibold text-on-surface transition-colors hover:text-primary"
                >
                  {receiptFile.name}
                </button>
              ) : (
                <p className="truncate text-sm font-semibold text-on-surface">{receiptFile.name}</p>
              )}
              <p
                className={cn(
                  'text-sm',
                  isScanned && !scan.isScanning
                    ? 'font-medium text-secondary'
                    : 'text-on-surface-variant',
                )}
              >
                {fileNote()}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setIsFullscreen(false);
                onReceiptFileSelected(null);
              }}
              aria-label="Remove upload"
              className="-mt-1.5 -mr-2 flex h-10 w-10 flex-shrink-0 cursor-pointer items-center justify-center rounded-xl text-on-surface-variant transition-colors hover:text-error"
            >
              <span aria-hidden="true" className="material-symbols-outlined text-xl">
                close
              </span>
            </button>
          </div>
          {/* The scroll margins clear the app bar and the bottom bar. */}
          <button
            ref={scanButtonRef}
            type="button"
            data-testid="scan-receipt-btn"
            onClick={handleScanClick}
            disabled={scan.isScanning}
            className={cn(
              'relative flex min-h-12 w-full scroll-mt-[calc(var(--app-bar-height)+1rem)] scroll-mb-32 items-center justify-center overflow-hidden rounded-xl py-3 text-sm font-semibold transition-all active:scale-[0.98]',
              scan.isScanning ? 'flex-col gap-2 px-4 py-4' : 'gap-2',
              scan.isScanning &&
                'cursor-not-allowed bg-surface-container-high text-on-surface-variant opacity-50',
              !scan.isScanning && (isScanned ? OUTLINED_BUTTON : SOLID_BUTTON),
            )}
          >
            {scan.isScanning && (
              <span
                aria-hidden
                data-testid="scan-shimmer"
                className="absolute inset-0 hidden bg-linear-to-r from-transparent via-white/60 to-transparent motion-safe:block motion-safe:animate-scan-sweep"
              />
            )}
            <span
              aria-hidden="true"
              className={cn('material-symbols-outlined text-xl', scan.isScanning && 'animate-spin')}
            >
              {scan.isScanning ? 'progress_activity' : hasApiKey ? 'document_scanner' : 'key'}
            </span>
            <span className={cn(scan.isScanning && 'text-center text-xs')}>
              {scan.isScanning && (scan.loadingMessage || 'Scanning…')}
              {!scan.isScanning && !hasApiKey && 'Add Gemini key to scan'}
              {!scan.isScanning && hasApiKey && (isScanned ? 'Scan again' : 'Scan receipt')}
            </span>
          </button>
          {scan.scanError && (
            <p role="alert" className="text-xs font-medium text-error">
              {scan.scanError}
            </p>
          )}
          {hasApiKey && (
            <p className="text-xs text-on-surface-variant">
              Gemini API key set.{' '}
              <button
                type="button"
                onClick={() => setShowApiKeyModal(true)}
                className="cursor-pointer font-semibold underline underline-offset-2 hover:text-primary"
              >
                Edit
              </button>
            </p>
          )}
        </div>
      )}

      {isConfirmingScan && (
        <ConfirmDialog
          title="Replace this receipt's items?"
          confirmLabel="Scan and replace"
          tone="danger"
          onCancel={() => setScanToConfirm(null)}
          onConfirm={() => {
            setScanToConfirm(null);
            onScanReceipt();
          }}
        >
          The scan replaces this receipt&apos;s items, charges, rounding and printed total,
          including who had what. Nothing changes unless the scan succeeds.
        </ConfirmDialog>
      )}

      {previewUrl && (
        <Dialog.Root open={isFullscreen} onOpenChange={setIsFullscreen}>
          <Dialog.Portal>
            <Dialog.Content
              aria-describedby={undefined}
              className="fixed inset-0 z-50 flex items-center justify-center bg-black/70"
              onClick={() => setIsFullscreen(false)}
            >
              <Dialog.Title className="sr-only">Receipt image preview</Dialog.Title>
              <Dialog.Close
                onClick={(e) => e.stopPropagation()}
                className="absolute top-4 right-4 z-10 flex h-10 w-10 cursor-pointer items-center justify-center rounded-full bg-black/50 text-white transition-colors hover:bg-black/70"
                aria-label="Close preview"
              >
                <span aria-hidden="true" className="material-symbols-outlined">
                  close
                </span>
              </Dialog.Close>
              <img
                src={previewUrl}
                alt="Receipt fullscreen"
                className="max-h-screen max-w-screen object-contain p-4"
                onClick={(e) => e.stopPropagation()}
              />
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>
      )}
    </div>
  );
}
