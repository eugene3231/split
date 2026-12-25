import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PayerSelect } from './PayerSelect';
import { SummaryStep } from './SummaryStep';
import { quickSplitStore } from '@features/split-workspace/stores/receiptStore';
import {
  amountCharge,
  makeItem,
  makePerson,
  makeReceipt,
  resetAllStores,
  seedStore,
} from '../../../tests/integration/testHelpers';
import { equalShares } from '@features/split-workspace/logic/assignment';
import type { CurrencyCode } from '@shared/constants';

const { generatePaynowQrDataUrls } = vi.hoisted(() => ({ generatePaynowQrDataUrls: vi.fn() }));
vi.mock('@features/payments', async (importActual) => ({
  ...(await importActual<typeof import('@features/payments')>()),
  generatePaynowQrDataUrls,
}));
beforeEach(() => {
  resetAllStores();
  generatePaynowQrDataUrls.mockReset().mockResolvedValue({});
});
afterEach(() => vi.unstubAllGlobals());

function seedDinner() {
  const alice = makePerson('Alice');
  seedStore(
    [alice],
    [
      makeReceipt({
        name: 'Dinner',
        items: [
          makeItem({
            amountInput: '10.00',
            assignment: equalShares([alice.id]),
          }),
        ],
      }),
    ],
  );
}

function openCard(name: string) {
  fireEvent.click(screen.getByRole('button', { name }));
}

