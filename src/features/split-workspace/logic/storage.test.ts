import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  LOCAL_STORAGE_DRAFT_KEY,
  LOCAL_STORAGE_EXCHANGE_RATES_KEY,
  LOCAL_STORAGE_OCR_SETTINGS_KEY,
  SESSION_STORAGE_GEMINI_API_KEY,
  defaultDiscountState,
  defaultGstState,
  defaultTipState,
  defaultServiceChargeState,
} from '@features/split-workspace/constants';
import {
  exportDraftToJson,
  importDraftFromJson,
  loadPersistedDraft,
  savePersistedDraft,
} from './draftStorage';
import {
  clearSessionGeminiApiKey,
  loadPersistedOcrSettings,
  loadSessionGeminiApiKey,
  savePersistedOcrSettings,
  saveSessionGeminiApiKey,
} from './geminiSettingsStorage';
import { loadExchangeRates, saveExchangeRates } from './exchangeRateStorage';
import type { WorkspaceState } from '@features/split-workspace/types';
import type { Receipt } from '@shared/types';

beforeEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
});

describe('draft storage', () => {
  it('returns null for malformed draft JSON', () => {
    window.localStorage.setItem(LOCAL_STORAGE_DRAFT_KEY, '{broken');
    expect(loadPersistedDraft(LOCAL_STORAGE_DRAFT_KEY)).toBeNull();
  });

  it('returns null for unsupported draft version', () => {
    const draft = JSON.parse(exportDraftToJson(minimalDraftState));
    window.localStorage.setItem(LOCAL_STORAGE_DRAFT_KEY, JSON.stringify({ ...draft, version: 4 }));
    expect(loadPersistedDraft(LOCAL_STORAGE_DRAFT_KEY)).toBeNull();
  });

  it('loads a version 2 draft and brings it up to version 3', () => {
    window.localStorage.setItem(
      LOCAL_STORAGE_DRAFT_KEY,
      JSON.stringify({
        version: 2,
        people: [{ id: 'p1', name: 'Alice' }],
        receipts: [
          {
            id: 'r1',
            name: 'Receipt 1',
            items: [
              {
                id: 'i1',
                name: 'Item',
                amountInput: '1.00',
                discountPercentInput: '',
                assignment: { mode: 'single', personId: 'p1', personIds: ['p1'] },
              },
            ],
            discount: defaultDiscountState,
            serviceCharge: defaultServiceChargeState,
            gst: defaultGstState,
            tip: defaultTipState,
            receiptTotalInput: '1.00',
            roundingInput: '',
          },
        ],
        activeReceiptId: 'r1',
        savedAt: '2026-01-01T00:00:00.000Z',
      }),
    );

    const draft = loadPersistedDraft(LOCAL_STORAGE_DRAFT_KEY);
    expect(draft?.version).toBe(3);
    expect(draft?.people).toEqual([{ id: 'p1', name: 'Alice' }]);
    expect(draft?.receipts).toHaveLength(1);
    expect(draft?.receipts[0].name).toBe('Receipt 1');
    expect(draft?.activeReceiptId).toBe('r1');
  });

  it('falls back to first receipt id when activeReceiptId is invalid', () => {
    window.localStorage.setItem(
      LOCAL_STORAGE_DRAFT_KEY,
      JSON.stringify({
        version: 2,
        people: [],
        receipts: [
          {
            id: 'r1',
            name: 'Receipt 1',
            items: [],
            discount: defaultDiscountState,
            serviceCharge: defaultServiceChargeState,
            gst: defaultGstState,
            tip: defaultTipState,
            receiptTotalInput: '',
            roundingInput: '',
          },
        ],
        activeReceiptId: 'does-not-exist',
        savedAt: '',
      }),
    );
    const draft = loadPersistedDraft(LOCAL_STORAGE_DRAFT_KEY);
    expect(draft?.activeReceiptId).toBe('r1');
  });

  it('defaults currency to SGD when loading a v2 receipt without a currency field', () => {
    window.localStorage.setItem(
      LOCAL_STORAGE_DRAFT_KEY,
      JSON.stringify({
        version: 2,
        people: [{ id: 'p1', name: 'Alice' }],
        receipts: [
          {
            id: 'r1',
            name: 'Receipt 1',
            items: [],
            discount: defaultDiscountState,
            serviceCharge: defaultServiceChargeState,
            gst: defaultGstState,
            receiptTotalInput: '',
            // no `tip`, `roundingInput`, `currency` or `exchangeRateOverride` fields
          },
        ],
        activeReceiptId: 'r1',
        savedAt: '2026-01-01T00:00:00.000Z',
      }),
    );

    const draft = loadPersistedDraft(LOCAL_STORAGE_DRAFT_KEY);
    expect(draft?.receipts[0].roundingInput).toBe('');
    expect(draft?.receipts[0].currency).toBe('SGD');
    expect(draft?.receipts[0].exchangeRateOverride).toBeNull();
  });

  it('preserves currency and exchangeRateOverride when loading a v2 receipt that has them', () => {
    window.localStorage.setItem(
      LOCAL_STORAGE_DRAFT_KEY,
      JSON.stringify({
        version: 2,
        people: [{ id: 'p1', name: 'Alice' }],
        receipts: [
          {
            id: 'r1',
            name: 'Thailand Trip',
            items: [],
            discount: defaultDiscountState,
            serviceCharge: defaultServiceChargeState,
            gst: defaultGstState,
            tip: defaultTipState,
            receiptTotalInput: '',
            roundingInput: '0.40',
            currency: 'THB',
            exchangeRateOverride: 0.038,
          },
        ],
        activeReceiptId: 'r1',
        savedAt: '2026-01-01T00:00:00.000Z',
      }),
    );

    const draft = loadPersistedDraft(LOCAL_STORAGE_DRAFT_KEY);
    expect(draft?.receipts[0].roundingInput).toBe('0.40');
    expect(draft?.receipts[0].currency).toBe('THB');
    expect(draft?.receipts[0].exchangeRateOverride).toBe(0.038);
  });

  it('falls back to the base currency for a currency the app does not support', () => {
    window.localStorage.setItem(
      LOCAL_STORAGE_DRAFT_KEY,
      JSON.stringify({
        version: 3,
        people: [],
        receipts: [{ id: 'r1', name: 'Receipt 1', items: [], currency: 'XYZ' }],
        activeReceiptId: 'r1',
        savedAt: '',
      }),
    );

    expect(loadPersistedDraft(LOCAL_STORAGE_DRAFT_KEY)?.receipts[0].currency).toBe('SGD');
  });

  it('ignores invalid exchangeRateOverride values (0 or negative)', () => {
    window.localStorage.setItem(
      LOCAL_STORAGE_DRAFT_KEY,
      JSON.stringify({
        version: 2,
        people: [],
        receipts: [
          {
            id: 'r1',
            name: 'Receipt 1',
            items: [],
            discount: defaultDiscountState,
            serviceCharge: defaultServiceChargeState,
            gst: defaultGstState,
            tip: defaultTipState,
            receiptTotalInput: '',
            roundingInput: '',
            currency: 'USD',
            exchangeRateOverride: 0, // invalid — should be null
          },
        ],
        activeReceiptId: 'r1',
        savedAt: '',
      }),
    );

    const draft = loadPersistedDraft(LOCAL_STORAGE_DRAFT_KEY);
    expect(draft?.receipts[0].exchangeRateOverride).toBeNull();
  });
});

