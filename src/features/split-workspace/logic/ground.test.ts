import { describe, expect, it } from 'vitest';
import { resolveGround } from './ground';

const NOBODY = 'var(--color-surface-container)';

describe('resolveGround', () => {
  it('takes a tint of the active person’s colour while their items are being ticked', () => {
    expect(resolveGround({ activeStep: 'items', assignMode: 'person', activePersonIndex: 1 })).toBe(
      'color-mix(in oklab, #a55a40 7%, var(--color-surface))',
    );
  });

  it('belongs to nobody in By item, even with a person still remembered', () => {
    expect(resolveGround({ activeStep: 'items', assignMode: 'item', activePersonIndex: 1 })).toBe(
      NOBODY,
    );
  });

  it('belongs to nobody when the active person is gone', () => {
    expect(
      resolveGround({ activeStep: 'items', assignMode: 'person', activePersonIndex: -1 }),
    ).toBe(NOBODY);
  });

  it.each(['people', 'receipt', 'final'] as const)('is plain on the %s step', (activeStep) => {
    expect(resolveGround({ activeStep, assignMode: 'person', activePersonIndex: 0 })).toBe(
      'var(--color-surface)',
    );
  });
});