describe('SummaryStep', () => {
  it('opens the receipt on show before a receipt is added', () => {
    const alice = makePerson('Alice');
    const items = () => [makeItem({ amountInput: '10.00', assignment: equalShares([alice.id]) })];
    const lunch = makeReceipt({ name: 'Lunch', items: items() });
    const dinner = makeReceipt({ name: 'Dinner', items: items() });
    seedStore([alice], [lunch, dinner]);
    quickSplitStore.getState().setActiveReceiptId(lunch.id);
    const openAtAdd = vi.fn();
    render(
      <SummaryStep onAddReceipt={() => openAtAdd(quickSplitStore.getState().activeReceiptId)} />,
    );

    fireEvent.mouseDown(screen.getByRole('tab', { name: /Dinner/ }));
    fireEvent.click(screen.getByTestId('summary-add-receipt-btn'));

    expect(openAtAdd).toHaveBeenCalledWith(dinner.id);
  });

  it("leads with everyone's total, and lists what someone had once their card is opened", () => {
    const alice = makePerson('Alice');
    const bob = makePerson('Bob');
    seedStore(
      [alice, bob],
      [
        makeReceipt({
          name: 'Dinner',
          items: [
            makeItem({ name: 'Laksa', amountInput: '10.00', assignment: equalShares([alice.id]) }),
            makeItem({ name: 'Satay', amountInput: '6.00', assignment: equalShares([bob.id]) }),
          ],
        }),
      ],
    );
    render(<SummaryStep onAddReceipt={vi.fn()} />);
    expect(screen.getByText('$10.00')).toBeInTheDocument();
    expect(screen.getByText('$6.00')).toBeInTheDocument();
    expect(screen.queryByText('Laksa')).toBeNull();

    openCard('Alice');

    expect(screen.getByText('Laksa')).toBeInTheDocument();
    expect(screen.queryByText('Satay')).toBeNull();
  });

  it('tells everyone who to pay once someone is chosen as the payer', () => {
    const [alice, bob] = [makePerson('Alice'), makePerson('Bob')];
    const assignment = equalShares([alice.id, bob.id]);
    seedStore(
      [alice, bob],
      [makeReceipt({ items: [makeItem({ amountInput: '10', assignment })] })],
    );
    render(<SummaryStep onAddReceipt={vi.fn()} payerSelect={<PayerSelect />} />);
    expect(screen.queryByText('Pays Alice')).toBeNull();

    fireEvent.change(screen.getByRole('combobox', { name: 'Paid by' }), {
      target: { value: alice.id },
    });

    expect(screen.getByText('Own share')).toBeInTheDocument();
    expect(screen.getByText('Pays Alice')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'PayNow' }));
    expect(screen.getByLabelText("Alice's PayNow number")).toBeInTheDocument();
  });

  it('leads with Share where images can be shared, and keeps Save image beside Copy text', () => {
    seedDinner();
    const bar = document.body.appendChild(document.createElement('div'));
    const renderStep = () => render(<SummaryStep actionSlot={bar} onAddReceipt={vi.fn()} />);

    vi.stubGlobal('navigator', { share: vi.fn(), canShare: () => true });
    const { unmount } = renderStep();
    expect(within(bar).getByRole('button', { name: 'Share' })).toBeInTheDocument();
    expect(bar).not.toContainElement(screen.getByRole('button', { name: 'Save image' }));
    unmount();

    vi.stubGlobal('navigator', {});
    renderStep();
    expect(bar).toContainElement(screen.getByRole('button', { name: 'Save image' }));
    expect(screen.queryByRole('button', { name: 'Share' })).toBeNull();
    bar.remove();
  });

  it('shows selectable current split text when browser copy is unavailable', async () => {
    seedDinner();
    vi.stubGlobal('navigator', {});
    render(<SummaryStep onAddReceipt={vi.fn()} />);

    fireEvent.click(screen.getByTestId('export-copy-text-btn'));

    const field = await screen.findByRole<HTMLTextAreaElement>('textbox', { name: 'Split text' });
    expect(field).toHaveValue('Dinner total: $10.00\n\nAlice: $10.00');
    fireEvent.click(screen.getByRole('button', { name: 'Select text' }));
    expect(field).toHaveFocus();
    expect(field.selectionEnd).toBe(field.value.length);
  });

  it('names the combined total by its receipt count instead of an editable receipt name', () => {
    const alice = makePerson('Alice');
    const receipt1 = makeReceipt({
      id: 'r1',
      name: 'Dinner',
      items: [
        makeItem({
          amountInput: '10.00',
          assignment: equalShares([alice.id]),
        }),
      ],
    });
    const receipt2 = makeReceipt({
      id: 'r2',
      name: 'Drinks',
      items: [
        makeItem({
          amountInput: '5.00',
          assignment: equalShares([alice.id]),
        }),
      ],
    });

    seedStore([alice], [receipt1, receipt2], { activeReceiptId: 'r1' });

    render(<SummaryStep onAddReceipt={vi.fn()} />);

    // Defaults to the consolidated "total" tab when there are multiple receipts.
    const grandTotalLabel = within(screen.getByTestId('grand-total-card')).getByText(
      'All 2 receipts',
    );
    expect(grandTotalLabel.closest('[contenteditable="true"]')).toBeNull();
  });

  it('totals a foreign receipt as billed when the only other receipt is blank', async () => {
    const alice = makePerson('Alice');
    vi.stubGlobal('navigator', {});
    seedStore(
      [alice],
      [
        makeReceipt({ id: 'r1', name: '' }),
        makeReceipt({
          id: 'r2',
          name: 'KL',
          currency: 'MYR',
          items: [makeItem({ amountInput: '16.00', assignment: equalShares([alice.id]) })],
        }),
      ],
      { exchangeRates: { SGD: 1, MYR: 0.3 } },
    );

    render(<SummaryStep onAddReceipt={vi.fn()} />);

    expect(screen.getByTestId('grand-total-card')).toHaveTextContent('RM16.00');
    const tabs = within(screen.getByRole('tablist'));
    expect(tabs.getByText('All 2 receipts')).toBeInTheDocument();
    expect(tabs.getByText('Receipt 1')).toBeInTheDocument();
    expect(tabs.getByText('KL')).toBeInTheDocument();
    expect(screen.queryByText(/Totals are converted/)).toBeNull();
    expect(screen.getAllByText(/1 SGD = 3\.3333 MYR/).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByTestId('export-copy-text-btn'));
    expect(await screen.findByRole('textbox', { name: 'Split text' })).toHaveTextContent(
      'total: RM16.00 Alice: RM16.00',
    );
  });

  it('says why the totals are converted when receipts are billed in different currencies', () => {
    const alice = makePerson('Alice');
    const assignment = equalShares([alice.id]);
    seedStore(
      [alice],
      [
        makeReceipt({
          id: 'r1',
          currency: 'MYR',
          items: [makeItem({ amountInput: '16.00', assignment })],
        }),
        makeReceipt({ id: 'r2', items: [makeItem({ amountInput: '5.00', assignment })] }),
      ],
      { exchangeRates: { SGD: 1, MYR: 0.3 } },
    );

    render(<SummaryStep onAddReceipt={vi.fn()} />);

    expect(screen.getByTestId('grand-total-card')).toHaveTextContent('$9.80');
    expect(
      screen.getByText('Totals are converted to SGD because your receipts mix MYR and SGD.'),
    ).toBeInTheDocument();
  });

  it('shows the selected foreign receipt discrepancy in its native currency', () => {
    const alice = makePerson('Alice');
    const assignment = equalShares([alice.id]);
    const receipt1 = makeReceipt({
      id: 'r1',
      items: [makeItem({ amountInput: '10.00', assignment })],
      receiptTotalInput: '8.00',
    });
    const receipt2 = makeReceipt({
      id: 'r2',
      currency: 'USD',
      items: [makeItem({ amountInput: '20.00', assignment })],
      receiptTotalInput: '19.00',
    });
    seedStore([alice], [receipt1, receipt2], {
      activeReceiptId: 'r1',
      exchangeRates: { SGD: 1, USD: 1.35 },
    });

    render(<SummaryStep onAddReceipt={vi.fn()} />);

    expect(screen.queryByText(/Mismatch found/)).toBeNull();
    fireEvent.mouseDown(screen.getByTestId('summary-tab-receipt-1'));
    expect(screen.getByText('Mismatch found (US$1.00)')).toBeInTheDocument();
  });

  it('rounds the foreign receipt rate beside the currency switch like the cards do', () => {
    const alice = makePerson('Alice');
    const assignment = equalShares([alice.id]);
    seedStore(
      [alice],
      [makeReceipt({ currency: 'IDR', items: [makeItem({ amountInput: '50000', assignment })] })],
      { exchangeRates: { SGD: 1, IDR: 0.000083 } },
    );

    render(<SummaryStep onAddReceipt={vi.fn()} />);

    expect(screen.getByRole('radiogroup', { name: 'Currency' })).toBeInTheDocument();
    expect(screen.queryByText(/12048\.\d/)).toBeNull();
    expect(screen.getAllByText(/1 SGD = 12,048 IDR/).length).toBeGreaterThan(1);
  });

  it('corrects a lower receipt total with a discount, and keeps the button for a gap it cannot close', () => {
    const alice = makePerson('Alice');
    seedStore(
      [alice],
      [
        makeReceipt({
          id: 'r1',
          items: [makeItem({ amountInput: '1.00', assignment: equalShares([alice.id]) })],
          serviceCharge: amountCharge('0.50'),
          receiptTotalInput: '0.10',
        }),
      ],
    );
    render(<SummaryStep onAddReceipt={vi.fn()} />);

    fireEvent.click(screen.getByTestId('apply-discount-reconcile-btn'));
    const afterFirstTap = quickSplitStore.getState().receipts;
    expect(afterFirstTap[0].discount).toMatchObject({ mode: 'amount', amountInput: '1.00' });
    expect(screen.getByText(/Mismatch found/)).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('apply-discount-reconcile-btn'));
    expect(quickSplitStore.getState().receipts).toBe(afterFirstTap);
  });

  it('adds a short receipt total as rounding that every opened card then shows', () => {
    const alice = makePerson('Alice');
    const bob = makePerson('Bob');
    seedStore(
      [alice, bob],
      [
        makeReceipt({
          id: 'r1',
          items: [
            makeItem({
              amountInput: '10.00',
              assignment: equalShares([alice.id, bob.id]),
            }),
          ],
          receiptTotalInput: '10.40',
        }),
      ],
    );

    render(<SummaryStep onAddReceipt={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Add $0.40 as rounding' }));

    expect(screen.queryByText(/Mismatch found/)).toBeNull();
    expect(screen.queryByText('Totals match!')).toBeNull();
    openCard('Alice');
    openCard('Bob');
    expect(screen.getAllByText('Rounding')).toHaveLength(2);
  });

  it.each<[CurrencyCode[], boolean]>([
    [['IDR', 'IDR'], true],
    [['IDR', 'USD'], false],
  ])(
    'totals %j receipts as billed only when they share one currency',
    (currencies, totalsAsBilled) => {
      const alice = makePerson('Alice');
      const assignment = equalShares([alice.id]);
      const receipts = currencies.map((currency, index) =>
        makeReceipt({
          id: `r${index}`,
          currency,
          items: [makeItem({ amountInput: '50000', assignment })],
        }),
      );
      seedStore([alice], receipts, { exchangeRates: { SGD: 1, IDR: 0.00008, USD: 1.35 } });

      render(<SummaryStep onAddReceipt={vi.fn()} />);

      const grandTotal = screen.getByTestId('grand-total-card');
      expect(grandTotal.textContent?.includes('Rp')).toBe(totalsAsBilled);
      expect(screen.queryByText(/Totals are converted to SGD/) === null).toBe(totalsAsBilled);
    },
  );

  it('adds a receipt from the receipt tabs row', () => {
    seedDinner();
    const onAddReceipt = vi.fn();
    render(<SummaryStep onAddReceipt={onAddReceipt} />);

    fireEvent.click(screen.getByRole('button', { name: 'Add receipt' }));

    expect(onAddReceipt).toHaveBeenCalledOnce();
  });

  it('switches between the By person cards and the read-only overview table', () => {
    const alice = makePerson('Alice');
    const bob = makePerson('Bob');
    seedStore(
      [alice, bob],
      [
        makeReceipt({
          name: 'Dinner',
          items: [
            makeItem({
              name: 'Laksa',
              amountInput: '10.00',
              assignment: equalShares([alice.id, bob.id]),
            }),
            makeItem({
              name: 'Kopi',
              amountInput: '2.20',
              assignment: equalShares([bob.id]),
            }),
          ],
        }),
      ],
    );
    render(<SummaryStep onAddReceipt={vi.fn()} />);

    const byPerson = screen.getByRole('radio', { name: 'By person' });
    const overviewToggle = screen.getByRole('radio', { name: 'Table' });
    expect(byPerson).toHaveAttribute('aria-checked', 'true');
    expect(screen.queryByRole('region', { name: 'Who had what' })).toBeNull();

    fireEvent.click(overviewToggle);

    expect(overviewToggle).toHaveAttribute('aria-checked', 'true');
    const table = within(screen.getByRole('region', { name: 'Who had what' }));
    expect(table.getByRole('rowheader', { name: /Laksa/ })).toHaveTextContent('$10.00');
    expect(table.getByRole('rowheader', { name: /Owes/ })).toHaveTextContent('of $12.20');
    expect(table.getByRole('row', { name: /Owes/ })).toHaveTextContent('$5.00$7.20');
    expect(table.queryByRole('textbox')).toBeNull();
    // The total card stays in both views, so switching view moves nothing beside the table.
    expect(screen.getByRole('button', { name: 'PayNow' })).toBeInTheDocument();
    expect(screen.getByTestId('export-copy-text-btn')).toBeInTheDocument();

    fireEvent.click(byPerson);

    expect(screen.queryByRole('region', { name: 'Who had what' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Alice' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'PayNow' })).toBeInTheDocument();
  });

  it('keeps the PayNow number hidden until the PayNow button is tapped', () => {
    seedDinner();
    render(<SummaryStep onAddReceipt={vi.fn()} />);
    const payNow = screen.getByRole('button', { name: 'PayNow' });

    expect(payNow).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByLabelText('PayNow number')).toBeNull();

    fireEvent.click(payNow);

    expect(payNow).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByLabelText('PayNow number')).toHaveFocus();

    fireEvent.click(payNow);

    expect(payNow).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByLabelText('PayNow number')).toBeNull();
  });
  it('shows QR readiness only after generation and replaces it when the number changes', async () => {
    seedDinner();
    const aliceId = quickSplitStore.getState().people[0].id;
    let complete!: (urls: Record<string, string>) => void;
    generatePaynowQrDataUrls.mockImplementation(
      () =>
        new Promise<Record<string, string>>((resolve) => {
          complete = resolve;
        }),
    );
    render(<SummaryStep onAddReceipt={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'PayNow' }));
    fireEvent.change(screen.getByLabelText('PayNow number'), { target: { value: '91234567' } });
    const card = within(screen.getByTestId('grand-total-card'));
    expect(card.getByRole('status')).toHaveTextContent(/Generating/);
    expect(card.queryByLabelText('PayNow QR codes ready')).toBeNull();
    await act(async () => complete({ [aliceId]: 'data:image/png;base64,qr' }));
    expect(card.getByLabelText('PayNow QR codes ready')).toBeInTheDocument();
    openCard('Alice');
    expect(screen.getByAltText('PayNow QR for Alice')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('PayNow number'), { target: { value: '123' } });
    expect(card.queryByLabelText('PayNow QR codes ready')).toBeNull();
    expect(card.getByRole('status')).toHaveTextContent(/valid SG mobile number/);
    expect(screen.queryByAltText('PayNow QR for Alice')).toBeNull();
    fireEvent.change(screen.getByLabelText('PayNow number'), { target: { value: '' } });
    expect(card.queryByRole('status')).toBeNull();
  });
});
