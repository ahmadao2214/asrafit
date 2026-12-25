/**
 * The data contract of the workout screens, and the pure functions
 * that build it from a session.
 *
 * Each screen in `components/screens/training/` takes one of these objects as
 * its `data` prop. The routes build them here from Convex results; the stories
 * build them by hand in `components/screens/training/__tests__/fixtures/workout.ts`.
 */
import { sessionMinutes } from './historyScreen'
import { nextSetIndex, visibleEquipment } from './workout'
import { countWord, countsReps, formatSetCount, parseDose } from '../convex/doseUnits'
import {
  canAddSet,
  formatClock,
  sessionTotals,
  type ExerciseCompletion,
  type SetData,
} from './workoutExecution'
import {
  countsLiftedReps,
  getDoseKind,
  instructionsTimeTheMovement,
  type DoseKind,
  type Tempo,
} from '../convex/intensityScaling'
import { heavierLift, type BeforeFinish, type FinishKind, type HeavierLift } from './finish/choose'
import type { LiftName, LoadFields } from '../convex/suggestedLoads'
import type { RestReading } from './restTimer'
import { phaseWord } from './sportScreen'

// ─────────────────────────────────────────────────────────────────────────────
// The contract
// ─────────────────────────────────────────────────────────────────────────────

/** One lift in a list: its name, "4 × 6", and the line under the name. */
export interface LiftRow {
  id: string
  /** Names the exercise's picture. */
  slug?: string
  name: string
  /** "4 × 6", or "3 × 30s". Tabular. */
  prescription: string
  /** Read aloud for the prescription: "4 sets of 6 reps", never "4 times 6". */
  prescriptionLabel?: string
  /** "135 lb", "Needs dumbbells", "Bodyweight", or empty. */
  note: string
}

export interface WorkoutNotice {
  text: string
  /** A text action under the notice, such as "Take assessment". */
  actionLabel?: string
}

export interface WorkoutDetailData {
  /** Right of Back: "Build · Week 4". */
  context: string
  name: string
  /** "45 min · 5 exercises". */
  meta: string
  /** "Barbell · Dumbbells · Bench", or null when nothing needs bringing. */
  equipment: string | null
  /** The warm-up row, or null when the workout has none. */
  warmup: { summary: string } | null
  lifts: LiftRow[]
  /** Why the workout can't start (a locked phase, a check-in that is due). */
  notice: WorkoutNotice | null
  /** "Start Workout" or "Resume Workout"; null when it can't be started. */
  primaryLabel: string | null
}

export interface ReviewLift {
  id: string
  /** Names the exercise's picture. */
  slug?: string
  name: string
  /** "135 lb × 6, 6, 6, 6 · RPE 7", or "Not logged". */
  logged: string
  status: 'Done' | 'Partial' | 'Skipped'
  /** A Partial lift's shortfall: "2 of 3 sets". Null otherwise. */
  shortfall: string | null
  /** What the workout prescribes: "Plan 4 × 6 · 135 lb". Null when the workout is gone. */
  plan: string | null
}

export interface WorkoutReviewData {
  /** Right of Back: "Wed, Nov 25 · Done". */
  context: string
  name: string
  /** "45 min · 16 sets logged". */
  meta: string
  /** What the athlete did, each lift beside its plan. */
  lifts: ReviewLift[]
}

/** One term beside a prescription: "About 55 lb each hand", "RPE 7", "Tempo 2-1-2" or "Rest 2:00". */
export interface PrescriptionTerm {
  id: 'load' | 'rpe' | 'tempo' | 'rest'
  text: string
  /** Read aloud in place of `text`. */
  label?: string
  /** What the term means, in one line. A term that has one opens it when tapped. */
  explanation?: string
}

export interface ExerciseDetailData {
  /** Right of Back: the workout's name. */
  context: string
  name: string
  /** "Lower body · Barbell", or null. */
  summary: string | null
  /** "4 × 6 @ 135 lb". */
  prescription: string
  /** Read aloud for the prescription. */
  prescriptionLabel: string
  /**
   * How to do the sets: effort, tempo, rest, each only where the lift has one.
   * No share of the max: the reps and the load are the prescription.
   */
  terms: readonly PrescriptionTerm[]
  /**
   * The max that would give this lift a weight, and the action that asks for
   * it: "Add your bench press max". Null when there is a weight or no such max.
   */
  addMax?: { slug: LiftName['slug']; label: string } | null
  cues: string[]
  /** "Start Back Squat"; null when the workout can't be started. */
  primaryLabel: string | null
}

export type ExecuteSetState = 'done' | 'current' | 'upcoming' | 'skipped'

export interface ExecuteSetRow {
  /** 1-based. */
  number: number
  /** "6 reps", "1 rep", or "30s": what was logged, or what is planned. */
  reps: string
  /**
   * "135 lb", "About 55 lb" on the set in hand while its load is an estimate,
   * or "Bodyweight" on a bodyweight lift with no load. Null when the set has
   * no load: a set not logged yet offers "+ load" in its place.
   */
  load: string | null
  /** The load is one dumbbell's, with one in each hand. */
  eachHand?: boolean
  state: ExecuteSetState
}

export interface ExecuteData {
  liftName: string
  /**
   * The sets, the one place Execute shows reps and load. The set in hand
   * (`current`) is the large row; the others are compact.
   */
  sets: ExecuteSetRow[]
  /** Null when the athlete isn't resting. */
  rest: { elapsed: string; total: string; fraction: number } | null
  /** What follows this lift. On the last lift it reads "Finish workout". */
  next: { name: string; prescription: string | null } | null
  /** "Log Set", then "Next Exercise" or "Finish Workout" once every set is logged. */
  primaryLabel: string
  /** The edge tab that opens the exercise list: "2/5", and what it reads aloud. */
  queueTab: { value: string; accessibilityLabel: string }
  /** "+ Add set" under the sets: false once the lift has its most extra sets. */
  canAddSet: boolean
}

