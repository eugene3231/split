import { createContext, useContext } from 'react';
import { createStore, useStore, type StoreApi } from 'zustand';
import {
  LOCAL_STORAGE_DRAFT_KEY,
  LOCAL_STORAGE_WIZARD_STATE_KEY,
  defaultDiscountState,
  defaultGstState,
  defaultTipState,
  defaultServiceChargeState,
} from '@features/split-workspace/constants';
import {
  loadPersistedDraft,
  savePersistedDraft,
} from '@features/split-workspace/logic/draftStorage';
import { BASE_CURRENCY, type CurrencyCode } from '@shared/constants';
import { createId } from '@shared/logic/core/id';
import type { EditableItem, OcrResponse, Person, Receipt } from '@shared/types';
import type { SessionDraft, WorkspaceState } from '@features/split-workspace/types';
import {
  isNonEmpty,
  mapNonEmpty,
  type NonEmptyArray,
} from '@features/split-workspace/logic/nonEmpty';
import {
  buildInitialItems,
  createDefaultItem,
  syncItemsWithPeople,
} from '@features/split-workspace/logic/assignment';
import { buildReceiptOcrReplacement } from '@features/split-workspace/logic/applyOcrResultToReceipt';

type ReceiptScanCommit =
  { kind: 'applied' } | { kind: 'empty' } | { kind: 'changed' } | { kind: 'removed' };

interface ApplyReceiptScanArgs {
  receipt: Receipt;
  people: Person[];
  payload: OcrResponse;
}

function createBlankReceipt(name: string, currency: CurrencyCode): Receipt {
  return {
    id: createId(),
    name,
    items: [createDefaultItem()],
    discount: { ...defaultDiscountState },
    serviceCharge: { ...defaultServiceChargeState },
    gst: { ...defaultGstState },
    tip: { ...defaultTipState },
    receiptTotalInput: '',
    roundingInput: '',
    currency,
    exchangeRateOverride: null,
  };
}

/** The next `Receipt N` that no receipt is already called, whatever its case. */
function nextReceiptName(receipts: Receipt[]): string {
  const taken = new Set(receipts.map((receipt) => receipt.name.trim().toLowerCase()));
  let number = receipts.length + 1;
  while (taken.has(`receipt ${number}`)) number += 1;
  return `Receipt ${number}`;
}

function blankWorkspace(): WorkspaceState {
  const receipt = createBlankReceipt('Receipt 1', BASE_CURRENCY);
  return {
    people: [],
    receipts: [receipt],
    activeReceiptId: receipt.id,
    payerId: null,
    payerMobile: '',
  };
}

function workspaceFromDraft(draft: SessionDraft): WorkspaceState {
  return {
    people: draft.people,
    receipts: mapNonEmpty(draft.receipts, (receipt) => ({
      ...receipt,
      items: buildInitialItems(receipt.items, draft.people),
    })),
    activeReceiptId: draft.activeReceiptId,
    payerId: draft.payerId,
    payerMobile: draft.payerMobile,
  };
}

/** The workspace saved under `draftKey`, or null when nothing readable is saved there. */
export function loadSavedWorkspace(draftKey: string): WorkspaceState | null {
  const draft = loadPersistedDraft(draftKey);
  return draft ? workspaceFromDraft(draft) : null;
}

function withPeople(workspace: WorkspaceState, people: Person[]): WorkspaceState {
  return { ...workspace, people, receipts: syncReceiptsWithPeople(workspace.receipts, people) };
}

/** The number belongs to whoever paid, so it goes when they are no longer the payer. */
function changePayer(
  state: WorkspaceState,
  payerId: string | null,
): Pick<WorkspaceState, 'payerId' | 'payerMobile'> {
  const keepsNumber = state.payerId === null || state.payerId === payerId;
  return { payerId, payerMobile: keepsNumber ? state.payerMobile : '' };
}

function updateReceipt(
  receipts: NonEmptyArray<Receipt>,
  receiptId: string,
  update: (receipt: Receipt) => Receipt,
): NonEmptyArray<Receipt> {
  return mapNonEmpty(receipts, (receipt) => (receipt.id === receiptId ? update(receipt) : receipt));
}

function syncReceiptsWithPeople(
  receipts: NonEmptyArray<Receipt>,
  people: Person[],
): NonEmptyArray<Receipt> {
  return mapNonEmpty(receipts, (receipt) => ({
    ...receipt,
    items: syncItemsWithPeople(receipt.items, people),
  }));
}

/** Any field of a receipt except the id it is addressed by. */
export type ReceiptPatch = Partial<Omit<Receipt, 'id'>>;

