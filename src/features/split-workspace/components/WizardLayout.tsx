import type { ReactNode } from 'react';
import { useShallow } from 'zustand/shallow';
import {
  selectActiveReceipt,
  useReceiptStore,
} from '@features/split-workspace/stores/receiptStore';
import { useSplits } from '@features/split-workspace/hooks/useSplits';
import type { Wizard } from '@features/split-workspace/hooks/useWizard';
import { useFlood } from '@features/split-workspace/hooks/useFlood';
import { useSlideDirection } from '@features/split-workspace/hooks/useSlideDirection';
import { useAllAssignedMoment } from '@features/split-workspace/hooks/useAllAssignedMoment';
import { countItems, countItemsLeft, shortName } from '@features/split-workspace/logic/claim';
import { resolveGround } from '@features/split-workspace/logic/ground';
import {
  computeReceiptTotals,
  resolveReconciliation,
} from '@features/split-workspace/logic/reconciliation';
import { totalBeforeTip } from '@features/split-workspace/logic/split/amounts';
import { TopAppBar } from '@features/split-workspace/components/TopAppBar';
import { BottomNav, BottomNavStatus } from '@features/split-workspace/components/BottomNav';
import { FloodLayer } from '@features/split-workspace/components/shared/FloodLayer';
import { SlideIn } from '@features/split-workspace/components/shared/SlideIn';
import { withScrollToTop } from '@features/split-workspace/components/shared/scrollToTop';
import { useTapOrigin } from '@features/split-workspace/components/shared/tapOrigin';
import { ClaimStatusReel } from '@features/split-workspace/components/ClaimStatusReel';
import { CountUpAmount } from '@features/split-workspace/components/shared/CountUpAmount';
import { SplitLeftoversDialog } from '@features/split-workspace/components/steps/AssignStep/SplitLeftoversDialog';
import { PersonAvatar } from '@shared/components/PersonAvatar';
import { useHoldAppUpdate } from '@shared/hooks/useHoldAppUpdate';
import { formatCurrencyFromCents } from '@shared/logic/core/money';
import type { CurrencyCode } from '@shared/constants';
import type { Person } from '@shared/types';
import type { AssignMode, WizardStep } from '@features/split-workspace/types';

interface WizardLayoutProps {
  wizard: Wizard;
  actions: ReactNode;
  /** The summary renders its primary action into this element of the bottom bar. */
  finalActionRef: (element: HTMLDivElement | null) => void;
  children: ReactNode;
  footer?: ReactNode;
}

export function WizardLayout({
  wizard,
  actions,
  finalActionRef,
  children,
  footer,
}: WizardLayoutProps) {
  useTapOrigin();
  const { people, receipts } = useReceiptStore(
    useShallow((state) => ({ people: state.people, receipts: state.receipts })),
  );
  const activeReceipt = useReceiptStore(selectActiveReceipt);
  const { totals } = useSplits();
  const { steps, activeStep, activePersonId, assignMode, leftoversToSplit } = wizard;
  // A photo lives only in memory, and taking one hides the page. The rest of the draft is stored.
  useHoldAppUpdate(activeStep === 'receipt' || receipts.some((receipt) => receipt.receiptFile));

  const activePersonIndex = people.findIndex((person) => person.id === activePersonId);
  const activePerson = activePersonIndex < 0 ? undefined : people[activePersonIndex];
  const stepDirection = useSlideDirection(steps.indexOf(activeStep));
  const flood = useFlood(resolveGround({ activeStep, assignMode, activePersonIndex }));

  return (
    <div
      className="isolate flex min-h-dvh flex-col overflow-x-clip bg-surface font-body text-on-surface"
      data-testid="workspace"
    >
      <FloodLayer flood={flood} className="fixed" />
      <TopAppBar
        background={<FloodLayer flood={flood} className="absolute" />}
        steps={steps}
        activeStep={activeStep}
        stepReachability={wizard.stepReachability}
        onStepSelect={withScrollToTop(wizard.handleStepSelect)}
        actions={actions}
      />

      <main className="mx-auto w-full max-w-7xl flex-grow px-6 pt-4 pb-6 md:px-8 md:pt-10 md:pb-10">
        <SlideIn key={activeStep} direction={stepDirection} data-testid="wizard-step-panel">
          {children}
        </SlideIn>
      </main>

      <BottomNav
        activeStep={activeStep}
        isFirstStep={wizard.isFirstStep}
        continueLabel={wizard.continueLabel}
        canContinue={wizard.canContinue}
        onBack={withScrollToTop(wizard.handleBack)}
        onNext={withScrollToTop(wizard.handleNext)}
        finalActionRef={finalActionRef}
        status={
          <WorkspaceNavStatus
            key={activeStep}
            itemCount={countItems(receipts)}
            leftCount={countItemsLeft(receipts, people)}
            activeStep={activeStep}
            assignMode={assignMode}
            activePerson={activePerson}
            activePersonName={activePerson ? shortName(activePerson, people) : ''}
            activePersonIndex={activePersonIndex}
            activePersonTotalCents={
              activePerson ? totals.split.byPerson[activePerson.id].totalCents : 0
            }
            totalsCurrency={totals.currency}
            receiptTotalCents={totalBeforeTip(computeReceiptTotals(activeReceipt, people))}
            mismatchCents={resolveReconciliation(activeReceipt, people).cents ?? 0}
            receiptCurrency={activeReceipt.currency}
            peopleCount={people.length}
          />
        }
      />

      {leftoversToSplit && (
        <SplitLeftoversDialog
          items={leftoversToSplit}
          peopleCount={people.length}
          onCancel={wizard.cancelSplitLeftovers}
          onConfirm={withScrollToTop(wizard.confirmSplitLeftovers)}
        />
      )}

      {footer}
    </div>
  );
}

