import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { analyzeReceiptWithGemini } from '@features/receipt-scanner/api/geminiApi';
import { useScanStore } from '@features/receipt-scanner/stores/scanStore';
import { useGeminiStore } from '@features/split-workspace/stores/geminiStore';
import { quickSplitStore, useReceiptStore } from '@features/split-workspace/stores/receiptStore';
import type { OcrResponse } from '@shared/types';
import { resetAllStores } from '../../../../../tests/integration/testHelpers';
import { ReceiptImportActions } from './ReceiptImportActions';
import { useReceiptImport } from './useReceiptImport';

vi.mock('@features/receipt-scanner/api/geminiApi', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@features/receipt-scanner/api/geminiApi')>();
  return { ...actual, analyzeReceiptWithGemini: vi.fn() };
});

const gemini = vi.mocked(analyzeReceiptWithGemini);
const notDetected = { enabled: false, amount: null, percent: null, confidence: null, source: '' };
const SCANNED: OcrResponse = {
  items: [{ description: 'Laksa', amount: 12.5 }],
  subtotal: 12.5,
  total: 12.5,
  detected: { gst: notDetected, serviceCharge: notDetected },
  warnings: [],
};

function ScanCard() {
  const activeReceiptId = useReceiptStore((state) => state.activeReceiptId);
  const { handleReceiptFileChange, handleScanReceipt } = useReceiptImport({ activeReceiptId });
  return (
    <ReceiptImportActions
      onReceiptFileSelected={handleReceiptFileChange}
      onScanReceipt={handleScanReceipt}
    />
  );
}

const photo = (name = 'dinner.jpg') => new File(['photo'], name, { type: 'image/jpeg' });

function addPhoto(file = photo()) {
  fireEvent.change(screen.getByTestId('receipt-file-input'), { target: { files: [file] } });
}

async function scan() {
  await act(async () => fireEvent.click(screen.getByTestId('scan-receipt-btn')));
}

const scrollIntoView = vi.fn();

beforeEach(() => {
  resetAllStores();
  gemini.mockReset();
  gemini.mockResolvedValue(SCANNED);
  scrollIntoView.mockReset();
  useGeminiStore.setState({ geminiApiKeyInput: 'test-key', showApiKeyModal: false });
  URL.createObjectURL = vi.fn(() => 'blob:preview');
  URL.revokeObjectURL = vi.fn();
  Element.prototype.scrollIntoView = scrollIntoView;
});

afterEach(() => {
  delete (Element.prototype as Partial<Element>).scrollIntoView;
});

describe('before a photo is added', () => {
  it('says a key is needed, and opens the key dialog only when asked', () => {
    useGeminiStore.setState({ geminiApiKeyInput: '' });
    render(<ScanCard />);
    expect(screen.getByText(/It needs a free API key/)).toBeInTheDocument();
    expect(useGeminiStore.getState().showApiKeyModal).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: 'Add key' }));

    expect(useGeminiStore.getState().showApiKeyModal).toBe(true);
  });

  it('does not mention the key once there is one', () => {
    render(<ScanCard />);
    expect(screen.queryByText(/It needs a free API key/)).not.toBeInTheDocument();
  });

  const typeAnItem = () => {
    const { activeReceiptId, receipts, updateItem } = quickSplitStore.getState();
    updateItem(activeReceiptId, receipts[0].items[0].id, (item) => ({ ...item, amountInput: '5' }));
  };

  it('shrinks to its two buttons when the receipt opens with items on it', () => {
    typeAnItem();
    render(<ScanCard />);

    expect(screen.getByTestId('receipt-file-input')).toHaveAccessibleName('Upload receipt');
    expect(screen.queryByText(/Gemini reads the items/)).not.toBeInTheDocument();
  });

  it('keeps its size while the first item is typed, so the page does not jump', () => {
    render(<ScanCard />);

    act(typeAnItem);

    expect(screen.getByText(/Gemini reads the items/)).toBeInTheDocument();
  });

  it('shrinks when a scanned photo is removed but its items stay', async () => {
    render(<ScanCard />);
    addPhoto();
    await scan();

    fireEvent.click(screen.getByRole('button', { name: 'Remove upload' }));

    expect(screen.getByTestId('receipt-file-input')).toHaveAccessibleName('Upload receipt');
  });
});

