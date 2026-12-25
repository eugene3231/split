import type { CSSProperties } from 'react';

// Muted hues of about one lightness, so no person shouts over another. White reads on each at 5:1.
const PERSON_COLORS = [
  '#3a775e',
  '#a55a40',
  '#426da5',
  '#a1516c',
  '#5e713c',
  '#715ea2',
  '#8d662c',
  '#237486',
  '#9a4447',
  '#4b5592',
] as const;

/** Avatar fill for the person at `index`; initials on it are always white. */
export function personColor(index: number): string {
  return PERSON_COLORS[index % PERSON_COLORS.length];
}

/** A chip picked for someone: a faint tint and an outline in their colour, which Tailwind can't build from a runtime hex. */
export function selectedPersonStyle(index: number): CSSProperties {
  const color = personColor(index);
  return {
    backgroundColor: `color-mix(in oklab, ${color} 8%, var(--color-surface-container-lowest))`,
    borderColor: `color-mix(in oklab, ${color} 55%, transparent)`,
  };
}
