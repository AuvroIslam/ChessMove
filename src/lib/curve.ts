// How hard the n-th item of a run or a ranked match is (0-based), on the rating scale of the bank.
// The first WARMUP items are very easy and rise gently; after that the difficulty climbs slowly.
// Keep in step with server/arena/banks.ts (curveTarget), which uses the same numbers for matches.
export const WARMUP = 12;
const WARMUP_STEP = 25;
const STEP = 15;

/** Target rating for item `i`, starting from the easiest rating in the bank (`min`). */
export function curveTarget(min: number, i: number): number {
  if (i < WARMUP) return min + i * WARMUP_STEP;
  return min + (WARMUP - 1) * WARMUP_STEP + (i - WARMUP + 1) * STEP;
}