interface ReceiptStoreActions {
  /** Adds the names that are not blank and not already in the split. */
  addPeople: (names: string[]) => void;
  removePerson: (personId: string) => void;
  removeAllPeople: () => void;

  /** The new receipt starts in the open receipt's currency. */
  addReceipt: () => void;
  /** The last receipt stays: a workspace always has one. */
  removeReceipt: (receiptId: string) => void;
  setActiveReceiptId: (receiptId: string) => void;
  /** A blank name keeps the current one. */
  renameReceipt: (receiptId: string, name: string) => void;
  /** A custom exchange rate belongs to the currency it was typed for, so it is cleared. */
  setReceiptCurrency: (receiptId: string, currency: CurrencyCode) => void;
  patchReceipt: (receiptId: string, patch: ReceiptPatch) => void;
  applyReceiptScan: (args: ApplyReceiptScanArgs) => ReceiptScanCommit;

  addItem: (receiptId: string) => void;
  /** The last item stays: a receipt always has a row to type into. */
  removeItem: (receiptId: string, itemId: string) => void;
  updateItem: (
    receiptId: string,
    itemId: string,
    update: (item: EditableItem) => EditableItem,
  ) => void;
  /** Rewrites every item on a receipt at once, such as splitting them all evenly. */
  updateItems: (
    receiptId: string,
    update: (items: EditableItem[], people: Person[]) => EditableItem[],
  ) => void;

  /** Changing from one payer to another clears the PayNow number, which was the first one's. */
  setPayer: (personId: string | null) => void;
  setPayerMobile: (mobile: string) => void;
  resetSplit: () => void;
  loadWorkspace: (draft: SessionDraft) => void;
}

type ReceiptStore = WorkspaceState & ReceiptStoreActions;

export type WorkspaceStoreApi = StoreApi<ReceiptStore> & {
  readonly draftKey: string;
  readonly wizardKey: string;
};

interface WorkspaceStoreOptions {
  draftKey: string;
  wizardKey: string;
  /** Where a key with nothing saved under it starts; a blank workspace otherwise. */
  initial?: WorkspaceState;
  /** Fixes who is in the split: a saved workspace keeps its receipts but takes these people. */
  people?: Person[];
}

/** The store always holds at least one receipt, and `activeReceiptId` names one of them. */
export function selectActiveReceipt(state: WorkspaceState): Receipt {
  return (
    state.receipts.find((receipt) => receipt.id === state.activeReceiptId) ?? state.receipts[0]
  );
}

const retired = new WeakSet<object>();

/**
 * Marks a workspace whose editor has closed. It saves nothing more, and a scan still on its way
 * is dropped, so reopening the same draft in a new workspace is never overwritten by the old one.
 */
export function retireWorkspace(store: object): void {
  retired.add(store);
}

/** Undoes `retireWorkspace`, for an editor that mounts again with the same workspace. */
export function reviveWorkspace(store: object): void {
  retired.delete(store);
}

export function isWorkspaceRetired(store: object): boolean {
  return retired.has(store);
}

