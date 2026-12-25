import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Receipt } from '@shared/types';
import {
  amountCharge,
  disabledCharge,
  makeItem,
  makeReceipt,
  percentCharge,
  resetAllStores,
  seedStore,
} from '../../../../../tests/integration/testHelpers';
import { useReceiptStore } from '@features/split-workspace/stores/receiptStore';
import { equalShares } from '@features/split-workspace/logic/assignment';
import { ReceiptStep } from './ReceiptStep';

// Scanning has its own tests; everything else on the step is real.
vi.mock('./ReceiptImportActions', () => ({
  ReceiptImportActions: () => null,
}));

vi.mock('./useReceiptImport', () => ({
  useReceiptImport: () => ({
    handleReceiptFileChange: vi.fn(),
    handleScanReceipt: vi.fn(),
  }),
}));

const alice = { id: 'alice', name: 'Alice' };

function renderReceipt(receipt: Partial<Receipt> = {}) {
  seedStore(
    [alice],
    [
      makeReceipt({
        id: 'r1',
        name: 'Lunch',
        items: [
          makeItem({
            id: 'laksa',
            name: 'Laksa',
            amountInput: '10.00',
            assignment: equalShares([alice.id]),
          }),
        ],
        ...receipt,
      }),
    ],
  );
  render(<ReceiptStep onAddReceipt={vi.fn()} onLoadWorkspace={vi.fn()} />);
}

function activeReceipt() {
  return useReceiptStore.getState().receipts[0];
}

function computedTotal() {
  return screen.getByText('Total', { exact: true }).parentElement;
}

beforeEach(resetAllStores);

