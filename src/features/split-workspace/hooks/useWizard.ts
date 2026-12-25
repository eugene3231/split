import { useEffect, useState } from 'react';
import { useShallow } from 'zustand/shallow';
import {
  selectActiveReceipt,
  useReceiptStore,
  useWorkspaceStoreApi,
} from '@features/split-workspace/stores/receiptStore';
import { useGeminiStore } from '@features/split-workspace/stores/geminiStore';
import type { EditableItem, Person, Receipt } from '@shared/types';
import {
  WIZARD_STEPS,
  type AssignMode,
  type SessionDraft,
  type WizardStep,
} from '@features/split-workspace/types';
import { loadWizardState, saveWizardState } from '@features/split-workspace/logic/persistence';
import { resolveWizardStep } from '@features/split-workspace/logic/wizardState';
import { getContinueLabel } from '@features/split-workspace/logic/wizardSteps';
import { isStepValid } from '@features/split-workspace/logic/wizardValidation';
import {
  resolveActivePersonId,
  listItemsLeft,
  resolveClaimContinue,
  resolvePreviousPersonId,
} from '@features/split-workspace/logic/claim';
import { useScanStore } from '@features/receipt-scanner/stores/scanStore';
import { splitUnassignedItemsEqually } from '@features/split-workspace/logic/assignmentInteraction';

export function useWizard(
  items: EditableItem[],
  people: Person[],
  receipts: Receipt[],
  /** The steps this wizard walks, in order; a step left out is never shown. */
  steps: readonly WizardStep[] = WIZARD_STEPS,
) {
  const setShowApiKeyModal = useGeminiStore((state) => state.setShowApiKeyModal);
  const addReceipt = useReceiptStore((state) => state.addReceipt);
  const resetSplit = useReceiptStore((state) => state.resetSplit);
  const loadWorkspace = useReceiptStore((state) => state.loadWorkspace);
  const updateItems = useReceiptStore((state) => state.updateItems);

  const { wizardKey } = useWorkspaceStoreApi();
  const [initialWizardState] = useState(() => loadWizardState(wizardKey));
  const [activeStepState, setActiveStep] = useState<WizardStep>(
    initialWizardState?.step ?? steps[0],
  );
  const [activePersonIdState, setActivePersonId] = useState(
    initialWizardState?.activePersonId ?? '',
  );
  const [assignMode, setAssignMode] = useState<AssignMode>(
    initialWizardState?.assignMode ?? 'person',
  );
  const [confirmingLeftovers, setConfirmingLeftovers] = useState(false);

  const allReceiptItems = receipts.flatMap((receipt) => receipt.items);
  const allItemsAssigned = isStepValid('items', { items: allReceiptItems, people });

  const resolvedStep = resolveWizardStep(activeStepState, items, allReceiptItems, people);
  const activeStep = steps.includes(resolvedStep) ? resolvedStep : steps[0];
  const activePersonId = resolveActivePersonId(activePersonIdState, people);
  const claimContinue = resolveClaimContinue(assignMode, receipts, people, activePersonId);

  useEffect(() => {
    saveWizardState(wizardKey, { step: activeStep, activePersonId, assignMode });
  }, [wizardKey, activeStep, activePersonId, assignMode]);

  const canContinue = activeStep === 'items' || isStepValid(activeStep, { items, people });
  const continueLabel = getContinueLabel(activeStep, {
    hasPeople: people.length > 0,
    claimLabel: claimContinue.label,
  });

  const canReachPeople = isStepValid('receipt', { items, people });
  const canReachItems = canReachPeople && isStepValid('people', { items, people });
  const canReachFinal = canReachItems && allItemsAssigned;

  const stepReachability: Record<WizardStep, boolean> = {
    receipt: true,
    people: canReachPeople,
    items: canReachItems,
    final: canReachFinal,
  };

  const startClaiming = () => {
    setActivePersonId(people[0]?.id ?? '');
    setActiveStep('items');
  };

  const handleStepSelect = (targetStep: WizardStep) => {
    if (!stepReachability[targetStep]) return;

    if (targetStep === 'items') startClaiming();
    else setActiveStep(targetStep);
  };

  const handleNext = () => {
    if (!canContinue || activeStep === 'final') return;

    // Someone adding another receipt has listed everyone already.
    if (activeStep === 'receipt' && people.length === 0) {
      setActiveStep('people');
      return;
    }

    if (activeStep !== 'items') {
      startClaiming();
      return;
    }

    if (claimContinue.kind === 'next-person') {
      setActivePersonId(claimContinue.personId);
      return;
    }
    if (claimContinue.kind === 'split-leftovers') {
      setConfirmingLeftovers(true);
      return;
    }
    setActiveStep('final');
  };

  const confirmSplitLeftovers = () => {
    for (const receipt of receipts) updateItems(receipt.id, splitUnassignedItemsEqually);
    setConfirmingLeftovers(false);
    setActiveStep('final');
  };

  const cancelSplitLeftovers = () => setConfirmingLeftovers(false);

  const handleBack = () => {
    if (activeStep === 'items' && assignMode === 'person') {
      const previousPersonId = resolvePreviousPersonId(people, activePersonId);
      if (previousPersonId) {
        setActivePersonId(previousPersonId);
        return;
      }
    }
    setActiveStep(steps[Math.max(0, steps.indexOf(activeStep) - 1)]);
  };

  const handleAddReceipt = () => {
    addReceipt();
    setActiveStep('receipt');
  };

  const selectPerson = (personId: string) => {
    setActivePersonId(personId);
    setAssignMode('person');
  };

  const restartWizard = (step: WizardStep) => {
    useScanStore.getState().resetScanStates();
    setShowApiKeyModal(false);
    setActivePersonId('');
    setActiveStep(step);
  };

  const handleResetSplit = () => {
    resetSplit();
    restartWizard('receipt');
  };

  // Lands on Items so the loaded splits are visible; resolveWizardStep falls back
  // to an earlier step when the workspace has no people or items yet.
  const handleLoadWorkspace = (draft: SessionDraft) => {
    loadWorkspace(draft);
    restartWizard('items');
  };

  return {
    steps,
    isFirstStep: activeStep === steps[0],
    activeStep,
    activePersonId,
    selectPerson,
    assignMode,
    setAssignMode,
    canContinue,
    continueLabel,
    stepReachability,
    handleNext,
    handleBack,
    handleStepSelect,
    handleAddReceipt,
    handleResetSplit,
    handleLoadWorkspace,
    leftoversToSplit: confirmingLeftovers ? listItemsLeft(receipts, people) : null,
    confirmSplitLeftovers,
    cancelSplitLeftovers,
  };
}

export type Wizard = ReturnType<typeof useWizard>;

export function useWorkspaceWizard(steps?: readonly WizardStep[]): Wizard {
  const { people, receipts } = useReceiptStore(
    useShallow((state) => ({ people: state.people, receipts: state.receipts })),
  );
  const activeReceipt = useReceiptStore(selectActiveReceipt);
  return useWizard(activeReceipt.items, people, receipts, steps);
}