describe('the next step after a photo is added', () => {
  it('announces that the photo is ready to scan', () => {
    render(<ScanCard />);
    expect(screen.getByRole('status')).toBeEmptyDOMElement();

    addPhoto();

    expect(screen.getByRole('status')).toHaveTextContent(/dinner\.jpg.*scan it/i);
  });

  it('calls a PDF a file', () => {
    render(<ScanCard />);
    addPhoto(new File(['pdf'], 'dinner.pdf', { type: 'application/pdf' }));
    expect(screen.getByText('File added. Scan it to fill in the items.')).toBeInTheDocument();
  });

  it('offers to replace the photo instead of uploading one', () => {
    render(<ScanCard />);
    expect(screen.getByTestId('receipt-file-input')).toHaveAccessibleName('Upload');

    addPhoto();

    expect(screen.getByTestId('receipt-file-input')).toHaveAccessibleName('Replace');
  });

  it('brings the scan button into view without moving focus', () => {
    render(<ScanCard />);
    const input = screen.getByTestId('receipt-file-input');
    input.focus();

    addPhoto();

    expect(scrollIntoView).toHaveBeenCalledTimes(1);
    expect(scrollIntoView).toHaveBeenCalledWith({ behavior: 'auto', block: 'nearest' });
    expect(scrollIntoView.mock.contexts[0]).toBe(screen.getByTestId('scan-receipt-btn'));
    expect(input).toHaveFocus();
  });

  it('scrolls smoothly when the browser allows motion', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    render(<ScanCard />);
    addPhoto();
    expect(scrollIntoView).toHaveBeenCalledWith({ behavior: 'smooth', block: 'nearest' });
    vi.unstubAllGlobals();
  });

  it('opens the key dialog from the main button when there is no key', async () => {
    useGeminiStore.setState({ geminiApiKeyInput: '' });
    render(<ScanCard />);
    addPhoto();

    expect(screen.getByRole('button', { name: 'Add Gemini key to scan' })).toBeEnabled();
    await scan();

    expect(useGeminiStore.getState().showApiKeyModal).toBe(true);
    expect(gemini).not.toHaveBeenCalled();
  });

  it('says the photo is being read while it is scanned', async () => {
    const pending = Promise.withResolvers<OcrResponse>();
    gemini.mockReturnValue(pending.promise);
    render(<ScanCard />);
    addPhoto();

    await scan();

    expect(screen.getByRole('status')).toHaveTextContent(/reading/i);
    expect(screen.getByTestId('scan-receipt-btn')).toBeDisabled();
    await act(async () => pending.resolve(SCANNED));
  });

  it('offers only another scan once this photo has been scanned', async () => {
    render(<ScanCard />);
    addPhoto();
    expect(screen.getByTestId('scan-receipt-btn')).toHaveAccessibleName('Scan receipt');

    await scan();

    expect(screen.getByTestId('scan-receipt-btn')).toHaveAccessibleName('Scan again');
    expect(screen.queryByText(/photo added/i)).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(/items filled in/i);
  });

  it('makes scanning the next step again for a new photo', async () => {
    render(<ScanCard />);
    addPhoto();
    await scan();

    addPhoto(photo('drinks.jpg'));

    expect(screen.getByTestId('scan-receipt-btn')).toHaveAccessibleName('Scan receipt');
  });

  it('shows the new photo when one photo replaces another', () => {
    render(<ScanCard />);
    addPhoto();

    addPhoto(photo('drinks.jpg'));

    expect(screen.getByText('drinks.jpg')).toBeInTheDocument();
    expect(screen.queryByText('dinner.jpg')).not.toBeInTheDocument();
  });

  it('keeps scanning as the next step when the scan fails', async () => {
    gemini.mockRejectedValue(new Error('Gemini is busy'));
    render(<ScanCard />);
    addPhoto();

    await scan();

    expect(screen.getByText('Gemini is busy')).toBeInTheDocument();
    expect(screen.getByTestId('scan-receipt-btn')).toHaveAccessibleName('Scan receipt');
  });

  it('does not say a new photo is being read while the replaced one still is', async () => {
    let answer: (payload: OcrResponse) => void = () => {};
    gemini.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    render(<ScanCard />);
    addPhoto();
    await scan();

    addPhoto(photo('drinks.jpg'));

    expect(screen.getByRole('status')).not.toHaveTextContent(/reading/i);
    await act(async () => answer(SCANNED));
    expect(screen.getByRole('status')).toHaveTextContent(/drinks\.jpg.*scan it/i);
  });

  it('announces why a scan failed', async () => {
    gemini.mockRejectedValue(new Error('Gemini is busy'));
    render(<ScanCard />);
    addPhoto();

    await scan();

    expect(screen.getByRole('alert')).toHaveTextContent('Gemini is busy');
  });

  it('does not keep the photo of a receipt that was removed', async () => {
    render(<ScanCard />);
    const { activeReceiptId, addReceipt, removeReceipt } = quickSplitStore.getState();
    addPhoto();
    await scan();

    act(() => {
      addReceipt();
      removeReceipt(activeReceiptId);
    });

    const kept = Object.values(useScanStore.getState().scanStateByReceipt).flatMap(Object.values);
    expect(kept.filter((value) => value instanceof File)).toEqual([]);
  });
});

