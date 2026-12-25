import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { ReconciliationNotice } from '@features/split-workspace/components/shared/ReconciliationNotice';
import { StepHeader } from '@features/split-workspace/components/shared/StepHeader';
import { formatCurrencyFromCents, formatExchangeRate } from '@shared/logic/core/money';
import { BottomNavStatus } from '@features/split-workspace/components/BottomNav';
import { getShareSupport } from '@features/split-workspace/summary/shareSplit';
import { PersonBreakdownCard } from '@features/split-workspace/summary/breakdown/PersonBreakdownCard';
import { BASE_CURRENCY } from '@shared/constants';
import {
  useReceiptStore,
  useWorkspaceStoreApi,
} from '@features/split-workspace/stores/receiptStore';
import { SummaryTabs } from './SummaryTabs';
import { CurrencyToggle } from './CurrencyToggle';
import { GrandTotalCard } from './GrandTotalCard';
import { ExportActions, SaveImageButton } from './ExportActions';
import { AddReceiptButton } from '@features/split-workspace/components/shared/ReceiptTabs';
import { ResetSplitAction } from '@features/split-workspace/components/ResetSplitAction';
import { ImagePreviewModal } from './ImagePreviewModal';
import { soleReceipt } from '@features/split-workspace/summary/summaryView';
import { useSummaryModel } from './useSummaryModel';
import { useSummaryExport } from './useSummaryExport';
import { SummaryModeToggle } from './SummaryModeToggle';
import type { SummaryMode } from './SummaryModeToggle';
import { OverviewTable } from '@features/split-workspace/summary/overview/OverviewTable';
import { MixedCurrencyNote } from './MixedCurrencyNote';
import { PersonBreakdownAnchor, PersonTotalsList } from './PersonTotalsList';
import { cn } from '@shared/utils/cn';
import { SummaryDetailToggle } from './SummaryDetailToggle';
import { tearApart } from './tearApart';
import type { SummaryDetail } from '@features/split-workspace/summary/breakdown/types';

const TOTALS_LIST_MIN_PEOPLE = 5;

export type SummaryStepProps = {
  /** Where the bottom bar takes the step's primary action. */
  actionSlot?: HTMLDivElement | null;
  /** Takes the bottom bar's place of Save image. */
  primaryAction?: ReactNode;
  /** Left out, the summary offers no way to add another receipt. */
  onAddReceipt?: () => void;
  /** Left out, the summary offers no way to start over. */
  onResetSplit?: () => void;
};