export interface QueueEntry {
  id: string
  name: string
  meta: string
  state: 'done' | 'current' | 'upcoming' | 'skipped'
}

export interface ExecuteQueueData {
  /** "1 of 5 done". */
  summary: string
  entries: QueueEntry[]
}

export interface SetEditData {
  /** "Set 2 · Back Squat". */
  title: string
  reps: number
  /** What `reps` counts: "reps", "seconds each side", "meters", "steps". Read as "reps" when left out. */
  countLabel?: string
  /** 0 when the set has no load. */
  load: number
  loadUnit: string
  /** The load is one dumbbell's, with one in each hand. */
  loadEachHand?: boolean
  /** How to choose the load, in one line: where an estimate came from, or the effort to aim for. */
  loadHint?: string
  /** 1 to 10, or null to leave the RPE row out. */
  rpe: number | null
  /** True when RPE describes breathing during timed conditioning. */
  usesConditioningRpe?: boolean
  /** True when the set is currently logged as done. */
  isLogged?: boolean
  /** True when the set is currently marked skipped. */
  isSkipped?: boolean
  /**
   * The sheet's button: "Log Set" when it logs the set in hand, "Save" when
   * it corrects a logged set or plans one. Read as "Save" when left out.
   */
  primaryLabel?: string
  /**
   * The set in hand: under Log Set, a quiet "Save without logging" keeps the
   * reps and load as the set's plan without logging it.
   */
  canSaveWithoutLogging?: boolean
}

export type FinishSaveState = 'saving' | 'saved' | 'failed' | 'alreadyCompleted'

/** The finish's picture and the words under it. */
export interface FinishData {
  kind: FinishKind
  workoutName: string
  /**
   * "45 min · 16 sets · 185 lb top set", or what the picture is for:
   * "Back Squat · 155 lb, up from 145", "Week 3 complete · 4 workouts".
   */
  line: string
}

// ─────────────────────────────────────────────────────────────────────────────
// What the builders read
// ─────────────────────────────────────────────────────────────────────────────

/** A template exercise as the scaled Convex queries return it. */
export interface PrescribedExercise extends LoadFields {
  equipmentSkipped?: boolean
  /** What the lift needs beyond bodyweight, readable: ["dumbbells", "bench"]. */
  equipmentNeeds?: readonly string[]
  exerciseId: string
  sets: number
  reps: string
  restSeconds?: number
  /** "2.1.2" or "x.x.x" from the scaler: lower, pause, lift. */
  tempo?: string
  scaledSets?: number
  scaledReps?: string
  scaledRestSeconds?: number
  percentOf1RM?: number
  /** Effort to work at, out of 10: shown where a lift has no load, or an estimated one. */
  rpeTarget?: { min: number; max: number }
  isBodyweight?: boolean
  exercise?: {
    name?: string
    /** Names the exercise's live form demo, where it has one. */
    slug?: string
    instructions?: string
    equipment?: string[]
    tags?: string[]
  } | null
}

export const LOAD_UNIT = 'lb'

const setsOf = (exercise: PrescribedExercise) => exercise.scaledSets ?? exercise.sets
const repsOf = (exercise: PrescribedExercise) => exercise.scaledReps ?? exercise.reps
const restOf = (exercise: PrescribedExercise) => exercise.scaledRestSeconds ?? exercise.restSeconds
const nameOf = (exercise: PrescribedExercise) => exercise.exercise?.name || 'Exercise'

/** "30s", "45 sec", "30s each side": a hold or a timed effort, counted in seconds. */
export function isTimedReps(reps: string): boolean {
  return parseDose(reps)?.unit === 'seconds'
}

/**
 * The number a prescription asks for, in its own unit: "8-10" is 8, "1 min"
 * is 60 (seconds), "20 m" is 20. Every default a set is logged or shown at
 * comes from here; 10 when nothing is countable ("AMRAP").
 */
export function prescribedCount(reps: string): number {
  return parseDose(reps)?.value ?? 10
}

/** A count the prescription states without a unit or a side ("8", "8-10"), shown as written. */
function isPlainReps(reps: string): boolean {
  const parsed = parseDose(reps)
  return !parsed || (parsed.unit === 'reps' && !parsed.perSide)
}

/** A count read aloud in its unit: "6 reps", "1 rep", "30 seconds each side", "1 meter". */
export function countPhrase(count: number, countLabel = 'reps'): string {
  const label = count === 1 ? countLabel.replace(/^(\w+?)s\b/, '$1') : countLabel
  return `${count} ${label}`
}

/** "RPE 7–8", or "RPE 9" when the range is one number. */
export function rpeLabel(rpe: { min: number; max: number }): string {
  return rpe.min === rpe.max ? `RPE ${rpe.min}` : `RPE ${rpe.min}–${rpe.max}`
}

/** "135 lb", or null for no load. */
export function formatLoad(weight: number | null | undefined): string | null {
  return weight != null && weight > 0 ? `${weight} ${LOAD_UNIT}` : null
}

/** "135 lb", or "About 55 lb" while the load is an estimate the athlete hasn't lifted yet. */
function targetLoad(exercise: PrescribedExercise): string | null {
  const load = formatLoad(exercise.targetWeight)
  return load && exercise.loadSource === 'estimate' ? `About ${load}` : load
}

