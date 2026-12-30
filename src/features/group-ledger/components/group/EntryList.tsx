import { memo } from 'react';
import type { LocalDate, PostedEntry } from '@features/group-ledger/domain/types';
import type { MyGroup } from '@features/group-ledger/hooks/useGroup';
import { dateLabel } from '@features/group-ledger/logic/dates';
import { describeEntryRow, describeMyShare } from '@features/group-ledger/logic/describe';
import { DIRECTION_TEXT } from '@features/group-ledger/components/ui/classes';
import { todayLocalDate } from '@features/group-ledger/logic/ids';
import { Icon } from '@features/group-ledger/components/ui/IconButton';
import { MemberAvatar } from '@features/group-ledger/components/ui/MemberAvatar';
import { Link } from '@shared/routing';
import { cn } from '@shared/utils/cn';

export function EntryList({ group }: { group: MyGroup }) {
  return <Days group={group} today={todayLocalDate()} />;
}

const Days = memo(function Days({ group, today }: { group: MyGroup; today: LocalDate }) {
  const days = new Map<LocalDate, PostedEntry[]>();
  for (const posted of group.ledger.entries) {
    days.set(posted.entry.date, [...(days.get(posted.entry.date) ?? []), posted]);
  }

  return (
    <div className="space-y-7">
      {[...days].map(([date, entries]) => (
        <section key={date} aria-label={dateLabel(date, today)}>
          <h3 className="mb-2 px-1 section-label">{dateLabel(date, today)}</h3>
          <ul className="slip divide-y divide-surface-container-high slip-raised">
            {entries.map((posted) => (
              <li key={posted.entry.id} className="two-line-row">
                <EntryRow group={group} posted={posted} />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
});

function EntryRow({ group, posted }: { group: MyGroup; posted: PostedEntry }) {
  const { ledger } = group;
  const { entry, effect } = posted;
  const groupId = ledger.groupId;
  const share = describeMyShare(entry, ledger, effect);
  const { title, detail } = describeEntryRow(entry, ledger);
  const waiting = posted.pending ? 'Waiting to sync' : null;
  // A row not yet drawn has no words for a screen reader, so the link carries them itself.
  const label = [title, waiting, detail, share.label, share.amount].filter(Boolean).join(' ');

  return (
    <Link
      to={{ kind: 'entry', groupId, entryId: entry.id }}
      aria-label={label}
      className="flex items-center gap-3 px-4 transition hover:bg-surface-container-low"
    >
      {entry.kind === 'transfer' ? (
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-surface-container text-on-surface-variant">
          <Icon name="payments" className="text-xl!" />
        </span>
      ) : (
        <MemberAvatar ledger={ledger} memberId={entry.payment.payer} />
      )}
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5 font-semibold text-on-surface">
          <span className="truncate">{title}</span>
          {entry.kind === 'expense' && entry.basis.kind === 'receipt' && (
            <Icon name="receipt_long" className="text-base! text-outline" />
          )}
          {waiting && (
            <span title={waiting} className="flex">
              <Icon name="cloud_upload" className="text-base! text-outline" />
              <span className="sr-only">{waiting}</span>
            </span>
          )}
        </span>
        <span className="block truncate text-sm text-on-surface-variant">{detail}</span>
      </span>
      <span
        className={cn('shrink-0 text-right text-xs leading-tight', DIRECTION_TEXT[share.direction])}
      >
        <span className="block">{share.label}</span>
        {share.amount && (
          <span className="block text-[0.9375rem] font-semibold tabular-nums">{share.amount}</span>
        )}
      </span>
    </Link>
  );
}