describe('ocr settings storage', () => {
  it('saves and loads persisted ocr settings', () => {
    savePersistedOcrSettings({
      version: 1,
      geminiModel: 'gemini-2.5-flash',
      savedAt: '2026-02-09T00:00:00.000Z',
    });

    expect(loadPersistedOcrSettings()).toEqual({
      version: 1,
      geminiModel: 'gemini-2.5-flash',
      savedAt: '2026-02-09T00:00:00.000Z',
    });
  });

  it('returns null when no ocr settings have been saved', () => {
    expect(loadPersistedOcrSettings()).toBeNull();
  });

  it('returns null for malformed ocr settings JSON', () => {
    window.localStorage.setItem(LOCAL_STORAGE_OCR_SETTINGS_KEY, '{invalid');
    expect(loadPersistedOcrSettings()).toBeNull();
  });

  it('returns null for unsupported ocr settings version', () => {
    window.localStorage.setItem(LOCAL_STORAGE_OCR_SETTINGS_KEY, JSON.stringify({ version: 2 }));
    expect(loadPersistedOcrSettings()).toBeNull();
  });
});

describe('session gemini API key storage', () => {
  it('supports save/load/clear lifecycle', () => {
    expect(loadSessionGeminiApiKey()).toBe('');

    saveSessionGeminiApiKey('api-key');
    expect(window.sessionStorage.getItem(SESSION_STORAGE_GEMINI_API_KEY)).toBe('api-key');
    expect(loadSessionGeminiApiKey()).toBe('api-key');

    clearSessionGeminiApiKey();
    expect(loadSessionGeminiApiKey()).toBe('');
  });

  it('returns empty string when sessionStorage getItem throws', () => {
    const faultyStorage = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {},
      removeItem: () => {},
    } as unknown as Storage;
    const spy = vi.spyOn(window, 'sessionStorage', 'get').mockReturnValueOnce(faultyStorage);
    expect(loadSessionGeminiApiKey()).toBe('');
    spy.mockRestore();
  });
});

