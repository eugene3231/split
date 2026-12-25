import { create } from 'zustand';
import { FUNNY_LOADING_MESSAGES, getRandomLoadingMessageIndex } from '../logic/loadingMessages';

export type ReceiptScanState = {
  isScanning: boolean;
  /** The scan now running, so one left behind by a removed photo cannot end it. */
  scanId?: symbol;
  scanError: string | null;
  scanWarnings: string[];
  /** How far the receipt's current photo has got. Left out until it is sent to be read. */
  photo?: 'sent' | 'read';
  loadingMessage: string;
  loadingMessageIndex: number;
};

const defaultScanState: ReceiptScanState = {
  isScanning: false,
  scanError: null,
  scanWarnings: [],
  loadingMessage: '',
  loadingMessageIndex: 0,
};

export function getScanState(
  scanStateByReceipt: Record<string, ReceiptScanState>,
  receiptId: string,
): ReceiptScanState {
  return scanStateByReceipt[receiptId] ?? defaultScanState;
}

function updateScanState(
  scanStateByReceipt: Record<string, ReceiptScanState>,
  receiptId: string,
  patch: Partial<ReceiptScanState>,
): Record<string, ReceiptScanState> {
  return {
    ...scanStateByReceipt,
    [receiptId]: { ...getScanState(scanStateByReceipt, receiptId), ...patch },
  };
}

type ScanStore = {
  scanStateByReceipt: Record<string, ReceiptScanState>;
  setScanError: (receiptId: string, scanError: string | null) => void;
  setScanWarnings: (receiptId: string, scanWarnings: string[]) => void;
  setPhotoState: (receiptId: string, photo: ReceiptScanState['photo']) => void;
  clearScanFeedback: (receiptId: string) => void;
  startScan: (receiptId: string) => symbol;
  advanceLoadingMessage: () => void;
  /** Ends the running scan, or only the one named by `scanId`. */
  finishScan: (receiptId: string, scanId?: symbol) => void;
  resetScanStates: () => void;
};

export const useScanStore = create<ScanStore>((set) => ({
  scanStateByReceipt: {},

  setScanError: (receiptId, scanError) =>
    set((state) => ({
      scanStateByReceipt: updateScanState(state.scanStateByReceipt, receiptId, { scanError }),
    })),

  // Nothing shows these yet: how to surface scan warnings is still to be designed.
  setScanWarnings: (receiptId, scanWarnings) =>
    set((state) => ({
      scanStateByReceipt: updateScanState(state.scanStateByReceipt, receiptId, { scanWarnings }),
    })),

  setPhotoState: (receiptId, photo) =>
    set((state) => ({
      scanStateByReceipt: updateScanState(state.scanStateByReceipt, receiptId, { photo }),
    })),

  clearScanFeedback: (receiptId) =>
    set((state) => ({
      scanStateByReceipt: updateScanState(state.scanStateByReceipt, receiptId, {
        scanError: null,
        scanWarnings: [],
        loadingMessage: '',
        loadingMessageIndex: 0,
      }),
    })),

  startScan: (receiptId) => {
    const scanId = Symbol('scan');
    set((state) => {
      const nextIndex = getRandomLoadingMessageIndex();
      return {
        scanStateByReceipt: updateScanState(state.scanStateByReceipt, receiptId, {
          isScanning: true,
          scanId,
          scanError: null,
          scanWarnings: [],
          loadingMessage: FUNNY_LOADING_MESSAGES[nextIndex],
          loadingMessageIndex: nextIndex,
        }),
      };
    });
    return scanId;
  },

  advanceLoadingMessage: () =>
    set((state) => {
      const next = { ...state.scanStateByReceipt };
      for (const [id, s] of Object.entries(next)) {
        if (s.isScanning) {
          const nextIndex = getRandomLoadingMessageIndex(s.loadingMessageIndex);
          next[id] = {
            ...s,
            loadingMessageIndex: nextIndex,
            loadingMessage: FUNNY_LOADING_MESSAGES[nextIndex],
          };
        }
      }
      return { scanStateByReceipt: next };
    }),

  finishScan: (receiptId, scanId) =>
    set((state) => {
      const running = getScanState(state.scanStateByReceipt, receiptId).scanId;
      if (scanId && scanId !== running) return state;
      return {
        scanStateByReceipt: updateScanState(state.scanStateByReceipt, receiptId, {
          isScanning: false,
          scanId: undefined,
          loadingMessage: '',
          loadingMessageIndex: 0,
        }),
      };
    }),

  resetScanStates: () => set({ scanStateByReceipt: {} }),
}));
