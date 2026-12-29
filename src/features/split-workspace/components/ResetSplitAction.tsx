import { useState } from 'react';
import { ResetSplitDialog } from '@features/split-workspace/components/ResetSplitDialog';
import { cn } from '@shared/utils/cn';
import { Icon } from './shared/Icon';

interface ResetSplitActionProps {
  onConfirm: () => void;
  className?: string;
}

export function ResetSplitAction({ onConfirm, className }: ResetSplitActionProps) {
  const [showConfirmation, setShowConfirmation] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setShowConfirmation(true)}
        className={cn(
          'flex shrink-0 items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-sm font-medium whitespace-nowrap text-on-surface-variant transition-colors hover:bg-error-container hover:text-error',
          className,
        )}
      >
        <Icon name="restart_alt" aria-hidden className="text-base" />
        Reset split
      </button>
      {showConfirmation && (
        <ResetSplitDialog
          onCancel={() => setShowConfirmation(false)}
          onConfirm={() => {
            setShowConfirmation(false);
            onConfirm();
          }}
        />
      )}
    </>
  );
}
