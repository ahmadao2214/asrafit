/**
 * Suggested weights for exercises close to a lift the athlete has a max for.
 *
 * The rules and the ratio table, with no database. `suggestedLoads.ts` reads
 * the athlete's maxes and logged sets and calls in here. The decisions behind
 * each rule, and where every ratio comes from: docs/RELATED_LIFT_WEIGHTS.md.
 *
 * A suggestion is never a max: nothing here is written to `user_maxes`, counts
 * as a new best, or feeds another suggestion.
 */
import {
  getExperienceBucket,
  normalizeAgeGroup,
  type AgeGroup,
  type ParameterRange,
} from './intensityScaling'
import { parseDose } from './doseUnits'

/** The lifts an athlete can enter a max for. `userMaxes.CORE_LIFT_SLUGS` is this list. */
export const CORE_LIFTS = ['back_squat', 'bench_press', 'trap_bar_deadlift'] as const
export type CoreLift = (typeof CORE_LIFTS)[number]

export const isCoreLift = (slug: string | undefined): slug is CoreLift =>
  CORE_LIFTS.some((lift) => lift === slug)

export interface RelatedLift {
  parent: CoreLift
  /**
   * The lift's own one-rep max over the parent's, as the weight is written on
   * the gear: the whole bar for a barbell, ONE dumbbell for dumbbells.
   */
  ratio: number
  /** `pair` is a dumbbell in each hand, `single` one dumbbell for the lift. */
  gear: 'barbell' | 'pair' | 'single'
  /** One leg or one arm does the work: the estimate starts lighter. */
  oneSided?: true
}

/**
 * Fourteen ratios come from a coach's review of the weights they give, some of
 * them outside what studies measured. The rest are the low end of a study or
 * less, or judgment. Which is which: docs/RELATED_LIFT_WEIGHTS.md.
 */
export const RELATED_LIFTS: Readonly<Record<string, RelatedLift>> = {
  // Bench press
  db_bench_press: { parent: 'bench_press', ratio: 0.45, gear: 'pair' },
  incline_bench_press: { parent: 'bench_press', ratio: 0.815, gear: 'barbell' },
  incline_db_press: { parent: 'bench_press', ratio: 0.35, gear: 'pair' },
  close_grip_bench_press: {
    parent: 'bench_press',
    ratio: 0.9,
    gear: 'barbell',
  },
  sa_db_bench_press: {
    parent: 'bench_press',
    ratio: 0.425,
    gear: 'single',
    oneSided: true,
  },
  sa_db_floor_press: {
    parent: 'bench_press',
    ratio: 0.38,
    gear: 'single',
    oneSided: true,
  },
  sa_rotational_bench_press: {
    parent: 'bench_press',
    ratio: 0.34,
    gear: 'single',
    oneSided: true,
  },

  // Back squat
  front_squat: { parent: 'back_squat', ratio: 0.71, gear: 'barbell' },
  goblet_squat: { parent: 'back_squat', ratio: 0.32, gear: 'single' },
  bulgarian_split_squat: {
    parent: 'back_squat',
    ratio: 0.225,
    gear: 'pair',
    oneSided: true,
  },
  reverse_lunge: {
    parent: 'back_squat',
    ratio: 0.225,
    gear: 'pair',
    oneSided: true,
  },
  walking_lunge: {
    parent: 'back_squat',
    ratio: 0.225,
    gear: 'pair',
    oneSided: true,
  },
  deficit_reverse_lunge: {
    parent: 'back_squat',
    ratio: 0.195,
    gear: 'pair',
    oneSided: true,
  },
  lateral_lunge: {
    parent: 'back_squat',
    ratio: 0.14,
    gear: 'single',
    oneSided: true,
  },
  step_up: { parent: 'back_squat', ratio: 0.225, gear: 'pair', oneSided: true },
  lateral_step_up: {
    parent: 'back_squat',
    ratio: 0.12,
    gear: 'pair',
    oneSided: true,
  },

  // Trap bar deadlift
  conventional_deadlift: {
    parent: 'trap_bar_deadlift',
    ratio: 0.88,
    gear: 'barbell',
  },
  romanian_deadlift: {
    parent: 'trap_bar_deadlift',
    ratio: 0.65,
    gear: 'barbell',
  },
  hip_thrust: { parent: 'trap_bar_deadlift', ratio: 0.8, gear: 'barbell' },
  single_leg_rdl: {
    parent: 'trap_bar_deadlift',
    ratio: 0.18,
    gear: 'single',
    oneSided: true,
  },
  kickstand_rdl: {
    parent: 'trap_bar_deadlift',
    ratio: 0.17,
    gear: 'pair',
    oneSided: true,
  },
  single_leg_deadlift: {
    parent: 'trap_bar_deadlift',
    ratio: 0.115,
    gear: 'pair',
    oneSided: true,
  },
}

