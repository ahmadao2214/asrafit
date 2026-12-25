/**
 * The shape of a new program, worked out from intake answers.
 *
 * `completeIntake` stores this, and the First Run reveal shows it before the
 * athlete has an account. Both call this one function so the reveal can't
 * promise a different program than the one that gets saved.
 */
import { calculateWeeksPerPhase, NUMBER_OF_PHASES } from './weekMapping'

export type SkillLevel = 'Novice' | 'Moderate' | 'Advanced'

const LEVEL_ORDER: readonly string[] = ['Novice', 'Moderate', 'Advanced']

/**
 * What startSession and setTodayFocus say for a workout from a harder plan.
 * Sent as ConvexError data: production hides the text of an ordinary Error.
 */
export const ABOVE_LEVEL_MESSAGE = 'This workout is above your current level.'

export const NO_STARTING_WORKOUT_MESSAGE =
  "Your first workout isn't available yet. Your answers are saved on this device. Please try again later."

export const LEVEL_UNAVAILABLE_MESSAGE =
  "That level's workouts aren't available yet. Nothing changed. Please try again later."

export const CATEGORY_UNAVAILABLE_MESSAGE =
  "Those workouts aren't available yet. Nothing changed. Please try again later."

/** Whether a workout comes from a harder plan than the athlete is on. */
export function isAboveLevel(
  program: { skillLevel: string },
  template: { skillLevel: string }
): boolean {
  return LEVEL_ORDER.indexOf(template.skillLevel) > LEVEL_ORDER.indexOf(program.skillLevel)
}

/** Program length when the athlete has no set season. */
export const NO_SEASON_PROGRAM_WEEKS = 12

export interface ProgramShape {
  skillLevel: SkillLevel
  /** Stored as `totalProgramWeeks`: the weeks until season, or the default. */
  totalProgramWeeks: number
  /** Weeks in each of GPP, SPP and SSP. Every phase has the same length. */
  weeksPerPhase: number
  /** Weeks the program actually runs: `weeksPerPhase` times three. */
  programWeeks: number
  /** Workouts across all three phases. */
  sessionCount: number
}

/** Under 1 year Novice, under 3 Moderate, otherwise Advanced. */
export function skillLevelFromYears(yearsOfExperience: number): SkillLevel {
  if (yearsOfExperience < 1) return 'Novice'
  if (yearsOfExperience < 3) return 'Moderate'
  return 'Advanced'
}

export function programShape(input: {
  yearsOfExperience: number
  /** Undefined means no set season. */
  weeksUntilSeason?: number
  trainingDaysPerWeek: number
}): ProgramShape {
  const totalProgramWeeks = input.weeksUntilSeason ?? NO_SEASON_PROGRAM_WEEKS
  const weeksPerPhase = calculateWeeksPerPhase(totalProgramWeeks)
  const programWeeks = weeksPerPhase * NUMBER_OF_PHASES
  return {
    skillLevel: skillLevelFromYears(input.yearsOfExperience),
    totalProgramWeeks,
    weeksPerPhase,
    programWeeks,
    sessionCount: programWeeks * input.trainingDaysPerWeek,
  }
}

/**
 * Years of training an athlete needs before the Advanced plan. Only that plan
 * holds `advanced` exercises (depth jumps, Nordic curls, front squats): the
 * Novice and Moderate pools in generateTemplates.ts have none.
 */
export const ADVANCED_MIN_TRAINING_YEARS = 2

/** An intake record, as far as training years need it. */
export interface TrainingYearsAnswer {
  yearsOfExperience: number
  /** When the athlete answered (ms since epoch). */
  completedAt: number
  /** Set on a check-in record, which copies the years from the last answer. */
  completedPhase?: string
}

/** Whole years from one time to another, by calendar anniversary (UTC). */
function anniversariesBetween(from: number, to: number): number {
  const anniversary = new Date(from)
  const years = new Date(to).getUTCFullYear() - anniversary.getUTCFullYear()
  anniversary.setUTCFullYear(anniversary.getUTCFullYear() + years)
  return Math.max(0, anniversary.getTime() > to ? years - 1 : years)
}

/**
 * The athlete's own last answer about their years of training. Answers come
 * oldest first, so of two at the same time the later one counts. A check-in
 * copies `yearsOfExperience` under a new `completedAt`, so those records are
 * skipped; counting from one would restart the clock every phase.
 */
export function lastYearsAnswer<T extends TrainingYearsAnswer>(
  records: readonly T[]
): T | undefined {
  return records
    .filter((record) => record.completedPhase === undefined)
    .reduce<T | undefined>((a, b) => (!a || b.completedAt >= a.completedAt ? b : a), undefined)
}

/** Years of training today: the last answer, plus its anniversaries since. */
export function trainingYears(records: readonly TrainingYearsAnswer[], now: number): number {
  const last = lastYearsAnswer(records)
  return last ? last.yearsOfExperience + anniversariesBetween(last.completedAt, now) : 0
}

/**
 * The level a finished phase earns, or null to stay. The check-in screen's
 * preview and the check-in itself both ask here, so they can't disagree.
 */
export function earnedSkillLevel(input: {
  skillLevel: SkillLevel
  /** Share of the phase's workouts done, 0 to 1. */
  completionRate: number
  /** Check-ins finished before this one. */
  completedReassessments: number
  trainingYears: number
  /** A phase cut short by the athlete's date (`isShortPhase`): too little work to go up on. */
  isShort?: boolean
}): SkillLevel | null {
  if (input.isShort) return null
  if (input.skillLevel === 'Novice' && input.completionRate >= 0.75) return 'Moderate'
  if (
    input.skillLevel === 'Moderate' &&
    input.completionRate >= 0.8 &&
    input.completedReassessments >= 2 &&
    input.trainingYears >= ADVANCED_MIN_TRAINING_YEARS
  ) {
    return 'Advanced'
  }
  return null
}
