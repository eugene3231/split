import { createElement } from 'react';
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { OcrResponse } from '@shared/types';
import { useScanStore } from '@features/receipt-scanner/stores/scanStore';
import { useTurnstileStore } from '@features/receipt-scanner/stores/turnstileStore';
import { useGeminiStore } from '@features/split-workspace/stores/geminiStore';
import { useReceiptStore } from '@features/split-workspace/stores/receiptStore';
import { ReceiptStep } from '@features/split-workspace/components/steps/ReceiptStep/ReceiptStep';
import { useReceiptImport } from '@features/split-workspace/components/steps/ReceiptStep/useReceiptImport';
import { equalShares } from '@features/split-workspace/logic/assignment';
import { makeItem, makePerson, makeReceipt, resetAllStores, seedStore } from './testHelpers';

const receipt: OcrResponse = {
  items: [{ description: 'Nasi Lemak', amount: 12.5 }],
  subtotal: 12.5,
  total: 12.5,
  detected: {
    gst: { enabled: false, amount: null, percent: null, confidence: null, source: '' },
    serviceCharge: { enabled: false, amount: null, percent: null, confidence: null, source: '' },
  },
  warnings: [],
};

let fetchMock: ReturnType<typeof vi.fn>;
let stopTurnstile: () => void;

function seedReceiptWithFile() {
  const alice = makePerson('Alice');
  seedStore(
    [alice],
    [
      makeReceipt({
        id: 'r1',
        items: [
          makeItem({
            id: 'old',
            name: 'Old',
            amountInput: '5.00',
            assignment: equalShares([alice.id]),
          }),
        ],
      }),
    ],
    { activeReceiptId: 'r1' },
  );
  useReceiptStore
    .getState()
    .patchReceipt('r1', { receiptFile: new File(['img'], 'r.jpg', { type: 'image/jpeg' }) });
}

beforeEach(() => {
  window.localStorage.clear();
  resetAllStores();
  vi.stubEnv('VITE_API_URL', 'https://api.test');
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
  stopTurnstile = useTurnstileStore.subscribe((state) => state.pending?.resolve('turnstile-ok'));
  seedReceiptWithFile();
});

afterEach(() => {
  stopTurnstile();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('receipt step scanning through the server', () => {
  it('scans an untouched receipt on the first press, with no key and no dialog', async () => {
    window.localStorage.setItem('split.deviceToken', 'pass');
    fetchMock.mockResolvedValueOnce(Response.json({ receipt }));
    useReceiptStore.getState().resetSplit();
    const { activeReceiptId, patchReceipt } = useReceiptStore.getState();
    patchReceipt(activeReceiptId, {
      receiptFile: new File(['%PDF-'], 'r.pdf', { type: 'application/pdf' }),
    });
    render(createElement(ReceiptStep, { onAddReceipt: vi.fn(), onLoadWorkspace: vi.fn() }));

    fireEvent.click(screen.getByRole('button', { name: 'Scan receipt' }));

    expect(await screen.findByDisplayValue('Nasi Lemak')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(useGeminiStore.getState().showApiKeyModal).toBe(false);
  });

  it('fills the items with no key, minting a pass on the first scan', async () => {
    fetchMock
      .mockResolvedValueOnce(Response.json({ token: 'pass' }))
      .mockResolvedValueOnce(Response.json({ receipt }));
    const { result } = renderHook(() => useReceiptImport({ activeReceiptId: 'r1' }));

    await act(() => result.current.handleScanReceipt());

    const items = useReceiptStore.getState().receipts[0].items;
    expect(items.map((item) => item.name)).toEqual(['Nasi Lemak']);
    expect(useGeminiStore.getState().showApiKeyModal).toBe(false);
  });

  it('scans the replacement alone when a photo is swapped during the device check', async () => {
    stopTurnstile();
    fetchMock
      .mockResolvedValueOnce(Response.json({ token: 'pass' }))
      .mockResolvedValueOnce(Response.json({ receipt }));
    const { result } = renderHook(() => useReceiptImport({ activeReceiptId: 'r1' }));
    const isScanning = () => useScanStore.getState().scanStateByReceipt.r1.isScanning;
    const replacement = new File(['new'], 'new.jpg', { type: 'image/jpeg' });

    let first!: Promise<boolean>;
    act(() => void (first = result.current.handleScanReceipt()));
    act(() => result.current.handleReceiptFileChange(replacement));
    expect(isScanning()).toBe(false);

    let second!: Promise<boolean>;
    act(() => void (second = result.current.handleScanReceipt()));
    await act(async () => {
      useTurnstileStore.getState().pending?.resolve('turnstile-ok');
      expect(await first).toBe(false);
    });
    expect(await act(() => second)).toBe(true);

    const scans = fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/scan'));
    expect(scans.map(([, init]) => init.body)).toEqual([replacement]);
    expect(isScanning()).toBe(false);
  });

  it('opens the key modal with the limit reason when the server says over-limit', async () => {
    window.localStorage.setItem('split.deviceToken', 'pass');
    fetchMock.mockResolvedValueOnce(
      Response.json({ kind: 'over-limit', scope: 'device' }, { status: 429 }),
    );
    const { result } = renderHook(() => useReceiptImport({ activeReceiptId: 'r1' }));

    act(() => void result.current.handleScanReceipt());

    await waitFor(() => expect(useGeminiStore.getState().showApiKeyModal).toBe(true));
    expect(useGeminiStore.getState().apiKeyRequest?.reason).toBe(
      "You've used today's free scans. Add your own Gemini key to keep scanning.",
    );
    expect(useReceiptStore.getState().receipts[0].items.map((item) => item.name)).toEqual(['Old']);
    expect(useScanStore.getState().scanStateByReceipt.r1.isScanning).toBe(false);
  });

  it('does not open the key modal for a bad photo', async () => {
    window.localStorage.setItem('split.deviceToken', 'pass');
    fetchMock.mockResolvedValueOnce(Response.json({ kind: 'bad-image' }, { status: 413 }));
    const { result } = renderHook(() => useReceiptImport({ activeReceiptId: 'r1' }));

    await act(() => result.current.handleScanReceipt());

    expect(useGeminiStore.getState().showApiKeyModal).toBe(false);
    expect(useScanStore.getState().scanStateByReceipt.r1.scanError).toContain("can't be scanned");
  });
});