/** `targetLoad`, saying when it is the weight of each of two dumbbells: "About 55 lb each hand". */
function targetLoadInFull(exercise: PrescribedExercise): string | null {
  const load = targetLoad(exercise)
  return load && exercise.eachHand ? `${load} each hand` : load
}

/** Where an estimated load came from: "Estimated from your 180 lb bench press. …". */
function estimateExplanation(exercise: PrescribedExercise): string | undefined {
  const from = exercise.loadSource === 'estimate' ? exercise.estimatedFrom : undefined
  return (
    from &&
    `Estimated from your ${formatLoad(from.oneRepMax)} ${from.name.toLowerCase()}. Adjust to what feels right.`
  )
}

/** "4 × 6". */
export function prescriptionOf(exercise: PrescribedExercise): string {
  return `${setsOf(exercise)} × ${repsOf(exercise)}`
}

/** "4 × 6 · 135 lb", "3 × 8 · About 55 lb", or "3 × 30s" with no load. */
export function prescriptionWithLoad(exercise: PrescribedExercise): string {
  const load = targetLoad(exercise)
  return load ? `${prescriptionOf(exercise)} · ${load}` : prescriptionOf(exercise)
}

/**
 * The line under a lift's name: its load when there is one, then the gear it
 * needs ("Needs dumbbells, bench"), or "Bodyweight" when it needs none. The
 * row never asks for a load or shows the share of the max: the load is chosen
 * in the workout.
 */
export function liftNote(exercise: PrescribedExercise): string {
  const needs = exercise.equipmentNeeds?.length ? `Needs ${exercise.equipmentNeeds.join(', ')}` : ''
  const note = [targetLoadInFull(exercise), needs].filter(Boolean).join(' · ')
  return note || (exercise.isBodyweight ? 'Bodyweight' : '')
}

/** "single_leg" → "Single leg". */
function words(slug: string): string {
  const text = slug.replace(/[_-]+/g, ' ').trim()
  return text.charAt(0).toUpperCase() + text.slice(1)
}

/** Unique ids for a list of lifts, even when a workout repeats an exercise. */
function liftIds(exercises: readonly PrescribedExercise[]): string[] {
  const seen = new Map<string, number>()
  return exercises.map((exercise) => {
    const id = String(exercise.exerciseId)
    const count = seen.get(id) ?? 0
    seen.set(id, count + 1)
    return count === 0 ? id : `${id}-${count + 1}`
  })
}

/** A unit as a prescription writes it, and its words. Order matters: longer spellings first. */
const COUNT_UNITS: readonly [pattern: RegExp, one: string, many: string][] = [
  [/^(minutes?|mins?)$/i, 'minute', 'minutes'],
  [/^(seconds?|secs?|s)$/i, 'second', 'seconds'],
  [/^(meters?|metres?|m)$/i, 'meter', 'meters'],
  [/^(yards?|yds?)$/i, 'yard', 'yards'],
  [/^steps?$/i, 'step', 'steps'],
  [/^reps?$/i, 'rep', 'reps'],
]

/**
 * A whole one-set count: a number or a range ("8", "8-10", "8–10", "8 to 10"), an optional
 * unit, and an optional side ("each side", "each", "per leg", "/side"). Nothing else.
 */
const WHOLE_COUNT =
  /^(\d+(?:\.\d+)?)(?:\s*(?:-|–|—|to)\s*(\d+(?:\.\d+)?))?\s*(?!each\b|per\b)([a-z]+)?\s*(each(?:\s+(?:side|leg|arm))?|per\s+(?:side|leg|arm)|\/\s*(?:side|leg|arm))?$/i

/**
 * One set's count in plain words, its own numbers kept: "6 reps", "8 to 10 reps",
 * "30 seconds each side", "1 minute", "20 meters", "8 reps each side" for "8/side".
 * Anything it can't read as a whole ("AMRAP", "3 rounds") stays exactly as written.
 */
export function countInWords(reps: string): string {
  const written = reps.trim()
  const match = written.match(WHOLE_COUNT)
  if (!match) return written
  const [, low, high, unitText, sideText] = match
  const unit = unitText
    ? COUNT_UNITS.find(([pattern]) => pattern.test(unitText))
    : ([/^/, 'rep', 'reps'] as const)
  // a word that is not a unit ("rounds", "cals"): keep the prescription as written
  if (!unit) return written
  const [, one, many] = unit
  const number = high ? `${low} to ${high}` : low
  const word = !high && low === '1' ? one : many
  const side = !sideText
    ? ''
    : sideText.startsWith('/')
      ? `each ${sideText.slice(1).trim().toLowerCase()}`
      : /^each$/i.test(sideText)
        ? 'each side'
        : sideText.toLowerCase().replace(/\s+/g, ' ')
  return [number, word, side].filter(Boolean).join(' ')
}

/** "4 sets of 6 reps": the prescription in words, never "4 times 6". */
export function spokenPrescription(exercise: PrescribedExercise): string {
  return `${plural(setsOf(exercise), 'set', 'sets')} of ${countInWords(repsOf(exercise))}`
}

export function liftRows(exercises: readonly PrescribedExercise[]): LiftRow[] {
  const ids = liftIds(exercises)
  return exercises.map((exercise, index) => ({
    id: ids[index],
    slug: exercise.exercise?.slug,
    name: nameOf(exercise),
    prescription: prescriptionOf(exercise),
    prescriptionLabel: spokenPrescription(exercise),
    note: exercise.equipmentSkipped ? 'Skipped' : liftNote(exercise),
  }))
}

