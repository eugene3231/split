import { useShallow } from 'zustand/shallow';
import { scanReceipt, useScanStore } from '@features/receipt-scanner';
import { useGeminiStore, type SavedApiKey } from '@features/split-workspace/stores/geminiStore';
import {
  isWorkspaceRetired,
  useReceiptStore,
  useWorkspaceStoreApi,
} from '@features/split-workspace/stores/receiptStore';

interface UseReceiptImportArgs {
  activeReceiptId: string;
}

export function useReceiptImport({ activeReceiptId }: UseReceiptImportArgs) {
  const store = useWorkspaceStoreApi();
  const patchReceipt = useReceiptStore((state) => state.patchReceipt);
  const askForApiKey = useGeminiStore((state) => state.askForApiKey);
  const { geminiApiKeyInput, geminiModel } = useGeminiStore(
    useShallow((state) => ({
      geminiApiKeyInput: state.geminiApiKeyInput,
      geminiModel: state.geminiModel,
    })),
  );

  const handleReceiptFileChange = (file: File | null) => {
    patchReceipt(activeReceiptId, { receiptFile: file });
    useScanStore.getState().finishScan(activeReceiptId);
    useScanStore.getState().clearScanFeedback(activeReceiptId);
    useScanStore.getState().setPhotoState(activeReceiptId, undefined);
  };

  /** Resolves to whether the scan filled in the receipt. */
  const handleScanReceipt = async (): Promise<boolean> => {
    const { receipts, people } = store.getState();
    const receipt = receipts.find((candidate) => candidate.id === activeReceiptId);
    if (!receipt) return false;
    const scannedFile = receipt.receiptFile ?? null;
    const { scanStateByReceipt, setPhotoState } = useScanStore.getState();
    // A photo read once stays read, even if reading it again fails.
    if (!scanStateByReceipt[receipt.id]?.photo) setPhotoState(receipt.id, 'sent');

    let keyRequest: Promise<SavedApiKey | null> = Promise.resolve(null);
    const scanWith = (apiKeyInput: string, model: string) =>
      scanReceipt({
        receiptId: activeReceiptId,
        receiptFile: scannedFile,
        apiKeyInput,
        model,
        isCurrent: () =>
          !isWorkspaceRetired(store) &&
          store.getState().receipts.find((candidate) => candidate.id === activeReceiptId)
            ?.receiptFile === scannedFile,
        onNeedsKey: (reason) => {
          keyRequest = askForApiKey(reason);
        },
      });

    let payload = await scanWith(geminiApiKeyInput, geminiModel);
    const savedKey = await keyRequest;
    if (savedKey) payload = await scanWith(savedKey.apiKey, savedKey.model);

    if (!payload || isWorkspaceRetired(store)) {
      return false;
    }

    const currentReceipt = store
      .getState()
      .receipts.find((candidate) => candidate.id === activeReceiptId);
    if (currentReceipt && (currentReceipt.receiptFile ?? null) !== scannedFile) {
      return false;
    }

    const result = store.getState().applyReceiptScan({ receipt, people, payload });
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
