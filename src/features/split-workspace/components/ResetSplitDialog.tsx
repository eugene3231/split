import { ConfirmDialog } from '@features/split-workspace/components/shared/ConfirmDialog';

interface ResetSplitDialogProps {
  onCancel: () => void;
  onConfirm: () => void;
}

export function ResetSplitDialog({ onCancel, onConfirm }: ResetSplitDialogProps) {
  return (
    <ConfirmDialog
      title="Reset this split?"
      confirmLabel="Reset split"
      tone="danger"
      onCancel={onCancel}
      onConfirm={onConfirm}
    >
      This removes everyone and every receipt, and can&apos;t be undone. To keep a copy, cancel and
      use Export to file in the menu at the top.
    </ConfirmDialog>
  );
}
