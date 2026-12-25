import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { flushSync } from 'react-dom';
import { useShallow } from 'zustand/shallow';
import { ConfirmDialog } from '@features/split-workspace/components/shared/ConfirmDialog';
import { hasAnyValidReceiptItem } from '@features/split-workspace/logic/wizardValidation';
import { hasDataScanReplaces } from '@features/split-workspace/logic/applyOcrResultToReceipt';
import {
  selectActiveReceipt,
  useReceiptStore,
  useWorkspaceStoreApi,
} from '@features/split-workspace/stores/receiptStore';
import { TurnstileCheck } from '@features/receipt-scanner/components/TurnstileCheck';
import { resolveScanTransport } from '@features/receipt-scanner/logic/scanTransport';
import { useScanStore, getScanState } from '@features/receipt-scanner/stores/scanStore';
import { useGeminiStore } from '@features/split-workspace/stores/geminiStore';
import { prefersMotion } from '@features/split-workspace/components/shared/motion';
import { Dialog } from 'radix-ui';
import { cn } from '@shared/utils/cn';
import { OUTLINED_BUTTON, SOLID_BUTTON } from './buttonStyles';
import { FilePicker } from './FilePicker';
import { ScanButton } from './ScanButton';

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
  const store = useWorkspaceStoreApi();

  const transport = useGeminiStore((s) => resolveScanTransport(s.geminiApiKeyInput).kind);
  const canScan = transport !== 'none';
  // Not useShallow: a File has no keys of its own, so any two of them look equal to it.
  const receiptFile = useReceiptStore(
    (s) => s.receipts.find((r) => r.id === s.activeReceiptId)?.receiptFile ?? null,
  );
  const activeReceiptId = useReceiptStore((s) => s.activeReceiptId);
  const hasItems = useReceiptStore((s) => hasAnyValidReceiptItem(selectActiveReceipt(s).items));
  // Read when the receipt opens, not as items are typed, or the page would jump under the typist.
  const [startedWithItems, setStartedWithItems] = useState(hasItems);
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
    if (!canScan) {
      setShowApiKeyModal(true);
      return;
    }
    if (receiptFile && hasDataScanReplaces(selectActiveReceipt(store.getState()))) {
      setScanToConfirm({ receiptId: activeReceiptId, file: receiptFile });
      return;
    }
    onScanReceipt();
  };

  // The answer is only good for the receipt and photo the question was asked about.
  const isConfirmingScan =
    scanToConfirm?.receiptId === activeReceiptId && scanToConfirm.file === receiptFile;
  const isScanned = receiptFile !== null && scan.photo === 'read';
  const isFirstStep = !receiptFile && !startedWithItems;
  // With the items in, a scan is no longer what comes next.
  const isSmall = !receiptFile && startedWithItems;
  const fileNote = () => {
    if (scan.isScanning && scan.photo) return 'Reading the items and charges.';
    if (isScanned) return 'Items filled in. Check them below.';
    return `${previewUrl ? 'Photo' : 'File'} added. Scan it to fill in the items.`;
  };

  const pickers = (
    <>
      <FilePicker
        icon="upload_file"
        label={receiptFile ? 'Replace' : isSmall ? 'Upload receipt' : 'Upload'}
        accept="image/*,application/pdf"
        data-testid="receipt-file-input"
        onChange={handleFileChange}
        // The camera is the way in on a phone, and a file is on a computer.
        className={
          isFirstStep
            ? cn(
                SOLID_BUTTON,
                'pointer-coarse:border pointer-coarse:border-outline-variant pointer-coarse:bg-surface-container-lowest pointer-coarse:text-on-surface',
              )
            : cn(OUTLINED_BUTTON, isScanned && 'flex-1 max-sm:[&>span]:hidden!')
        }
      />
      <FilePicker
        icon="photo_camera"
        label="Take photo"
        accept="image/*"
        capture="environment"
        onChange={handleFileChange}
        className={cn(
          OUTLINED_BUTTON,
          isScanned && 'flex-1 max-sm:[&>span]:hidden!',
          isFirstStep &&
            'pointer-coarse:border-transparent pointer-coarse:bg-primary pointer-coarse:text-on-primary',
        )}
      />
    </>
  );

  return (
    <div className={cn('surface-card', isSmall ? 'p-2' : 'space-y-4 p-4 md:p-5')}>
      <p role="status" className="sr-only">
        {receiptFile && `${receiptFile.name}. ${fileNote()}`}
      </p>
      {!isScanned && (
        <div
          className={cn(
            'flex gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-6',
            !isSmall && 'flex-col',
          )}
        >
          <div className={cn('min-w-0', isSmall && 'sr-only sm:not-sr-only sm:pl-3')}>
            <h2
              className={cn(
                'font-headline leading-tight font-bold text-on-surface',
                isSmall ? 'text-base' : 'text-lg',
              )}
            >
              Scan a receipt
            </h2>
            {!isSmall && (
              <p className="mt-0.5 text-sm text-on-surface-variant">
                Gemini reads the items and charges for you.
                {!canScan && !receiptFile && (
                  <>
                    {' '}
                    It needs a free API key.{' '}
                    <button
                      type="button"
                      onClick={() => setShowApiKeyModal(true)}
                      className="cursor-pointer font-semibold text-on-surface underline underline-offset-2"
                    >
                      Add key
                    </button>
                  </>
                )}
              </p>
            )}
          </div>

          <div className={cn('grid shrink-0 grid-cols-2 gap-2', isSmall && 'flex-1 sm:flex-none')}>
            {pickers}
          </div>
        </div>
      )}

      {receiptFile && (
        <div
          className={cn('space-y-3', !isScanned && 'border-t border-surface-container-high pt-4')}
        >
          <div className={cn('flex gap-3', isScanned ? 'items-center' : 'items-start sm:gap-4')}>
            {previewUrl ? (
              <button
                type="button"
                onClick={() => setIsFullscreen(true)}
                className={cn(
                  'flex-shrink-0 cursor-pointer overflow-hidden rounded-lg bg-surface-container ring-1 ring-outline-variant transition-all hover:ring-2 hover:ring-primary',
                  // Read already, so it only has to be there to check against.
                  isScanned ? 'h-14 w-11' : 'h-36 w-28 sm:h-44 sm:w-36',
                )}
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
            <div className={cn('min-w-0 flex-1 space-y-1', !isScanned && 'pt-1')}>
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
                setStartedWithItems(hasItems);
                onReceiptFileSelected(null);
              }}
              aria-label="Remove upload"
              className="-mr-2 flex h-10 w-10 flex-shrink-0 cursor-pointer items-center justify-center rounded-xl text-on-surface-variant transition-colors hover:text-error"
            >
              <span aria-hidden="true" className="material-symbols-outlined text-xl">
                close
              </span>
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            <ScanButton
              ref={scanButtonRef}
              onClick={handleScanClick}
              isScanning={scan.isScanning}
              loadingMessage={scan.loadingMessage}
              canScan={canScan}
              isScanned={isScanned}
              className={isScanned && !scan.isScanning ? 'flex-1' : 'basis-full'}
            />
            {isScanned && pickers}
          </div>
          <TurnstileCheck />
          {scan.scanError && (
            <p role="alert" className="text-xs font-medium text-error">
              {scan.scanError}
            </p>
          )}
          {canScan && (
            <p className="text-xs text-on-surface-variant">
              {transport === 'direct'
                ? 'Gemini API key set.'
                : "Scanning with Split's shared scanner."}{' '}
              <button
                type="button"
                onClick={() => setShowApiKeyModal(true)}
                className="cursor-pointer font-semibold underline underline-offset-2 hover:text-primary"
              >
                {transport === 'direct' ? 'Edit' : 'Use your own key'}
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
