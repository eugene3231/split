import { useScanStore } from '@features/receipt-scanner/stores/scanStore';
import { useLiveExchangeRates } from '@features/split-workspace/hooks/useLiveExchangeRates';
import { useLoadingTicker } from '@features/receipt-scanner';

export function useReceiptSplitterController() {
  const isScanning = useScanStore((state) =>
    Object.values(state.scanStateByReceipt).some((s) => s.isScanning),
  );
  const advanceLoadingMessage = useScanStore((state) => state.advanceLoadingMessage);

  useLiveExchangeRates();
  useLoadingTicker({ isActive: isScanning, onTick: advanceLoadingMessage });
}
