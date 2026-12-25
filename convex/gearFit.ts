/**
 * What to do when the weights an athlete owns don't match the one a lift wants.
 * The numbers and the lists, with no database: `homeWeights.ts` picks the weight,
 * `suggestedLoads.ts` puts it on a row, `fitRows.ts` changes the exercise. Pounds.
 *
 * Every number and list marked [Coach] is a default nobody has reviewed yet. They
 * are all in this file, so changing one is one line. docs/RELATED_LIFT_WEIGHTS.md.
 */
import { parseDose } from './doseUnits'
import type { ParameterRange } from './intensityScaling'

/** A weight this close under the one a lift wants is that weight. */
const FITS_FROM = 0.9
/** [Coach] The most reps a light weight, or none, is worth lifting for. */
export const MOST_REPS = 20
/** [Coach] How far over the planned weight an adult may go: this many pounds, or this share if more. */
const TOO_HEAVY_BY = { lb: 5, share: 0.1 }
/** [Coach] How far the reps may drop with a weight that is one step too heavy. */
const LEAST_REPS = 5
/** A harder exercise that is still too light has to come this much closer to be worth the change. */
export const CLOSER_BY = 0.1
/** [Coach] Push-ups beat a dumbbell press only when the heaviest they can use is under this. */
export const PUSH_UPS_UNDER = 35

const pushUps = ['decline_push_up', 'diamond_pushup', 'push_up']

/** [Coach] What makes a light weight hard enough, best first. */
export const HARDER: Readonly<Record<string, readonly string[]>> = {
  goblet_squat: ['bulgarian_split_squat', 'deficit_reverse_lunge', 'reverse_lunge'],
  bulgarian_split_squat: ['deficit_reverse_lunge'],
  reverse_lunge: ['deficit_reverse_lunge'],
  walking_lunge: ['deficit_reverse_lunge'],
  step_up: ['deficit_reverse_lunge'],
  romanian_deadlift: ['single_leg_rdl', 'kickstand_rdl'],
  // Only on an advanced plan
  single_leg_rdl: ['single_leg_deadlift'],
  kickstand_rdl: ['single_leg_deadlift'],
  db_bench_press: pushUps,
  sa_db_bench_press: pushUps,
  sa_db_floor_press: pushUps,
  sa_rotational_bench_press: pushUps,
}
export const isPushUp = (slug: string) => pushUps.includes(slug)

/** [Coach] Pulls on a bar. Without one, a dumbbell row comes before anything without weights. */
export const BAR_PULLS: ReadonlySet<string> = new Set([
  'pull_up',
  'weighted_pull_up',
  'assisted_pull_up',
  'negative_pull_up',
  'scapular_pull_up',
  'lat_pulldown',
])

export interface FitDose {
  reps: string
  rpe?: ParameterRange
}

/** Reps as the effort formula counts them. Walking counts both legs' steps. Null for time or distance. */
function countOf(reps: string): { n: number; per: 1 | 2 } | null {
  const dose = parseDose(reps)
  if (dose?.unit === 'steps') return { n: dose.value / 2, per: 2 }
  return dose?.unit === 'reps' ? { n: dose.value, per: 1 } : null
}

/**
 * The reps at `owned` that take the same effort as the dose does at `planned`:
 * 45 lb for 8 at RPE 7 is 35 lb for 19 (Epley, as every estimated max here).
 */
export function sameEffortReps(dose: FitDose, planned: number, owned: number): number | null {
  const count = countOf(dose.reps)
  if (!count || !dose.rpe) return null
  const inReserve = 10 - dose.rpe.min
  const share = 1 + (count.n + inReserve) / 30
  return Math.floor(((share * planned) / owned - 1) * 30 - inReserve + 1e-9)
}

export const fitsPlan = (planned: number, owned: number) => owned >= planned * FITS_FROM - 1e-9

/** Too light for this exercise: the same effort takes more reps than it is worth. */
export function isFarTooLight(dose: FitDose, planned: number, owned: number): boolean {
  if (fitsPlan(planned, owned)) return false
  const reps = sameEffortReps(dose, planned, owned)
  return reps !== null && reps > MOST_REPS
}

/**
 * Whether an adult who owns nothing lighter may be given a weight over the
 * planned one: one step at most, and only where the fewest reps asked are still
 * there at the effort planned. A small weight has no such step: 5 lb more than
 * 20 can be more than they could lift at all.
 */
export function mayGoOver(dose: FitDose, planned: number, owned: number): boolean {
  if (owned > planned + Math.max(TOO_HEAVY_BY.lb, planned * TOO_HEAVY_BY.share)) return false
  const count = countOf(dose.reps)
  const reps = sameEffortReps(dose, planned, owned)
  return !!count && reps !== null && reps >= Math.min(LEAST_REPS, count.n)
}

/** The other end of a row's reps, in the unit `reps` is in. `reps` itself stays the coach's. */
export interface RepsRange {
  /** More than `reps`: the weight is lighter than planned, or there is none. */
  repsTo?: number
  /** Fewer than `reps`: the weight is heavier than planned. */
  repsFrom?: number
}

function repsUpTo(reps: string, most: number): RepsRange {
  const count = countOf(reps)
  const top = Math.min(MOST_REPS, most)
  return count && top > count.n ? { repsTo: top * count.per } : {}
}

/** The fewest reps a weight one step too heavy is still worth lifting for. */
export function leastReps(reps: string): number {
  const count = countOf(reps)
  return count ? Math.min(LEAST_REPS, count.n) * count.per : 0
}

/** The reps to do with a weight that isn't the planned one. */
export function repsRange(dose: FitDose, planned: number, owned: number): RepsRange {
  if (owned > planned) {
    const count = countOf(dose.reps)
    return count && count.n > LEAST_REPS ? { repsFrom: leastReps(dose.reps) } : {}
  }
  const same = fitsPlan(planned, owned) ? null : sameEffortReps(dose, planned, owned)
  return same === null ? {} : repsUpTo(dose.reps, same)
}

/** The reps of a bodyweight exercise that stands in for a weighted one. */
export const bodyweightRange = (reps: string) => repsUpTo(reps, MOST_REPS)

/** The reps of a row as a range, in the unit they are in: "8" up to 20 is "8–20", "20 steps" up to 40 "20–40 steps". */
export function rangedReps(reps: string, { repsFrom, repsTo }: RepsRange): string {
  if (repsFrom === undefined && repsTo === undefined) return reps
  return reps.replace(
    /^\s*(\d+)(?:\s*[-–]\s*\d+)?/,
    (_, n: string) => `${repsFrom ?? n}–${repsTo ?? n}`
  )
}
