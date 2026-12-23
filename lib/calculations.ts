import type { SkillLevel } from '../types'

/**
 * Skill level from years of sport-specific experience: Novice under 1 year,
 * Moderate from 1, Advanced from 3. A negative number counts as 0.
 */
export function getSkillLevel(yearsOfExperience: number): SkillLevel {
  const normalizedYears = Math.max(0, yearsOfExperience)
  if (normalizedYears < 1) return 'Novice'
  if (normalizedYears < 3) return 'Moderate'
  return 'Advanced'
}

export type TrainingPhase = 'In-Season Prep' | 'Pre-Season' | 'Off-Season'

/**
 * Training phase from the weeks until the season: In-Season Prep up to 4 (a
 * season already under way included), Pre-Season up to 8, then Off-Season.
 */
export function getTrainingPhase(weeksUntilSeason: number): TrainingPhase {
  const normalizedWeeks = Math.max(0, weeksUntilSeason)
  if (normalizedWeeks <= 4) return 'In-Season Prep'
  if (normalizedWeeks <= 8) return 'Pre-Season'
  return 'Off-Season'
}
