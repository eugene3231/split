import { BASE_CURRENCY, type CurrencyCode } from '@shared/constants';
import { CHARGE_KINDS } from '@shared/types';
import type { Person, PersonSplit, SplitLine } from '@shared/types';
import {
  resolveChargeLabel,
  type ReceiptCharges,
} from '@features/split-workspace/logic/chargeLabels';
import { CHARGE_SIGN } from '@features/split-workspace/logic/split/amounts';
import { resolveTreatNotes } from '@features/split-workspace/summary/treatNotes';
import type {
  ReceiptView,
  SummaryView,
  ViewAmounts,
} from '@features/split-workspace/summary/summaryView';

import type {
  BreakdownChargeRow,
  BreakdownExchangeRate,
  BreakdownItemRow,
  PersonBreakdownBody,
  ReceiptBreakdownSection,
  SummaryBreakdown,
} from '@features/split-workspace/summary/breakdown/types';

const NO_ITEMS = 'No items assigned.';

export interface ResolveSummaryBreakdownInput {
  people: Person[];
  view: SummaryView;
  qrDataUrls?: Record<string, string>;
  payer?: Person;
}

/**
 * Decides everything a person's card contains and in what order. The card on screen and the
 * card in the exported image both walk this, so they cannot show different rows.
 */
export function resolveSummaryBreakdown({
  people,
  view,
  qrDataUrls = {},
  payer,
}: ResolveSummaryBreakdownInput): SummaryBreakdown {
  const totalLabel = view.scope === 'all' ? `All ${view.receipts.length} receipts` : 'Total';
  const headerRate = resolveShownRate(view.total);

  return {
    totalLabel,
    totalCents: view.total.split.totals.totalCents,
    currency: view.total.currency,
    note: payer
      ? `Paid by ${payer.name}`
      : `Split across ${people.length} ${people.length === 1 ? 'person' : 'people'}`,
    personBreakdowns: people.map((person, colorIndex) => ({
      person,
      colorIndex,
      headerLabel: payer
        ? describeDebt(person, payer, view.total.split.byPerson[person.id].totalCents)
        : totalLabel,
      totalCents: view.total.split.byPerson[person.id].totalCents,
      currency: view.total.currency,
      conversion: headerRate && {
        ...headerRate,
        amountCents: view.total.baseSplit.byPerson[person.id].totalCents,
        showRate: true,
      },
      body: resolveBody(person, people, view, headerRate),
      // Someone who owes nothing has an empty code.
      qrDataUrl: qrDataUrls[person.id] || undefined,
    })),
    exchangeRate: headerRate,
  };
}

function describeDebt(person: Person, payer: Person, owedCents: number): string {
  if (person.id === payer.id) return 'Own share';
  return owedCents > 0 ? `Pays ${payer.name}` : 'Owes nothing';
}

function resolveBody(
  person: Person,
  people: Person[],
  view: SummaryView,
  headerRate: BreakdownExchangeRate | undefined,
): PersonBreakdownBody {
  const sections = view.receipts.flatMap((entry) => {
    const itemRows = buildItemRows(
      entry.split.byPerson[person.id].lines,
      resolveTreatNotes(entry.receipt, people),
      entry.currency,
    );
    // The combined tab leaves out a receipt the person had nothing on.
    if (view.scope === 'all' && itemRows.length === 0) return [];
    return [buildSection(person, entry, itemRows, view.scope, headerRate)];
  });
  return sections.length > 0
    ? { kind: 'sections', sections }
    : { kind: 'empty', message: NO_ITEMS };
}

function buildSection(
  person: Person,
  entry: ReceiptView,
  itemRows: BreakdownItemRow[],
  scope: SummaryView['scope'],
  headerRate: BreakdownExchangeRate | undefined,
): ReceiptBreakdownSection {
  const personSplit = entry.split.byPerson[person.id];
  const chargeRows = buildChargeRows(personSplit, entry.receipt, entry.currency);
  // A receipt on its own tab is converted once, in the person's header.
  const rate = scope === 'all' ? resolveShownRate(entry) : undefined;

  return {
    id: entry.receipt.id,
    title: entry.name,
    // On a receipt's own tab the person's header already gives this total.
    showTitle: scope === 'all',
    totalCents: personSplit.totalCents,
    currency: entry.currency,
    conversion: rate && {
      ...rate,
      amountCents: entry.baseSplit.byPerson[person.id].totalCents,
      showRate: !isSameRate(headerRate, rate),
    },
    rows: [
      ...(itemRows.length > 0 ? itemRows : [{ kind: 'empty' as const, message: NO_ITEMS }]),
      ...(chargeRows.length > 0 ? [{ kind: 'rule' as const }, ...chargeRows] : []),
    ],
  };
}

/** The rate to show beside amounts, unless they are already in the base currency. */
function resolveShownRate({ currency, rate }: ViewAmounts): BreakdownExchangeRate | undefined {
  if (currency === BASE_CURRENCY || rate === null) return undefined;
  return { rate, fromCurrency: currency, toCurrency: BASE_CURRENCY };
}

function isSameRate(
  headerRate: BreakdownExchangeRate | undefined,
  sectionRate: BreakdownExchangeRate,
): boolean {
  return (
    headerRate?.rate === sectionRate.rate && headerRate.fromCurrency === sectionRate.fromCurrency
  );
}

/** The items the person had a share of. */
function buildItemRows(
  lines: SplitLine[],
  treatNotes: Map<string, string>,
  currency: CurrencyCode,
): BreakdownItemRow[] {
  return lines.flatMap((line, index): BreakdownItemRow[] =>
    line.amountCents !== null
      ? [
          {
            kind: 'item',
            id: `${line.itemId}:${index}`,
            label: line.name,
            note: treatNotes.get(line.itemId),
            amountCents: line.amountCents,
            currency,
          },
        ]
      : [],
  );
}

/** A charge gets a row only when it costs this person something. */
function buildChargeRows(
  person: PersonSplit,
  charges: ReceiptCharges,
  currency: CurrencyCode,
): BreakdownChargeRow[] {
  return CHARGE_KINDS.filter((kind) => person.chargeCents[kind] > 0).map((kind) => ({
    kind: 'charge',
    charge: kind,
    label: resolveChargeLabel(kind, charges),
    amountCents: person.chargeCents[kind],
    sign: CHARGE_SIGN[kind],
    currency,
  }));
}