describe('scanning over entered data', () => {
  function enterItem() {
    const { receipts, updateItem } = quickSplitStore.getState();
    updateItem(receipts[0].id, receipts[0].items[0].id, (item) => ({
      ...item,
      name: 'Typed by hand',
      amountInput: '8.00',
    }));
  }
  const itemNames = () => quickSplitStore.getState().receipts[0].items.map((item) => item.name);

  it('scans an untouched receipt straight away', async () => {
    render(<ScanCard />);
    addPhoto();

    await scan();

    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(gemini).toHaveBeenCalledTimes(1);
  });

  it('asks first, and sends nothing when the answer is no', async () => {
    enterItem();
    render(<ScanCard />);
    addPhoto();

    await scan();
    expect(
      screen.getByRole('alertdialog', { name: "Replace this receipt's items?" }),
    ).toHaveAccessibleDescription(/who had what/i);
    expect(gemini).not.toHaveBeenCalled();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Cancel' })));

    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(gemini).not.toHaveBeenCalled();
    expect(itemNames()).toEqual(['Typed by hand']);
  });

  it('scans once when the answer is yes', async () => {
    enterItem();
    render(<ScanCard />);
    addPhoto();

    await scan();
    await act(async () =>
      fireEvent.click(screen.getByRole('button', { name: 'Scan and replace' })),
    );

    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(gemini).toHaveBeenCalledTimes(1);
    expect(itemNames()).toEqual(['Laksa']);
  });

  it('asks before scanning over an earlier scan', async () => {
    render(<ScanCard />);
    addPhoto();
    await scan();

    await scan();

    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    expect(gemini).toHaveBeenCalledTimes(1);
  });

  it('asks for a key before asking about replacing', async () => {
    useGeminiStore.setState({ geminiApiKeyInput: '' });
    enterItem();
    render(<ScanCard />);
    addPhoto();

    await scan();

    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(useGeminiStore.getState().showApiKeyModal).toBe(true);
  });

  it.each([
    ['the photo', () => addPhoto(photo('drinks.jpg'))],
    ['the open receipt', () => act(() => quickSplitStore.getState().addReceipt())],
  ])('takes the question back when %s changes', async (_, change) => {
    enterItem();
    render(<ScanCard />);
    addPhoto();
    await scan();

    change();

    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(gemini).not.toHaveBeenCalled();
  });
});