export function SummaryStep({
  actionSlot,
  primaryAction,
  onAddReceipt,
  onResetSplit,
}: SummaryStepProps) {
  const store = useWorkspaceStoreApi();
  const [activeTab, setActiveTab] = useState<string>(() => {
    const receipts = store.getState().receipts;
    return receipts.length > 1 ? 'total' : receipts[0].id;
  });
  const [detail, setDetail] = useState<SummaryDetail>('their-items');
  const [showBaseCurrency, setShowBaseCurrency] = useState(false);
  const [mode, setMode] = useState<SummaryMode>('by-person');
  // Cards that arrive by tearing apart don't also fade in. Later ones do.
  const [isArriving, setIsArriving] = useState(true);
  const sheetRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => tearApart(sheetRef.current), []);

  const changeTab = (tab: string) => {
    setIsArriving(false);
    setActiveTab(tab);
  };
  const changeMode = (next: SummaryMode) => {
    setIsArriving(false);
    setMode(next);
  };

  const model = useSummaryModel({ activeTab, showBaseCurrency, detail });
  const { people, receipts, renameReceipt, view, summaryBreakdown, summaryOverview } = model;
  const patchReceipt = useReceiptStore((state) => state.patchReceipt);
  const setActiveReceiptId = useReceiptStore((state) => state.setActiveReceiptId);
  const { exportState, text, previewUrl, download, preview, share, closePreview } =
    useSummaryExport({ model, mode });

  const receiptForExport = soleReceipt(view);
  const nativeCurrency = receiptForExport?.currency ?? BASE_CURRENCY;
  const showCurrencyControls = view.billedCurrencies.some((currency) => currency !== BASE_CURRENCY);

  // A new receipt takes after the open one, which is the one on show here.
  const addReceipt =
    onAddReceipt &&
    (() => {
      if (receiptForExport) setActiveReceiptId(receiptForExport.id);
      onAddReceipt();
    });

  const nativeShareSupported = getShareSupport() === 'native';
  const isOverview = mode === 'overview';
  // A few cards side by side already show every total, so the list only earns its place in a crowd.
  const showTotalsList = !isOverview && people.length >= TOTALS_LIST_MIN_PEOPLE;

  return (
    <div>
      <div className="mb-4 md:mb-8">
        <StepHeader title="What everyone owes" className="mb-4 md:mb-6" />

        {receipts.length > 1 && (
          <SummaryTabs
            receipts={receipts}
            activeTab={activeTab}
            onTabChange={changeTab}
            onRenameReceipt={renameReceipt}
            onAddReceipt={addReceipt}
            className="mb-4"
          />
        )}

        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 [&>button]:mb-0">
          <SummaryModeToggle mode={mode} onModeChange={changeMode} />
          {receipts.length === 1 && addReceipt && (
            <AddReceiptButton
              data-testid="summary-add-receipt-btn"
              labelOnPhones
              onClick={addReceipt}
            />
          )}
        </div>
      </div>

      {/* Only a mismatch is worth a banner here; the receipt step also confirms a match. */}
      {receiptForExport &&
        model.reconciliation.cents !== null &&
        model.reconciliation.cents !== 0 && (
          <div className="mb-4 md:mb-8">
            <ReconciliationNotice
              reconciliation={model.reconciliation}
              currency={receiptForExport.currency}
              onApplyFix={(fix) => patchReceipt(receiptForExport.id, fix)}
            />
          </div>
        )}

      {/* On a phone the total leads and the actions follow the cards. From lg the total and the
          actions share a band above the content. By person in a large group adds an index of the
          cards beside them; otherwise the content takes the full width. */}
      <div className="grid grid-cols-1 gap-4 md:gap-6 lg:grid-cols-12 lg:gap-x-8">
        <div className="lg:col-span-8">
          <GrandTotalCard
            payNowStatus={model.payNowStatus}
            totalLabel={summaryBreakdown.totalLabel}
            grandTotal={view.total.split.totals.totalCents}
            displayCurrency={view.total.currency}
            currentReceipt={receiptForExport}
            people={people}
            showsPersonCards={!isOverview}
            onRenameReceipt={renameReceipt}
          />
        </div>

        <div className="order-last flex flex-col gap-3 lg:order-none lg:col-span-4 lg:self-center">
          <ExportActions
            exportState={exportState}
            text={text}
            nativeShareSupported={nativeShareSupported}
            onShare={share}
            onPreview={preview}
          />
          {onResetSplit && <ResetSplitAction onConfirm={onResetSplit} className="self-center" />}
        </div>

        <div className={cn('min-w-0', showTotalsList ? 'lg:col-span-8' : 'lg:col-span-12')}>
          <div
            data-testid="summary-controls"
            className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2 empty:hidden"
          >
            {!isOverview && <SummaryDetailToggle detail={detail} onDetailChange={setDetail} />}
            {showCurrencyControls && (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2 sm:ml-auto">
                <CurrencyToggle
                  showBaseCurrency={showBaseCurrency}
                  onToggle={setShowBaseCurrency}
                  activeTab={activeTab}
                  currentCurrency={nativeCurrency}
                />
                {!receiptForExport && !showBaseCurrency && view.total.currency === BASE_CURRENCY ? (
                  <MixedCurrencyNote currencies={view.billedCurrencies} />
                ) : receiptForExport && view.total.rate ? (
                  <p className="text-xs text-on-surface-variant">
                    1 {BASE_CURRENCY} = {formatExchangeRate(1 / view.total.rate)} {nativeCurrency}
                    {receiptForExport.exchangeRateOverride ? ' (custom rate)' : ''}
                  </p>
                ) : null}
              </div>
            )}
          </div>

          {isOverview ? (
            <div key={`overview-${activeTab}`} className="motion-safe:animate-fade-in">
              <OverviewTable overview={summaryOverview} />
            </div>
          ) : (
            <div
              key={`by-person-${activeTab}`}
              ref={sheetRef}
              className={cn(
                'grid grid-cols-1 gap-x-4 gap-y-7 pb-2 md:grid-cols-2',
                !isArriving && 'motion-safe:animate-fade-in',
                showTotalsList ? detail === 'totals' && 'xl:grid-cols-3' : 'lg:grid-cols-3',
              )}
            >
              {summaryBreakdown.personBreakdowns.map((breakdown) => (
                <PersonBreakdownAnchor key={breakdown.person.id} personId={breakdown.person.id}>
                  <PersonBreakdownCard breakdown={breakdown} />
                </PersonBreakdownAnchor>
              ))}
            </div>
          )}
        </div>

        {showTotalsList && (
          <aside className="hidden lg:sticky lg:top-[calc(var(--app-bar-height)+1.5rem)] lg:col-span-4 lg:block lg:self-start">
            <PersonTotalsList breakdowns={summaryBreakdown.personBreakdowns} />
          </aside>
        )}
      </div>

      {actionSlot &&
        createPortal(
          <>
            <BottomNavStatus
              className="flex-1 pl-1 md:pl-3"
              label="Total"
              value={formatCurrencyFromCents(
                view.total.split.totals.totalCents,
                view.total.currency,
              )}
            />
            {primaryAction ?? <SaveImageButton exportState={exportState} onDownload={download} />}
          </>,
          actionSlot,
        )}
      {previewUrl && <ImagePreviewModal url={previewUrl} onClose={closePreview} />}
    </div>
  );
}