/** Other lifts done with a dumbbell in each hand: their weight is one dumbbell's too. */
const OTHER_PAIRS: ReadonlySet<string> = new Set([
  'db_shoulder_press',
  'db_lateral_raise',
  'chest_supported_row',
  'farmers_carry',
  'double_overhead_carry',
])

/** Barbell lifts an athlete with dumbbells and no bar does with a dumbbell in each hand. */
const BAR_OR_PAIR: ReadonlySet<string> = new Set([
  'romanian_deadlift',
  'overhead_press',
  'push_press',
])

/** Whether the lift's weight is the weight of one of two dumbbells. */
export function weightIsEachHand(slug: string | undefined, noBarbell = false): boolean {
  if (!slug) return false
  return (
    RELATED_LIFTS[slug]?.gear === 'pair' ||
    OTHER_PAIRS.has(slug) ||
    (noBarbell && BAR_OR_PAIR.has(slug))
  )
}

/** Whether this lift is done with a bar, or a dumbbell in each hand for want of one. */
export const canSwapBarForPair = (slug: string | undefined) => !!slug && BAR_OR_PAIR.has(slug)

/** First-year athletes, ages 14–17 and one-sided lifts start this much lighter, once. */
export const LIGHTER_START = 0.9
/** The empty bar. An estimate under it is no help. */
export const BARBELL_FLOOR = 45
export const DUMBBELL_FLOOR = 5
/** The heaviest dumbbell worth guessing at: few gyms have more. */
export const DUMBBELL_CEILING = 100

/** The lightest weight worth naming for a related lift. */
export const loadFloor = (slug: string, noBarbell = false) =>
  RELATED_LIFTS[slug]?.gear === 'barbell' && !weightIsEachHand(slug, noBarbell)
    ? BARBELL_FLOOR
    : DUMBBELL_FLOOR

const STEP = 5
/** The most a carried weight goes up when the reps or effort change. */
export const MAX_RAISE = 0.1

const roundDown = (weight: number) => Math.floor(weight / STEP + 1e-9) * STEP

/** What a dose asks for, as far as choosing a weight needs it. */
export interface LoadDose {
  /** "8", "8 each side", "16 steps". */
  reps: string
  rpe?: ParameterRange
  /** Share of the lift's own max, 0–100, where the plan sets one. */
  percent?: number
}

/**
 * The share of a one-rep max a dose works at. Lifts the plan gives a % keep
 * it. The rest work it out from the reps and the easier end of the effort:
 * 6 reps at RPE 7–8 leaves three in reserve, so it is a weight they could
 * lift 9 times (Epley, as every estimated max in the app).
 */
export function shareOfMax({ reps, rpe, percent }: LoadDose): number | null {
  if (percent !== undefined) return percent / 100
  const dose = parseDose(reps)
  if (!dose || !rpe || (dose.unit !== 'reps' && dose.unit !== 'steps')) return null
  // Walking counts both legs' steps
  const count = dose.unit === 'steps' ? dose.value / 2 : dose.value
  return 1 / (1 + (count + 10 - rpe.min) / 30)
}

/** A starting weight from the matching max, or null where there is no useful one. */
export function estimateLoad(input: {
  slug: string
  dose: LoadDose
  /** The athlete's max for `RELATED_LIFTS[slug].parent`. */
  parentMax: number
  ageGroup: AgeGroup | string
  yearsOfExperience: number
  /** Dumbbells stand in for the bar. */
  noBarbell?: boolean
}): number | null {
  const lift = RELATED_LIFTS[input.slug]
  const share = shareOfMax(input.dose)
  if (!lift || share === null) return null
  const pairForBar = lift.gear === 'barbell' && weightIsEachHand(input.slug, input.noBarbell)
  const lighter =
    lift.oneSided ||
    normalizeAgeGroup(input.ageGroup) === '14-17' ||
    getExperienceBucket(input.yearsOfExperience) === '0-1'
  const weight = roundDown(
    input.parentMax *
      (pairForBar ? lift.ratio / 2 : lift.ratio) *
      share *
      (lighter ? LIGHTER_START : 1)
  )
  if (weight < loadFloor(input.slug, input.noBarbell)) return null
  return lift.gear === 'barbell' && !pairForBar ? weight : Math.min(weight, DUMBBELL_CEILING)
}

export interface LoggedSet {
  repsCompleted?: number
  weight?: number
  completed: boolean
  skipped: boolean
}