const receipt1: Receipt = {
  id: 'r1',
  name: 'Dinner',
  items: [
    {
      id: 'i1',
      name: 'Noodles',
      amountInput: '8.00',
      discountPercentInput: '',
      assignment: { shares: { p1: 1 }, unassignedShare: 0 },
    },
  ],
  discount: defaultDiscountState,
  serviceCharge: defaultServiceChargeState,
  gst: defaultGstState,
  tip: defaultTipState,
  receiptTotalInput: '8.00',
  roundingInput: '',
  currency: 'SGD',
  exchangeRateOverride: null,
};

const minimalDraftState: WorkspaceState = {
  people: [{ id: 'p1', name: 'Alice' }],
  receipts: [receipt1],
  activeReceiptId: 'r1',
  payerId: null,
  payerMobile: '',
};

describe('exportDraftToJson', () => {
  it('produces valid JSON with all required fields', () => {
    vi.useFakeTimers({ now: new Date('2026-10-16T09:30:00.000Z') });
    const json = exportDraftToJson(minimalDraftState);
    vi.useRealTimers();
    const parsed = JSON.parse(json);
    expect(parsed.version).toBe(3);
    expect(parsed.people).toEqual(minimalDraftState.people);
    expect(parsed.receipts).toHaveLength(1);
    expect(parsed.receipts[0].name).toBe('Dinner');
    expect(parsed.activeReceiptId).toBe('r1');
    expect(parsed.savedAt).toBe('2026-10-16T09:30:00.000Z');
  });

  it('leaves out a picked receipt photo, which JSON cannot carry', () => {
    const photo = new File(['x'], 'receipt.jpg', { type: 'image/jpeg' });
    const json = exportDraftToJson({
      ...minimalDraftState,
      receipts: [{ ...receipt1, receiptFile: photo }],
    });
    expect(JSON.parse(json).receipts[0]).not.toHaveProperty('receiptFile');
  });
});

