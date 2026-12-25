import type { ComponentProps } from 'react';
import { ConfirmDialog } from '@features/split-workspace/components/shared/ConfirmDialog';

type ResetSplitDialogProps = Pick<
  ComponentProps<typeof ConfirmDialog>,
  'onCancel' | 'onConfirm' | 'returnFocusRef'
>;

export function ResetSplitDialog(props: ResetSplitDialogProps) {
  return (
    <ConfirmDialog title="Reset this split?" confirmLabel="Reset split" tone="danger" {...props}>
      This removes everyone and every receipt, and can&apos;t be undone. To keep a copy, cancel and
      use Export to file in the menu at the top.
    </ConfirmDialog>
  );
}
