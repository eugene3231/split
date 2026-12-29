import { useState } from 'react';
import { useShallow } from 'zustand/shallow';
import { useReceiptStore } from '@features/split-workspace/stores/receiptStore';
import {
  assignEveryItemEqually,
  canSplitEvenly,
  hasReceiptSelections,
} from '@features/split-workspace/logic/evenSplit';
import { ConfirmDialog } from '@features/split-workspace/components/shared/ConfirmDialog';
import { Icon } from '@features/split-workspace/components/shared/Icon';

interface Props {
  receiptId: string;
}

export function ReceiptSharingAction({ receiptId }: Props) {
  const { receipt, people, updateItems } = useReceiptStore(
    useShallow((state) => ({
      receipt: state.receipts.find((entry) => entry.id === receiptId),
      people: state.people,
      updateItems: state.updateItems,
    })),
  );
  const [confirming, setConfirming] = useState(false);
  if (!receipt) return null;

  const splitEvenly = () => {
    updateItems(receiptId, assignEveryItemEqually);
    setConfirming(false);
  };

  return (
    <>
      <button
        type="button"
        disabled={!canSplitEvenly(receipt.items, people)}
        onClick={() => setConfirming(true)}
        className="flex min-h-9 items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-semibold text-on-surface-variant transition-colors hover:bg-surface-container hover:text-on-surface disabled:cursor-default disabled:opacity-40 disabled:hover:bg-transparent"
      >
        <Icon name="groups" aria-hidden className="text-base" />
        <span className="max-[359px]:sr-only">Split all evenly</span>
      </button>
      {confirming && (
        <ConfirmDialog
          title="Split all items evenly?"
          confirmLabel="Split evenly"
          onCancel={() => setConfirming(false)}
          onConfirm={splitEvenly}
        >
          This splits all items on {receipt.name} evenly among all {people.length} people.
          {hasReceiptSelections(receipt.items) &&
            ' It replaces who had what on this receipt so far.'}
        </ConfirmDialog>
      )}
    </>
  );
}
