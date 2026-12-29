import { Icon } from '@features/split-workspace/components/shared/Icon';
import type { IconName } from '@features/split-workspace/components/shared/iconNames';
interface Props {
  icon: IconName;
  label: string;
  /** What the chip does, for screen readers and hover; the visible label stays short. */
  description: string;
  disabled: boolean;
  onClick: () => void;
  testId: string;
}

export function ItemActionChip({ icon, label, description, disabled, onClick, testId }: Props) {
  return (
    <button
      type="button"
      aria-label={description}
      title={description}
      data-testid={testId}
      disabled={disabled}
      onClick={onClick}
      className="flex h-8 min-w-0 items-center gap-1 rounded-full px-2.5 text-[13px] font-semibold text-on-surface-variant transition-colors first:shrink-0 hover:text-on-surface disabled:bg-surface-container-lowest disabled:text-on-surface disabled:shadow-[0_1px_2px_rgba(23,28,39,0.08)] disabled:ring-1 disabled:ring-surface-container-highest sm:px-3 pointer-coarse:h-9"
    >
      {/* The icon font's own stylesheet sets display, so the wrapper hides it on phones. */}
      <span aria-hidden className="hidden sm:flex">
        <Icon name={icon} className="text-base!" />
      </span>
      <span className="truncate">{label}</span>
    </button>
  );
}
