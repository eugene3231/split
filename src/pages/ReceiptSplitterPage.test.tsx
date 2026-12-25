import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { StrictMode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_GEMINI_MODEL, GEMINI_MODELS } from '@features/receipt-scanner/constants';
import { LOCAL_STORAGE_OCR_SETTINGS_KEY } from '@features/split-workspace/constants';
import { quickSplitStore } from '@features/split-workspace/stores/receiptStore';
import { useGeminiStore } from '@features/split-workspace/stores/geminiStore';

const { generatePersonBreakdownImageMock } = vi.hoisted(() => ({
  generatePersonBreakdownImageMock: vi.fn(),
}));

vi.mock('@features/split-workspace/summary/breakdown/personBreakdownImage', () => ({
  generatePersonBreakdownImage: generatePersonBreakdownImageMock,
}));

import { ReceiptSplitterPage } from '@pages/ReceiptSplitterPage';
import { NOBODY, equalShares, makeAssignment } from '@features/split-workspace/logic/assignment';
import { appUpdateHeld } from '@shared/logic/appUpdateHold';
import { reloadWorkspace } from '../tests/integration/testHelpers';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function resetStore() {
  quickSplitStore.getState().resetSplit();
  useGeminiStore.setState({
    geminiApiKeyInput: 'test-key',
    geminiModel: DEFAULT_GEMINI_MODEL,
    showApiKeyModal: false,
  });
}

const disabledChargeState = {
  enabled: false,
  mode: 'amount',
  amountInput: '',
  percentInput: '',
  detectedConfidence: null,
  detectedSource: null,
};

function makeReceipt(overrides: { id: string; items?: object[]; receiptTotalInput?: string }) {
  return {
    id: overrides.id,
    name: `Receipt ${overrides.id}`,
    items: overrides.items ?? [
      {
        id: `${overrides.id}-i1`,
        name: 'Chicken Rice',
        amountInput: '10.00',
        discountPercentInput: '',
        assignment: equalShares(['p1', 'p2']),
      },
    ],
    discount: disabledChargeState,
    serviceCharge: disabledChargeState,
    gst: disabledChargeState,
    receiptTotalInput: overrides.receiptTotalInput ?? '',
  };
}

/** Alice has the only item, so Bob still gets his turn on Items. */
const bobHasNothing = makeReceipt({
  id: 'r1',
  items: [
    {
      id: 'r1-i1',
      name: 'Chicken Rice',
      amountInput: '10.00',
      discountPercentInput: '',
      assignment: equalShares(['p1']),
    },
  ],
});

function seedDraft(overrides: {
  people?: object[];
  receipts?: object[];
  activeReceiptId?: string;
}) {
  const people = overrides.people ?? [
    { id: 'p1', name: 'Alice' },
    { id: 'p2', name: 'Bob' },
  ];
  const receipts = overrides.receipts ?? [makeReceipt({ id: 'r1' })];
  window.localStorage.setItem(
    'split:receipt-draft:v1',
    JSON.stringify({
      version: 3,
      people,
      receipts,
      activeReceiptId: overrides.activeReceiptId ?? (receipts[0] as { id: string }).id,
      savedAt: '2026-03-21T00:00:00.000Z',
    }),
  );
  reloadWorkspace();
}

function addPeople(names: string) {
  fireEvent.change(screen.getByTestId('people-input'), { target: { value: names } });
  fireEvent.click(screen.getByTestId('people-add-btn'));
}

/** The People step, with a priced receipt behind it and nobody listed yet. */
function openPeopleStep() {
  seedDraft({ people: [] });
  render(<ReceiptSplitterPage />);
  clickContinue();
}

function clickContinue() {
  fireEvent.click(screen.getByTestId('wizard-continue-btn'));
}

function clickBack() {
  fireEvent.click(screen.getByTestId('wizard-back-btn'));
}

function clickStepNav(step: 'people' | 'receipt' | 'items' | 'final') {
  fireEvent.click(screen.getByTestId(`wizard-step-nav-${step}`));
}

function expectActiveStepNav(step: 'people' | 'receipt' | 'items' | 'final') {
  expect(screen.getByTestId(`wizard-step-nav-${step}`)).toHaveAttribute('aria-current', 'step');
}

// ---------------------------------------------------------------------------
// Setup
// ---------------------------------------------------------------------------