/** "Wed, Nov 25". Built by hand so it doesn't depend on the device's Intl data. */
export function shortDate(date: Date): string {
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
  const months = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'May',
    'Jun',
    'Jul',
    'Aug',
    'Sep',
    'Oct',
    'Nov',
    'Dec',
  ]
  return `${days[date.getDay()]}, ${months[date.getMonth()]} ${date.getDate()}`
}

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`

// ─────────────────────────────────────────────────────────────────────────────
// Workout detail, review, exercise detail
// ─────────────────────────────────────────────────────────────────────────────

export function workoutDetailData(input: {
  name: string
  /** "Build", "Train" or "Sharpen". */
  phaseWord: string
  week?: number
  minutes?: number
  /** Main exercises, in the athlete's order. */
  exercises: readonly PrescribedExercise[]
  /** "~8 min · 9 exercises", or null with no warm-up. */
  warmupSummary: string | null
  notice?: WorkoutNotice | null
  primaryLabel: string | null
}): WorkoutDetailData {
  const { exercises } = input
  const equipment = [
    ...new Set(
      exercises.flatMap((exercise) => visibleEquipment(exercise.exercise?.equipment)).map(words)
    ),
  ]
  const meta = [
    input.minutes && input.minutes > 0 ? `${input.minutes} min` : null,
    exercises.length > 0 ? plural(exercises.length, 'exercise', 'exercises') : null,
  ].filter(Boolean)

  return {
    context: input.week ? `${input.phaseWord} · Week ${input.week}` : input.phaseWord,
    name: input.name,
    meta: meta.join(' · '),
    equipment: equipment.length > 0 ? equipment.join(' · ') : null,
    warmup: input.warmupSummary ? { summary: input.warmupSummary } : null,
    lifts: liftRows(exercises),
    notice: input.notice ?? null,
    primaryLabel: input.primaryLabel,
  }
}

/**
 * What was logged for one exercise, in one line: "135 lb × 6, 6, 6, 6 · RPE 7".
 * Sets at different loads are listed each with its own; skipped sets are left out.
 */
export function loggedSummary(
  sets: readonly SetData[],
  prescribedReps: string,
  loggedInSeconds = false
): string {
  const done = sets.filter((set) => set.completed && !set.skipped)
  if (done.length === 0) return 'Not logged'

  // Each count in the prescription's unit; "each side" is said once, at the end
  const parsed = parseDose(prescribedReps)
  const unit = parsed?.unit ?? 'reps'
  const count = (set: SetData) => {
    if (loggedInSeconds && set.repsCompleted == null && set.durationSeconds == null) {
      return 'Duration unavailable'
    }
    if (unit !== 'seconds' && set.repsCompleted == null && set.durationSeconds != null) {
      return `${set.durationSeconds}s`
    }
    const value = set.repsCompleted ?? set.durationSeconds ?? prescribedCount(prescribedReps)
    if (unit !== 'reps') return formatSetCount(value, prescribedReps, false)
    return loggedInSeconds ? `${value}s` : String(value)
  }
  const side = parsed?.perSide ? ' each side' : ''

  const loads = done.map((set) => formatLoad(set.weight))
  const oneLoad = loads.every((load) => load === loads[0])
  const line = oneLoad
    ? `${loads[0] ? `${loads[0]} × ` : ''}${done.map(count).join(', ')}`
    : done
        .map((set, index) => (loads[index] ? `${loads[index]} × ${count(set)}` : count(set)))
        .join(', ')

  const rpe = Math.max(0, ...done.map((set) => set.rpe ?? 0))
  return rpe > 0 ? `${line}${side} · RPE ${rpe}` : `${line}${side}`
}

export interface CompletedExercise {
  exerciseId: string
  exerciseName: string
  exerciseSlug?: string
  prescribedSets: number
  prescribedReps: string
  /** A timed log whose original prescription is unavailable. */
  loggedInSeconds?: boolean
  sets?: readonly SetData[]
}

export function workoutReviewData(input: {
  name: string
  /** Used for the date only when the finish isn't known. */
  startedAt?: number
  /**
   * When the session finished: the review is dated by it, as History's
   * calendar is, so a session left open overnight reads the same day in both.
   */
  completedAt?: number
  totalDurationSeconds?: number
  /** The completed session's main exercises, as logged. */
  exercises: readonly CompletedExercise[]
  /**
   * The workout as this session prescribed it, for each lift's plan line and
   * the unit of its logged sets, matched by exercise. Empty when the workout
   * is gone: the rows have no plan line.
   */
  plan: readonly PrescribedExercise[]
}): WorkoutReviewData {
  const used = new Set<number>()
  const planFor = (exerciseId: string): PrescribedExercise | undefined => {
    const index = input.plan.findIndex(
      (planned, at) => !used.has(at) && String(planned.exerciseId) === String(exerciseId)
    )
    if (index === -1) return undefined
    used.add(index)
    return input.plan[index]
  }
  const lifts = input.exercises.map((exercise, index): ReviewLift => {
    const sets = exercise.sets ?? []
    const done = sets.filter((set) => set.completed && !set.skipped).length
    const planned = Math.max(exercise.prescribedSets, sets.length)
    const status = done === 0 ? 'Skipped' : done >= planned ? 'Done' : 'Partial'
    const prescribed = planFor(exercise.exerciseId)
    return {
      id: `${exercise.exerciseId}-${index}`,
      slug: exercise.exerciseSlug,
      name: exercise.exerciseName,
      // In the unit the session showed while it was logged, the plan line's own:
      // an older backend reports the template's reps here, as it is today
      logged: loggedSummary(
        sets,
        prescribed?.scaledReps ?? exercise.prescribedReps,
        exercise.loggedInSeconds
      ),
      status,
      shortfall: status === 'Partial' ? `${done} of ${planned} sets` : null,
      plan: prescribed ? `Plan ${prescriptionWithLoad(prescribed)}` : null,
    }
  })
  const setsLogged = input.exercises.reduce(
    (total, exercise) =>
      total + (exercise.sets ?? []).filter((set) => set.completed && !set.skipped).length,
    0
  )
  const minutes = sessionMinutes(input.totalDurationSeconds)
  // The day it finished, the day History puts it on
  const reviewDate = input.completedAt ?? input.startedAt
  const meta = [
    minutes !== null ? `${minutes} min` : null,
    `${plural(setsLogged, 'set', 'sets')} logged`,
  ].filter(Boolean)

  return {
    context: reviewDate ? `${shortDate(new Date(reviewDate))} · Done` : 'Done',
    name: input.name,
    meta: meta.join(' · '),
    lifts,
  }
}

/** Instructions as short lines: one per line of the text, or one per sentence. */
export function coachingCues(instructions: string | undefined, limit = 6): string[] {
  if (!instructions) return []
  const lines = (
    instructions.includes('\n') ? instructions.split(/\n+/) : instructions.split(/(?<=[.!?])\s+/)
  )
    .map((line) =>
      line
        .replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '')
        .replace(/\*\*/g, '')
        .trim()
    )
    .filter(Boolean)
  return lines.slice(0, limit)
}

/** What RPE means, in one line: opened by tapping the term. */
export const RPE_EXPLANATION =
  'RPE is how hard the set feels, out of 10. At 10 you could not do one more rep.'

/** Work a tempo means nothing for. */
const KINDS_WITHOUT_TEMPO: ReadonlySet<DoseKind> = new Set([
  'hold',
  'carry',
  'sprint',
  'conditioning',
  'mobility',
])

/** The scaler's "2.1.2" or "x.x.x", or null for anything else. */
function parseTempo(tempo: string | undefined): Tempo | null {
  const match = tempo?.trim().match(/^(x|\d+)\.(x|\d+)\.(x|\d+)$/i)
  if (!match) return null
  const [eccentric, isometric, concentric] = match
    .slice(1)
    .map((part) => (part.toLowerCase() === 'x' ? ('x' as const) : Number(part)))
  return { eccentric, isometric, concentric }
}

/** "Lower for 2 seconds, pause for 1, lift for 2." */
function tempoInWords({ eccentric, isometric, concentric }: Tempo): string {
  if (eccentric === 'x' && isometric === 'x' && concentric === 'x') {
    return 'x means as fast as you can with good form.'
  }
  const phases: [verb: string, part: number | 'x'][] = [
    ['Lower', eccentric],
    // No pause to hold: say so by leaving it out
    ...(isometric === 0 || isometric === 'x' ? [] : [['pause', isometric] as [string, number]]),
    ['lift', concentric],
  ]
  // The unit is said once, with the first count
  const unitAt = phases.findIndex(([, part]) => part !== 'x')
  const said = phases.map(([verb, part], index) => {
    if (part === 'x') return `${verb} as fast as you can`
    return `${verb} for ${index === unitAt ? plural(part, 'second', 'seconds') : part}`
  })
  return `${said.join(', ')}.`
}

/**
 * The lift's tempo and what it means, or null where it has none. New sessions
 * get that decision from the server. A session started before 2026-12-15 has a
 * tempo on everything, so the same rules are applied here: none for holds,
 * carries, sprints, conditioning and mobility, or where the exercise's own
 * instructions time the movement. Explosive work is always "x.x.x", so a count
 * of seconds on it is an old session's: it is left out, not replaced.
 */
function tempoTerm(exercise: PrescribedExercise): PrescriptionTerm | null {
  const tempo = parseTempo(exercise.tempo)
  if (!tempo) return null
  const { slug = '', tags = [], equipment, instructions } = exercise.exercise ?? {}
  const kind = getDoseKind({ slug, tags, equipment })
  if (KINDS_WITHOUT_TEMPO.has(kind)) return null
  if (instructionsTimeTheMovement(tempo, { tags, instructions })) return null
  const parts = [tempo.eccentric, tempo.isometric, tempo.concentric]
  // As the scaler classifies it: the explosive kind, or a main lift tagged explosive
  const explosive =
    kind === 'explosive' ||
    ((kind === 'primary_lift' || kind === 'loaded_lift') &&
      tags.some((tag) => tag.toLowerCase() === 'explosive'))
  if (explosive && parts.some((part) => part !== 'x')) return null
  return {
    id: 'tempo',
    text: `Tempo ${parts.join('-')}`,
    // Commas, so a screen reader doesn't read a date or a subtraction
    label: `Tempo ${parts.join(', ')}`,
    explanation: tempoInWords(tempo),
  }
}

export function exerciseDetailData(input: {
  workoutName: string
  exercise: PrescribedExercise
  primaryLabel: string | null
}): ExerciseDetailData {
  const { exercise } = input
  // An estimate is a term that explains itself; a load they have lifted, or a
  // share of a real max, is part of the prescription
  const estimate = estimateExplanation(exercise)
  const load = estimate ? null : targetLoadInFull(exercise)
  const rest = restOf(exercise)
  const tags = (exercise.exercise?.tags ?? []).slice(0, 2).map(words)
  const equipment = visibleEquipment(exercise.exercise?.equipment).map(words)
  const summary = [tags.join(', '), equipment.join(', ')].filter(Boolean).join(' · ')
  // With no load to work at, or only an estimate, the effort is the target
  const effort = !load && exercise.rpeTarget ? rpeLabel(exercise.rpeTarget) : null
  const tempo = tempoTerm(exercise)
  const terms: PrescriptionTerm[] = [
    ...(estimate
      ? [{ id: 'load' as const, text: targetLoadInFull(exercise)!, explanation: estimate }]
      : []),
    ...(effort ? [{ id: 'rpe' as const, text: effort, explanation: RPE_EXPLANATION }] : []),
    ...(tempo ? [tempo] : []),
    ...(rest && rest > 0 ? [{ id: 'rest' as const, text: `Rest ${formatClock(rest)}` }] : []),
  ]

  return {
    context: input.workoutName,
    name: nameOf(exercise),
    summary: summary || null,
    prescription: load ? `${prescriptionOf(exercise)} @ ${load}` : prescriptionOf(exercise),
    prescriptionLabel: `${spokenPrescription(exercise)}${load ? ` at ${load}` : ''}`,
    terms,
    addMax: exercise.maxNeeded
      ? {
          slug: exercise.maxNeeded.slug,
          label: `Add your ${exercise.maxNeeded.name.toLowerCase()} max`,
        }
      : null,
    cues: coachingCues(exercise.exercise?.instructions),
    primaryLabel: input.primaryLabel,
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Execute, queue, set edit, finish
// ─────────────────────────────────────────────────────────────────────────────

/**
 * The load a set that isn't logged yet will be logged at: the last load the
 * athlete logged for this exercise, or the prescribed one. Undefined when
 * neither is known.
 */
export function plannedLoad(
  sets: readonly SetData[],
  targetWeight: number | undefined
): number | undefined {
  for (let index = sets.length - 1; index >= 0; index--) {
    const set = sets[index]
    if (set.completed && !set.skipped && set.weight != null && set.weight > 0) return set.weight
  }
  return targetWeight != null && targetWeight > 0 ? targetWeight : undefined
}

/**
 * A set that isn't logged yet can carry its own plan, saved from Set edit:
 * the load (0 for none), reps and RPE it will be logged at. They sit in the
 * set's own fields, which count as logged data only once the set is done.
 */
function isLoggedSet(set: SetData | undefined): boolean {
  return Boolean(set?.completed && !set.skipped)
}

/**
 * The load the set at `setIndex` will be logged at, while it isn't logged:
 * its own planned load, else `plannedLoad`. Undefined when there is none.
 */
export function setPlannedLoad(
  sets: readonly SetData[],
  setIndex: number,
  targetWeight: number | undefined
): number | undefined {
  const set = sets[setIndex]
  if (set && !isLoggedSet(set) && set.weight != null) return set.weight > 0 ? set.weight : undefined
  return plannedLoad(sets, targetWeight)
}

/**
 * Whether a set still shows the estimate: nothing has been logged at a weight
 * for this lift yet, and the athlete hasn't planned this set at their own.
 */
function showsEstimate(
  sets: readonly SetData[],
  setIndex: number,
  exercise: PrescribedExercise
): boolean {
  const set = sets[setIndex]
  return (
    exercise.loadSource === 'estimate' &&
    !isLoggedSet(set) &&
    set?.weight == null &&
    plannedLoad(sets, undefined) === undefined
  )
}

/** The reps an unlogged set will be logged at: its own plan, else the prescription. */
function setPlannedReps(set: SetData | undefined, prescribedReps: string): number {
  return (!isLoggedSet(set) ? set?.repsCompleted : undefined) ?? prescribedCount(prescribedReps)
}

/** What Log Set writes for the next set: its planned reps at its planned load. */
export function quickLog(
  sets: readonly SetData[],
  exercise: PrescribedExercise
): { setIndex: number; data: SetData } | null {
  const setIndex = nextSetIndex(sets)
  if (setIndex === -1) return null
  return {
    setIndex,
    data: {
      ...sets[setIndex],
      // A hold's seconds are logged as its count, as they always have been
      repsCompleted: setPlannedReps(sets[setIndex], repsOf(exercise)),
      weight: setPlannedLoad(sets, setIndex, exercise.targetWeight),
      completed: true,
      skipped: false,
    },
  }
}

/**
 * "Set 2 of 4", or "All 4 sets logged": the drawer's line for the lift in
 * hand. Execute itself doesn't show it: its highlighted set row says which
 * set is current, and its rows read "Current" aloud.
 */
function setLabelOf(sets: readonly SetData[]): string {
  const current = nextSetIndex(sets)
  if (current !== -1) return `Set ${current + 1} of ${sets.length}`
  return sets.length === 1 ? 'Set logged' : `All ${sets.length} sets logged`
}

export function executeData(input: {
  /** Main exercises, in the athlete's order. */
  exercises: readonly PrescribedExercise[]
  position: number
  /** The set log of the exercise in hand. */
  sets: readonly SetData[]
  rest: RestReading | null
}): ExecuteData {
  const { exercises, position, sets } = input
  const exercise = exercises[position]
  const reps = repsOf(exercise)
  // A count the prescription states with its own unit is read as a number
  const plainReps = isPlainReps(reps)
  const current = nextSetIndex(sets)
  const nextExercise = exercises.find((row, i) => i > position && !row.equipmentSkipped)
  const isLast = !nextExercise

  const rows = sets.map((set, index): ExecuteSetRow => {
    const done = isLoggedSet(set)
    const count =
      (done ? (set.repsCompleted ?? set.durationSeconds) : set.repsCompleted) ??
      (plainReps ? reps : prescribedCount(reps))
    const weight = done ? set.weight : setPlannedLoad(sets, index, exercise.targetWeight)
    const load =
      index === current && showsEstimate(sets, index, exercise)
        ? targetLoad(exercise)
        : formatLoad(weight)
    return {
      number: index + 1,
      reps: formatSetCount(count, reps),
      load: load ?? (exercise.isBodyweight ? 'Bodyweight' : null),
      ...(load && exercise.eachHand && { eachHand: true }),
      state: done ? 'done' : set.skipped ? 'skipped' : index === current ? 'current' : 'upcoming',
    }
  })

  return {
    liftName: nameOf(exercise),
    sets: rows,
    rest: input.rest
      ? {
          elapsed: formatClock(input.rest.elapsedSeconds),
          total: formatClock(input.rest.totalSeconds),
          fraction: input.rest.fraction,
        }
      : null,
    next: nextExercise
      ? { name: nameOf(nextExercise), prescription: prescriptionWithLoad(nextExercise) }
      : { name: 'Finish workout', prescription: null },
    primaryLabel: current !== -1 ? 'Log Set' : isLast ? 'Finish Workout' : 'Next Exercise',
    queueTab: {
      value: `${position + 1}/${exercises.length}`,
      accessibilityLabel: `Exercises, ${position + 1} of ${exercises.length}. Open list to reorder.`,
    },
    canAddSet: canAddSet(sets.length, setsOf(exercise)),
  }
}

/**
 * The set "+ Add set" appends: open, at the last set's reps and load (logged
 * or planned), so Log Set logs it as one more of the same.
 */
export function addedSet(sets: readonly SetData[], exercise: PrescribedExercise): SetData {
  const last = sets.length - 1
  const lastSet = sets[last]
  const set: SetData = { completed: false, skipped: false }
  const reps = lastSet?.repsCompleted ?? lastSet?.durationSeconds
  if (reps != null) set.repsCompleted = reps
  const load = last >= 0 ? setPlannedLoad(sets, last, exercise.targetWeight) : exercise.targetWeight
  if (load != null && load > 0) set.weight = load
  return set
}

export const WARMUP_QUEUE_ID = 'warmup'

export function executeQueueData(input: {
  /** Main exercises, in the athlete's order. */
  exercises: readonly PrescribedExercise[]
  position: number
  /** The set log of each exercise, by position in the athlete's order. */
  completions: readonly (Pick<ExerciseCompletion, 'completed' | 'sets'> | undefined)[]
  /** The workout began with a warm-up, which is behind the athlete by now. */
  hasWarmup: boolean
}): ExecuteQueueData {
  const { exercises, position, completions } = input
  const ids = liftIds(exercises)
  const entries: QueueEntry[] = exercises.map((exercise, index) => {
    const completion = completions[index]
    if (exercise.equipmentSkipped && completion?.sets.every((set) => set.skipped)) {
      return { id: ids[index], name: nameOf(exercise), meta: 'Skipped', state: 'skipped' }
    }
    if (index === position) {
      return {
        id: ids[index],
        name: nameOf(exercise),
        meta: `Current · ${setLabelOf(completion?.sets ?? [])} · ${prescriptionOf(exercise)}`,
        state: 'current',
      }
    }
    return completion?.completed
      ? { id: ids[index], name: nameOf(exercise), meta: 'Done', state: 'done' }
      : {
          id: ids[index],
          name: nameOf(exercise),
          meta: prescriptionWithLoad(exercise),
          state: 'upcoming',
        }
  })
  const done = completions.filter(
    (completion, index) => completion?.completed && entries[index]?.state !== 'skipped'
  ).length

  return {
    summary: `${done} of ${exercises.length} done`,
    entries: input.hasWarmup
      ? [{ id: WARMUP_QUEUE_ID, name: 'Warm-up', meta: 'Done', state: 'done' }, ...entries]
      : entries,
  }
}

export function setEditData(input: {
  exercise: PrescribedExercise
  sets: readonly SetData[]
  setIndex: number
}): SetEditData {
  const { exercise, sets, setIndex } = input
  const set = sets[setIndex]
  const reps = repsOf(exercise)
  const logged = isLoggedSet(set)
  const skipped = Boolean(set?.skipped)
  const logs = sheetLogsSet(sets, setIndex)
  const load = (logged ? set?.weight : setPlannedLoad(sets, setIndex, exercise.targetWeight)) ?? 0
  const loadHint = logged
    ? undefined
    : showsEstimate(sets, setIndex, exercise)
      ? estimateExplanation(exercise)
      : load === 0 && !exercise.isBodyweight && exercise.rpeTarget
        ? `Aim for ${rpeLabel(exercise.rpeTarget)}.`
        : undefined
  return {
    title: `Set ${setIndex + 1} · ${nameOf(exercise)}`,
    countLabel: countWord(reps),
    reps: logged
      ? (set?.repsCompleted ?? set?.durationSeconds ?? prescribedCount(reps))
      : setPlannedReps(set, reps),
    load,
    loadUnit: LOAD_UNIT,
    ...(exercise.eachHand && { loadEachHand: true }),
    ...(loadHint && { loadHint }),
    rpe: set?.rpe ?? SET_EDIT_DEFAULT_RPE,
    ...(isTimedReps(reps) &&
      getDoseKind(exercise.exercise ?? {}) === 'conditioning' && { usesConditioningRpe: true }),
    isLogged: logged,
    isSkipped: skipped,
    primaryLabel: logs ? 'Log Set' : 'Save',
    canSaveWithoutLogging: logs,
  }
}

/**
 * Whether Set edit's button logs the set it opened on: the set in hand. The
 * athlete enters what they just did (6 reps, not 8) and expects it logged. The
 * sheet's quiet "Save without logging" plans that set instead (a load added
 * before lifting), and Save plans any later unlogged set.
 */
export function sheetLogsSet(sets: readonly SetData[], setIndex: number): boolean {
  return setIndex === nextSetIndex(sets)
}

/**
 * What Set edit's Log Set writes: the set logged at the sheet's reps and load.
 * The RPE is kept only when the athlete chose one (the sheet shows 7 when
 * none was), as for a planned set.
 */
export function sheetLoggedSet(
  previous: SetData | undefined,
  edit: { reps: number; load: number; rpe: number | null }
): SetData {
  return { ...editedSet(previous, edit), rpe: plannedRpe(previous?.rpe, edit.rpe) }
}

/** What Save in Set edit writes. A load of 0 is no load. */
export function editedSet(
  previous: SetData | undefined,
  edit: { reps: number; load: number; rpe: number | null }
): SetData {
  return {
    ...previous,
    repsCompleted: edit.reps,
    weight: edit.load > 0 ? edit.load : undefined,
    rpe: edit.rpe ?? undefined,
    completed: true,
    skipped: false,
  }
}

/** The RPE the set edit sheet shows when a set has none. */
export const SET_EDIT_DEFAULT_RPE = 7

function plannedRpe(saved: number | undefined, edited: number | null): number | undefined {
  if (edited == null) return undefined
  if (saved == null && edited === SET_EDIT_DEFAULT_RPE) return undefined
  return edited
}

/**
 * What Save in Set edit writes for a set that isn't logged: the reps, load and
 * RPE become its plan, and it isn't logged (Log Set does that). Later unlogged
 * sets that were planned at the same load take the new load too, so adding a
 * load to the set in hand carries through the lift. A load of 0 is no load.
 */
export function plannedSets(
  sets: readonly SetData[],
  setIndex: number,
  edit: { reps: number; load: number; rpe: number | null },
  targetWeight: number | undefined
): SetData[] {
  const before = setPlannedLoad(sets, setIndex, targetWeight)
  return sets.map((set, index) => {
    if (index === setIndex) {
      return {
        ...set,
        repsCompleted: edit.reps,
        weight: edit.load,
        // The sheet shows RPE 7 when none was chosen. Planning a set keeps an
        // RPE only when the athlete set one, so Log Set never records an
        // effort they didn't pick.
        rpe: plannedRpe(set.rpe, edit.rpe),
        completed: false,
        skipped: false,
      }
    }
    if (
      index > setIndex &&
      !set.completed &&
      !set.skipped &&
      setPlannedLoad(sets, index, targetWeight) === before
    ) {
      return { ...set, weight: edit.load }
    }
    return set
  })
}

/** Clear a previously logged or skipped set back to unlogged. */
export function unloggedSet(previous: SetData | undefined): SetData {
  return {
    ...previous,
    completed: false,
    skipped: false,
  }
}

/** Mark a set as skipped without logging reps or load. */
export function skippedSet(previous: SetData | undefined): SetData {
  return {
    ...previous,
    completed: false,
    skipped: true,
  }
}

/**
 * The 1RM of a set exactly as `userMaxes.calculateAndSaveMax` computes it: a
 * single is its own load, unrounded (152.5 stays 152.5); more reps go through
 * Epley, rounded to the pound.
 */
export function estimatedMax(weight: number, reps: number): number {
  if (weight <= 0 || reps <= 0) return 0
  return reps === 1 ? weight : Math.round(weight * (1 + reps / 30))
}

const loggedSets = (completion: ExerciseCompletion | undefined) =>
  completion?.sets.filter((set) => set.completed && !set.skipped) ?? []
const topWeight = (sets: readonly SetData[]) => Math.max(0, ...sets.map((set) => set.weight ?? 0))

/** The exercise this workout did with more weight than ever before, if any (see `heavierLift`). */
export function finishLift(
  exercises: readonly PrescribedExercise[],
  completions: readonly (ExerciseCompletion | undefined)[],
  before: BeforeFinish | null
): HeavierLift | null {
  return heavierLift(
    exercises.map((exercise) => ({ exerciseId: exercise.exerciseId, name: nameOf(exercise) })),
    exercises.map((_, i) => topWeight(loggedSets(completions[i]))),
    before?.heaviest ?? []
  )
}

/**
 * The finish's one line. It says what the picture is for, or on an ordinary day
 * the time, the sets logged, and the heaviest one if any had a load.
 */
export function finishData(input: {
  /** Chosen once, as the screen opens (`chooseFinish`). */
  kind: FinishKind
  /** What was true before the workout. Null when it wasn't known in time. */
  before: BeforeFinish | null
  /** Main exercises, in the athlete's order. */
  exercises: readonly PrescribedExercise[]
  workoutName: string
  elapsedSeconds: number
  /** The set log of each exercise, in the same order. */
  completions: readonly (ExerciseCompletion | undefined)[]
}): FinishData {
  const { kind, before, workoutName } = input
  const lift = finishLift(input.exercises, input.completions, before)
  const rise = lift && `${formatLoad(lift.weight)}, up from ${lift.before}`
  if (kind === 'pour' && before?.week) {
    const { week, workouts } = before.week
    const also = lift ? `${lift.name} ${rise}` : plural(workouts, 'workout', 'workouts')
    return { kind, workoutName, line: `Week ${week} complete · ${also}` }
  }
  if (kind === 'drop' && lift) return { kind, workoutName, line: `${lift.name} · ${rise}` }
  const logged = input.completions.flatMap(loggedSets)
  const topSet = formatLoad(topWeight(logged))
  return {
    kind,
    workoutName,
    line: [
      `${Math.max(1, Math.round(input.elapsedSeconds / 60))} min`,
      logged.length > 0 && plural(logged.length, 'set', 'sets'),
      topSet && `${topSet} top set`,
    ]
      .filter(Boolean)
      .join(' · '),
  }
}
