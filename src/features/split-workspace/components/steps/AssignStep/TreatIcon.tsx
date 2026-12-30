import { Icon } from '@features/split-workspace/components/shared/Icon';

/** Sized like `ClaimCheckMark`, whose place it takes on an item someone else is treating. */
export function TreatIcon() {
  return (
    <Icon
      name="redeem"
      aria-hidden
      className="flex h-6 w-6 shrink-0 items-center justify-center text-xl! text-on-surface-variant"
    />
  );
}