describe('importDraftFromJson', () => {
  it('returns null for malformed JSON', () => {
    expect(importDraftFromJson('{broken')).toBeNull();
  });

  it('returns null for wrong version', () => {
    const draft = JSON.parse(exportDraftToJson(minimalDraftState));
    expect(importDraftFromJson(JSON.stringify({ ...draft, version: 1 }))).toBeNull();
  });

  it('round-trips a draft, shares and unassigned share included', () => {
    const half = { shares: { p1: 2, p2: 1 }, unassignedShare: 3 };
    const [item] = receipt1.items;
    const json = exportDraftToJson({
      ...minimalDraftState,
      receipts: [{ ...receipt1, items: [{ ...item, assignment: half }] }],
    });
    const imported = importDraftFromJson(json);
    expect(imported).not.toBeNull();
    expect(imported?.version).toBe(3);
    expect(imported?.receipts[0].items[0].assignment).toEqual(half);
    expect(imported?.people).toEqual([{ id: 'p1', name: 'Alice' }]);
    expect(imported?.receipts[0].items[0].name).toBe('Noodles');
    expect(imported?.receipts[0].receiptTotalInput).toBe('8.00');
  });

  it('has no payer when the saved one is missing, unreadable or not in the split', () => {
    const draft = JSON.parse(exportDraftToJson(minimalDraftState));
    for (const payerId of [undefined, 42, 'someone-else']) {
      expect(importDraftFromJson(JSON.stringify({ ...draft, payerId }))?.payerId).toBeNull();
    }
  });

  it('normalizes non-array people to empty list', () => {
    const json = JSON.stringify({
      version: 2,
      people: 'not-an-array',
      receipts: [
        {
          id: 'r1',
          name: 'R1',
          items: [],
          discount: defaultDiscountState,
          serviceCharge: defaultServiceChargeState,
          gst: defaultGstState,
          tip: defaultTipState,
          receiptTotalInput: '',
          roundingInput: '',
        },
      ],
      activeReceiptId: 'r1',
      savedAt: '',
    });
    const imported = importDraftFromJson(json);
    expect(imported?.people).toEqual([]);
  });

  it('skips non-record entries in the people array', () => {
    const json = JSON.stringify({
      version: 2,
      people: [null, 42, { id: 'p1', name: 'Alice' }],
      receipts: [
        {
          id: 'r1',
          name: 'R1',
          items: [],
          discount: defaultDiscountState,
          serviceCharge: defaultServiceChargeState,
          gst: defaultGstState,
          tip: defaultTipState,
          receiptTotalInput: '',
          roundingInput: '',
        },
      ],
      activeReceiptId: 'r1',
      savedAt: '',
    });
    const imported = importDraftFromJson(json);
    expect(imported?.people).toEqual([{ id: 'p1', name: 'Alice' }]);
  });

  it('falls back to an empty item when all items in a receipt are invalid', () => {
    const json = JSON.stringify({
      version: 2,
      people: [{ id: 'p1', name: 'Alice' }],
      receipts: [
        {
          id: 'r1',
          name: 'R1',
          items: ['bad', null, 123],
          discount: defaultDiscountState,
          serviceCharge: defaultServiceChargeState,
          gst: defaultGstState,
          tip: defaultTipState,
          receiptTotalInput: '',
          roundingInput: '',
        },
      ],
      activeReceiptId: 'r1',
      savedAt: '',
    });
    const imported = importDraftFromJson(json);
    expect(imported?.receipts[0].items).toHaveLength(1);
    expect(imported?.receipts[0].items[0].name).toBe('');
  });

  it('lists a person once when a version 2 item names them twice', () => {
    const json = JSON.stringify({
      version: 2,
      people: [
        { id: 'p1', name: 'Alice' },
        { id: 'p2', name: 'Bob' },
      ],
      receipts: [
        {
          id: 'r1',
          name: 'R1',
          items: [
            {
              id: 'i1',
              name: 'Shared',
              amountInput: '10.00',
              discountPercentInput: '',
              assignment: { mode: 'equal', personId: '', personIds: ['p1', 'p1', 'p2'] },
            },
          ],
          discount: defaultDiscountState,
          serviceCharge: defaultServiceChargeState,
          gst: defaultGstState,
          tip: defaultTipState,
          receiptTotalInput: '',
          roundingInput: '',
        },
      ],
      activeReceiptId: 'r1',
      savedAt: '',
    });
    const imported = importDraftFromJson(json);
    expect(imported?.receipts[0].items[0].assignment).toEqual({
      shares: { p1: 1, p2: 1 },
      unassignedShare: 0,
    });
  });

  it('skips people entries with empty id or name', () => {
    const json = JSON.stringify({
      version: 2,
      people: [
        { id: '', name: 'Alice' },
        { id: 'p2', name: '' },
        { id: 'p3', name: 'Bob' },
      ],
      receipts: [
        {
          id: 'r1',
          name: 'R1',
          items: [],
          discount: defaultDiscountState,
          serviceCharge: defaultServiceChargeState,
          gst: defaultGstState,
          tip: defaultTipState,
          receiptTotalInput: '',
          roundingInput: '',
        },
      ],
      activeReceiptId: 'r1',
      savedAt: '',
    });
    const imported = importDraftFromJson(json);
    expect(imported?.people).toEqual([{ id: 'p3', name: 'Bob' }]);
  });

  it('replaces non-record charge state with defaults', () => {
    const json = JSON.stringify({
      version: 2,
      people: [],
      receipts: [
        {
          id: 'r1',
          name: 'R1',
          items: [],
          discount: 'not-an-object',
          serviceCharge: null,
          gst: 42,
          receiptTotalInput: '',
          roundingInput: '',
        },
      ],
      activeReceiptId: 'r1',
      savedAt: '',
    });
    const imported = importDraftFromJson(json);
    expect(imported?.receipts[0].discount).toEqual(defaultDiscountState);
    expect(imported?.receipts[0].serviceCharge).toEqual(defaultServiceChargeState);
    expect(imported?.receipts[0].gst).toEqual(defaultGstState);
  });

  it.each([
    ['switches the charges off on a receipt saved blank', '', false],
    ['keeps the charges of a receipt with something on it', 'Laksa', true],
  ])('%s', (_, itemName, enabled) => {
    const draft = {
      version: 3,
      people: [],
      receipts: [
        {
          id: 'r1',
          name: 'R1',
          items: [{ id: 'i1', name: itemName, amountInput: '', discountPercentInput: '' }],
          serviceCharge: { ...defaultServiceChargeState, enabled: true },
          gst: { ...defaultGstState, enabled: true },
        },
      ],
    };
    window.localStorage.setItem(LOCAL_STORAGE_DRAFT_KEY, JSON.stringify(draft));

    const receipt = loadPersistedDraft(LOCAL_STORAGE_DRAFT_KEY)?.receipts[0];

    expect(receipt?.serviceCharge).toEqual({ ...defaultServiceChargeState, enabled });
    expect(receipt?.gst).toEqual({ ...defaultGstState, enabled });
  });

  it.each([
    ['GST on its own', { enabled: false }, {}],
    ['a fixed service charge', { mode: 'amount', amountInput: '10' }, {}],
    ['a different GST rate', {}, { percentInput: '8' }],
  ])('keeps %s entered before the first item is typed', (_, serviceCharge, gst) => {
    const receipt = {
      ...receipt1,
      items: [],
      receiptTotalInput: '',
      serviceCharge: { ...defaultServiceChargeState, enabled: true, ...serviceCharge },
      gst: { ...defaultGstState, enabled: true, ...gst },
    };
    const draft = { ...minimalDraftState, version: 3, receipts: [receipt] };
    window.localStorage.setItem(LOCAL_STORAGE_DRAFT_KEY, JSON.stringify(draft));

    expect(loadPersistedDraft(LOCAL_STORAGE_DRAFT_KEY)?.receipts[0]).toMatchObject({
      serviceCharge: receipt.serviceCharge,
      gst: receipt.gst,
    });
  });

  it('shares an item between everyone when its assignment cannot be read', () => {
    const json = JSON.stringify({
      version: 2,
      people: [{ id: 'p1', name: 'Alice' }],
      receipts: [
        {
          id: 'r1',
          name: 'R1',
          items: [
            {
              id: 'i1',
              name: 'Laksa',
              amountInput: '5.00',
              discountPercentInput: '',
              assignment: null,
            },
          ],
          discount: defaultDiscountState,
          serviceCharge: defaultServiceChargeState,
          gst: defaultGstState,
          tip: defaultTipState,
          receiptTotalInput: '',
          roundingInput: '',
        },
      ],
      activeReceiptId: 'r1',
      savedAt: '',
    });
    const imported = importDraftFromJson(json);
    expect(imported?.receipts[0].items[0].assignment).toEqual({
      shares: { p1: 1 },
      unassignedShare: 0,
    });
  });

  it('shares a version 2 single-mode item between everyone, whoever it named', () => {
    const draft = JSON.parse(exportDraftToJson(minimalDraftState));
    draft.version = 2;
    draft.people = [
      { id: 'p1', name: 'Alice' },
      { id: 'p2', name: 'Bob' },
    ];
    draft.receipts[0].items[0].assignment = { mode: 'single', personId: 'p1', personIds: ['p1'] };

    const imported = importDraftFromJson(JSON.stringify(draft));

    expect(imported?.receipts[0].items[0].assignment).toEqual({
      shares: { p1: 1, p2: 1 },
      unassignedShare: 0,
    });
  });

  it('reads version 2 weights as shares', () => {
    const json = JSON.stringify({
      version: 2,
      people: [
        { id: 'p1', name: 'Alice' },
        { id: 'p2', name: 'Bob' },
      ],
      receipts: [
        {
          id: 'r1',
          name: 'R1',
          items: [
            {
              id: 'i1',
              name: 'Wine',
              amountInput: '30.00',
              discountPercentInput: '',
              assignment: {
                mode: 'equal',
                personId: '',
                personIds: ['p1', 'p2'],
                weights: { p1: 2, p2: 1 },
                weightsInputMode: 'percent',
              },
            },
          ],
          discount: defaultDiscountState,
          serviceCharge: defaultServiceChargeState,
          gst: defaultGstState,
          tip: defaultTipState,
          receiptTotalInput: '',
          roundingInput: '',
        },
      ],
      activeReceiptId: 'r1',
      savedAt: '',
    });
    const imported = importDraftFromJson(json);
    expect(imported?.receipts[0].items[0].assignment.shares).toEqual({ p1: 2, p2: 1 });
  });

  it('keeps version 2 weights and nothing else from the old shape', () => {
    const json = JSON.stringify({
      version: 2,
      people: [
        { id: 'p1', name: 'Alice' },
        { id: 'p2', name: 'Bob' },
      ],
      receipts: [
        {
          id: 'r1',
          name: 'R1',
          items: [
            {
              id: 'i1',
              name: 'Wine',
              amountInput: '30.00',
              discountPercentInput: '',
              assignment: {
                mode: 'equal',
                personId: '',
                personIds: ['p1', 'p2'],
                weights: { p1: 2, p2: 1 },
              },
            },
          ],
          discount: defaultDiscountState,
          serviceCharge: defaultServiceChargeState,
          gst: defaultGstState,
          tip: defaultTipState,
          receiptTotalInput: '',
          roundingInput: '',
        },
      ],
      activeReceiptId: 'r1',
      savedAt: '',
    });
    const imported = importDraftFromJson(json);
    const assignment = imported?.receipts[0].items[0].assignment;
    expect(assignment).toEqual({ shares: { p1: 2, p2: 1 }, unassignedShare: 0 });
  });

  it('round-trips the unassigned share of a half-claimed item', () => {
    const json = JSON.stringify({
      version: 2,
      people: [{ id: 'p1', name: 'Alice' }],
      receipts: [
        {
          id: 'r1',
          name: 'R1',
          items: [
            {
              id: 'i1',
              name: 'Garlic bread',
              amountInput: '6.00',
              discountPercentInput: '',
              assignment: {
                mode: 'equal',
                personId: '',
                personIds: ['p1'],
                weights: { p1: 1 },
                unassignedWeight: 1,
              },
            },
          ],
          discount: defaultDiscountState,
          serviceCharge: defaultServiceChargeState,
          gst: defaultGstState,
          tip: defaultTipState,
          receiptTotalInput: '',
          roundingInput: '',
        },
      ],
      activeReceiptId: 'r1',
      savedAt: '',
    });
    const imported = importDraftFromJson(json);
    expect(imported?.receipts[0].items[0].assignment).toEqual({
      shares: { p1: 1 },
      unassignedShare: 1,
    });
  });

  it.each([
    ['keeps a treat', { shares: { p1: 1 }, unassignedShare: 0, treatedBy: 'p1' }, 'p1'],
    ['drops a treat by someone not on the item', { shares: { p1: 1 }, treatedBy: 'p2' }, undefined],
    ['drops a treat on a shared item', { shares: { p1: 1, p2: 1 }, treatedBy: 'p1' }, undefined],
    [
      'drops a treat with a share still unassigned',
      { shares: { p1: 1 }, unassignedShare: 1, treatedBy: 'p1' },
      undefined,
    ],
    ['drops a treat that is not a person id', { shares: { p1: 1 }, treatedBy: 7 }, undefined],
  ])('%s', (_, assignment, treatedBy) => {
    const imported = importDraftFromJson(
      JSON.stringify({
        version: 3,
        people: [
          { id: 'p1', name: 'Alice' },
          { id: 'p2', name: 'Bob' },
        ],
        receipts: [{ id: 'r1', name: 'R1', items: [{ id: 'wine', name: 'Wine', assignment }] }],
        activeReceiptId: 'r1',
        savedAt: '',
      }),
    );

    const loaded = imported?.receipts[0].items[0].assignment;
    expect(loaded?.treatedBy).toBe(treatedBy);
    expect(loaded?.shares).toEqual(assignment.shares);
  });

  it('ignores a non-positive unassigned share', () => {
    const json = JSON.stringify({
      version: 2,
      people: [{ id: 'p1', name: 'Alice' }],
      receipts: [
        {
          id: 'r1',
          name: 'R1',
          items: [
            {
              id: 'i1',
              name: 'Garlic bread',
              amountInput: '6.00',
              discountPercentInput: '',
              assignment: {
                mode: 'equal',
                personId: '',
                personIds: ['p1'],
                weights: { p1: 1 },
                unassignedWeight: -2,
              },
            },
          ],
          discount: defaultDiscountState,
          serviceCharge: defaultServiceChargeState,
          gst: defaultGstState,
          tip: defaultTipState,
          receiptTotalInput: '',
          roundingInput: '',
        },
      ],
      activeReceiptId: 'r1',
      savedAt: '',
    });
    const imported = importDraftFromJson(json);
    expect(imported?.receipts[0].items[0].assignment.unassignedShare).toBe(0);
  });

  it('drops invalid weight entries (zero, negative, non-number, Infinity)', () => {
    const json = JSON.stringify({
      version: 2,
      people: [{ id: 'p1', name: 'Alice' }],
      receipts: [
        {
          id: 'r1',
          name: 'R1',
          items: [
            {
              id: 'i1',
              name: 'Item',
              amountInput: '10.00',
              discountPercentInput: '',
              assignment: {
                mode: 'equal',
                personId: '',
                personIds: ['p1', 'p2', 'bad1', 'bad2', 'bad3'],
                weights: { p1: 2, bad1: 0, bad2: -1, bad3: 'string', bad4: Infinity },
              },
            },
          ],
          discount: defaultDiscountState,
          serviceCharge: defaultServiceChargeState,
          gst: defaultGstState,
          tip: defaultTipState,
          receiptTotalInput: '',
          roundingInput: '',
        },
      ],
      activeReceiptId: 'r1',
      savedAt: '',
    });
    const imported = importDraftFromJson(json);
    // An entry that is not a positive number reads as a missing weight, which is 1.
    expect(imported?.receipts[0].items[0].assignment.shares).toEqual({
      p1: 2,
      p2: 1,
      bad1: 1,
      bad2: 1,
      bad3: 1,
    });
  });

  it('gives each person a share of 1 when version 2 saved no weights', () => {
    const json = JSON.stringify({
      version: 2,
      people: [{ id: 'p1', name: 'Alice' }],
      receipts: [
        {
          id: 'r1',
          name: 'R1',
          items: [
            {
              id: 'i1',
              name: 'Item',
              amountInput: '10.00',
              discountPercentInput: '',
              assignment: { mode: 'equal', personId: '', personIds: ['p1'] },
            },
          ],
          discount: defaultDiscountState,
          serviceCharge: defaultServiceChargeState,
          gst: defaultGstState,
          tip: defaultTipState,
          receiptTotalInput: '',
          roundingInput: '',
        },
      ],
      activeReceiptId: 'r1',
      savedAt: '',
    });
    const imported = importDraftFromJson(json);
    expect(imported?.receipts[0].items[0].assignment.shares).toEqual({ p1: 1 });
  });

  it('rounds fractional imported weights to nearest integer', () => {
    const json = JSON.stringify({
      version: 2,
      people: [
        { id: 'p1', name: 'Alice' },
        { id: 'p2', name: 'Bob' },
      ],
      receipts: [
        {
          id: 'r1',
          name: 'R1',
          items: [
            {
              id: 'i1',
              name: 'Item',
              amountInput: '10.00',
              discountPercentInput: '',
              assignment: {
                mode: 'equal',
                personId: '',
                personIds: ['p1', 'p2'],
                weights: { p1: 2.7, p2: 1.3 },
              },
            },
          ],
          discount: defaultDiscountState,
          serviceCharge: defaultServiceChargeState,
          gst: defaultGstState,
          tip: defaultTipState,
          receiptTotalInput: '',
          roundingInput: '',
        },
      ],
      activeReceiptId: 'r1',
      savedAt: '',
    });
    const imported = importDraftFromJson(json);
    expect(imported?.receipts[0].items[0].assignment.shares).toEqual({ p1: 3, p2: 1 });
  });

  it('allows imported weights greater than 9', () => {
    const json = JSON.stringify({
      version: 2,
      people: [
        { id: 'p1', name: 'Alice' },
        { id: 'p2', name: 'Bob' },
      ],
      receipts: [
        {
          id: 'r1',
          name: 'R1',
          items: [
            {
              id: 'i1',
              name: 'Item',
              amountInput: '10.00',
              discountPercentInput: '',
              assignment: {
                mode: 'equal',
                personId: '',
                personIds: ['p1', 'p2'],
                weights: { p1: 15, p2: 1 },
              },
            },
          ],
          discount: defaultDiscountState,
          serviceCharge: defaultServiceChargeState,
          gst: defaultGstState,
          tip: defaultTipState,
          receiptTotalInput: '',
          roundingInput: '',
        },
      ],
      activeReceiptId: 'r1',
      savedAt: '',
    });
    const imported = importDraftFromJson(json);
    expect(imported?.receipts[0].items[0].assignment.shares).toEqual({ p1: 15, p2: 1 });
  });

  it('replaces non-array items with a single empty item', () => {
    const json = JSON.stringify({
      version: 2,
      people: [{ id: 'p1', name: 'Alice' }],
      receipts: [
        {
          id: 'r1',
          name: 'R1',
          items: 'not-an-array',
          discount: defaultDiscountState,
          serviceCharge: defaultServiceChargeState,
          gst: defaultGstState,
          tip: defaultTipState,
          receiptTotalInput: '',
          roundingInput: '',
        },
      ],
      activeReceiptId: 'r1',
      savedAt: '',
    });
    const imported = importDraftFromJson(json);
    expect(imported?.receipts[0].items).toHaveLength(1);
    expect(imported?.receipts[0].items[0].name).toBe('');
  });
});

