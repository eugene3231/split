import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { analyzeReceiptWithGemini } from '@features/receipt-scanner/api/geminiApi';
import { preconnectToGemini } from '@features/receipt-scanner/api/preconnectToGemini';
import { useGeminiStore } from '@features/split-workspace/stores/geminiStore';
import { useScanStore } from '@features/receipt-scanner/stores/scanStore';
import type { OcrResponse, Receipt } from '@shared/types';
import { useReceiptStore } from '@features/split-workspace/stores/receiptStore';
import {
  makeItem,
  makePerson,
  makeReceipt,
  resetAllStores,
  seedStore,
} from '../../../../../tests/integration/testHelpers';
import { PRESET_WORKSPACES } from '@features/split-workspace/logic/presetWorkspaces';
import { useReceiptImport } from './useReceiptImport';
import { NOBODY, equalShares } from '@features/split-workspace/logic/assignment';

vi.mock('@features/receipt-scanner/api/geminiApi', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@features/receipt-scanner/api/geminiApi')>();
  return { ...actual, analyzeReceiptWithGemini: vi.fn() };
});

vi.mock('@features/receipt-scanner/api/preconnectToGemini', () => ({
  preconnectToGemini: vi.fn(),
}));

const scanReceiptMock = vi.mocked(analyzeReceiptWithGemini);

function makeOcrPayload(): OcrResponse {
  return {
    items: [{ description: 'Nasi Lemak', amount: 12.5 }],
    subtotal: 12.5,
    total: 12.5,
    detected: {
      gst: { enabled: true, amount: null, percent: 9, confidence: 1, source: 'gemini' },
      serviceCharge: {
        enabled: false,
        amount: null,
        percent: null,
        confidence: null,
        source: 'none',
      },
    },
    warnings: [],
  };
}

function seedReceiptWithFile(file: File) {
  const alice = makePerson('Alice');
  const receipt = makeReceipt({
    id: 'r1',
    items: [
      makeItem({
        id: 'i1',
        name: 'Old item',
        amountInput: '5.00',
        assignment: equalShares([alice.id]),
      }),
    ],
  });
  seedStore([alice], [receipt], { activeReceiptId: 'r1' });
  useReceiptStore.getState().patchReceipt('r1', { receiptFile: file });
}

