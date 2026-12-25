import type { Phase } from '../types'
import type { PhaseName } from './todayScorebug'

/**
 * The end-of-block check-in as the redesign screens show it.
 * Pure mapping between the Convex shapes (`getReassessmentStatus`,
 * `getCoreLiftExercises`, `completeReassessment`) and the props of
 * CheckInScreen, ReassessmentMaxesScreen and ReassessmentScreen.
 *
 * The three steps carry the check-in answers to each other as route params,
 * so nothing is saved until the athlete confirms.
 */

// ---- Check-in answers ------------------------------------------------------

export const EFFORT_LABELS = ['Too easy', 'Just right', 'Challenging', 'Too hard'] as const
export type EffortLabel = (typeof EFFORT_LABELS)[number]

export const ENERGY_LABELS = ['Low', 'Moderate', 'High'] as const
export type EnergyLabel = (typeof ENERGY_LABELS)[number]

/** The values `completeReassessment` accepts (convex/userPrograms.ts). */
export type PhaseDifficulty = 'too_easy' | 'just_right' | 'challenging' | 'too_hard'
export type EnergyLevel = 'low' | 'moderate' | 'high'

const DIFFICULTY_BY_LABEL: Record<EffortLabel, PhaseDifficulty> = {
  'Too easy': 'too_easy',
  'Just right': 'just_right',
  Challenging: 'challenging',
  'Too hard': 'too_hard',
}

const ENERGY_BY_LABEL: Record<EnergyLabel, EnergyLevel> = {
  Low: 'low',
  Moderate: 'moderate',
  High: 'high',
}

export function difficultyOf(label: EffortLabel): PhaseDifficulty {
  return DIFFICULTY_BY_LABEL[label]
}

export function energyOf(label: EnergyLabel): EnergyLevel {
  return ENERGY_BY_LABEL[label]
}

export function effortLabelOf(difficulty: PhaseDifficulty): EffortLabel {
  return EFFORT_LABELS.find((label) => DIFFICULTY_BY_LABEL[label] === difficulty)!
}

export function energyLabelOf(energy: EnergyLevel): EnergyLabel {
  return ENERGY_LABELS.find((label) => ENERGY_BY_LABEL[label] === energy)!
}

function isDifficulty(value: unknown): value is PhaseDifficulty {
  return (
    typeof value === 'string' &&
    Object.values(DIFFICULTY_BY_LABEL).includes(value as PhaseDifficulty)
  )
}

function isEnergy(value: unknown): value is EnergyLevel {
  return typeof value === 'string' && Object.values(ENERGY_BY_LABEL).includes(value as EnergyLevel)
}

export interface CheckInAnswers {
  difficulty: PhaseDifficulty
  energy: EnergyLevel
  notes: string
}

/** What the maxes step adds to the answers before the last step. */
export interface CheckInWithMaxes extends CheckInAnswers {
  maxesUpdated: boolean
}

type RawParams = Record<string, string | string[] | undefined>

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value
}

/** The route params the check-in step hands to the maxes step. */
export function checkInParams(answers: CheckInAnswers): Record<string, string> {
  return { difficulty: answers.difficulty, energy: answers.energy, notes: answers.notes }
}

/** The route params the maxes step hands to the last step. */
export function maxesParams(
  answers: CheckInAnswers,
  maxesUpdated: boolean
): Record<string, string> {
  return { ...checkInParams(answers), maxesUpdated: maxesUpdated ? 'true' : 'false' }
}

/**
 * The answers carried in route params, or null when they are missing or not
 * ones the check-in offers (a reload on web, an old link). A null sends the
 * athlete back to the start of the check-in rather than saving a guess.
 */
export function parseCheckInParams(params: RawParams): CheckInWithMaxes | null {
  const difficulty = first(params.difficulty)
  const energy = first(params.energy)
  if (!isDifficulty(difficulty) || !isEnergy(energy)) return null
  return {
    difficulty,
    energy,
    notes: first(params.notes) ?? '',
    maxesUpdated: first(params.maxesUpdated) === 'true',
  }
}

/** The line under the result's title: `Just right · Moderate energy`. */
export function feltLine(answers: Pick<CheckInAnswers, 'difficulty' | 'energy'>): string {
  return `${effortLabelOf(answers.difficulty)} · ${energyLabelOf(answers.energy)} energy`
}

