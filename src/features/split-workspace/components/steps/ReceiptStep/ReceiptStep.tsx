import { useState, type CSSProperties } from 'react';
import { ReceiptImportActions } from './ReceiptImportActions';
import { TrySample } from './TrySample';
import { ConfirmDialog } from '@features/split-workspace/components/shared/ConfirmDialog';
import { StepHeader } from '@features/split-workspace/components/shared/StepHeader';
import { LineItemCard } from '@features/split-workspace/components/shared/LineItemCard';
import { GlobalChargesPanel } from '@features/split-workspace/components/shared/GlobalChargesPanel';
import {
  AddReceiptButton,
  ReceiptTab,
  ReceiptTabs,
} from '@features/split-workspace/components/shared/ReceiptTabs';
import { CurrencySelector } from '@features/split-workspace/components/shared/CurrencySelector';
import { ExchangeRateDisplay } from '@features/split-workspace/components/shared/ExchangeRateDisplay';
import { useReceiptImport } from './useReceiptImport';
import { useShallow } from 'zustand/shallow';
import {
  selectActiveReceipt,
  useReceiptStore,
} from '@features/split-workspace/stores/receiptStore';
import { hasCharges, isBlankReceipt } from '@features/split-workspace/logic/blankReceipt';
import { getDetectedItemsCount } from '@features/split-workspace/logic/wizardValidation';
import type { SessionDraft } from '@features/split-workspace/types';
import { BASE_CURRENCY } from '@shared/constants';
import { cn } from '@shared/utils/cn';

type Props = {
  /** Left out, the workspace keeps to the one receipt it has. */
  onAddReceipt?: () => void;
  /** Left out, a blank receipt offers no sample. */
  onLoadWorkspace?: (draft: SessionDraft) => void;
};