describe('useReceiptImport', () => {
  beforeEach(() => {
    resetAllStores();
    scanReceiptMock.mockReset();
    vi.mocked(preconnectToGemini).mockClear();
    useGeminiStore.setState({ geminiApiKeyInput: 'test-key' });
  });

  it('connects to Gemini each time a photo is picked, not when it is removed', () => {
    seedStore([], [makeReceipt({ id: 'r1' })], { activeReceiptId: 'r1' });
    const { result } = renderHook(() => useReceiptImport({ activeReceiptId: 'r1' }));

    act(() => result.current.handleReceiptFileChange(new File(['a'], 'a.jpg')));
    expect(preconnectToGemini).toHaveBeenCalledTimes(1);
    act(() => result.current.handleReceiptFileChange(null));
    expect(preconnectToGemini).toHaveBeenCalledTimes(1);
    act(() => result.current.handleReceiptFileChange(new File(['b'], 'b.jpg')));
    expect(preconnectToGemini).toHaveBeenCalledTimes(2);
  });

  it('does not connect to Gemini without a key', () => {
    useGeminiStore.setState({ geminiApiKeyInput: ' ' });
    seedStore([], [makeReceipt({ id: 'r1' })], { activeReceiptId: 'r1' });
    const { result } = renderHook(() => useReceiptImport({ activeReceiptId: 'r1' }));

    act(() => result.current.handleReceiptFileChange(new File(['a'], 'a.jpg')));

    expect(preconnectToGemini).not.toHaveBeenCalled();
  });

  it('applies scan results when the receipt file is unchanged', async () => {
    seedReceiptWithFile(new File(['a'], 'a.jpg', { type: 'image/jpeg' }));
    scanReceiptMock.mockResolvedValue(makeOcrPayload());
    const { result } = renderHook(() => useReceiptImport({ activeReceiptId: 'r1' }));

    await act(async () => result.current.handleScanReceipt());

    const receipt = useReceiptStore.getState().receipts.find((r) => r.id === 'r1');
    expect(receipt?.items[0].name).toBe('Nasi Lemak');
    expect(receipt?.receiptTotalInput).toBe('12.50');
    expect(receipt?.gst.enabled).toBe(true);
    expect(receipt?.gst.percentInput).toBe('9');
  });

  it('says whether the scan filled in the receipt', async () => {
    seedReceiptWithFile(new File(['a'], 'a.jpg', { type: 'image/jpeg' }));
    const { result } = renderHook(() => useReceiptImport({ activeReceiptId: 'r1' }));

    scanReceiptMock.mockRejectedValueOnce(new Error('offline'));
    expect(await act(() => result.current.handleScanReceipt())).toBe(false);

    scanReceiptMock.mockResolvedValueOnce(makeOcrPayload());
    expect(await act(() => result.current.handleScanReceipt())).toBe(true);
  });

  it('keeps a loaded preset workspace when an older scan finishes', async () => {
    seedReceiptWithFile(new File(['a'], 'a.jpg', { type: 'image/jpeg' }));

    const deferred = Promise.withResolvers<OcrResponse>();
    scanReceiptMock.mockReturnValue(deferred.promise);

    const { result } = renderHook(() => useReceiptImport({ activeReceiptId: 'r1' }));
    let scanPromise: Promise<unknown> = Promise.resolve();
    act(() => {
      scanPromise = result.current.handleScanReceipt();
      useReceiptStore.getState().loadWorkspace(PRESET_WORKSPACES[0].build());
    });

    await act(async () => {
      deferred.resolve(makeOcrPayload());
      await scanPromise;
    });

    const { receipts } = useReceiptStore.getState();
    expect(receipts).toHaveLength(1);
    expect(receipts[0].items.map((item) => item.name)).toEqual([
      'Avocado Toast',
      'Pasta Alfredo',
      'Butter Croissant',
      'Truffle Fries',
    ]);
    expect(useScanStore.getState().scanStateByReceipt.r1?.isScanning ?? false).toBe(false);
  });

  it.each<[string, (changePhoto: (file: File | null) => void) => void]>([
    ['another photo is picked', (changePhoto) => changePhoto(new File(['b'], 'b.jpg'))],
    ['the photo is removed', (changePhoto) => changePhoto(null)],
    [
      'the receipt is removed',
      () => {
        useReceiptStore.getState().addReceipt();
        useReceiptStore.getState().removeReceipt('r1');
      },
    ],
    ['the split is reset', () => useReceiptStore.getState().resetSplit()],
    [
      'another workspace is loaded',
      () => useReceiptStore.getState().loadWorkspace(PRESET_WORKSPACES[0].build()),
    ],
  ])('stops the request when %s, and reports nothing', async (_, leave) => {
    seedReceiptWithFile(new File(['a'], 'a.jpg', { type: 'image/jpeg' }));
    let signal: AbortSignal | undefined;
    scanReceiptMock.mockImplementation((_file, _key, _model, scanSignal) => {
      signal = scanSignal;
      return new Promise((_resolve, reject) =>
        scanSignal?.addEventListener('abort', () => reject(new Error('cancelled'))),
      );
    });
    const { result } = renderHook(() => useReceiptImport({ activeReceiptId: 'r1' }));
    let scanPromise: Promise<boolean> = Promise.resolve(true);
    await act(async () => {
      scanPromise = result.current.handleScanReceipt();
    });
    await vi.waitFor(() => expect(signal?.aborted).toBe(false));

    act(() => leave(result.current.handleReceiptFileChange));

    expect(signal?.aborted).toBe(true);
    expect(await act(() => scanPromise)).toBe(false);
    const scan = useScanStore.getState().scanStateByReceipt.r1;
    expect(scan.isScanning).toBe(false);
    expect(scan.scanError).toBeNull();
  });

  it('keeps the request when something else about the receipt changes', async () => {
    seedReceiptWithFile(new File(['a'], 'a.jpg', { type: 'image/jpeg' }));
    const deferred = Promise.withResolvers<OcrResponse>();
    scanReceiptMock.mockReturnValue(deferred.promise);
    const { result } = renderHook(() => useReceiptImport({ activeReceiptId: 'r1' }));
    let scanPromise: Promise<boolean> = Promise.resolve(false);
    await act(async () => {
      scanPromise = result.current.handleScanReceipt();
    });
    await vi.waitFor(() => expect(scanReceiptMock).toHaveBeenCalledOnce());

    act(() => useReceiptStore.getState().renameReceipt('r1', 'Dinner'));

    expect(scanReceiptMock.mock.calls[0][3]?.aborted).toBe(false);
    deferred.resolve(makeOcrPayload());
    await act(() => scanPromise);
  });

  it('scans a new photo at once, and an old scan that ends late does not touch it', async () => {
    seedReceiptWithFile(new File(['a'], 'a.jpg', { type: 'image/jpeg' }));
    const [first, second] = [
      Promise.withResolvers<OcrResponse>(),
      Promise.withResolvers<OcrResponse>(),
    ];
    scanReceiptMock.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    const { result } = renderHook(() => useReceiptImport({ activeReceiptId: 'r1' }));
    const isScanning = () => useScanStore.getState().scanStateByReceipt.r1.isScanning;
    let oldScan: Promise<boolean> = Promise.resolve(true);
    let newScan: Promise<boolean> = Promise.resolve(false);
    await act(async () => {
      oldScan = result.current.handleScanReceipt();
    });
    await vi.waitFor(() => expect(scanReceiptMock).toHaveBeenCalledTimes(1));

    act(() => result.current.handleReceiptFileChange(new File(['b'], 'b.jpg')));
    expect(isScanning()).toBe(false);
    await act(async () => {
      newScan = result.current.handleScanReceipt();
    });
    first.resolve({ ...makeOcrPayload(), items: [{ description: 'Wrong receipt', amount: 1 }] });
    expect(await act(() => oldScan)).toBe(false);
    expect(isScanning()).toBe(true);
    expect(useReceiptStore.getState().receipts[0].items[0].name).toBe('Old item');

    second.resolve(makeOcrPayload());
    expect(await act(() => newScan)).toBe(true);
    expect(useReceiptStore.getState().receipts[0].items[0].name).toBe('Nasi Lemak');
    expect(isScanning()).toBe(false);
  });

  it('discards scan results when the receipt file was replaced mid-scan', async () => {
    const fileA = new File(['a'], 'a.jpg', { type: 'image/jpeg' });
    seedReceiptWithFile(fileA);

    const deferred = Promise.withResolvers<OcrResponse>();
    scanReceiptMock.mockReturnValue(deferred.promise);

    const { result } = renderHook(() => useReceiptImport({ activeReceiptId: 'r1' }));

    let scanPromise: Promise<unknown> = Promise.resolve();
    act(() => {
      scanPromise = result.current.handleScanReceipt();
    });

    const fileB = new File(['b'], 'b.jpg', { type: 'image/jpeg' });
    act(() => {
      result.current.handleReceiptFileChange(fileB);
    });

    await act(async () => {
      deferred.resolve(makeOcrPayload());
      await scanPromise;
    });

    const receipt = useReceiptStore.getState().receipts.find((r) => r.id === 'r1');
    expect(receipt?.items[0].name).toBe('Old item');
    expect(receipt?.receiptTotalInput).toBe('');
    expect(receipt?.serviceCharge.enabled).toBe(false);
    expect(useScanStore.getState().scanStateByReceipt['r1'].scanWarnings).toEqual([]);
  });

  it('discards scan results when the receipt file was removed mid-scan', async () => {
    const file = new File(['a'], 'a.jpg', { type: 'image/jpeg' });
    seedReceiptWithFile(file);

    const deferred = Promise.withResolvers<OcrResponse>();
    scanReceiptMock.mockReturnValue(deferred.promise);

    const { result } = renderHook(() => useReceiptImport({ activeReceiptId: 'r1' }));

    let scanPromise: Promise<unknown> = Promise.resolve();
    act(() => {
      scanPromise = result.current.handleScanReceipt();
    });

    act(() => {
      result.current.handleReceiptFileChange(null);
    });

    await act(async () => {
      deferred.resolve(makeOcrPayload());
      await scanPromise;
    });

    const receipt = useReceiptStore.getState().receipts.find((r) => r.id === 'r1');
    expect(receipt?.items[0].name).toBe('Old item');
    expect(receipt?.receiptTotalInput).toBe('');
    expect(receipt?.gst.enabled).toBe(false);
  });

  it('keeps existing receipt data when a new file is selected and then removed', () => {
    seedReceiptWithFile(new File(['old'], 'old.jpg', { type: 'image/jpeg' }));
    const before = useReceiptStore.getState().receipts[0];
    const { result } = renderHook(() => useReceiptImport({ activeReceiptId: 'r1' }));

    act(() => result.current.handleReceiptFileChange(new File(['new'], 'new.jpg')));
    expect(useReceiptStore.getState().receipts[0].items).toBe(before.items);
    expect(useReceiptStore.getState().receipts[0].discount).toBe(before.discount);
    expect(useReceiptStore.getState().receipts[0].serviceCharge).toBe(before.serviceCharge);
    expect(useReceiptStore.getState().receipts[0].gst).toBe(before.gst);
    act(() => result.current.handleReceiptFileChange(null));
    expect(useReceiptStore.getState().receipts[0].items[0].amountInput).toBe('5.00');
  });

  it.each([
    [
      'item amount',
      () =>
        useReceiptStore
          .getState()
          .updateItem('r1', 'i1', (item) => ({ ...item, amountInput: '15.00' })),
    ],
    [
      'discount',
      () =>
        useReceiptStore.getState().patchReceipt('r1', {
          discount: {
            ...useReceiptStore.getState().receipts[0].discount,
            enabled: true,
            amountInput: '2.00',
            mode: 'amount',
          },
        }),
    ],
    [
      'receipt total',
      () => useReceiptStore.getState().patchReceipt('r1', { receiptTotalInput: '15.00' }),
    ],
    [
      'assignments',
      () =>
        useReceiptStore
          .getState()
          .updateItem('r1', 'i1', (item) => ({ ...item, assignment: NOBODY })),
    ],
  ])('keeps %s edits made while scanning and exposes a retry', async (_name, edit) => {
    seedReceiptWithFile(new File(['a'], 'a.jpg', { type: 'image/jpeg' }));
    const deferred = Promise.withResolvers<OcrResponse>();
    scanReceiptMock.mockReturnValue(deferred.promise);
    const { result } = renderHook(() => useReceiptImport({ activeReceiptId: 'r1' }));
    let scanPromise: Promise<unknown> = Promise.resolve();
    act(() => {
      scanPromise = result.current.handleScanReceipt();
    });
    act(() => edit());
    const edited = useReceiptStore.getState().receipts[0];

    await act(async () => {
      deferred.resolve(makeOcrPayload());
      await scanPromise;
    });

    expect(useReceiptStore.getState().receipts[0]).toBe(edited);
    expect(useScanStore.getState().scanStateByReceipt.r1.scanError).toMatch(/scan again/i);
  });

  it.each<[string, () => void, Partial<Receipt>]>([
    [
      'the receipt is renamed',
      () => useReceiptStore.getState().renameReceipt('r1', 'Dinner'),
      { name: 'Dinner' },
    ],
    [
      'another currency is picked',
      () => useReceiptStore.getState().setReceiptCurrency('r1', 'USD'),
      { currency: 'USD' },
    ],
    [
      'a rate is typed',
      () => useReceiptStore.getState().patchReceipt('r1', { exchangeRateOverride: 1.4 }),
      { exchangeRateOverride: 1.4 },
    ],
    ['a person is added', () => useReceiptStore.getState().addPeople(['Bob']), {}],
  ])('fills in the receipt when %s while scanning', async (_name, edit, kept) => {
    seedReceiptWithFile(new File(['a'], 'a.jpg', { type: 'image/jpeg' }));
    const deferred = Promise.withResolvers<OcrResponse>();
    scanReceiptMock.mockReturnValue(deferred.promise);
    const { result } = renderHook(() => useReceiptImport({ activeReceiptId: 'r1' }));
    let scanPromise: Promise<boolean> = Promise.resolve(false);
    act(() => {
      scanPromise = result.current.handleScanReceipt();
    });
    act(() => edit());

    deferred.resolve(makeOcrPayload());

    expect(await act(() => scanPromise)).toBe(true);
    expect(scanReceiptMock).toHaveBeenCalledOnce();
    expect(useReceiptStore.getState().receipts[0]).toMatchObject({
      ...kept,
      items: [{ name: 'Nasi Lemak', assignment: NOBODY }],
    });
    expect(useScanStore.getState().scanStateByReceipt.r1.scanError).toBeNull();
  });

  it('applies the result to its original receipt after adding another receipt and changing payer details', async () => {
    seedReceiptWithFile(new File(['a'], 'a.jpg', { type: 'image/jpeg' }));
    const deferred = Promise.withResolvers<OcrResponse>();
    scanReceiptMock.mockReturnValue(deferred.promise);
    const { result } = renderHook(() => useReceiptImport({ activeReceiptId: 'r1' }));
    let scanPromise: Promise<unknown> = Promise.resolve();
    act(() => {
      scanPromise = result.current.handleScanReceipt();
    });
    act(() => {
      useReceiptStore.getState().addReceipt();
      useReceiptStore.getState().setPayerMobile('91234567');
    });
    const newReceiptId = useReceiptStore.getState().activeReceiptId;

    await act(async () => {
      deferred.resolve(makeOcrPayload());
      await scanPromise;
    });

    expect(useReceiptStore.getState().receipts[0].items[0].name).toBe('Nasi Lemak');
    expect(useReceiptStore.getState().activeReceiptId).toBe(newReceiptId);
    expect(useReceiptStore.getState().payerMobile).toBe('91234567');
  });

  it('keeps the complete receipt and feedback when a scan finds no items', async () => {
    seedReceiptWithFile(new File(['a'], 'a.jpg', { type: 'image/jpeg' }));
    const before = useReceiptStore.getState().receipts[0];
    useScanStore.getState().setScanWarnings('r1', ['No confident line items']);
    scanReceiptMock.mockResolvedValue({
      ...makeOcrPayload(),
      items: [],
      warnings: ['No confident line items'],
    });
    const { result } = renderHook(() => useReceiptImport({ activeReceiptId: 'r1' }));

    await act(async () => result.current.handleScanReceipt());

    expect(useReceiptStore.getState().receipts[0]).toBe(before);
    expect(useScanStore.getState().scanStateByReceipt.r1.scanWarnings).toEqual([
      'No confident line items',
    ]);
    expect(useScanStore.getState().scanStateByReceipt.r1.scanError).toMatch(/no items/i);
  });

  it('replaces successful extraction from fresh defaults while retaining receipt settings', async () => {
    seedReceiptWithFile(new File(['a'], 'a.jpg', { type: 'image/jpeg' }));
    const state = useReceiptStore.getState();
    state.patchReceipt('r1', {
      name: 'Dinner in Bangkok',
      currency: 'THB',
      exchangeRateOverride: 0.04,
      receiptTotalInput: '99.00',
      discount: {
        ...state.receipts[0].discount,
        enabled: true,
        mode: 'amount',
        amountInput: '3.00',
      },
      serviceCharge: {
        ...state.receipts[0].serviceCharge,
        enabled: true,
        mode: 'amount',
        amountInput: '9.00',
      },
    });
    scanReceiptMock.mockResolvedValue({ ...makeOcrPayload(), total: null });
    const { result } = renderHook(() => useReceiptImport({ activeReceiptId: 'r1' }));

    await act(async () => result.current.handleScanReceipt());

    const receipt = useReceiptStore.getState().receipts[0];
    expect(receipt.items[0].name).toBe('Nasi Lemak');
    expect(receipt.discount.enabled).toBe(false);
    expect(receipt.discount.amountInput).toBe('');
    expect(receipt.serviceCharge.amountInput).toBe('');
    expect(receipt.serviceCharge.enabled).toBe(false);
    expect(receipt.receiptTotalInput).toBe('');
    expect(receipt.name).toBe('Dinner in Bangkok');
    expect(receipt.currency).toBe('THB');
    expect(receipt.exchangeRateOverride).toBe(0.04);
    expect(receipt.receiptFile?.name).toBe('a.jpg');
  });
});
