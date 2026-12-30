import { useShallow } from 'zustand/shallow';
import { scanReceipt, shrinkPhoto, useScanStore } from '@features/receipt-scanner';
import { useGeminiStore } from '@features/split-workspace/stores/geminiStore';
import { useReceiptStore } from '@features/split-workspace/stores/receiptStore';
import { preconnectToGemini } from '@features/receipt-scanner/api/preconnectToGemini';

interface UseReceiptImportArgs {
  activeReceiptId: string;
}

export function useReceiptImport({ activeReceiptId }: UseReceiptImportArgs) {
  const patchReceipt = useReceiptStore((state) => state.patchReceipt);
  const { geminiApiKeyInput, geminiModel } = useGeminiStore(
    useShallow((state) => ({
      geminiApiKeyInput: state.geminiApiKeyInput,
      geminiModel: state.geminiModel,
    })),
  );

  const handleReceiptFileChange = (file: File | null) => {
    patchReceipt(activeReceiptId, { receiptFile: file });
    // Done while the user looks at the photo, so the scan does not wait for it.
    if (file) void shrinkPhoto(file);
    useScanStore.getState().finishScan(activeReceiptId);
    useScanStore.getState().clearScanFeedback(activeReceiptId);
    useScanStore.getState().setPhotoState(activeReceiptId, undefined);
    if (file && geminiApiKeyInput.trim()) preconnectToGemini();
  };

  /** Resolves to whether the scan filled in the receipt. */
  const handleScanReceipt = async (): Promise<boolean> => {
    const { receipts } = useReceiptStore.getState();
    const receipt = receipts.find((candidate) => candidate.id === activeReceiptId);
    if (!receipt) return false;
    const { scanStateByReceipt, setPhotoState } = useScanStore.getState();
    // A photo read once stays read, even if reading it again fails.
    if (!scanStateByReceipt[receipt.id]?.photo) setPhotoState(receipt.id, 'sent');

    // Covers every way a photo leaves its receipt: replaced, removed with the receipt, reset, or
    // another workspace loaded.
    const scan = new AbortController();
    const stopWatching = useReceiptStore.subscribe(({ receipts: current }) => {
      const holder = current.find((candidate) => candidate.id === receipt.id);
      if (holder?.receiptFile !== receipt.receiptFile) scan.abort();
    });
    const payload = await scanReceipt({
      receiptId: receipt.id,
      receiptFile: receipt.receiptFile ?? null,
      apiKeyInput: geminiApiKeyInput,
      model: geminiModel,
      signal: scan.signal,
    }).finally(stopWatching);
    if (!payload) return false;

    const result = useReceiptStore.getState().applyReceiptScan({ receipt, payload });
    if (result.kind === 'applied') {
      useScanStore.getState().setPhotoState(receipt.id, 'read');
      return true;
    }
    if (result.kind === 'removed') {
      useScanStore.getState().clearScanFeedback(receipt.id);
      return false;
    }
    if (result.kind === 'changed') {
      useScanStore.getState().clearScanFeedback(receipt.id);
      useScanStore
        .getState()
        .setScanError(
          receipt.id,
          'The receipt changed during scanning. Your edits were kept. Scan again to replace items and charges.',
        );
      return false;
    }
    if (result.kind === 'empty') {
      useScanStore
        .getState()
        .setScanError(
          receipt.id,
          'No items were found. Your receipt was kept. Try a clearer photo or enter items manually.',
        );
    }
    return false;
  };

  return {
    handleReceiptFileChange,
    handleScanReceipt,
  };
}
