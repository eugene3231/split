import { useId, useState, type ReactElement } from 'react';
import { formatCurrencyFromCents } from '@shared/logic/core/money';
import type {
  BreakdownConversion,
  BreakdownRow,
  PersonBreakdown,
  PersonBreakdownBody,
  ReceiptBreakdownSection,
} from '@features/split-workspace/summary/breakdown/types';
import { SlipTotal } from '@features/split-workspace/summary/SlipTotal';
import { PersonAvatar } from '@features/split-workspace/components/shared/PersonAvatar';
import {
  formatChargeAmount,
  formatConversionLines,
  formatItemAmount,
} from '@features/split-workspace/summary/breakdown/breakdownFormat';
import { buildDownloadFilename } from '@features/split-workspace/summary/shareSplit';
import { cn } from '@shared/utils/cn';

interface Props {
  breakdown: PersonBreakdown;
}

// `personBreakdownImage.ts`, beside this file, draws the same breakdown for the PNG export.
// Where the two look different on purpose, a comment at the spot says so and
// docs/EXPORT-PARITY.md lists it.
export function PersonBreakdownCard({ breakdown }: Props) {
  const [isOpen, setIsOpen] = useState(false);
  const detailsId = useId();

  return (
    <div className="@container slip slip-raised motion-safe:settle-on-scroll">
      {/* Wraps the total under the name rather than truncating the name when both don't fit.
          React only: the PNG card is a fixed 760px wide, so its header always fits on one line. */}
      <div className="relative flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 pt-5 pb-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <PersonAvatar name={breakdown.person.name} colorIndex={breakdown.colorIndex} />
          <h3 className="min-w-0 text-lg font-semibold text-on-surface sm:text-xl">
            {/* Stretched over the header, so a tap anywhere on it opens the card. */}
            <button
              type="button"
              aria-expanded={isOpen}
              aria-controls={isOpen ? detailsId : undefined}
              onClick={() => setIsOpen((open) => !open)}
              className="flex max-w-full items-center gap-1 text-left after:absolute after:inset-0"
            >
              <span className="truncate">{breakdown.person.name}</span>
              <span
                aria-hidden="true"
                className={cn(
                  'material-symbols-outlined text-xl text-on-surface-variant transition-transform',
                  isOpen && 'rotate-180',
                )}
              >
                expand_more
              </span>
            </button>
          </h3>
        </div>
        <div className="ml-auto flex-shrink-0 text-right">
          <span className="mb-1 block max-w-40 truncate text-xs leading-snug font-medium text-on-surface-variant">
            {breakdown.headerLabel}
          </span>
          <p className="leading-none">
            <SlipTotal className="[--fit-inset:3rem] [--fit-size:1.875rem]">
              {formatCurrencyFromCents(breakdown.totalCents, breakdown.currency)}
            </SlipTotal>
          </p>
          {/* React only: each card keeps its rate; the PNG says it once, above the cards. */}
          {breakdown.conversion && <ConversionLines conversion={breakdown.conversion} />}
        </div>
      </div>

      {/* React only: the PNG has nothing to tap, so its cards always list the items. */}
      {isOpen && (
        <div id={detailsId} className="px-4 pb-3 motion-safe:animate-rise-in sm:px-6">
          <Body body={breakdown.body} />

          {breakdown.qrDataUrl && (
            <PayNowQr qrDataUrl={breakdown.qrDataUrl} personName={breakdown.person.name} />
          )}
        </div>
      )}
    </div>
  );
}

function Body({ body }: { body: PersonBreakdownBody }): ReactElement {
  switch (body.kind) {
    case 'sections':
      return (
        <div className="space-y-4">
          {body.sections.map((section) => (
            <ReceiptSection key={section.id} section={section} />
          ))}
        </div>
      );
    case 'empty':
      return (
        <div className="border-t border-surface-container-high pt-4">
          <EmptyMessage message={body.message} />
        </div>
      );
  }
}

// React only: the code is a button that downloads it. The PNG shows the code alone.
function PayNowQr({ qrDataUrl, personName }: { qrDataUrl: string; personName: string }) {
  return (
    <div className="pt-4">
      <button
        type="button"
        onClick={() => {
          const a = document.createElement('a');
          a.href = qrDataUrl;
          a.download = buildDownloadFilename('paynow', personName);
          a.click();
        }}
        className="flex max-w-full cursor-pointer flex-col items-start gap-1.5"
      >
        <img
          src={qrDataUrl}
          alt={`PayNow QR for ${personName}`}
          className="h-auto max-h-40 w-auto max-w-full"
        />
        <span className="flex items-center gap-1 text-xs text-on-surface-variant">
          <span className="material-symbols-outlined text-sm">download</span>
          Click to download
        </span>
      </button>
    </div>
  );
}

function ReceiptSection({ section }: { section: ReceiptBreakdownSection }) {
  return (
    <div className="border-t border-surface-container-high pt-4">
      {section.showTitle && (
        <div className="mb-3 flex items-start justify-between gap-3">
          <span className="min-w-0 text-sm font-medium text-on-surface-variant">
            {section.title}
          </span>
          <div className="flex-shrink-0 text-right">
            <span className="block text-sm font-medium text-on-surface-variant tabular-nums">
              {formatCurrencyFromCents(section.totalCents, section.currency)}
            </span>
            {section.conversion && <ConversionLines conversion={section.conversion} compact />}
          </div>
        </div>
      )}
      <div className="space-y-2.5">
        {section.rows.map((row) => (
          <Row key={rowKey(row)} row={row} />
        ))}
      </div>
    </div>
  );
}

function rowKey(row: BreakdownRow): string {
  switch (row.kind) {
    case 'item':
      return row.id;
    case 'charge':
      return row.charge;
    case 'rule':
    case 'empty':
      return row.kind;
  }
}

function Row({ row }: { row: BreakdownRow }): ReactElement {
  switch (row.kind) {
    case 'item':
      // React only: a name wraps as far as it needs, so two similar items stay tellable apart
      // on a phone. The PNG stops at two lines.
      return (
        <div className="flex justify-between gap-4 text-[15px] text-on-surface tabular-nums">
          <span className="min-w-0 break-words">
            {row.label}
            {row.note && <span className="block text-xs text-on-surface-variant">{row.note}</span>}
          </span>
          <span className="flex-shrink-0">{formatItemAmount(row)}</span>
        </div>
      );
    case 'rule':
      return <div className="border-t border-dashed border-surface-container-highest" />;
    case 'charge':
      return (
        <div className="flex justify-between gap-4 text-sm text-on-surface-variant tabular-nums">
          <span>{row.label}</span>
          <span className={cn(row.sign === 'minus' && 'text-secondary')}>
            {formatChargeAmount(row)}
          </span>
        </div>
      );
    case 'empty':
      return <EmptyMessage message={row.message} />;
  }
}

function EmptyMessage({ message }: { message: string }) {
  return <p className="text-sm text-on-surface-variant italic">{message}</p>;
}

function ConversionLines({
  conversion,
  compact = false,
}: {
  conversion: BreakdownConversion;
  compact?: boolean;
}) {
  return formatConversionLines(conversion).map((line, index) => (
    <span
      key={line}
      className={cn(
        index === 0 && (compact ? 'mt-0.5' : 'mt-1'),
        'block text-xs text-on-surface-variant',
      )}
    >
      {line}
    </span>
  ));
}
