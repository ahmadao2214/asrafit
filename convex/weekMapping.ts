/**
 * Week Mapping Utilities
 *
 * Maps user's actual program week to template week (1-4) to preserve
 * periodization regardless of phase length.
 *
 * Template weeks have specific training focuses:
 * - Week 1: Introduction (70% volume)
 * - Week 2: Build (85% volume)
 * - Week 3: Peak (100% volume)
 * - Week 4: Deload (60% volume)
 */

/** Default weeks per phase if not specified */
export const DEFAULT_WEEKS_PER_PHASE = 4

/** Minimum weeks per phase to maintain periodization */
export const MIN_WEEKS_PER_PHASE = 2

/** Maximum weeks per phase */
export const MAX_WEEKS_PER_PHASE = 8

/** Number of phases in a program */
export const NUMBER_OF_PHASES = 3

/**
 * Calculate weeks per phase from total program weeks
 *
 * @param totalWeeks - Total program weeks (from weeksUntilSeason)
 * @param numberOfPhases - Number of phases (default 3: GPP, SPP, SSP)
 * @returns Weeks per phase (minimum 2)
 *
 * @example
 * calculateWeeksPerPhase(12) // 4
 * calculateWeeksPerPhase(9)  // 3
 * calculateWeeksPerPhase(6)  // 2
 * calculateWeeksPerPhase(5)  // 2 (minimum enforced)
 */
export function calculateWeeksPerPhase(
  totalWeeks: number,
  numberOfPhases: number = NUMBER_OF_PHASES
): number {
  const calculated = Math.floor(totalWeeks / numberOfPhases)
  return Math.max(MIN_WEEKS_PER_PHASE, Math.min(MAX_WEEKS_PER_PHASE, calculated))
}

/**
 * Calculate weeks for each phase, distributing remainder weeks evenly.
 * Later phases (SPP, SSP) get extra weeks before earlier phases.
 *
 * @param totalWeeks - Total program weeks (from weeksUntilSeason)
 * @returns Array of weeks per phase [GPP, SPP, SSP]
 *
 * @example
 * calculateWeeksPerPhaseArray(12) // [4, 4, 4] - divides evenly
 * calculateWeeksPerPhaseArray(16) // [5, 5, 6] - SSP gets extra week
 * calculateWeeksPerPhaseArray(14) // [4, 5, 5] - SPP and SSP get extra
 * calculateWeeksPerPhaseArray(15) // [5, 5, 5] - divides evenly
 */
export function calculateWeeksPerPhaseArray(totalWeeks: number): [number, number, number] {
  const baseWeeks = Math.floor(totalWeeks / NUMBER_OF_PHASES)
  const remainder = totalWeeks % NUMBER_OF_PHASES

  // Clamp base weeks to valid range
  const clampedBase = Math.max(MIN_WEEKS_PER_PHASE, Math.min(MAX_WEEKS_PER_PHASE, baseWeeks))

  // Distribute remainder to later phases first (SSP, then SPP)
  // This gives athletes more time to peak before their season
  const sspWeeks = clampedBase + (remainder >= 1 ? 1 : 0)
  const sppWeeks = clampedBase + (remainder >= 2 ? 1 : 0)
  const gppWeeks = clampedBase

  // Ensure all phases are within valid range
  return [
    Math.min(MAX_WEEKS_PER_PHASE, gppWeeks),
    Math.min(MAX_WEEKS_PER_PHASE, sppWeeks),
    Math.min(MAX_WEEKS_PER_PHASE, sspWeeks),
  ]
}

/**
 * Get total program weeks from per-phase weeks array
 * @param weeksPerPhaseArray - Array of weeks per phase [GPP, SPP, SSP]
 * @returns Total weeks in the program
 */
export function getTotalProgramWeeks(weeksPerPhaseArray: [number, number, number]): number {
  return weeksPerPhaseArray[0] + weeksPerPhaseArray[1] + weeksPerPhaseArray[2]
}

