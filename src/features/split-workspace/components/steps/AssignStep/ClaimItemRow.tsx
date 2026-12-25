import { Checkbox } from 'radix-ui';
import type { ClaimItem } from '@features/split-workspace/logic/claim';
import type { ShareInput, ShareStep } from '@features/split-workspace/logic/itemShare';
import { cn } from '@shared/utils/cn';
import { ClaimantAvatars } from './ClaimantAvatars';
import { ClaimCheckMark } from './ClaimCheckMark';
import { ItemActionChip } from './ItemActionChip';
import { ShareAmountField } from './ShareAmountField';
import { ShareStepper } from './ShareStepper';
import { TreatIcon } from './TreatIcon';

interface Props {
  item: ClaimItem;
  personName: string;
  /** One row at a time shows the share controls, so the rest of the list stays short. */
  isAdjusting: boolean;
  onAdjust: () => void;
  onToggle: () => void;
  onStepShare: (step: ShareStep) => void;
  onSetShare: (input: ShareInput) => void;
  onSplitEvenly: () => void;
  onTakeAlone: () => void;
  onTreat: () => void;
}

export function ClaimItemRow({
  item,
  personName,
  isAdjusting,
  onAdjust,
  onToggle,
  onStepShare,
  onSetShare,
  onSplitEvenly,
  onTakeAlone,
  onTreat,
}: Props) {
  const { share } = item;
  // Outside the toggle, so tapping an avatar names the person instead of ticking the item.
  const avatars = (
    <ClaimantAvatars
      claimants={item.claimants}
      leftLabel={item.leftLabel}
      testId={`claim-item-claimants-${item.id}`}
    />
  );

  return (
    <li
      data-testid={`claim-item-${item.id}`}
      data-taken={item.takenByOthers || undefined}
      data-left={item.isLeft || undefined}
      className={cn(
        'relative -mx-4 flex flex-wrap items-center gap-x-2 px-4 py-1.5 transition-colors duration-300 md:gap-x-3',
        item.claimedByActive && 'bg-primary/5',
        item.isLeft &&
          'before:absolute before:inset-y-2.5 before:left-1 before:w-1 before:rounded-full before:bg-warning',
      )}
    >
      {/* The name, who has it and the amount share the first line at every width, so the avatars
          and amounts form columns down the list. The stepper and shortcuts wrap to a second. */}
      <Checkbox.Root
        aria-label={item.name}
        checked={item.claimedByActive}
        disabled={item.isLocked}
        data-testid={`claim-item-toggle-${item.id}`}
        onCheckedChange={onToggle}
        className="flex min-h-11 min-w-0 flex-1 items-center gap-3 text-left"
      >
        {item.isLocked ? <TreatIcon /> : <ClaimCheckMark checked={item.claimedByActive} />}
        <span className="min-w-0 leading-tight">
          <span
            title={item.name}
            className={cn(
              'block break-words lg:truncate',
              item.takenByOthers ? 'text-on-surface-variant' : 'font-semibold',
            )}
          >
            {item.name}
          </span>
          {item.isLeft && (
            <span
              data-testid={`claim-item-left-${item.id}`}
              className="block text-xs font-semibold text-warning"
            >
              {item.leftLabel ?? 'Nobody yet'}
            </span>
          )}
          {item.treatLabel !== null && (
            <span className="block text-xs text-on-surface-variant">{item.treatLabel}</span>
          )}
        </span>
      </Checkbox.Root>
      {avatars}
      <div className="flex shrink-0 flex-col items-end md:min-w-24">
        {share ? (
          <>
            <ShareAmountField
              label={share.amountLabel}
              isAdjusting={isAdjusting}
              onAdjust={onAdjust}
              onCommit={onSetShare}
              testId={`claim-item-amount-${item.id}`}
            />
            {share.amountLabel !== item.priceLabel && (
              <span
                data-testid={`claim-item-full-price-${item.id}`}
                className="-mt-1 text-xs text-on-surface-variant tabular-nums"
              >
                of {item.priceLabel}
              </span>
            )}
          </>
        ) : (
          <span className="text-on-surface-variant tabular-nums">{item.priceLabel}</span>
        )}
      </div>
      {share && isAdjusting && (
        <div
          data-testid={`claim-item-actions-${item.id}`}
          className="mb-1.5 flex min-w-0 basis-full flex-wrap items-center justify-between gap-2 motion-safe:animate-rise-in sm:ml-9"
        >
          <ShareStepper share={share} onStep={onStepShare} testId={`claim-item-share-${item.id}`} />
          {/* A shortcut that is already in effect can't be pressed, so it reads as the selected side. */}
          <div className="flex min-w-0 rounded-full bg-surface-container p-0.5">
            <ItemActionChip
              icon="groups"
              label="Everyone"
              description="Split evenly with everyone"
              disabled={!share.canSplitEvenly}
              testId={`claim-item-split-evenly-${item.id}`}
              onClick={onSplitEvenly}
            />
            <ItemActionChip
              icon="person"
              label={`Only ${personName}`}
              description={`Only ${personName} had this`}
              disabled={!share.canTakeAlone}
              testId={`claim-item-take-alone-${item.id}`}
              onClick={onTakeAlone}
            />
            {(share.canTreat || item.treatLabel !== null) && (
              <ItemActionChip
                icon="redeem"
                label="Treat"
                description={`${personName} treats everyone to this`}
                disabled={!share.canTreat}
                testId={`claim-item-treat-${item.id}`}
                onClick={onTreat}
              />
            )}
          </div>
        </div>
      )}
    </li>
  );
}
