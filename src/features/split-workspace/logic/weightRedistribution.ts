import { allocateCents } from '@features/split-workspace/logic/split/allocation';

/**
 * Sets one person's value and takes the difference from everyone else in proportion to what
 * they have. The values always add up to `total`, so nobody has to settle a remainder by hand.
 */
export function redistributeOnChange(
  prev: Record<string, number>,
  personId: string,
  rawNewValue: number,
  total: number,
): Record<string, number> {
  const others = Object.keys(prev).filter((id) => id !== personId);
  const newSelf = Math.max(0, Math.min(total, rawNewValue));

  return { ...prev, [personId]: newSelf, ...allocateCents(total - newSelf, others, prev) };
}
