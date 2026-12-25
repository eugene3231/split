import type { EditableItem, Person } from '@shared/types';
import type { WizardStep } from '@features/split-workspace/types';
import { isStepValid } from './wizardValidation';

export function resolveWizardStep(
  activeStep: WizardStep,
  items: EditableItem[],
  allItems: EditableItem[],
  people: Person[],
): WizardStep {
  if (activeStep === 'receipt') return 'receipt';
  if (activeStep === 'final' && isStepValid('items', { items: allItems, people })) return 'final';
  if (!isStepValid('receipt', { items, people })) return 'receipt';
  if (!isStepValid('people', { items, people })) return 'people';
  return activeStep === 'people' ? 'people' : 'items';
}
