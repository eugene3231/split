const STEPS_MS = [1_000, 2_000, 5_000];
const LAST_STEP_MS = 10_000;

/**
 * How long the realtime socket waits before try number `tries`: Supabase's own steps, each moved by
 * up to a quarter at random. Phones that lose the server together would otherwise all come back in
 * the same second, and each then reads every group it holds.
 */
export function reconnectAfterMs(tries: number): number {
  const step = STEPS_MS[tries - 1] ?? LAST_STEP_MS;
  return step * (0.75 + Math.random() / 2);
}