beforeEach(() => {
  vi.restoreAllMocks();
  window.localStorage.clear();
  window.sessionStorage.clear();
  resetStore();
  generatePersonBreakdownImageMock.mockReset();
  generatePersonBreakdownImageMock.mockResolvedValue(new Blob(['image'], { type: 'image/png' }));
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

  Object.defineProperty(URL, 'createObjectURL', {
    configurable: true,
    writable: true,
    value: vi.fn(() => 'blob:mock'),
  });
  Object.defineProperty(URL, 'revokeObjectURL', {
    configurable: true,
    writable: true,
    value: vi.fn(),
  });

  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    writable: true,
    value: { writeText: vi.fn().mockResolvedValue(undefined) },
  });
});

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('ReceiptSplitterPage integration', () => {
  describe('First screen', () => {
    it('opens on a blank receipt with only the ways to fill it', () => {
      render(<ReceiptSplitterPage />);

      expect(screen.getByText("What's on the bill?")).toBeInTheDocument();
      expect(screen.getByText('Scan a receipt')).toBeInTheDocument();
      expect(screen.getAllByPlaceholderText('Item name')).toHaveLength(1);
      expect(screen.getByTestId('try-sample-btn')).toBeInTheDocument();
      expect(screen.queryByTestId('receipt-add-receipt-btn')).not.toBeInTheDocument();
      expect(screen.queryByText('Charges')).not.toBeInTheDocument();
      expect(screen.getByTestId('wizard-status')).toHaveTextContent('Add an item first');
      expect(screen.getByTestId('wizard-continue-btn')).toBeDisabled();
      expect(screen.queryByTestId('wizard-back-btn')).not.toBeInTheDocument();
    });

    it('brings in the tabs and charges with the first item, and totals it before anyone is listed', () => {
      render(<ReceiptSplitterPage />);

      fireEvent.change(screen.getByPlaceholderText('Item name'), { target: { value: 'Laksa' } });
      fireEvent.change(screen.getByRole('textbox', { name: 'Price' }), { target: { value: '12' } });

      expect(screen.getByTestId('receipt-add-receipt-btn')).toBeInTheDocument();
      expect(screen.getByText('Charges')).toBeInTheDocument();
      expect(screen.queryByTestId('try-sample-btn')).not.toBeInTheDocument();
      expect(screen.getByTestId('wizard-status')).toHaveTextContent('Receipt total$12.00');
      expect(screen.getByTestId('wizard-continue-btn')).toHaveTextContent('Add people');
    });

    it('goes straight to Items when the people are already listed', () => {
      seedDraft({});
      render(<ReceiptSplitterPage />);

      expect(screen.getByTestId('wizard-continue-btn')).toHaveTextContent('Who had what');
      clickContinue();

      expectActiveStepNav('items');
    });
  });

  describe('People step', () => {
    it('follows the receipt, with continue disabled until someone is listed', () => {
      openPeopleStep();
      expectActiveStepNav('people');
      expect(screen.queryByTestId('people-list')).not.toBeInTheDocument();
      expect(screen.getByTestId('wizard-continue-btn')).toBeDisabled();
      expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    });

    it('adds people from comma-separated input and enables continue', () => {
      openPeopleStep();
      addPeople('Alice, Bob');
      expect(screen.getByTestId('people-list')).toBeInTheDocument();
      expect(screen.getByTestId('wizard-continue-btn')).not.toBeDisabled();
    });

    it('ignores duplicate names case-insensitively', () => {
      openPeopleStep();
      addPeople('Alice, Bob');
      addPeople('alice, Carol');
      const chips = screen.getByTestId('people-list').querySelectorAll('button');
      expect(chips).toHaveLength(3);
    });

    it('removes a person with the button beside their name', () => {
      openPeopleStep();
      addPeople('Alice, Bob');
      expect(screen.getByTestId('people-list').querySelectorAll('button')).toHaveLength(2);
      fireEvent.click(screen.getByTestId('people-list').querySelectorAll('button')[0]);
      expect(screen.getByTestId('people-list').querySelectorAll('button')).toHaveLength(1);
    });

    it('removing the last person takes the list away and disables continue', () => {
      openPeopleStep();
      addPeople('Alice');
      fireEvent.click(screen.getByTestId('people-list').querySelector('button')!);
      expect(screen.queryByTestId('people-list')).not.toBeInTheDocument();
      expect(screen.getByTestId('wizard-continue-btn')).toBeDisabled();
    });

    it('clears the input field after adding people', () => {
      openPeopleStep();
      addPeople('Alice');
      expect(screen.getByTestId('people-input')).toHaveValue('');
    });

    it('counts the people in the bottom bar once someone is added', () => {
      openPeopleStep();
      expect(screen.getByTestId('wizard-status')).not.toHaveTextContent(/people|person/);
      addPeople('Alice');
      expect(screen.getByTestId('wizard-status')).toHaveTextContent('1 person');
      addPeople('Bob, Carol');
      expect(screen.getByTestId('wizard-status')).toHaveTextContent('3 people');
    });
  });

  describe('Navigation', () => {
    it('progresses through all 4 steps with one page heading on each', async () => {
      seedDraft({
        people: [],
        receipts: [
          makeReceipt({
            id: 'r1',
            items: [
              {
                id: 'r1-i1',
                name: 'Chicken Rice',
                amountInput: '10.00',
                discountPercentInput: '',
                assignment: NOBODY,
              },
            ],
          }),
        ],
      });
      render(<ReceiptSplitterPage />);
      await waitFor(() => expect(screen.getByTestId('wizard-continue-btn')).not.toBeDisabled());
      const expectStep = (step: number) => {
        expectActiveStepNav((['receipt', 'people', 'items', 'final'] as const)[step - 1]);
        expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
      };

      expectStep(1);
      clickContinue();
      expectStep(2);
      addPeople('Alice, Bob');
      clickContinue();
      expectStep(3);
      fireEvent.click(screen.getAllByRole('checkbox', { name: 'Chicken Rice' })[0]);
      clickContinue(); // Alice → Bob
      clickContinue(); // Bob → final
      expect(screen.queryByTestId('wizard-continue-btn')).not.toBeInTheDocument();
      expectStep(4);
    });

    it('keeps the credit footer below the wizard nav so it closes the page', async () => {
      seedDraft({});
      render(<ReceiptSplitterPage />);
      await waitFor(() => expect(screen.getByTestId('wizard-continue-btn')).not.toBeDisabled());

      const workspace = screen.getByTestId('workspace');
      const nav = screen.getByTestId('wizard-continue-btn').closest('footer');
      const credit = screen.getByRole('link', { name: 'Source on GitHub' }).closest('footer');

      expect(workspace.lastElementChild).toBe(credit);
      expect(nav?.nextElementSibling).toBe(credit);
    });

    it('supports back navigation through all steps', async () => {
      seedDraft({ receipts: [bobHasNothing] });
      render(<ReceiptSplitterPage />);
      await waitFor(() => expect(screen.getByTestId('wizard-continue-btn')).not.toBeDisabled());

      clickContinue(); // → claim, Alice
      clickContinue(); // → Bob
      clickContinue(); // → final

      clickBack(); // final → claim, still on Bob
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('What did Bob have?');

      clickBack(); // Bob → Alice
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('What did Alice have?');

      clickBack(); // claim → people
      expectActiveStepNav('people');

      clickBack(); // people → receipt
      expectActiveStepNav('receipt');
      expect(screen.queryByTestId('wizard-back-btn')).not.toBeInTheDocument();
    });

    it('slides each step in from the side it was reached from', async () => {
      seedDraft({ people: [] });
      render(<ReceiptSplitterPage />);
      const panelDirection = () =>
        screen.getByTestId('wizard-step-panel').getAttribute('data-direction');

      expect(panelDirection()).toBe('none');
      clickContinue(); // → people
      expect(panelDirection()).toBe('forward');
      clickBack(); // → receipt
      expect(panelDirection()).toBe('back');
    });

    it('jumps from summary directly back to people through the top nav', async () => {
      seedDraft({});
      render(<ReceiptSplitterPage />);
      await waitFor(() => expect(screen.getByTestId('wizard-continue-btn')).not.toBeDisabled());

      clickContinue();
      clickContinue();
      expectActiveStepNav('final');

      clickStepNav('people');

      expectActiveStepNav('people');
      expect(screen.getByTestId('people-list')).toBeInTheDocument();
    });

    it('jumps from summary directly back to receipt through the top nav', async () => {
      seedDraft({});
      render(<ReceiptSplitterPage />);
      await waitFor(() => expect(screen.getByTestId('wizard-continue-btn')).not.toBeDisabled());

      clickContinue();
      clickContinue();
      expectActiveStepNav('final');

      clickStepNav('receipt');

      expectActiveStepNav('receipt');
      expect(screen.getByTestId('receipt-add-item-btn')).toBeInTheDocument();
    });

    it('jumps from receipt directly to assign when receipt data is valid', async () => {
      seedDraft({});
      render(<ReceiptSplitterPage />);
      await waitFor(() => expect(screen.getByTestId('wizard-continue-btn')).not.toBeDisabled());

      expectActiveStepNav('receipt');

      clickStepNav('items');

      expectActiveStepNav('items');
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('What did Alice have?');
    });

    it('shows Items totals in the foreign currency when the only other receipt is blank', async () => {
      seedDraft({
        people: [{ id: 'p1', name: 'Alice' }],
        receipts: [
          { ...makeReceipt({ id: 'r1', items: [] }), currency: 'SGD' },
          {
            ...makeReceipt({
              id: 'r2',
              items: [
                {
                  id: 'r2-i1',
                  name: 'Nasi Lemak',
                  amountInput: '16.00',
                  discountPercentInput: '',
                  assignment: equalShares(['p1']),
                },
              ],
            }),
            currency: 'MYR',
          },
        ],
        activeReceiptId: 'r2',
      });
      render(<ReceiptSplitterPage />);
      await waitFor(() => expect(screen.getByTestId('wizard-continue-btn')).not.toBeDisabled());

      clickStepNav('items');

      expectActiveStepNav('items');
      expect(screen.getAllByTestId('claim-person-p1')[0]).toHaveTextContent('RM16.00');
      await waitFor(() =>
        expect(screen.getByTestId('wizard-status')).toHaveTextContent('Alice owesRM16.00'),
      );
    });

    it('jumps from receipt directly to summary when assignments are complete', async () => {
      seedDraft({});
      render(<ReceiptSplitterPage />);
      await waitFor(() => expect(screen.getByTestId('wizard-continue-btn')).not.toBeDisabled());

      expectActiveStepNav('receipt');

      clickStepNav('final');

      expectActiveStepNav('final');
      expect(screen.queryByTestId('wizard-continue-btn')).not.toBeInTheDocument();
    });

    it('disables top-nav jumps until each step prerequisite is met', () => {
      render(<ReceiptSplitterPage />);

      expect(screen.getByTestId('wizard-step-nav-people')).toBeDisabled();
      expect(screen.getByTestId('wizard-step-nav-items')).toBeDisabled();
      expect(screen.getByTestId('wizard-step-nav-final')).toBeDisabled();

      fireEvent.change(screen.getByPlaceholderText('Item name'), { target: { value: 'Laksa' } });
      fireEvent.change(screen.getByRole('textbox', { name: 'Price' }), { target: { value: '12' } });

      expect(screen.getByTestId('wizard-step-nav-people')).not.toBeDisabled();
      expect(screen.getByTestId('wizard-step-nav-items')).toBeDisabled();

      clickStepNav('people');
      addPeople('Alice, Bob');

      expect(screen.getByTestId('wizard-step-nav-items')).not.toBeDisabled();
      expect(screen.getByTestId('wizard-step-nav-final')).toBeDisabled();
    });

    it('blocks continue on receipt step until valid items exist', async () => {
      seedDraft({
        receipts: [{ ...makeReceipt({ id: 'r1' }), items: [] }],
      });
      render(<ReceiptSplitterPage />);
      expect(screen.getByTestId('wizard-continue-btn')).toBeDisabled();

      act(() =>
        quickSplitStore.getState().patchReceipt('r1', {
          items: [
            {
              id: 'r1-i1',
              name: 'Chicken Rice',
              amountInput: '8.50',
              discountPercentInput: '',
              assignment: NOBODY,
            },
          ],
        }),
      );
      expect(screen.getByTestId('wizard-continue-btn')).not.toBeDisabled();
    });

    it('keeps the summary out of reach while an item is unclaimed', async () => {
      seedDraft({});
      render(<ReceiptSplitterPage />);
      await waitFor(() => expect(screen.getByTestId('wizard-continue-btn')).not.toBeDisabled());

      clickContinue(); // → claim, Alice
      expect(screen.getByTestId('wizard-step-nav-final')).not.toBeDisabled();
      fireEvent.click(screen.getByTestId('claim-item-toggle-r1-i1')); // Alice
      fireEvent.click(screen.getAllByTestId('claim-person-p2')[0]);
      fireEvent.click(screen.getByTestId('claim-item-toggle-r1-i1')); // Bob
      expect(screen.getByTestId('wizard-step-nav-final')).toBeDisabled();
    });
  });

  describe('Even split', () => {
    it('starts everyone on every item, then opens Items so exceptions can be unticked', async () => {
      seedDraft({
        receipts: [
          makeReceipt({
            id: 'r1',
            items: [
              {
                id: 'r1-i1',
                name: 'Dinner',
                amountInput: '90.00',
                discountPercentInput: '',
                assignment: NOBODY,
              },
            ],
          }),
        ],
      });
      render(<ReceiptSplitterPage />);
      await waitFor(() => expect(screen.getByTestId('wizard-continue-btn')).not.toBeDisabled());

      clickContinue(); // → items
      fireEvent.click(screen.getByRole('button', { name: 'Split all evenly' }));
      const dialog = screen.getByRole('alertdialog');
      expect(dialog).not.toHaveTextContent(/replaces/i);
      expect(quickSplitStore.getState().receipts[0].items[0].assignment).toEqual(NOBODY);
      fireEvent.click(within(dialog).getByRole('button', { name: 'Split evenly' }));

      expectActiveStepNav('items');
      expect(
        Object.keys(quickSplitStore.getState().receipts[0].items[0].assignment.shares),
      ).toEqual(['p1', 'p2']);
    });

    it('shares only the active untouched receipt and preserves claims on other receipts', async () => {
      seedDraft({
        receipts: [
          makeReceipt({
            id: 'r1',
            items: [
              {
                id: 'r1-i1',
                name: 'Tea',
                amountInput: '12',
                discountPercentInput: '',
                assignment: makeAssignment({ p1: 2, p2: 1 }),
              },
            ],
          }),
          makeReceipt({
            id: 'r2',
            items: [
              {
                id: 'r2-i1',
                name: 'Dinner',
                amountInput: '90',
                discountPercentInput: '',
                assignment: NOBODY,
              },
            ],
          }),
        ],
        activeReceiptId: 'r2',
      });
      render(<ReceiptSplitterPage />);
      await waitFor(() => expect(screen.getByTestId('wizard-continue-btn')).not.toBeDisabled());
      clickContinue();

      fireEvent.click(
        within(screen.getByTestId('claim-section-r2')).getByRole('button', {
          name: 'Split all evenly',
        }),
      );
      fireEvent.click(
        within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Split evenly' }),
      );

      expectActiveStepNav('items');
      expect(quickSplitStore.getState().receipts[0].items[0].assignment).toEqual(
        makeAssignment({ p1: 2, p2: 1 }),
      );
      expect(quickSplitStore.getState().receipts[1].items[0].assignment).toEqual(
        equalShares(['p1', 'p2']),
      );
    });

    it('confirms replacement, preserves selections on cancel, and disables after sharing', async () => {
      seedDraft({});
      render(<ReceiptSplitterPage />);
      await waitFor(() => expect(screen.getByTestId('wizard-continue-btn')).not.toBeDisabled());
      expect(screen.queryByRole('button', { name: 'Split all evenly' })).not.toBeInTheDocument();
      clickContinue();
      expect(screen.getByRole('button', { name: 'Split all evenly' })).toBeDisabled();
      fireEvent.click(screen.getByTestId('claim-item-toggle-r1-i1'));
      const original = quickSplitStore.getState().receipts;
      fireEvent.click(screen.getByRole('button', { name: 'Split all evenly' }));
      expect(screen.getByRole('alertdialog')).toHaveTextContent(/replaces/i);
      fireEvent.click(
        within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Cancel' }),
      );
      expect(quickSplitStore.getState().receipts).toEqual(original);
      fireEvent.click(screen.getByRole('button', { name: 'Split all evenly' }));
      fireEvent.click(
        within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Split evenly' }),
      );
      expect(screen.getByRole('button', { name: 'Split all evenly' })).toBeDisabled();
      fireEvent.click(screen.getByTestId('claim-item-toggle-r1-i1'));
      expect(screen.getByRole('button', { name: 'Split all evenly' })).toBeEnabled();
      vi.restoreAllMocks();
    });
  });

  describe('Receipt step', () => {
    it('shows empty state when all items are removed', async () => {
      seedDraft({});
      render(<ReceiptSplitterPage />);
      await waitFor(() => expect(screen.getByTestId('wizard-continue-btn')).not.toBeDisabled());

      expect(screen.queryByTestId('receipt-empty-state')).not.toBeInTheDocument();

      // Remove all items via the store to trigger empty state
      const { activeReceiptId, patchReceipt } = quickSplitStore.getState();
      act(() => patchReceipt(activeReceiptId, { items: [] }));
      await waitFor(() => expect(screen.getByTestId('receipt-empty-state')).toBeInTheDocument());
    });

    it('adds an item to the store when the empty state add button is clicked', async () => {
      seedDraft({});
      render(<ReceiptSplitterPage />);
      await waitFor(() => expect(screen.getByTestId('wizard-continue-btn')).not.toBeDisabled());

      // Clear items to trigger empty state
      const { activeReceiptId, patchReceipt } = quickSplitStore.getState();
      act(() => patchReceipt(activeReceiptId, { items: [] }));
      await waitFor(() => expect(screen.getByTestId('receipt-empty-state')).toBeInTheDocument());

      fireEvent.click(screen.getByTestId('receipt-add-item-btn'));
      expect(quickSplitStore.getState().receipts[0].items.length).toBe(1);
    });
  });

  describe('Claim step', () => {
    async function navigateToClaim(receipts?: object[]) {
      seedDraft(receipts ? { receipts } : {});
      render(<ReceiptSplitterPage />);
      await waitFor(() => expect(screen.getByTestId('wizard-continue-btn')).not.toBeDisabled());
      clickContinue(); // → claim
    }

    const unclaimedItem = {
      id: 'r1-i2',
      name: 'Teh Peng',
      amountInput: '2.00',
      discountPercentInput: '',
      assignment: NOBODY,
    };

    it('shows completion inside the bottom status then restores the owes label', async () => {
      await navigateToClaim([makeReceipt({ id: 'r1', items: [unclaimedItem] })]);
      vi.useFakeTimers();
      try {
        fireEvent.click(screen.getByTestId('claim-item-toggle-r1-i2'));
        const message = screen.getByTestId('claim-all-assigned');
        expect(screen.getByTestId('wizard-status')).toContainElement(message);
        expect(screen.getByTestId('claim-owes-panel')).toHaveAttribute('aria-hidden', 'true');
        expect(screen.getByRole('status')).toHaveTextContent('All assigned');
        expect(screen.getByTestId('wizard-step-panel')).not.toContainElement(message);
        expect(screen.getByTestId('wizard-status')).toHaveTextContent('$2.00');
        act(() => vi.advanceTimersByTime(1600));
        expect(screen.queryByTestId('claim-all-assigned')).not.toBeInTheDocument();
        expect(screen.getByTestId('wizard-status')).toHaveTextContent('Alice owes$2.00');
        expect(screen.getByTestId('claim-owes-panel')).toHaveAttribute('aria-hidden', 'false');
      } finally {
        vi.useRealTimers();
      }
    });

    it('returns from completion to the currently selected person and amount', async () => {
      await navigateToClaim([makeReceipt({ id: 'r1', items: [unclaimedItem] })]);
      vi.useFakeTimers();
      try {
        fireEvent.click(screen.getByTestId('claim-item-toggle-r1-i2'));
        fireEvent.click(screen.getAllByTestId('claim-person-p2')[0]);
        expect(screen.getByRole('status')).toHaveTextContent('All assigned');
        act(() => vi.advanceTimersByTime(1600));
        expect(screen.queryByTestId('claim-all-assigned')).not.toBeInTheDocument();
        expect(screen.getByTestId('wizard-status')).toHaveTextContent('Bob owes$0.00');
      } finally {
        vi.useRealTimers();
      }
    });

    it('clears completion immediately if an item becomes unassigned again', async () => {
      await navigateToClaim([makeReceipt({ id: 'r1', items: [unclaimedItem] })]);
      fireEvent.click(screen.getByTestId('claim-item-toggle-r1-i2'));
      expect(screen.getByTestId('wizard-status')).toContainElement(
        screen.getByTestId('claim-all-assigned'),
      );
      fireEvent.click(screen.getByTestId('claim-item-toggle-r1-i2'));
      expect(screen.queryByTestId('claim-all-assigned')).not.toBeInTheDocument();
      expect(screen.getByTestId('wizard-status')).toHaveTextContent('Alice owes$0.00');
    });

    it('starts with the first person and shows who owes what in the bottom bar', async () => {
      await navigateToClaim();

      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('What did Alice have?');
      expect(screen.getByTestId('wizard-status')).toHaveTextContent(/^AAlice owes\$5\.00$/);
      expect(screen.getByTestId('wizard-continue-btn')).toHaveTextContent('See summary');
      expect(screen.getByTestId('claim-item-toggle-r1-i1')).toHaveAttribute('aria-checked', 'true');
    });

    it('toggles the active person off an item and updates their total', async () => {
      await navigateToClaim();

      fireEvent.click(screen.getByTestId('claim-item-toggle-r1-i1'));

      expect(screen.getByTestId('claim-item-toggle-r1-i1')).toHaveAttribute(
        'aria-checked',
        'false',
      );
      expect(screen.getByTestId('claim-item-claimants-r1-i1')).toHaveAccessibleName('Bob');
      expect(screen.getByTestId('wizard-status')).toHaveTextContent('Alice owes$0.00');
    });

    it('moves to the next person and shows See summary on the last one when all is claimed', async () => {
      await navigateToClaim([bobHasNothing]);
      expect(screen.getByTestId('wizard-continue-btn')).toHaveTextContent('Next: Bob');

      clickContinue();

      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('What did Bob have?');
      expect(screen.getByTestId('wizard-continue-btn')).toHaveTextContent('See summary');
      clickContinue();
      expect(screen.getByTestId('export-save-image-btn')).toBeInTheDocument();
    });

    it('splits what is left evenly from the last person, then shows the summary', async () => {
      await navigateToClaim([
        makeReceipt({
          id: 'r1',
          items: [
            {
              id: 'r1-i1',
              name: 'Chicken Rice',
              amountInput: '10.00',
              discountPercentInput: '',
              assignment: equalShares(['p1']),
            },
            unclaimedItem,
          ],
        }),
      ]);

      clickContinue(); // → Bob
      expect(screen.getByTestId('wizard-continue-btn')).toHaveTextContent('Split 1 left evenly');
      clickContinue();

      const dialog = screen.getByRole('alertdialog');
      expect(within(dialog).getByTestId('split-leftovers-list')).toHaveTextContent(
        unclaimedItem.name,
      );
      fireEvent.click(within(dialog).getByRole('button', { name: 'Split evenly' }));

      expect(screen.getByTestId('export-save-image-btn')).toBeInTheDocument();
      const items = quickSplitStore.getState().receipts[0].items;
      expect(items[1].assignment).toEqual(equalShares(['p1', 'p2']));
      expect(items[0].assignment).toEqual(equalShares(['p1']));
    });

    it('shows the full receipt total on the receipt step before anything is claimed', async () => {
      seedDraft({ receipts: [makeReceipt({ id: 'r1', items: [unclaimedItem] })] });
      render(<ReceiptSplitterPage />);
      await waitFor(() => expect(screen.getByTestId('wizard-continue-btn')).not.toBeDisabled());

      expect(screen.getByTestId('wizard-status')).toHaveTextContent('Receipt total$2.00');
    });

    it('leaves the other half of an item for the next person and splits it from the last', async () => {
      await navigateToClaim([
        makeReceipt({
          id: 'r1',
          items: [
            {
              id: 'r1-i1',
              name: 'Garlic bread',
              amountInput: '6.00',
              discountPercentInput: '',
              assignment: equalShares(['p1']),
            },
          ],
        }),
      ]);

      fireEvent.click(screen.getByTestId('claim-item-amount-r1-i1'));
      fireEvent.click(screen.getByTestId('claim-item-amount-r1-i1'));
      const input = screen.getByTestId('claim-item-amount-r1-i1-input');
      fireEvent.change(input, { target: { value: '50%' } });
      fireEvent.blur(input);
      expect(screen.getByTestId('wizard-status')).toHaveTextContent('Alice owes$3.00');

      clickContinue(); // → Bob
      expect(screen.getByTestId('claim-item-claimants-r1-i1')).toHaveAccessibleName(
        'Alice, 1/2 left',
      );
      expect(screen.getByTestId('wizard-continue-btn')).toHaveTextContent('Split 1 left evenly');
      clickContinue();

      const dialog = screen.getByRole('alertdialog');
      expect(within(dialog).getByTestId('split-leftovers-list')).toHaveTextContent(
        'Only the 1/2 left',
      );
      fireEvent.click(within(dialog).getByRole('button', { name: 'Split evenly' }));

      expect(screen.getByTestId('export-save-image-btn')).toBeInTheDocument();
      const [item] = quickSplitStore.getState().receipts[0].items;
      expect(item.assignment).toEqual({ shares: { p1: 3, p2: 1 }, unassignedShare: 0 });
    });

    it('shows every receipt on one page and counts what is left across them', async () => {
      await navigateToClaim([
        makeReceipt({ id: 'r1' }),
        makeReceipt({ id: 'r2', items: [{ ...unclaimedItem, id: 'r2-i1' }] }),
      ]);

      expect(screen.getByTestId('claim-item-r1-i1')).toBeInTheDocument();
      expect(screen.getByTestId('claim-item-r2-i1')).toBeInTheDocument();

      fireEvent.click(screen.getByTestId('claim-item-toggle-r2-i1'));

      const [, r2] = quickSplitStore.getState().receipts;
      expect(r2.items[0].assignment).toEqual(equalShares(['p1']));
    });

    it('assigns by item with a count of what is assigned, and keeps that mode after a reload', async () => {
      const receipts = [
        makeReceipt({ id: 'r1', items: [{ ...unclaimedItem, id: 'r1-i1' }, unclaimedItem] }),
      ];
      await navigateToClaim(receipts);

      fireEvent.click(screen.getByRole('radio', { name: 'By item' }));
      expect(screen.getByTestId('wizard-status')).toHaveTextContent('Assigned0 of 2');
      expect(screen.getByTestId('wizard-continue-btn')).toHaveTextContent('Split 2 left evenly');

      fireEvent.click(screen.getByTestId('item-claim-chip-r1-i1-p2'));
      expect(quickSplitStore.getState().receipts[0].items[0].assignment).toEqual(
        equalShares(['p2']),
      );
      expect(screen.getAllByTestId('claim-person-p2')[0]).toHaveTextContent('$2.00');
      expect(screen.getByTestId('wizard-status')).toHaveTextContent('Assigned1 of 2');

      cleanup();
      reloadWorkspace();
      render(<ReceiptSplitterPage />);

      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Who had each item?');
      expect(screen.getByTestId('item-claim-toggle-r1-i2')).toHaveAttribute(
        'aria-expanded',
        'true',
      );
      clickBack();
      expectActiveStepNav('people');
    });
  });

  describe('Summary step', () => {
    async function navigateToFinal() {
      seedDraft({});
      render(<ReceiptSplitterPage />);
      await waitFor(() => expect(screen.getByTestId('wizard-continue-btn')).not.toBeDisabled());
      clickContinue(); // → claim, Alice
      clickContinue(); // → final, as everything and everyone is covered
    }

    it('puts Save image in the bottom bar beside Back', async () => {
      await navigateToFinal();
      const bar = screen.getByTestId('wizard-back-btn').closest('footer');
      expect(screen.queryByTestId('wizard-continue-btn')).not.toBeInTheDocument();
      expect(bar).toContainElement(screen.getByTestId('export-save-image-btn'));
    });

    it('triggers image generation when save image is clicked', async () => {
      await navigateToFinal();
      fireEvent.click(screen.getByTestId('export-save-image-btn'));
      await waitFor(() => expect(generatePersonBreakdownImageMock).toHaveBeenCalledTimes(1));
    });

    it('triggers clipboard write when copy text is clicked', async () => {
      await navigateToFinal();
      fireEvent.click(screen.getByTestId('export-copy-text-btn'));
      await waitFor(() => expect(navigator.clipboard.writeText).toHaveBeenCalledTimes(1));
    });

    it('navigates back to receipt step when add new receipt is clicked', async () => {
      await navigateToFinal();
      fireEvent.click(screen.getByTestId('summary-add-receipt-btn'));
      expectActiveStepNav('receipt');
    });
  });

  describe('Reconciliation', () => {
    it('shows the apply discount button when computed total exceeds the receipt total', async () => {
      seedDraft({
        receipts: [
          makeReceipt({
            id: 'r1',
            items: [
              {
                id: 'i1',
                name: 'Pizza',
                amountInput: '10.00',
                discountPercentInput: '',
                assignment: equalShares(['p1']),
              },
            ],
            receiptTotalInput: '8.00',
          }),
        ],
      });
      render(<ReceiptSplitterPage />);
      await waitFor(() => expect(screen.getByTestId('wizard-continue-btn')).not.toBeDisabled());
      expect(screen.getByTestId('apply-discount-reconcile-btn')).toBeInTheDocument();
    });

    it('does not show the button when totals match', async () => {
      seedDraft({
        receipts: [
          makeReceipt({
            id: 'r1',
            items: [
              {
                id: 'i1',
                name: 'Pizza',
                amountInput: '10.00',
                discountPercentInput: '',
                assignment: equalShares(['p1']),
              },
            ],
            receiptTotalInput: '10.00',
          }),
        ],
      });
      render(<ReceiptSplitterPage />);
      await waitFor(() => expect(screen.getByTestId('wizard-continue-btn')).not.toBeDisabled());
      expect(screen.queryByTestId('apply-discount-reconcile-btn')).not.toBeInTheDocument();
    });

    it('does not show the button when no receipt total is set', async () => {
      seedDraft({
        receipts: [
          makeReceipt({
            id: 'r1',
            items: [
              {
                id: 'i1',
                name: 'Pizza',
                amountInput: '10.00',
                discountPercentInput: '',
                assignment: equalShares(['p1']),
              },
            ],
            receiptTotalInput: '',
          }),
        ],
      });
      render(<ReceiptSplitterPage />);
      await waitFor(() => expect(screen.getByTestId('wizard-continue-btn')).not.toBeDisabled());
      expect(screen.queryByTestId('apply-discount-reconcile-btn')).not.toBeInTheDocument();
    });

    it('applying the discount resolves the discrepancy and hides the button', async () => {
      seedDraft({
        receipts: [
          makeReceipt({
            id: 'r1',
            items: [
              {
                id: 'i1',
                name: 'Pizza',
                amountInput: '10.00',
                discountPercentInput: '',
                assignment: equalShares(['p1']),
              },
            ],
            receiptTotalInput: '8.00',
          }),
        ],
      });
      render(<ReceiptSplitterPage />);
      await waitFor(() => expect(screen.getByTestId('wizard-continue-btn')).not.toBeDisabled());
      fireEvent.click(screen.getByTestId('apply-discount-reconcile-btn'));
      expect(screen.queryByTestId('apply-discount-reconcile-btn')).not.toBeInTheDocument();
    });
  });

  describe('Amounts in the bottom bar', () => {
    it('switches straight to the next person’s amount, without counting from the last one’s', async () => {
      vi.stubGlobal('matchMedia', () => ({ matches: true }));
      try {
        seedDraft({
          receipts: [
            makeReceipt({
              id: 'r1',
              items: [
                {
                  id: 'i1',
                  name: 'Laksa',
                  amountInput: '10.00',
                  discountPercentInput: '',
                  assignment: equalShares(['p1']),
                },
              ],
            }),
          ],
        });
        render(<ReceiptSplitterPage />);
        await waitFor(() => expect(screen.getByTestId('wizard-continue-btn')).not.toBeDisabled());
        clickContinue();
        const status = screen.getByTestId('wizard-status');
        expect(status).toHaveTextContent('Alice owes');

        clickContinue();

        expect(status).toHaveTextContent('Bob owes$0.00');
        expect(status.querySelector('[data-counting]')).toBeNull();
      } finally {
        vi.unstubAllGlobals();
      }
    });
  });

  describe('Printed total in the bottom bar', () => {
    it('shows how far off the items are until they match', async () => {
      seedDraft({
        receipts: [makeReceipt({ id: 'r1', receiptTotalInput: '10.40' })],
      });
      render(<ReceiptSplitterPage />);
      await waitFor(() => expect(screen.getByTestId('wizard-continue-btn')).not.toBeDisabled());
      expect(screen.getByTestId('wizard-status')).toHaveTextContent('Mismatch$0.40');
      expect(screen.getByTestId('wizard-continue-btn')).not.toBeDisabled();

      fireEvent.click(screen.getByTestId('add-rounding-reconcile-btn'));

      expect(screen.getByTestId('wizard-status')).toHaveTextContent('Receipt total$10.40');
    });

    it('leaves the tip out of the receipt total', async () => {
      seedDraft({
        receipts: [makeReceipt({ id: 'r1', receiptTotalInput: '10.00' })],
      });
      render(<ReceiptSplitterPage />);
      await waitFor(() => expect(screen.getByTestId('wizard-continue-btn')).not.toBeDisabled());
      fireEvent.click(screen.getByRole('switch', { name: 'Tip' }));

      expect(screen.getByText('$11.80')).toBeInTheDocument();
      expect(screen.getByTestId('wizard-status')).toHaveTextContent('Receipt total$10.00');
    });
  });

  describe('GeminiApiKeyModal', () => {
    beforeEach(() => {
      useGeminiStore.setState({ geminiApiKeyInput: '' });
    });

    // A receipt with nothing on it yet, so the scan card is at full size and offers the key.
    async function openKeyDialog() {
      seedDraft({ receipts: [makeReceipt({ id: 'r1', items: [] })] });
      render(<ReceiptSplitterPage />);
      expect(screen.queryByLabelText('API key')).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Add key' }));
    }

    it('opens from the scan card, and never by itself', async () => {
      await openKeyDialog();
      expect(screen.getByLabelText('API key')).toBeInTheDocument();
    });

    it('Not now closes the modal without saving a key', async () => {
      await openKeyDialog();
      fireEvent.click(screen.getByRole('button', { name: 'Not now' }));
      expect(screen.queryByLabelText('API key')).not.toBeInTheDocument();
      expect(useGeminiStore.getState().geminiApiKeyInput).toBe('');
    });

    it('saving a key closes the modal and persists the value in the store', async () => {
      await openKeyDialog();
      fireEvent.change(screen.getByLabelText('API key'), { target: { value: 'my-gemini-key' } });
      fireEvent.click(screen.getByRole('button', { name: /Save/i }));
      expect(screen.queryByLabelText('API key')).not.toBeInTheDocument();
      expect(useGeminiStore.getState().geminiApiKeyInput).toBe('my-gemini-key');
    });

    it('shows the current Gemini model and saves model selection changes', async () => {
      useGeminiStore.setState({ geminiApiKeyInput: '', geminiModel: GEMINI_MODELS[1] });
      await openKeyDialog();

      expect(screen.getByRole('combobox', { name: 'Model', hidden: true })).toHaveValue(
        GEMINI_MODELS[1],
      );

      fireEvent.change(screen.getByRole('combobox', { name: 'Model', hidden: true }), {
        target: { value: GEMINI_MODELS[3] },
      });
      fireEvent.change(screen.getByLabelText('API key'), { target: { value: 'my-gemini-key' } });
      fireEvent.click(screen.getByRole('button', { name: /Save/i }));

      expect(useGeminiStore.getState().geminiModel).toBe(GEMINI_MODELS[3]);
      expect(window.localStorage.getItem(LOCAL_STORAGE_OCR_SETTINGS_KEY)).toContain(
        GEMINI_MODELS[3],
      );
    });
  });

  describe('Edge cases', () => {
    it('falls back to people step and blocks continue when all people are removed', async () => {
      seedDraft({});
      render(<ReceiptSplitterPage />);
      await waitFor(() => expect(screen.getByTestId('wizard-continue-btn')).not.toBeDisabled());

      clickContinue(); // → claim, Alice
      clickContinue(); // → final, as everything and everyone is covered

      clickBack(); // → claim, Alice
      clickBack(); // → people

      fireEvent.click(screen.getByTestId('remove-person-p1'));
      fireEvent.click(screen.getByTestId('remove-person-p2'));

      expect(screen.queryByTestId('people-list')).not.toBeInTheDocument();
      expect(screen.getByTestId('wizard-continue-btn')).toBeDisabled();
    });

    it('falls back from final to the claim step when assignments become incomplete', async () => {
      seedDraft({});
      render(<ReceiptSplitterPage />);
      await waitFor(() => expect(screen.getByTestId('wizard-continue-btn')).not.toBeDisabled());

      clickContinue();
      clickContinue();
      expect(screen.queryByTestId('wizard-continue-btn')).not.toBeInTheDocument();

      act(() =>
        quickSplitStore.getState().updateItem('r1', 'r1-i1', (item) => ({
          ...item,
          assignment: NOBODY,
        })),
      );

      await waitFor(() => {
        expect(screen.queryByTestId('export-save-image-btn')).not.toBeInTheDocument();
      });
    });
  });

  describe('Header menu', () => {
    it('loads an example split on an empty workspace straight into Items', () => {
      render(<ReceiptSplitterPage />);

      fireEvent.keyDown(screen.getByTestId('workspace-menu-btn'), { key: 'Enter' });
      fireEvent.click(screen.getByTestId('workspace-preset-dinner-for-twelve'));

      expectActiveStepNav('items');
      expect(quickSplitStore.getState().people).toHaveLength(12);
      expect(screen.getByTestId('wizard-step-nav-final')).not.toBeDisabled();
    });

    it('resets the split from Items, keeping it on cancel and landing on the receipt once confirmed', () => {
      seedDraft({});
      render(<ReceiptSplitterPage />);
      clickContinue(); // → claim
      expectActiveStepNav('items');

      const openResetDialog = () => {
        fireEvent.keyDown(screen.getByTestId('workspace-menu-btn'), { key: 'Enter' });
        fireEvent.click(screen.getByTestId('workspace-reset-btn'));
        return within(screen.getByRole('alertdialog', { name: 'Reset this split?' }));
      };

      fireEvent.click(openResetDialog().getByRole('button', { name: 'Cancel' }));
      expectActiveStepNav('items');
      expect(quickSplitStore.getState().people.map((person) => person.name)).toEqual([
        'Alice',
        'Bob',
      ]);
      expect(quickSplitStore.getState().receipts[0].items[0].name).toBe('Chicken Rice');

      fireEvent.click(openResetDialog().getByRole('button', { name: 'Reset split' }));
      expectActiveStepNav('receipt');
      const { people, receipts } = quickSplitStore.getState();
      expect(people).toEqual([]);
      expect(receipts).toHaveLength(1);
      expect(receipts[0].items.map((item) => item.name)).not.toContain('Chicken Rice');
    });

    it('exports the workspace as a dated JSON file', () => {
      seedDraft({});
      render(<ReceiptSplitterPage />);

      fireEvent.keyDown(screen.getByTestId('workspace-menu-btn'), { key: 'Enter' });
      fireEvent.click(screen.getByTestId('workspace-export-btn'));

      const blob = vi.mocked(URL.createObjectURL).mock.calls[0][0] as Blob;
      expect(blob.type).toBe('application/json');
      expect(HTMLAnchorElement.prototype.click).toHaveBeenCalledTimes(1);
      expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    });
  });

  describe('Persistence', () => {
    it('does not overwrite localStorage with empty state during StrictMode double-invocation', async () => {
      seedDraft({});
      render(
        <StrictMode>
          <ReceiptSplitterPage />
        </StrictMode>,
      );

      await waitFor(() => {
        expect(screen.getByDisplayValue('Chicken Rice')).toBeInTheDocument();
      });

      const saved = window.localStorage.getItem('split:receipt-draft:v1');
      expect(saved).not.toBeNull();
      const parsed = JSON.parse(saved!);
      expect(parsed.people).toHaveLength(2);
    });

    it('restores the wizard step after unmount and remount', async () => {
      seedDraft({});
      const { unmount } = render(<ReceiptSplitterPage />);

      await waitFor(() => expect(screen.getByTestId('wizard-continue-btn')).not.toBeDisabled());
      clickStepNav('people');

      await waitFor(() => {
        const saved = window.localStorage.getItem('split:simple-wizard-state:v1');
        expect(saved).toContain('people');
      });

      unmount();
      reloadWorkspace();
      render(<ReceiptSplitterPage />);

      await waitFor(() => {
        expectActiveStepNav('people');
      });
    });

    it('restores item assignments after unmount and remount', async () => {
      seedDraft({});
      const { unmount } = render(<ReceiptSplitterPage />);
      await waitFor(() => expect(screen.getByTestId('wizard-continue-btn')).not.toBeDisabled());

      clickContinue(); // → claim, Alice
      fireEvent.click(screen.getAllByTestId('claim-person-p2')[0]); // → Bob
      fireEvent.click(screen.getByTestId('claim-item-toggle-r1-i1'));
      expect(screen.getByTestId('claim-item-toggle-r1-i1')).toHaveAttribute(
        'aria-checked',
        'false',
      );

      // Wait for both draft and wizard state to persist before unmounting
      await waitFor(() => {
        const draft = window.localStorage.getItem('split:receipt-draft:v1');
        const wizard = window.localStorage.getItem('split:simple-wizard-state:v1');
        expect(draft).toContain('"shares":{"p1":1}');
        expect(wizard).toContain('items');
      });

      unmount();
      reloadWorkspace();
      render(<ReceiptSplitterPage />);

      // Restores to Bob on the claim step from localStorage — no navigation needed
      await waitFor(() => {
        expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('What did Bob have?');
        expect(screen.getByTestId('claim-item-claimants-r1-i1')).toHaveAccessibleName('Alice');
      });
    });
  });
});

it('completes a person removal when navigating away before the exit finishes', () => {
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  try {
    openPeopleStep();
    addPeople('Alice, Bob');
    const alice = quickSplitStore.getState().people.find((person) => person.name === 'Alice');
    if (!alice) throw new Error('Alice was not added');
    fireEvent.click(screen.getByTestId(`remove-person-${alice.id}`));
    clickContinue();
    clickBack();
    expect(quickSplitStore.getState().people.map((person) => person.name)).toEqual(['Bob']);
  } finally {
    vi.unstubAllGlobals();
  }
});

describe('app updates', () => {
  it('waits on the receipt step and while a photo is loaded, which a reload would lose', () => {
    seedDraft({});
    render(<ReceiptSplitterPage />);
    const onReceipt = appUpdateHeld();
    clickContinue();
    const onItems = appUpdateHeld();
    clickBack();
    const onPeople = appUpdateHeld();
    act(() =>
      quickSplitStore.getState().patchReceipt('r1', { receiptFile: new File(['x'], 'r.jpg') }),
    );

    expect({ onReceipt, onItems, onPeople }).toEqual({
      onReceipt: true,
      onItems: false,
      onPeople: false,
    });
    expect(appUpdateHeld()).toBe(true);
  });
});