interface WorkspaceNavStatusProps {
  itemCount: number;
  leftCount: number;
  activeStep: WizardStep;
  assignMode: AssignMode;
  activePerson: Person | undefined;
  activePersonName: string;
  activePersonIndex: number;
  activePersonTotalCents: number;
  totalsCurrency: CurrencyCode;
  receiptTotalCents: number;
  /** How far the open receipt is from its printed total, either way. */
  mismatchCents: number;
  receiptCurrency: CurrencyCode;
  peopleCount: number;
}

function WorkspaceNavStatus({
  itemCount,
  leftCount,
  activeStep,
  assignMode,
  activePerson,
  activePersonName,
  activePersonIndex,
  activePersonTotalCents,
  totalsCurrency,
  receiptTotalCents,
  mismatchCents,
  receiptCurrency,
  peopleCount,
}: WorkspaceNavStatusProps) {
  const justFinished = useAllAssignedMoment(leftCount);
  if (activeStep === 'items' && assignMode === 'item') {
    return (
      <ClaimStatusReel
        label="Assigned"
        value={`${itemCount - leftCount} of ${itemCount}`}
        complete={justFinished}
      />
    );
  }

  if (activeStep === 'items' && activePerson) {
    return (
      <ClaimStatusReel
        leading={
          <PersonAvatar
            name={activePerson.name}
            colorIndex={activePersonIndex}
            className="h-4 w-4 text-[10px]"
          />
        }
        label={`${activePersonName} owes`}
        value={
          <CountUpAmount
            key={activePerson.id}
            cents={activePersonTotalCents}
            currency={totalsCurrency}
            // Room for a rupiah amount beside the button on a 320px phone.
            className="max-[399px]:text-base max-[359px]:text-sm"
          />
        }
        complete={justFinished}
      />
    );
  }

  if (activeStep === 'receipt' && receiptTotalCents > 0 && mismatchCents !== 0) {
    return (
      <BottomNavStatus
        label="Mismatch"
        value={
          <span className="text-error-container">
            {formatCurrencyFromCents(Math.abs(mismatchCents), receiptCurrency)}
          </span>
        }
      />
    );
  }

  if (activeStep === 'receipt' && receiptTotalCents > 0) {
    return (
      <BottomNavStatus
        label="Receipt total"
        value={formatCurrencyFromCents(receiptTotalCents, receiptCurrency)}
      />
    );
  }

  if (activeStep === 'receipt') {
    return <p className="truncate text-sm text-white/60">Add an item first</p>;
  }

  if (activeStep === 'people') {
    if (peopleCount === 0) {
      return <p className="truncate text-sm text-white/60">Add someone first</p>;
    }
    return (
      <BottomNavStatus
        label="Splitting between"
        value={peopleCount === 1 ? '1 person' : `${peopleCount} people`}
      />
    );
  }

  return null;
}
