import { useRef } from 'react';
import type { CSSProperties, ReactElement, ReactNode, RefObject } from 'react';
import { formatCurrencyFromCents } from '@shared/logic/core/money';
import type { Person } from '@shared/types';
import { cn } from '@shared/utils/cn';
import { personColor } from '@shared/utils/personColors';
import { Icon } from '@features/split-workspace/components/shared/Icon';
import { usePinnedSectionTitle } from './usePinnedSectionTitle';
import { PersonAvatar } from '@features/split-workspace/components/shared/PersonAvatar';
import type {
  OverviewChargeRow,
  OverviewHeadingRow,
  OverviewItemRow,
  OverviewRow,
  OverviewSectionTotalRow,
  SummaryOverview,
} from '@features/split-workspace/summary/overview/types';
import type { CurrencyCode } from '@shared/constants';

interface Props {
  overview: SummaryOverview;
}

// Both the pinned header and the table lay columns out from these, so they line up without
// measuring: the Item column is fixed and the people share the rest, never below a minimum.
// From lg the table spans the page: the Item column takes part of the room a few people leave, but
// not so much that an amount ends up far from its item, and twelve people still fit. The width
// is measured against the card (`cqw`), because a table resolves percentage column widths unevenly.
const ITEM_COLUMN = 'w-36 sm:w-56 lg:w-[clamp(14rem,calc(100cqw-var(--people)*9rem),42cqw)]';
const TABLE_WIDTH =
  'w-full min-w-[calc(9rem+var(--people)*4rem)] sm:min-w-[calc(14rem+var(--people)*6.5rem)] lg:min-w-[calc(14rem+var(--people)*5rem)]';
// Every amount column, the people above it included, shares one right edge.
const AMOUNT_CELL =
  'px-1 text-right whitespace-nowrap tabular-nums last:pr-4 sm:px-3 sm:last:pr-6 lg:px-2 lg:last:pr-6';

const PHONE_VISIBLE_PEOPLE = 3;

// A shadow at the right edge while there are more columns to scroll to. The white cover scrolls
// with the table and hides it once the edge is reached; Tailwind can't layer attached backgrounds.
const SCROLL_CUE: CSSProperties = {
  background: [
    'linear-gradient(to left, var(--color-surface-container-lowest) 1.25rem, transparent) right / 2.5rem 100% no-repeat local',
    'radial-gradient(farthest-side at 100% 50%, rgb(23 28 39 / 0.2), transparent) right / 1.25rem 100% no-repeat scroll',
  ].join(', '),
};

