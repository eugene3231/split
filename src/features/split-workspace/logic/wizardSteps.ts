import type { WizardStep } from '@features/split-workspace/types';

interface ContinueLabelContext {
  hasPeople: boolean;
  /** The items step's label depends on whose turn it is. */
  claimLabel: string;
}

export function getContinueLabel(
  activeStep: WizardStep,
  { hasPeople, claimLabel }: ContinueLabelContext,
): string {
  if (activeStep === 'receipt' && !hasPeople) return 'Add people';
  if (activeStep === 'receipt' || activeStep === 'people') return 'Who had what';
  if (activeStep === 'items') return claimLabel;
  return 'Summary';
}

export const STEP_LABELS: Record<WizardStep, string> = {
  receipt: 'Receipt',
  people: 'People',
  items: 'Items',
  final: 'Summary',
};
