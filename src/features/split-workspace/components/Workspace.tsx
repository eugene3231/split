import { useState } from 'react';
import { useWorkspaceWizard } from '@features/split-workspace/hooks/useWizard';
import { useReceiptSplitterController } from '@features/split-workspace/hooks/useReceiptSplitterController';
import { WizardLayout } from '@features/split-workspace/components/WizardLayout';
import { WorkspaceMenu } from '@features/split-workspace/components/WorkspaceMenu';
import { AppFooter } from '@features/split-workspace/components/AppFooter';
import { withScrollToTop } from '@features/split-workspace/components/shared/scrollToTop';
import { PeopleStep } from '@features/split-workspace/components/steps/PeopleStep/PeopleStep';
import { ReceiptStep } from '@features/split-workspace/components/steps/ReceiptStep/ReceiptStep';
import { AssignStep } from '@features/split-workspace/components/steps/AssignStep/AssignStep';
import { PayerSelect } from '@features/split-workspace/summary/PayerSelect';
import { SummaryStep } from '@features/split-workspace/summary/SummaryStep';

export function Workspace() {
  useReceiptSplitterController();
  const [finalActionSlot, setFinalActionSlot] = useState<HTMLDivElement | null>(null);
  const wizard = useWorkspaceWizard();
  const { activeStep } = wizard;
  const loadWorkspace = withScrollToTop(wizard.handleLoadWorkspace);
  const resetSplit = withScrollToTop(wizard.handleResetSplit);

  return (
    <WizardLayout
      wizard={wizard}
      actions={<WorkspaceMenu onLoadWorkspace={loadWorkspace} onResetSplit={resetSplit} />}
      finalActionRef={setFinalActionSlot}
      footer={<AppFooter />}
    >
      {activeStep === 'receipt' && (
        <ReceiptStep onAddReceipt={wizard.handleAddReceipt} onLoadWorkspace={loadWorkspace} />
      )}

      {activeStep === 'people' && <PeopleStep />}

      {activeStep === 'items' && (
        <AssignStep
          mode={wizard.assignMode}
          onModeChange={wizard.setAssignMode}
          activePersonId={wizard.activePersonId}
          onSelectPerson={wizard.selectPerson}
        />
      )}

      {activeStep === 'final' && (
        <SummaryStep
          actionSlot={finalActionSlot}
          onAddReceipt={wizard.handleAddReceipt}
          payerSelect={<PayerSelect />}
        />
      )}
    </WizardLayout>
  );
}
