import type { OcrResponse } from '@shared/types';
import { analyzeReceiptWithGemini } from '@features/receipt-scanner/api/geminiApi';
import { shrinkPhoto } from '@features/receipt-scanner/services/shrinkPhoto';
import { useScanStore } from '@features/receipt-scanner/stores/scanStore';

interface ScanReceiptArgs {
  receiptId: string;
  receiptFile: File | null;
  apiKeyInput: string;
  model: string;
  /** Aborted when the receipt no longer has this photo: the scan stops and reports nothing. */
  signal?: AbortSignal;
}

export async function scanReceipt({
  receiptId,
  receiptFile,
  apiKeyInput,
  model,
  signal,
}: ScanReceiptArgs): Promise<OcrResponse | null> {
  if (!receiptFile) {
    return null;
  }

  if (!apiKeyInput.trim()) {
    useScanStore.getState().setScanError(receiptId, 'Missing Gemini API key. Enter it above.');
    return null;
  }

  const scanId = useScanStore.getState().startScan(receiptId);

  try {
    const photo = await shrinkPhoto(receiptFile);
    const payload = await analyzeReceiptWithGemini(photo, apiKeyInput, model, signal);
    if (signal?.aborted) return null;
    useScanStore.getState().setScanWarnings(receiptId, payload.warnings);
    return payload;
  } catch (error) {
    if (signal?.aborted) return null;
    const message = error instanceof Error ? error.message : 'Unable to scan receipt';
    useScanStore.getState().setScanError(receiptId, message);
    return null;
  } finally {
    useScanStore.getState().finishScan(receiptId, scanId);
  }
}