// `overviewImage.ts`, beside this file, draws the same table for the PNG export.
export function OverviewTable({ overview }: Props) {
  const { people, sections } = overview;
  const headerRef = useRef<HTMLDivElement>(null);
  const tableRef = useRef<HTMLTableElement>(null);

  return (
    <section
      aria-labelledby="overview-heading"
      className="@container min-w-0 overflow-clip surface-card"
      style={{ '--people': people.length } as CSSProperties}
    >
      <div className="flex items-baseline justify-between gap-3 px-4 pt-5 pb-3 sm:px-6">
        <h2 id="overview-heading" className="text-lg font-semibold text-on-surface">
          Who had what
        </h2>
        {/* React only: a phone fits about three people, so it says the rest are a swipe away. */}
        {people.length > PHONE_VISIBLE_PEOPLE && (
          <p className="flex items-center gap-0.5 text-xs font-medium text-on-surface-variant sm:hidden">
            Swipe for all {people.length}
            <Icon name="arrow_forward" aria-hidden className="text-base!" />
          </p>
        )}
      </div>
      {/* The people row, and the receipt being scrolled through, pin under the app bar while the
          page scrolls. They sit outside the table because a sticky row can't escape the table's
          sideways scroll box, so the people row follows that box's scroll instead.
          React only: the PNG shows the whole table at once. */}
      <div aria-hidden="true" className="sticky top-(--app-bar-height) z-20">
        <div
          ref={headerRef}
          data-testid="overview-pinned-people"
          className="overflow-hidden border-y border-surface-container-high bg-surface-container-lowest text-xs text-on-surface-variant"
        >
          <div className={cn('flex', TABLE_WIDTH)}>
            <div
              className={cn(
                ITEM_COLUMN,
                'sticky left-0 flex shrink-0 items-center bg-surface-container-lowest px-4 font-medium shadow-[inset_-1px_0_0_var(--color-surface-container-high)] sm:px-6 sm:shadow-none',
              )}
            >
              Item
            </div>
            {people.map((person, index) => (
              <div
                key={person.id}
                title={person.name}
                className="flex min-w-0 flex-1 basis-0 justify-end px-1 py-2 font-medium last:pr-4 sm:px-3 sm:last:pr-6 lg:px-2 lg:last:pr-6"
              >
                <PersonIdentity person={person} colorIndex={index} />
              </div>
            ))}
          </div>
        </div>
        <PinnedSectionTitle tableRef={tableRef} pinnedRef={headerRef} />
      </div>
      <div
        data-testid="overview-table-scroll"
        className="relative overflow-x-auto"
        style={SCROLL_CUE}
        onScroll={(event) => {
          if (headerRef.current) headerRef.current.scrollLeft = event.currentTarget.scrollLeft;
        }}
      >
        <table ref={tableRef} className={cn('table-fixed border-collapse text-sm', TABLE_WIDTH)}>
          <colgroup>
            <col className={ITEM_COLUMN} />
            {people.map((person) => (
              <col key={person.id} />
            ))}
          </colgroup>
          <thead className="sr-only">
            <tr>
              <th scope="col">Item</th>
              {people.map((person) => (
                <th key={person.id} scope="col">
                  {person.name}
                </th>
              ))}
            </tr>
          </thead>
          {sections.map((section) => (
            <tbody key={section.id}>
              {section.rows.map((row) => (
                <Row key={rowKey(row)} row={row} people={people} />
              ))}
            </tbody>
          ))}
          <tfoot>
            <tr className="border-t-2 border-on-surface/70 font-bold text-on-surface tabular-nums">
              <StickyCell className="py-3">
                <span className="block">Owes</span>
                <span className="block text-xs font-medium text-on-surface-variant">
                  of {formatCurrencyFromCents(overview.totalCents, overview.currency)}
                </span>
              </StickyCell>
              {people.map((person) => (
                <AmountCell
                  key={person.id}
                  cents={overview.totalByPersonCents[person.id] ?? 0}
                  currency={overview.currency}
                />
              ))}
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  );
}

interface PinnedSectionTitleProps {
  tableRef: RefObject<HTMLElement | null>;
  pinnedRef: RefObject<HTMLElement | null>;
}

// Holds the title itself, so a heading scrolled past redraws this and not the table.
function PinnedSectionTitle({ tableRef, pinnedRef }: PinnedSectionTitleProps) {
  const title = usePinnedSectionTitle(tableRef, pinnedRef);
  if (!title) return null;
  return (
    <SectionTitle className="absolute inset-x-0 top-full border-b border-surface-container-high bg-surface-container-low">
      {title}
    </SectionTitle>
  );
}

interface StickyCellProps {
  className?: string;
  children: ReactNode;
}

function StickyCell({ className, children }: StickyCellProps) {
  return (
    <th
      scope="row"
      className={cn(
        'sticky left-0 z-10 min-w-36 bg-surface-container-lowest px-4 text-left shadow-[inset_-1px_0_0_var(--color-surface-container-high)] sm:min-w-56 sm:px-6 sm:shadow-none',
        ITEM_COLUMN,
        className,
      )}
    >
      {children}
    </th>
  );
}

function PersonIdentity({ person, colorIndex }: { person: Person; colorIndex: number }) {
  return (
    <span className="flex min-w-0 flex-col items-end gap-1 text-on-surface">
      <PersonAvatar name={person.name} colorIndex={colorIndex} size="sm" />
      <span className="block max-w-full truncate">{person.name.trim().split(/\s+/)[0]}</span>
    </span>
  );
}

function rowKey(row: OverviewRow): string {
  switch (row.kind) {
    case 'item':
      return row.id;
    case 'charge':
      return row.charge;
    case 'heading':
    case 'sectionTotal':
      return row.kind;
  }
}

function Row({ row, people }: { row: OverviewRow; people: Person[] }): ReactElement {
  switch (row.kind) {
    case 'heading':
      return <SectionHeading row={row} columnCount={people.length + 1} />;
    case 'item':
      return <ItemRow row={row} people={people} />;
    case 'charge':
      return <ChargeRow row={row} people={people} />;
    case 'sectionTotal':
      return <SectionTotalRow row={row} people={people} />;
  }
}

