/**
 * Baseline facts on Profile, in words rather than stat tiles: Profile holds
 * settings and baseline information, not a scoreboard.
 */

/**
 * Years of training, in the same buckets the First Run asks for. Zero is
 * "New to training", not a "0" on a tile.
 */
export function experienceLabel(years: number): string {
  if (years <= 0) return 'New to training'
  // Older intakes stored exact answers, such as 0.5
  if (years < 1) return 'Under a year'
  if (years < 3) return '1–2 years'
  return '3+ years'
}