/**
 * Get weeks for a specific phase from the per-phase array
 * @param weeksPerPhaseArray - Array of weeks per phase [GPP, SPP, SSP]
 * @param phase - The phase to get weeks for
 * @returns Number of weeks in that phase
 */
export function getWeeksForPhase(
  weeksPerPhaseArray: [number, number, number],
  phase: 'GPP' | 'SPP' | 'SSP'
): number {
  switch (phase) {
    case 'GPP':
      return weeksPerPhaseArray[0]
    case 'SPP':
      return weeksPerPhaseArray[1]
    case 'SSP':
      return weeksPerPhaseArray[2]
  }
}

/**
 * Maps user's actual week (1 to N) to template week (1-4)
 *
 * Preserves periodization curve:
 * - First week always maps to template week 1 (intro)
 * - Last week always maps to template week 4 (deload)
 * - Middle weeks distribute across template weeks 2-3
 *
 * @param userWeek - The user's current week in the phase (1 to weeksPerPhase)
 * @param weeksPerPhase - Total weeks in the phase
 * @returns Template week (1-4) for database lookup
 *
 * @example
 * // 2 weeks per phase
 * mapUserWeekToTemplateWeek(1, 2) // 1 (intro)
 * mapUserWeekToTemplateWeek(2, 2) // 4 (deload)
 *
 * // 3 weeks per phase
 * mapUserWeekToTemplateWeek(1, 3) // 1 (intro)
 * mapUserWeekToTemplateWeek(2, 3) // 2 (build)
 * mapUserWeekToTemplateWeek(3, 3) // 4 (deload)
 *
 * // 4 weeks per phase (standard)
 * mapUserWeekToTemplateWeek(1, 4) // 1
 * mapUserWeekToTemplateWeek(2, 4) // 2
 * mapUserWeekToTemplateWeek(3, 4) // 3
 * mapUserWeekToTemplateWeek(4, 4) // 4
 *
 * // 5 weeks per phase
 * mapUserWeekToTemplateWeek(1, 5) // 1 (intro)
 * mapUserWeekToTemplateWeek(2, 5) // 2 (build)
 * mapUserWeekToTemplateWeek(3, 5) // 2 (extended build)
 * mapUserWeekToTemplateWeek(4, 5) // 3 (peak)
 * mapUserWeekToTemplateWeek(5, 5) // 4 (deload)
 *
 * // 6 weeks per phase
 * mapUserWeekToTemplateWeek(1, 6) // 1 (intro)
 * mapUserWeekToTemplateWeek(2, 6) // 2 (build)
 * mapUserWeekToTemplateWeek(3, 6) // 2 (extended build)
 * mapUserWeekToTemplateWeek(4, 6) // 3 (peak)
 * mapUserWeekToTemplateWeek(5, 6) // 3 (extended peak)
 * mapUserWeekToTemplateWeek(6, 6) // 4 (deload)
 */
export function mapUserWeekToTemplateWeek(
  userWeek: number,
  weeksPerPhase: number = DEFAULT_WEEKS_PER_PHASE
): number {
  // Clamp weeksPerPhase to valid range
  const clampedWeeksPerPhase = Math.max(
    MIN_WEEKS_PER_PHASE,
    Math.min(MAX_WEEKS_PER_PHASE, weeksPerPhase)
  )

  // Clamp userWeek to valid range
  const clampedUserWeek = Math.max(1, Math.min(clampedWeeksPerPhase, userWeek))

  // Special case: exactly 4 weeks (standard) - direct mapping
  if (clampedWeeksPerPhase === 4) {
    return clampedUserWeek
  }

  // Special case: 2 weeks - intro and deload only
  if (clampedWeeksPerPhase === 2) {
    return clampedUserWeek === 1 ? 1 : 4
  }

  // Special case: 3 weeks - intro, build, deload
  if (clampedWeeksPerPhase === 3) {
    if (clampedUserWeek === 1) return 1
    if (clampedUserWeek === 2) return 2
    return 4
  }

  // For phases longer than 4 weeks, distribute middle weeks
  // First week = intro (1), last week = deload (4)
  // Middle weeks distribute across build (2) and peak (3)

  if (clampedUserWeek === 1) {
    return 1 // Always intro
  }

  if (clampedUserWeek === clampedWeeksPerPhase) {
    return 4 // Always deload
  }

  // Middle weeks (2 to weeksPerPhase-1) map to template weeks 2-3
  const middleWeeks = clampedWeeksPerPhase - 2 // Number of middle weeks
  const middlePosition = clampedUserWeek - 1 // Position within middle weeks (1-indexed)

  // Split middle weeks between build (2) and peak (3)
  // First half goes to build, second half to peak
  const halfPoint = Math.ceil(middleWeeks / 2)

  if (middlePosition <= halfPoint) {
    return 2 // Build phase
  } else {
    return 3 // Peak phase
  }
}