// ---- The block -------------------------------------------------------------

const PHASE_WORD: Record<Phase, PhaseName> = { GPP: 'Build', SPP: 'Train', SSP: 'Sharpen' }

/** A stored phase code as its word. An unknown code reads as Build. */
export function phaseNameOf(phase: Phase | string | null | undefined): PhaseName {
  return phase === 'SPP' || phase === 'SSP' ? PHASE_WORD[phase] : 'Build'
}

/** The board leg a phase is drawn on: Build 0, Train 1, Sharpen 2. */
export function legOf(phase: PhaseName): 0 | 1 | 2 {
  return phase === 'Sharpen' ? 2 : phase === 'Train' ? 1 : 0
}

/** The pending check-in as the screens need it, from `getReassessmentStatus`. */
export interface PendingCheckIn {
  phase: PhaseName
  nextPhase: PhaseName
  isFullCycleComplete: boolean
  /** The athlete's date is still ahead, and the new cycle starts after it. */
  startsAfterDate: boolean
  completedSessions: number
  plannedSessions: number
  /** Weeks in the block that just ended, when known. */
  weeksInBlock: number | null
  /** The skill level moving on would raise the athlete to, before the effort answer is known. */
  skillLevelOnMoveOn: string | null
}

interface StatusShape {
  reassessmentPending: boolean
  pendingForPhase: string | null
  nextPhase: string | null
  isFullCycleComplete: boolean
  /** A server from before plans fit their date doesn't send it. */
  startsAfterDate?: boolean
  canUpgradeSkillLevel: boolean
  nextSkillLevel: string | null
  completionStats: { expected: number; completed: number; weeksPerPhase?: number } | null
}

/** Null when no check-in is pending, or the query has not answered. */
export function pendingCheckInFrom(status: StatusShape | null | undefined): PendingCheckIn | null {
  if (!status || !status.reassessmentPending || !status.pendingForPhase) return null
  const phase = phaseNameOf(status.pendingForPhase)
  return {
    phase,
    nextPhase: status.nextPhase ? phaseNameOf(status.nextPhase) : phase,
    isFullCycleComplete: status.isFullCycleComplete,
    startsAfterDate: status.startsAfterDate ?? false,
    // Never more than planned: some plans hold more distinct workouts than weeks × days ("15 of 12")
    completedSessions: Math.min(
      status.completionStats?.completed ?? 0,
      status.completionStats?.expected ?? Number.POSITIVE_INFINITY
    ),
    plannedSessions: status.completionStats?.expected ?? 0,
    weeksInBlock: status.completionStats?.weeksPerPhase ?? null,
    skillLevelOnMoveOn: status.canUpgradeSkillLevel ? status.nextSkillLevel : null,
  }
}

/**
 * The skill level that goes up when the athlete moves on. `completeReassessment`
 * raises it only for Too easy or Just right, and never on a repeat.
 */
export function skillLevelUp(pending: PendingCheckIn, difficulty: PhaseDifficulty): string | null {
  if (difficulty !== 'too_easy' && difficulty !== 'just_right') return null
  return pending.skillLevelOnMoveOn
}

// ---- The choice ------------------------------------------------------------

export type NextStep = 'move-on' | 'repeat'

export function decisionOf(step: NextStep): 'move_on' | 'repeat' {
  return step === 'move-on' ? 'move_on' : 'repeat'
}

/** The phase the athlete trains next for a choice. */
export function phaseAfter(step: NextStep, phase: PhaseName, nextPhase: PhaseName): PhaseName {
  return step === 'repeat' ? phase : nextPhase
}

// ---- Maxes -----------------------------------------------------------------

export type CoreLiftSlug = 'back_squat' | 'bench_press' | 'trap_bar_deadlift'

/** The core lifts in the order the app lists them (CORE_LIFT_SLUGS in convex/userMaxes.ts). */
export const CORE_LIFT_ORDER: readonly CoreLiftSlug[] = [
  'back_squat',
  'bench_press',
  'trap_bar_deadlift',
]

