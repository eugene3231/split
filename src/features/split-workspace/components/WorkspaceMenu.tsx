import { useRef, useState, type ChangeEvent, type ComponentProps } from 'react';
import { DropdownMenu } from 'radix-ui';
import { useWorkspaceStoreApi } from '@features/split-workspace/stores/receiptStore';
import { ResetSplitDialog } from '@features/split-workspace/components/ResetSplitDialog';
import { ConfirmDialog } from '@features/split-workspace/components/shared/ConfirmDialog';
import { PRESET_WORKSPACES } from '@features/split-workspace/logic/presetWorkspaces';
import { exportDraftToJson } from '@features/split-workspace/logic/draftStorage';
import {
  downloadWorkspaceFile,
  hasWorkspaceContent,
  readWorkspaceFile,
} from '@features/split-workspace/logic/workspaceTransfer';
import type { SessionDraft } from '@features/split-workspace/types';
import { cn } from '@shared/utils/cn';

interface WorkspaceMenuProps {
  onLoadWorkspace: (draft: SessionDraft) => void;
  onResetSplit: () => void;
}

interface PendingLoad {
  draft: SessionDraft;
  source: string;
}

type Confirmation = ({ kind: 'load' } & PendingLoad) | { kind: 'reset' };

export function WorkspaceMenu({ onLoadWorkspace, onResetSplit }: WorkspaceMenuProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [importFailed, setImportFailed] = useState(false);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const store = useWorkspaceStoreApi();

  const closeMenu = () => {
    setIsOpen(false);
    setImportFailed(false);
  };

  const requestLoad = (load: PendingLoad) => {
    closeMenu();
    const { people, receipts } = store.getState();
    if (hasWorkspaceContent(people, receipts)) {
      setConfirmation({ kind: 'load', ...load });
      return;
    }
    onLoadWorkspace(load.draft);
  };

  const handleResetClick = () => {
    closeMenu();
    setConfirmation({ kind: 'reset' });
  };

  const handleExport = () => {
    closeMenu();
    downloadWorkspaceFile(exportDraftToJson(store.getState()));
  };

  const handleImportClick = () => {
    closeMenu();
    fileInputRef.current?.click();
  };

  const handleOpenChange = (open: boolean) => {
    if (open) setIsOpen(true);
    else closeMenu();
  };

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;

    const draft = await readWorkspaceFile(file);
    if (!draft) {
      setImportFailed(true);
      setIsOpen(true);
      return;
    }
    requestLoad({ draft, source: file.name });
  };

  return (
    <div className="shrink-0">
      <DropdownMenu.Root open={isOpen} onOpenChange={handleOpenChange}>
        <DropdownMenu.Trigger
          ref={triggerRef}
          data-testid="workspace-menu-btn"
          aria-label="Split menu"
          className="flex h-9 w-9 items-center justify-center rounded-xl text-on-surface-variant transition-colors hover:bg-surface-container-low hover:text-on-surface active:scale-95 data-[state=open]:bg-surface-container-low data-[state=open]:text-on-surface"
        >
          <span aria-hidden="true" className="material-symbols-outlined text-xl">
            more_vert
          </span>
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content
            align="end"
            sideOffset={8}
            aria-label="Split menu"
            className="z-50 w-64 origin-(--radix-dropdown-menu-content-transform-origin) rounded-2xl border border-outline-variant/40 bg-surface-container-lowest p-1.5 shadow-xl motion-safe:animate-rise-in"
          >
            {importFailed && (
              <p role="alert" className="px-3 py-2 text-xs font-medium text-error">
                That file isn&apos;t a Split export.
              </p>
            )}
            <MenuItem
              icon="restart_alt"
              tone="danger"
              data-testid="workspace-reset-btn"
              onSelect={handleResetClick}
            >
              Reset split
            </MenuItem>

            <MenuSeparator />
            <MenuItem
              icon="upload_file"
              data-testid="workspace-import-btn"
              onSelect={handleImportClick}
            >
              Import from file
            </MenuItem>
            <MenuItem icon="download" data-testid="workspace-export-btn" onSelect={handleExport}>
              Export to file
            </MenuItem>

            <MenuSeparator />
            <DropdownMenu.Label className="px-3 pt-1 pb-1 text-xs font-bold tracking-widest text-on-surface-variant uppercase">
              Test splits
            </DropdownMenu.Label>
            {PRESET_WORKSPACES.map((preset) => (
              <MenuItem
                key={preset.id}
                icon="restaurant"
                data-testid={`workspace-preset-${preset.id}`}
                onSelect={() => requestLoad({ draft: preset.build(), source: preset.label })}
              >
                <span className="block">{preset.label}</span>
                <span className="block text-xs text-on-surface-variant">{preset.description}</span>
              </MenuItem>
            ))}
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>

      <input
        ref={fileInputRef}
        type="file"
        accept="application/json,.json"
        data-testid="workspace-import-input"
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={handleFileChange}
      />

      {confirmation?.kind === 'load' && (
        <ConfirmDialog
          title="Replace this split?"
          confirmLabel="Replace split"
          returnFocusRef={triggerRef}
          onCancel={() => setConfirmation(null)}
          onConfirm={() => {
            setConfirmation(null);
            onLoadWorkspace(confirmation.draft);
          }}
        >
          Loading {confirmation.source} removes everyone and every receipt in the current split.
          Export it first if you want to keep a copy.
        </ConfirmDialog>
      )}

      {confirmation?.kind === 'reset' && (
        <ResetSplitDialog
          returnFocusRef={triggerRef}
          onCancel={() => setConfirmation(null)}
          onConfirm={() => {
            setConfirmation(null);
            onResetSplit();
          }}
        />
      )}
    </div>
  );
}

function MenuSeparator() {
  return <DropdownMenu.Separator className="mx-3 my-1.5 border-t border-surface-container-high" />;
}

interface MenuItemProps extends ComponentProps<typeof DropdownMenu.Item> {
  icon: string;
  tone?: 'danger';
}

function MenuItem({ icon, tone, children, className, ...props }: MenuItemProps) {
  return (
    <DropdownMenu.Item
      className={cn(
        'flex w-full cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium text-on-surface transition-colors outline-none data-[highlighted]:bg-surface-container-low',
        tone === 'danger' && 'text-error data-[highlighted]:bg-error-container',
        className,
      )}
      {...props}
    >
      <span
        aria-hidden="true"
        className={cn(
          'material-symbols-outlined text-lg',
          tone === 'danger' ? 'text-error' : 'text-on-surface-variant',
        )}
      >
        {icon}
      </span>
      <span className="min-w-0 flex-1">{children}</span>
    </DropdownMenu.Item>
  );
}
