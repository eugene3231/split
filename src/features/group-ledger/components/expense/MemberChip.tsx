import type { ComponentProps } from 'react';
import type { Ledger, MemberId } from '@features/group-ledger/domain/types';
import { MemberAvatar } from '@features/group-ledger/components/ui/MemberAvatar';
import { memberColorIndex } from '@features/group-ledger/components/ui/memberColor';
import { selectedPersonStyle } from '@shared/utils/personColors';
import { cn } from '@shared/utils/cn';

interface MemberChipProps extends ComponentProps<'button'> {
  ledger: Ledger;
  memberId: MemberId | null;
  selected: boolean;
}

export function MemberChip({
  ledger,
  memberId,
  selected,
  className,
  children,
  ...props
}: MemberChipProps) {
  const personStyle =
    selected && memberId !== null
      ? selectedPersonStyle(memberColorIndex(ledger, memberId))
      : undefined;

  return (
    <button
      type="button"
      aria-pressed={selected}
      className={cn(
        'flex h-10 items-center gap-2 rounded-xl border pr-3.5 text-sm font-semibold transition-colors',
        memberId === null ? 'pl-3.5' : 'pl-1.5',
        selected
          ? 'border-outline bg-surface-container text-on-surface'
          : 'border-surface-container-highest bg-surface-container-lowest text-on-surface-variant hover:border-outline-variant hover:text-on-surface',
        className,
      )}
      style={personStyle}
      {...props}
    >
      {memberId !== null && (
        <MemberAvatar ledger={ledger} memberId={memberId} size="xs" className="h-7 w-7" />
      )}
      {children}
    </button>
  );
}
