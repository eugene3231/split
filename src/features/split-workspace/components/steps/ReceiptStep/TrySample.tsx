import { useReceiptStore } from '@features/split-workspace/stores/receiptStore';
import { useSavedGroupsStore } from '@features/split-workspace/stores/savedGroupsStore';
import { LUNCH_FOR_THREE_WORKSPACE } from '@features/split-workspace/logic/presetWorkspaces';
import { hasWorkspaceContent } from '@features/split-workspace/logic/workspaceTransfer';
import type { SessionDraft } from '@features/split-workspace/types';

interface Props {
  onLoadWorkspace: (draft: SessionDraft) => void;
}

/** A way in for someone new. It goes once there is anything the sample would replace. */
export function TrySample({ onLoadWorkspace }: Props) {
  const isBlank = useReceiptStore((state) => !hasWorkspaceContent(state.people, state.receipts));
  const isReturning = useSavedGroupsStore((state) => state.groups.length > 0);

  if (!isBlank || isReturning) return null;

  return (
    <p className="px-1 text-sm text-on-surface-variant">
      New here?{' '}
      <button
        type="button"
        data-testid="try-sample-btn"
        onClick={() => onLoadWorkspace(LUNCH_FOR_THREE_WORKSPACE.build())}
        className="-my-3 min-h-11 cursor-pointer font-semibold text-on-surface underline decoration-outline-variant underline-offset-4 transition-colors hover:decoration-on-surface"
      >
        Try the {LUNCH_FOR_THREE_WORKSPACE.label} sample
      </button>
    </p>
  );
}