describe('ReceiptStep', () => {
  it('adds a first item to a receipt that has none', () => {
    renderReceipt({ items: [] });
    expect(screen.getByTestId('receipt-empty-state')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('receipt-add-item-btn'));

    expect(activeReceipt().items).toHaveLength(1);
    expect(screen.getByRole('textbox', { name: 'Price' })).toHaveValue('');
  });

  it('keeps the charges in reach when the last item is cleared while one is on', () => {
    renderReceipt({
      items: [makeItem({ name: '', amountInput: '10.00' })],
      serviceCharge: percentCharge('10'),
      gst: disabledCharge,
    });
    fireEvent.change(screen.getByRole('textbox', { name: 'Price' }), { target: { value: '' } });
    expect(screen.getByRole('switch', { name: 'Service Charge' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('switch', { name: 'Service Charge' }));
    expect(screen.queryByRole('switch', { name: 'Service Charge' })).not.toBeInTheDocument();
  });

  it('keeps a tip in reach when the last item is cleared', () => {
    renderReceipt({
      items: [makeItem({ name: '', amountInput: '' })],
      gst: disabledCharge,
      tip: amountCharge('5.00'),
    });
    expect(screen.getByRole('switch', { name: 'Tip' })).toBeInTheDocument();
  });

  it('counts only the items with a price', () => {
    renderReceipt({ items: [makeItem({ id: 'a', amountInput: '' })] });
    expect(screen.getByRole('heading', { name: 'Items' })).toBeInTheDocument();

    fireEvent.change(screen.getByRole('textbox', { name: 'Price' }), { target: { value: '4' } });

    expect(screen.getByRole('heading', { name: 'Items 1' })).toBeInTheDocument();
  });

  it('shows the receipt on the selected tab, and its items', () => {
    seedStore(
      [],
      [
        makeReceipt({ id: 'r1', name: 'Lunch', items: [makeItem({ id: 'a' })] }),
        makeReceipt({
          id: 'r2',
          name: 'Dinner',
          items: [makeItem({ id: 'b' }), makeItem({ id: 'c' })],
        }),
      ],
    );
    render(<ReceiptStep onAddReceipt={vi.fn()} onLoadWorkspace={vi.fn()} />);
    expect(screen.getAllByRole('button', { name: 'Remove item' })).toHaveLength(1);

    act(() => useReceiptStore.getState().setActiveReceiptId('r2'));

    expect(screen.getAllByRole('button', { name: 'Remove item' })).toHaveLength(2);
    expect(screen.getByRole('heading', { name: 'Items 2' })).toBeInTheDocument();
  });

  it('edits an item’s name, price and line discount, and totals them', () => {
    renderReceipt();

    fireEvent.change(screen.getByDisplayValue('Laksa'), { target: { value: 'Prawn laksa' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'Price' }), {
      target: { value: '12.00' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Discount$/ }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Discount percent' }), {
      target: { value: '25' },
    });

    expect(activeReceipt().items[0]).toMatchObject({
      name: 'Prawn laksa',
      amountInput: '12.00',
      discountPercentInput: '25',
    });
    expect(computedTotal()).toHaveTextContent('$9.00');
  });

  it('clears the line discount when it is removed', () => {
    renderReceipt({
      items: [
        makeItem({
          id: 'laksa',
          amountInput: '10.00',
          discountPercentInput: '50',
          assignment: equalShares([alice.id]),
        }),
      ],
    });

    fireEvent.click(screen.getByRole('button', { name: 'Remove discount' }));

    expect(activeReceipt().items[0].discountPercentInput).toBe('');
    expect(screen.getByRole('button', { name: /Discount$/ })).toBeInTheDocument();
  });

  it('adds a blank item and removes one', () => {
    renderReceipt();

    fireEvent.click(screen.getByTestId('receipt-add-item-btn'));
    expect(activeReceipt().items.map((item) => item.amountInput)).toEqual(['10.00', '']);

    fireEvent.click(screen.getAllByRole('button', { name: 'Remove item' })[0]);
    expect(activeReceipt().items.map((item) => item.amountInput)).toEqual(['']);
  });

  it('turns GST off and drops it from the total', () => {
    renderReceipt({ serviceCharge: disabledCharge, gst: percentCharge('9') });
    expect(computedTotal()).toHaveTextContent('$10.90');

    fireEvent.click(screen.getByRole('switch', { name: 'GST / Tax' }));

    expect(activeReceipt().gst.enabled).toBe(false);
    expect(computedTotal()).toHaveTextContent('$10.00');
  });

  it('renames the receipt from its tab', () => {
    renderReceipt();

    fireEvent.click(screen.getByRole('button', { name: 'Rename receipt' }));
    const input = screen.getByDisplayValue('Lunch');
    fireEvent.change(input, { target: { value: 'Team lunch' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    expect(activeReceipt().name).toBe('Team lunch');
  });

  it('prices items in a new currency and forgets the rate typed for the old one', () => {
    renderReceipt({
      currency: 'USD',
      exchangeRateOverride: 1.5,
      serviceCharge: disabledCharge,
      gst: disabledCharge,
    });
    expect(screen.getByText('Manual')).toBeInTheDocument();

    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'JPY' } });

    expect(activeReceipt()).toMatchObject({ currency: 'JPY', exchangeRateOverride: null });
    expect(screen.getByText('Auto')).toBeInTheDocument();
    expect(computedTotal()).toHaveTextContent('¥10');
  });

  describe('removing a receipt', () => {
    function renderThreeReceipts() {
      seedStore(
        [alice],
        [
          makeReceipt({ id: 'r1', name: 'Lunch' }),
          makeReceipt({ id: 'r2', name: 'Dinner' }),
          makeReceipt({ id: 'r3', name: 'Drinks' }),
        ],
        { activeReceiptId: 'r2' },
      );
      render(<ReceiptStep onAddReceipt={vi.fn()} onLoadWorkspace={vi.fn()} />);
    }

    // A real press focuses the button before it clicks it.
    function press(button: HTMLElement) {
      fireEvent.mouseDown(button);
      button.focus();
      fireEvent.click(button);
    }

    function confirmRemoval() {
      fireEvent.click(
        within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Remove receipt' }),
      );
    }

    it('asks first, naming the receipt, and keeps it on cancel', () => {
      renderThreeReceipts();

      press(screen.getByRole('button', { name: 'Remove Lunch' }));

      const dialog = screen.getByRole('alertdialog', { name: 'Remove Lunch?' });
      expect(useReceiptStore.getState().receipts).toHaveLength(3);
      fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
      expect(useReceiptStore.getState().receipts).toHaveLength(3);
    });

    it('removes exactly the pressed receipt and keeps the open one open', () => {
      renderThreeReceipts();

      press(screen.getByRole('button', { name: 'Remove Lunch' }));
      confirmRemoval();

      const state = useReceiptStore.getState();
      expect(state.receipts.map((receipt) => receipt.name)).toEqual(['Dinner', 'Drinks']);
      expect(state.activeReceiptId).toBe('r2');
      expect(screen.getByRole('tab', { selected: true })).toHaveTextContent('Dinner');
    });

    it('moves focus to the open receipt tab once the pressed tab is gone', () => {
      renderThreeReceipts();

      press(screen.getByRole('button', { name: 'Remove Lunch' }));
      confirmRemoval();

      expect(screen.getByRole('tab', { selected: true })).toHaveFocus();
    });
  });
});