export function createWorkspaceStore({
  draftKey,
  wizardKey,
  initial,
  people,
}: WorkspaceStoreOptions): WorkspaceStoreApi {
  const saved = loadSavedWorkspace(draftKey) ?? initial ?? blankWorkspace();
  const store = createStore<ReceiptStore>((set) => ({
    ...(people ? withPeople(saved, people) : saved),

    addPeople: (names) => {
      set((state) => {
        const existing = new Set(state.people.map((person) => person.name.toLowerCase()));
        const additions = names
          .map((name) => name.trim())
          .filter((name) => {
            const key = name.toLowerCase();
            if (key.length === 0 || existing.has(key)) return false;
            existing.add(key);
            return true;
          })
          .map((name) => ({ id: createId(), name }));

        if (additions.length === 0) {
          return state;
        }

        const people = [...state.people, ...additions];
        return { people, receipts: syncReceiptsWithPeople(state.receipts, people) };
      });
    },
    removePerson: (personId) => {
      set((state) => {
        const people = state.people.filter((person) => person.id !== personId);
        return {
          people,
          receipts: syncReceiptsWithPeople(state.receipts, people),
          ...(state.payerId === personId && changePayer(state, null)),
        };
      });
    },
    removeAllPeople: () => {
      set((state) => ({
        people: [],
        receipts: syncReceiptsWithPeople(state.receipts, []),
        ...changePayer(state, null),
      }));
    },

    addReceipt: () => {
      set((state) => {
        const receipt = createBlankReceipt(
          nextReceiptName(state.receipts),
          selectActiveReceipt(state).currency,
        );
        return { receipts: [...state.receipts, receipt], activeReceiptId: receipt.id };
      });
    },
    removeReceipt: (receiptId) => {
      set((state) => {
        const remaining = state.receipts.filter((receipt) => receipt.id !== receiptId);
        if (!isNonEmpty(remaining)) return state;
        return {
          receipts: remaining,
          activeReceiptId:
            state.activeReceiptId === receiptId
              ? remaining[remaining.length - 1].id
              : state.activeReceiptId,
        };
      });
    },
    setActiveReceiptId: (receiptId) => {
      set((state) => {
        if (!state.receipts.some((receipt) => receipt.id === receiptId)) return state;
        return { activeReceiptId: receiptId };
      });
    },
    renameReceipt: (receiptId, name) => {
      set((state) => ({
        receipts: updateReceipt(state.receipts, receiptId, (receipt) => ({
          ...receipt,
          name: name.trim() || receipt.name,
        })),
      }));
    },
    setReceiptCurrency: (receiptId, currency) => {
      set((state) => ({
        receipts: updateReceipt(state.receipts, receiptId, (receipt) => ({
          ...receipt,
          currency,
          exchangeRateOverride: null,
        })),
      }));
    },
    patchReceipt: (receiptId, patch) => {
      set((state) => ({
        receipts: updateReceipt(state.receipts, receiptId, (receipt) => ({ ...receipt, ...patch })),
      }));
    },
    applyReceiptScan: ({ receipt, people, payload }) => {
      let result: ReceiptScanCommit = { kind: 'changed' };
      set((state) => {
        const currentReceipt = state.receipts.find((candidate) => candidate.id === receipt.id);
        if (!currentReceipt) {
          result = { kind: 'removed' };
          return state;
        }
        if (currentReceipt !== receipt || state.people !== people) {
          return state;
        }
        if (payload.items.length === 0) {
          result = { kind: 'empty' };
          return state;
        }

        result = { kind: 'applied' };
        const replacement = buildReceiptOcrReplacement(payload);
        return {
          receipts: updateReceipt(state.receipts, receipt.id, (candidate) => ({
            ...candidate,
            ...replacement,
          })),
        };
      });
      return result;
    },

    addItem: (receiptId) => {
      set((state) => ({
        receipts: updateReceipt(state.receipts, receiptId, (receipt) => ({
          ...receipt,
          items: [...receipt.items, createDefaultItem()],
        })),
      }));
    },
    removeItem: (receiptId, itemId) => {
      set((state) => ({
        receipts: updateReceipt(state.receipts, receiptId, (receipt) =>
          receipt.items.length <= 1
            ? receipt
            : { ...receipt, items: receipt.items.filter((item) => item.id !== itemId) },
        ),
      }));
    },
    updateItem: (receiptId, itemId, update) => {
      set((state) => ({
        receipts: updateReceipt(state.receipts, receiptId, (receipt) => ({
          ...receipt,
          items: receipt.items.map((item) => (item.id === itemId ? update(item) : item)),
        })),
      }));
    },
    updateItems: (receiptId, update) => {
      set((state) => ({
        receipts: updateReceipt(state.receipts, receiptId, (receipt) => ({
          ...receipt,
          items: update(receipt.items, state.people),
        })),
      }));
    },

    setPayer: (personId) => set((state) => changePayer(state, personId)),
    setPayerMobile: (mobile) => set({ payerMobile: mobile }),
    resetSplit: () => set(blankWorkspace()),
    loadWorkspace: (draft) => set(workspaceFromDraft(draft)),
  }));

  store.subscribe(({ people, receipts, activeReceiptId, payerId, payerMobile }) => {
    if (retired.has(store)) return;
    savePersistedDraft(draftKey, {
      version: 3,
      people,
      receipts,
      activeReceiptId,
      payerId,
      payerMobile,
      savedAt: new Date().toISOString(),
    });
  });

  return Object.assign(store, { draftKey, wizardKey });
}

export const quickSplitStore = createWorkspaceStore({
  draftKey: LOCAL_STORAGE_DRAFT_KEY,
  wizardKey: LOCAL_STORAGE_WIZARD_STATE_KEY,
});

/** The nearest `WorkspaceStoreProvider`'s workspace, or the quick split outside of one. */
export const WorkspaceStoreContext = createContext<WorkspaceStoreApi>(quickSplitStore);

export function useWorkspaceStoreApi(): WorkspaceStoreApi {
  return useContext(WorkspaceStoreContext);
}

export function useReceiptStore<T>(selector: (state: ReceiptStore) => T): T {
  return useStore(useWorkspaceStoreApi(), selector);
}