export function ReceiptStep({ onAddReceipt, onLoadWorkspace }: Props) {
  const {
    receipts,
    addItem,
    removeItem,
    updateItem,
    setActiveReceiptId,
    removeReceipt,
    renameReceipt,
    setReceiptCurrency,
  } = useReceiptStore(
    useShallow((state) => ({
      receipts: state.receipts,
      addItem: state.addItem,
      removeItem: state.removeItem,
      updateItem: state.updateItem,
      setActiveReceiptId: state.setActiveReceiptId,
      removeReceipt: state.removeReceipt,
      renameReceipt: state.renameReceipt,
      setReceiptCurrency: state.setReceiptCurrency,
    })),
  );
  const receipt = useReceiptStore(selectActiveReceipt);
  const { handleReceiptFileChange, handleScanReceipt } = useReceiptImport({
    activeReceiptId: receipt.id,
  });
  const [removingReceiptId, setRemovingReceiptId] = useState<string | null>(null);
  // Set by a scan that finishes while the receipt is open, so only that one prints.
  const [printingReceiptId, setPrintingReceiptId] = useState<string | null>(null);
  const removingReceipt = receipts.find((candidate) => candidate.id === removingReceiptId);
  const { items, currency } = receipt;
  const hasItems = items.length > 0;
  const pricedCount = getDetectedItemsCount(items);
  // Until something is on the bill, the page is only the ways to put something there.
  const isStarting = receipts.length === 1 && isBlankReceipt(receipt) && !hasCharges(receipt);

  return (
    <div>
      <StepHeader
        title="What's on the bill?"
        description={
          isStarting &&
          'Scan the receipt or type the items. Then pick who had what, and see what each person owes.'
        }
        // As tall with its description as with the tabs, so the row being typed in stays put.
        className={isStarting ? 'mb-6 md:mb-14' : 'mb-4 md:mb-6'}
      />

      {!isStarting && (
        <ReceiptTabs
          value={receipt.id}
          onValueChange={setActiveReceiptId}
          className="mb-6"
          action={
            onAddReceipt && (
              <AddReceiptButton data-testid="receipt-add-receipt-btn" onClick={onAddReceipt} />
            )
          }
        >
          {receipts.map((tab) => (
            <ReceiptTab
              key={tab.id}
              value={tab.id}
              label={tab.name}
              onRename={(name) => renameReceipt(tab.id, name)}
              onRemove={receipts.length > 1 ? () => setRemovingReceiptId(tab.id) : undefined}
            />
          ))}
        </ReceiptTabs>
      )}
      {removingReceipt && (
        <ConfirmDialog
          title={`Remove ${removingReceipt.name}?`}
          confirmLabel="Remove receipt"
          tone="danger"
          onCancel={() => setRemovingReceiptId(null)}
          onConfirm={() => {
            removeReceipt(removingReceipt.id);
            setRemovingReceiptId(null);
          }}
        >
          This removes the receipt, its items and who had each one, and can&apos;t be undone.
        </ConfirmDialog>
      )}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12 xl:gap-8">
        <div className="space-y-6 xl:col-span-8">
          <ReceiptImportActions
            key={receipt.id}
            onReceiptFileSelected={handleReceiptFileChange}
            onScanReceipt={async () => {
              if (await handleScanReceipt()) setPrintingReceiptId(receipt.id);
            }}
          />

          <section
            aria-labelledby="receipt-items-heading"
            onAnimationEnd={(event) => {
              if (event.target === event.currentTarget) setPrintingReceiptId(null);
            }}
            className={cn(
              'slip mb-2 slip-raised xl:mb-8',
              printingReceiptId === receipt.id && 'motion-safe:print-out',
            )}
            style={{ '--lines': items.length + 2 } as CSSProperties}
          >
            <header className="flex items-center justify-between gap-3 border-b border-surface-container-high px-4 py-3 md:px-5">
              <h2
                id="receipt-items-heading"
                className="font-headline text-lg leading-tight font-bold text-on-surface"
              >
                Items{' '}
                {pricedCount > 0 && (
                  <span className="ml-2 font-body text-sm font-medium text-on-surface-variant tabular-nums">
                    {pricedCount}
                  </span>
                )}
              </h2>
              <CurrencySelector
                value={currency}
                onChange={(next) => setReceiptCurrency(receipt.id, next)}
              />
            </header>

            {currency !== BASE_CURRENCY && (
              <div className="border-b border-surface-container-high bg-surface-container-low px-4 py-2.5 md:px-5">
                <ExchangeRateDisplay
                  receiptId={receipt.id}
                  currency={currency}
                  exchangeRateOverride={receipt.exchangeRateOverride}
                />
              </div>
            )}

            {hasItems ? (
              <>
                <ul className="divide-y divide-surface-container-high">
                  {items.map((item) => (
                    <LineItemCard
                      key={item.id}
                      item={item}
                      discount={receipt.discount}
                      currency={currency}
                      onUpdate={(update) => updateItem(receipt.id, item.id, update)}
                      onRemove={() => removeItem(receipt.id, item.id)}
                    />
                  ))}
                </ul>
                <button
                  type="button"
                  data-testid="receipt-add-item-btn"
                  onClick={() => addItem(receipt.id)}
                  className="flex w-full items-center gap-2 border-t border-surface-container-high px-4 py-3.5 text-sm font-semibold text-on-surface-variant transition-colors hover:bg-surface-container-low hover:text-on-surface md:px-5"
                >
                  <span aria-hidden="true" className="material-symbols-outlined text-xl">
                    add
                  </span>
                  Add item
                </button>
              </>
            ) : (
              <div
                data-testid="receipt-empty-state"
                className="flex flex-col items-center justify-center gap-1 px-6 py-10 text-center"
              >
                <p className="text-sm font-semibold text-on-surface">No items yet</p>
                <p className="text-sm text-on-surface-variant">
                  Scan a receipt above, or add the items yourself.
                </p>
                <button
                  type="button"
                  data-testid="receipt-add-item-btn"
                  onClick={() => addItem(receipt.id)}
                  className="mt-3 flex h-10 items-center gap-1.5 rounded-xl bg-primary px-4 text-sm font-semibold text-on-primary transition-colors hover:bg-primary-container"
                >
                  <span aria-hidden="true" className="material-symbols-outlined text-lg">
                    add
                  </span>
                  Add item
                </button>
              </div>
            )}
          </section>

          {isStarting && onLoadWorkspace && <TrySample onLoadWorkspace={onLoadWorkspace} />}
        </div>

        {!isStarting && (
          <div className="xl:col-span-4">
            <GlobalChargesPanel receipt={receipt} />
          </div>
        )}
      </div>
    </div>
  );
}