describe('storage availability failures', () => {
  it('handles localStorage access errors gracefully', () => {
    const localStorageGetter = vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
      throw new Error('denied');
    });

    expect(loadPersistedDraft(LOCAL_STORAGE_DRAFT_KEY)).toBeNull();
    expect(loadPersistedOcrSettings()).toBeNull();
    expect(() =>
      savePersistedDraft(LOCAL_STORAGE_DRAFT_KEY, {
        version: 3,
        ...minimalDraftState,
        savedAt: '',
      }),
    ).not.toThrow();
    expect(() =>
      savePersistedOcrSettings({ version: 1, geminiModel: '', savedAt: '' }),
    ).not.toThrow();

    localStorageGetter.mockRestore();
  });

  it('handles sessionStorage access errors gracefully', () => {
    const sessionStorageGetter = vi
      .spyOn(window, 'sessionStorage', 'get')
      .mockImplementation(() => {
        throw new Error('denied');
      });

    expect(loadSessionGeminiApiKey()).toBe('');
    expect(() => saveSessionGeminiApiKey('api-key')).not.toThrow();
    expect(() => clearSessionGeminiApiKey()).not.toThrow();

    sessionStorageGetter.mockRestore();
  });
});

describe('loadExchangeRates', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('returns null when no rates are stored', () => {
    expect(loadExchangeRates()).toBeNull();
  });

  it('returns rates from valid stored data', () => {
    saveExchangeRates({ USD: 1.35, EUR: 1.25 });
    const rates = loadExchangeRates();
    expect(rates).toEqual({ USD: 1.35, EUR: 1.25 });
  });

  it('returns null when stored data is missing rates key', () => {
    window.localStorage.setItem(LOCAL_STORAGE_EXCHANGE_RATES_KEY, JSON.stringify({ savedAt: 123 }));
    expect(loadExchangeRates()).toBeNull();
  });

  it('returns null for malformed JSON', () => {
    window.localStorage.setItem(LOCAL_STORAGE_EXCHANGE_RATES_KEY, '{broken');
    expect(loadExchangeRates()).toBeNull();
  });

  it('filters out non-finite and nonpositive cached rates', () => {
    window.localStorage.setItem(
      LOCAL_STORAGE_EXCHANGE_RATES_KEY,
      JSON.stringify({ rates: { USD: 1.35, BAD: Infinity, WORSE: NaN, ZERO: 0, EUR: -1 } }),
    );
    const rates = loadExchangeRates();
    expect(rates).toEqual({ USD: 1.35 });
  });
});