/** The sets done with a weight, and whether each reached the prescribed reps. */
function weightedSets(sets: readonly LoggedSet[], prescribedReps: string) {
  const asked = parseDose(prescribedReps)?.value ?? 0
  return sets.flatMap(({ completed, skipped, weight, repsCompleted }) =>
    completed && !skipped && weight && weight > 0
      ? [{ weight, reached: (repsCompleted ?? asked) >= asked }]
      : []
  )
}

/** Whether `weight` was lifted, and every set with it reached its reps. */
export function keepsReps(sets: readonly LoggedSet[], prescribedReps: string, weight: number) {
  const done = weightedSets(sets, prescribedReps).filter((set) => set.weight === weight)
  return done.length > 0 && done.every(({ reached }) => reached)
}

/** Under this share of the plan, a weight says what was in the room, not what they can lift. */
export const FAR_UNDER_PLAN = 0.75

/**
 * Whether a workout leaves the suggestion behind its weight as it was. Every
 * set reached its reps, and the heaviest was the weight `shown` (0 for none),
 * or a heavier one still far under the plan, where their own weights made it
 * lighter. A miss, a lighter weight or one near the plan says something about
 * the athlete, so it counts instead.
 */
export function keepsPlan(
  sets: readonly LoggedSet[],
  prescribedReps: string,
  shown: number,
  planned: number
): boolean {
  const done = weightedSets(sets, prescribedReps)
  const heaviest = Math.max(0, ...done.map(({ weight }) => weight))
  return (
    done.every(({ reached }) => reached) &&
    (heaviest === shown || (heaviest > shown && heaviest < planned * FAR_UNDER_PLAN))
  )
}

/**
 * The weight one workout's sets carry forward: the heaviest at which every set
 * reached the prescribed reps, or 5 lb under the lightest missed when none did.
 * 0 when that is under `floor`: there is nothing lighter to load. Null when no
 * set was logged with a weight.
 *
 * `fitted` is for a row their own weights made lighter than `planned`. Its
 * completed sets can be far under what they can lift, so when every miss was
 * heavier than `shown`, 5 lb under the lightest one counts too, if that is
 * more. But never over `planned`, also when they completed nothing: a set they
 * failed can't raise the plan.
 */
export function carriedWeight(
  sets: readonly LoggedSet[],
  prescribedReps: string,
  floor = 0,
  fitted?: { shown: number; planned: number }
): number | null {
  const reached = new Map<number, boolean>()
  for (const set of weightedSets(sets, prescribedReps)) {
    reached.set(set.weight, (reached.get(set.weight) ?? true) && set.reached)
  }
  if (reached.size === 0) return null
  const weights = (all: boolean) => [...reached].flatMap(([lb, done]) => (done === all ? [lb] : []))
  const heaviestDone = Math.max(0, ...weights(true))
  const missed = weights(false)
  if (missed.length === 0) return heaviestDone
  const lightestMissed = Math.min(...missed)
  const under = lightestMissed - STEP
  const lighter = under >= floor ? Math.max(0, under) : 0
  if (heaviestDone === 0) return fitted ? Math.min(lighter, fitted.planned) : lighter
  if (!fitted || lightestMissed <= fitted.shown) return heaviestDone
  return Math.max(heaviestDone, Math.min(lighter, fitted.planned))
}

/**
 * The most to suggest after a workout planned `weight`: 10% more for a harder
 * dose, or 5 lb where that is more, and nothing more for any other.
 */
export function raiseLimit(weight: number, from: LoadDose, to: LoadDose): number {
  const before = shareOfMax(from)
  const after = shareOfMax(to)
  if (before === null || after === null || after - before < 1e-9) return weight
  return Math.max(weight, roundDown(weight + Math.max(weight * MAX_RAISE, STEP)))
}

/**
 * A weight moved from the dose it was for to the one asked for now, with no
 * limit on a raise. The same dose keeps it exactly, and a harder one never
 * lowers it. An easier one that comes out under `floor` is 0; a weight the
 * athlete really lifted under it still counts.
 */
export function rescaleLoad(weight: number, from: LoadDose, to: LoadDose, floor = 0): number {
  const before = shareOfMax(from)
  const after = shareOfMax(to)
  if (before === null || after === null || Math.abs(after - before) < 1e-9) return weight
  const converted = roundDown((weight * after) / before)
  if (after > before) return Math.max(weight, converted)
  return converted >= floor ? converted : 0
}

/** The weight a workout ended on, moved to the dose asked for now: up to `raiseLimit`. */
export const convertLoad = (weight: number, from: LoadDose, to: LoadDose, floor = 0): number =>
  Math.min(rescaleLoad(weight, from, to, floor), raiseLimit(weight, from, to))