/** A core lift on the maxes step. `value` is null when the athlete has never set one. */
export interface CheckInMax {
  slug: CoreLiftSlug
  name: string
  value: number | null
}

/** "Trap Bar Deadlift" → "Trap bar deadlift", as the record screens name lifts. */
export function sentenceCase(name: string): string {
  const lower = name.trim().toLowerCase()
  return lower.charAt(0).toUpperCase() + lower.slice(1)
}

interface CoreLiftShape {
  slug: string
  name: string
  currentMax: number | null
}

/** `getCoreLiftExercises` as the maxes step lists it: core lifts only, in order. */
export function checkInMaxesFrom(lifts: readonly CoreLiftShape[]): CheckInMax[] {
  return CORE_LIFT_ORDER.flatMap((slug) => {
    const lift = lifts.find((l) => l.slug === slug)
    if (!lift) return []
    return [
      {
        slug,
        name: sentenceCase(lift.name),
        value: lift.currentMax && lift.currentMax > 0 ? lift.currentMax : null,
      },
    ]
  })
}

/** A 1RM above this is rejected, matching convex/userMaxes.ts. */
const MAX_POUNDS = 2000

/**
 * Whether the maxes step can continue: every field holds a max the app will
 * save, except a lift that had no max and is still empty.
 */
export function maxesReady(
  current: readonly CheckInMax[],
  edits: Readonly<Record<string, number | null>>
): boolean {
  return current.every((lift) => {
    const value = lift.slug in edits ? edits[lift.slug] : lift.value
    if (value === null) return lift.value === null
    return value > 0 && value <= MAX_POUNDS
  })
}

/** The maxes to save: only the lifts whose value changed. */
export function changedMaxes(
  current: readonly CheckInMax[],
  edits: Readonly<Record<string, number | null>>
): { exerciseSlug: CoreLiftSlug; oneRepMax: number }[] {
  return current.flatMap((lift) => {
    const value = edits[lift.slug]
    if (value === undefined || value === null || value === lift.value) return []
    if (value <= 0 || value > MAX_POUNDS) return []
    return [{ exerciseSlug: lift.slug, oneRepMax: value }]
  })
}

// ---- The result in words ---------------------------------------------------

/** The result in words: every session trained, or how many of the plan. */
export function reassessmentSummary(completed: number, planned: number): string {
  // The date was a day or two after the plan began
  if (planned === 0) return 'This phase had no planned sessions.'
  if (planned > 0 && completed >= planned) return 'You trained every planned session in this phase.'
  return `You trained ${completed} of ${planned} planned sessions in this phase.`
}

/** Only a block with every planned session trained is called complete. */
export function isBlockFinished(completed: number, planned: number): boolean {
  return planned > 0 && completed >= planned
}

/** The last step's title and the label over the count. */
export function reassessmentHeadline(phase: PhaseName, completed: number, planned: number) {
  return isBlockFinished(completed, planned)
    ? { title: `${phase} complete`, label: `You finished ${phase}` }
    : { title: `Your ${phase} phase is over`, label: `Sessions trained in ${phase}` }
}

export interface NextStepContext {
  phase: PhaseName
  nextPhase: PhaseName
  isFullCycleComplete: boolean
  /** The new cycle waits for the athlete's date to pass. */
  startsAfterDate?: boolean
  /** The athlete saved a new max on the step before. */
  maxesUpdated: boolean
  /** The level moving on raises the athlete to, if it does. */
  skillLevelUp: string | null
}

/**
 * What the last step says comes next. The check-in always moves on: there is no
 * Repeat choice, so this is a statement, not a pick.
 */
export function nextStepLine(ctx: NextStepContext): { label: string; supporting: string } {
  const draws = ctx.startsAfterDate
    ? 'Your full plan starts after your date.'
    : ctx.isFullCycleComplete
      ? 'A new cycle draws onto your board today.'
      : `${ctx.nextPhase} draws onto your board today.`
  const raise = ctx.skillLevelUp ? ` Your skill level goes up to ${ctx.skillLevelUp}.` : ''
  return { label: `Move on to ${ctx.nextPhase}`, supporting: `${draws}${raise}` }
}

export function confirmLabel(nextPhase: PhaseName): string {
  return `Confirm & start ${nextPhase}`
}
