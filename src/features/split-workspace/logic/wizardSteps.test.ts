import { describe, expect, it } from 'vitest';
import { getContinueLabel } from './wizardSteps';

describe('getContinueLabel', () => {
  it('asks for people after the receipt, and skips them once someone is listed', () => {
    expect(getContinueLabel('receipt', { hasPeople: false, claimLabel: '' })).toBe('Add people');
    expect(getContinueLabel('receipt', { hasPeople: true, claimLabel: '' })).toBe('Who had what');
    expect(getContinueLabel('people', { hasPeople: true, claimLabel: '' })).toBe('Who had what');
  });

  it('uses the claim label on the items step', () => {
    expect(getContinueLabel('items', { hasPeople: true, claimLabel: 'Next: Mei' })).toBe(
      'Next: Mei',
    );
  });

  it('falls back to Summary for the final step', () => {
    expect(getContinueLabel('final', { hasPeople: true, claimLabel: '' })).toBe('Summary');
  });
});