function SectionHeading({ row, columnCount }: { row: OverviewHeadingRow; columnCount: number }) {
  return (
    <tr data-section-title={row.title} className="bg-surface-container-low">
      <th scope="rowgroup" colSpan={columnCount} className="p-0 text-left">
        <SectionTitle className="sticky left-0 inline-block">{row.title}</SectionTitle>
      </th>
    </tr>
  );
}

function SectionTitle({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <span
      className={cn('px-4 py-2 text-sm font-semibold text-on-surface-variant sm:px-6', className)}
    >
      {children}
    </span>
  );
}

function ItemRow({ row, people }: { row: OverviewItemRow; people: Person[] }) {
  return (
    <tr className="border-b border-surface-container-high">
      <StickyCell className="border-l-2 border-transparent py-2.5 font-medium text-on-surface">
        {/* React only: a long name is clamped on a phone; the PNG cuts it to one line. */}
        <span className="line-clamp-2 text-[13px] sm:line-clamp-none sm:text-sm">{row.name}</span>
        <span className="block text-xs font-normal text-on-surface-variant tabular-nums">
          {formatCurrencyFromCents(row.priceCents, row.currency)}
        </span>
      </StickyCell>
      {people.map((person, index) => (
        <ShareCell
          key={person.id}
          cents={row.sharesByPerson[person.id]}
          currency={row.currency}
          colorIndex={index}
          label={`${person.name}, ${row.name}`}
        />
      ))}
    </tr>
  );
}

interface ShareCellProps {
  cents: number | undefined;
  currency: CurrencyCode;
  colorIndex: number;
  label: string;
}

function ShareCell({ cents, currency, colorIndex, label }: ShareCellProps) {
  if (cents === undefined) return <td />;
  const amount = formatCurrencyFromCents(cents, currency);
  const color = personColor(colorIndex);
  return (
    <td className={cn(AMOUNT_CELL, 'py-1.5')} title={`${label}: ${amount}`}>
      {/* Pulled right by its own padding, so the figure meets the column's right edge. */}
      <span
        className="-mr-1.5 inline-block rounded-md px-1.5 py-1 text-xs font-semibold text-on-surface sm:-mr-2 sm:px-2 sm:py-1.5"
        // A 12% tint of the person's colour; Tailwind can't build it from a runtime hex.
        style={{ backgroundColor: `${color}1f` }}
      >
        {amount}
      </span>
    </td>
  );
}

function ChargeRow({ row, people }: { row: OverviewChargeRow; people: Person[] }) {
  const { currency } = row;
  const sign = row.sign === 'minus' ? '−' : '';
  return (
    <tr className="border-b border-surface-container-high text-on-surface-variant">
      <StickyCell className="py-2 font-normal">
        <span className="block text-xs sm:text-sm">{row.label}</span>
        <span className="block text-xs tabular-nums">
          {sign}
          {formatCurrencyFromCents(row.totalCents, currency)}
        </span>
      </StickyCell>
      {people.map((person) => {
        const cents = row.sharesByPerson[person.id];
        return (
          <td key={person.id} className={cn(AMOUNT_CELL, 'py-2 text-[11px] sm:text-xs')}>
            {cents !== undefined && `${sign}${formatCurrencyFromCents(cents, currency)}`}
          </td>
        );
      })}
    </tr>
  );
}

function SectionTotalRow({ row, people }: { row: OverviewSectionTotalRow; people: Person[] }) {
  return (
    <tr className="border-b border-surface-container-high font-semibold text-on-surface tabular-nums">
      <StickyCell className="py-2.5 text-xs">
        {row.label}
        <span className="block font-medium text-on-surface-variant">
          {formatCurrencyFromCents(row.totalCents, row.currency)}
        </span>
      </StickyCell>
      {people.map((person) => (
        <AmountCell
          key={person.id}
          cents={row.totalByPersonCents[person.id] ?? 0}
          currency={row.currency}
        />
      ))}
    </tr>
  );
}

function AmountCell({ cents, currency }: { cents: number; currency: CurrencyCode }) {
  return (
    <td className={cn(AMOUNT_CELL, 'py-2.5 text-xs')}>
      {formatCurrencyFromCents(cents, currency)}
    </td>
  );
}