/**
 * Get the display label for a week based on template mapping
 *
 * @param templateWeek - The template week (1-4)
 * @returns Human-readable label for the week focus
 */
export function getWeekFocusLabel(templateWeek: number): string {
  switch (templateWeek) {
    case 1:
      return 'Introduction'
    case 2:
      return 'Build'
    case 3:
      return 'Peak'
    case 4:
      return 'Deload'
    default:
      return 'Training'
  }
}

/**
 * Sets each template week gets, as a share of the peak week (week 3). The
 * template generator and the runtime dose (`weekSets`) both read this, so the
 * plan's week names and the sets the athlete sees follow one table. Only sets
 * change by week: load, reps, effort, tempo and rest stay the same.
 */
export const WEEK_VOLUME_MULTIPLIERS: Readonly<Record<number, number>> = {
  1: 0.7, // Introduction
  2: 0.85, // Build
  3: 1.0, // Peak
  4: 0.6, // Deload
}

/**
 * Get volume multiplier for a template week
 *
 * @param templateWeek - The template week (1-4)
 * @returns Volume multiplier (0.6 - 1.0)
 */
export function getWeekVolumeMultiplier(templateWeek: number): number {
  return WEEK_VOLUME_MULTIPLIERS[templateWeek] ?? 1.0
}

/**
 * The sets for one template week, from the peak-week sets (week 3).
 *
 * Rounds to the nearest set, never below 1 and never above the peak. The
 * deload (week 4) always drops at least one set when the peak has two or
 * more. With no week (sessions saved before the week was recorded) the peak
 * sets stand, so a started session keeps the dose it began with.
 *
 *   peak  intro  build  peak  deload
 *     1     1      1      1      1
 *     2     1      2      2      1
 *     3     2      3      3      2
 *     4     3      3      4      2
 *     5     4      4      5      3
 *     6     4      5      6      4
 */
export function weekSets(peakSets: number, templateWeek?: number): number {
  if (peakSets < 1 || templateWeek === undefined || !(templateWeek in WEEK_VOLUME_MULTIPLIERS))
    return peakSets
  const sets = Math.round(peakSets * WEEK_VOLUME_MULTIPLIERS[templateWeek])
  const ceiling = templateWeek === 4 && peakSets >= 2 ? peakSets - 1 : peakSets
  return Math.max(1, Math.min(ceiling, sets))
}

/**
 * Generate a complete week mapping for a phase
 * Useful for displaying the full phase schedule
 *
 * @param weeksPerPhase - Total weeks in the phase
 * @returns Array of template weeks for each user week
 *
 * @example
 * generateWeekMapping(4) // [1, 2, 3, 4]
 * generateWeekMapping(6) // [1, 2, 2, 3, 3, 4]
 */
export function generateWeekMapping(weeksPerPhase: number): number[] {
  const mapping: number[] = []
  for (let week = 1; week <= weeksPerPhase; week++) {
    mapping.push(mapUserWeekToTemplateWeek(week, weeksPerPhase))
  }
  return mapping
}
