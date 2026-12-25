import { personColor } from '@shared/utils/personColors';
import type { AssignMode, WizardStep } from '@features/split-workspace/types';

interface GroundArgs {
  activeStep: WizardStep;
  assignMode: AssignMode;
  /** -1 when no person is active. */
  activePersonIndex: number;
}

/** The colour behind the page: a breath of the active person's while their items are ticked. */
export function resolveGround({ activeStep, assignMode, activePersonIndex }: GroundArgs): string {
  if (activeStep !== 'items') return 'var(--color-surface)';
  if (assignMode === 'item' || activePersonIndex < 0) return 'var(--color-surface-container)';
  return `color-mix(in oklab, ${personColor(activePersonIndex)} 7%, var(--color-surface))`;
}
