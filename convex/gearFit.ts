/**
 * What to do when the weights an athlete owns don't match the one a lift wants.
 * The numbers and the lists, with no database: `homeWeights.ts` picks the weight,
 * `suggestedLoads.ts` puts it on a row, `fitRows.ts` changes the exercise. Pounds.
 *
 * Every number and list marked [Coach] is a default nobody has reviewed yet. They
 * are all in this file, so changing one is one line. docs/RELATED_LIFT_WEIGHTS.md.
 */
import { parseDose } from './doseUnits'
import type { OwnedFit } from './homeWeights'
import type { ParameterRange } from './intensityScaling'

/** A weight this close under the one a lift wants is that weight. */
const FITS_FROM = 0.9
/** [Coach] The most reps a light weight, or none, is worth lifting for. */
export const MOST_REPS = 20
/** [Coach] How far over the planned weight an adult may go: this many pounds, or this share if more. */
const TOO_HEAVY_BY = { lb: 5, share: 0.1 }
/**
 * [Coach] How far the reps may drop with a weight that is one step too heavy, or
 * that they missed a set with.
 */
const LEAST_REPS = 5
/** [Coach] A weight is too heavy when more than this share of the sets fell under those reps. */
const FAILED_SHARE = 0.5
/** A harder exercise that is still too light has to come this much closer to be worth the change. */
export const CLOSER_BY = 0.1
/** [Coach] Push-ups beat a dumbbell press only when the heaviest they can use is under this. */
export const PUSH_UPS_UNDER = 35
/** [Coach] How much the planned weight goes up once their reps are worth as much. */
export const PLAN_RAISE = 5
/** [Coach] How many seconds to lower for, once nothing harder is left. */
const SLOW_SECONDS = 3
/** Dumbbells go up in these steps. */
const WEIGHT_STEP = 5
/** Anything closer to a weight they own is the same one to them. */
const LEAST_STEP = 2.5

/** [Coach] Hardest first. The ladder goes up from the last one. */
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
/** The push-ups harder than this one, the next one up first. */
export const harderPushUps = (slug: string) => pushUps.slice(0, pushUps.indexOf(slug)).reverse()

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

/** The reps at `owned` that take the same effort as the dose does at `planned`, with its fraction. */
function sameEffort(dose: FitDose, planned: number, owned: number): number | null {
  const count = countOf(dose.reps)
  if (!count || !dose.rpe) return null
  const inReserve = 10 - dose.rpe.min
  const share = 1 + (count.n + inReserve) / 30
  return ((share * planned) / owned - 1) * 30 - inReserve
}

/** In whole reps: 45 lb for 8 at RPE 7 is 35 lb for 19 (Epley, as every estimated max here). */
export function sameEffortReps(dose: FitDose, planned: number, owned: number): number | null {
  const reps = sameEffort(dose, planned, owned)
  return reps && Math.floor(reps + 1e-9)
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

/** A planned weight, and the one their reps raised it to. */
type Plan = Pick<OwnedFit, 'suggested' | 'raisedTo'>

/**
 * The most reps that are worth the plan. For a raised one they are all the proof
 * there is, so a part of a rep counts as a whole one.
 */
function repsToProve(dose: FitDose, { suggested, raisedTo }: Plan, owned: number): number | null {
  if (raisedTo === undefined) return sameEffortReps(dose, suggested, owned)
  const reps = sameEffort(dose, raisedTo, owned)
  return reps && Math.ceil(reps - 1e-9)
}

/** The reps to do with a weight that isn't the planned one. */
export function repsRange(dose: FitDose, plan: Plan, owned: number): RepsRange {
  if (owned > plan.suggested) {
    const count = countOf(dose.reps)
    return count && count.n > LEAST_REPS ? { repsFrom: leastReps(dose.reps) } : {}
  }
  const most = repsToProve(dose, plan, owned)
  return most === null ? {} : repsUpTo(dose.reps, most)
}

/** The fewest reps to go on with after a missed set. One rep short is never too heavy, also in a set of 5 or fewer. */
const fewestAfterMiss = (n: number) => Math.max(1, Math.min(LEAST_REPS, n - 1))

/**
 * The reps the sets with one weight showed they can do: what every set reached.
 * One bad set doesn't make a weight too heavy: with no more than half of them
 * (`FAILED_SHARE`) under the fewest worth doing, it is that number.
 */
export function repsShown(reps: string, did: readonly number[]): number {
  const count = countOf(reps)
  const fewest = Math.min(...did)
  if (!count) return fewest
  const worthDoing = fewestAfterMiss(count.n) * count.per
  const under = did.filter((one) => one < worthDoing).length
  return under > did.length * FAILED_SHARE ? fewest : Math.max(fewest, worthDoing)
}

/**
 * After a missed set, the reps with the same weight: from the fewest worth
 * doing up to `shown` (`repsShown`, in the unit of `reps`), never over the
 * coach's. Null where that is fewer, so it really is too heavy, or where the
 * reps don't say it. `from` is the dose they did it at: one that leaves more in
 * reserve now takes as many reps off.
 */
export function repsAfterMiss(dose: FitDose, from: FitDose, shown: number): RepsRange | null {
  const count = countOf(dose.reps)
  const before = countOf(from.reps)
  if (!count || !before || !dose.rpe || !from.rpe) return null
  const easier = Math.max(0, from.rpe.min - dose.rpe.min)
  const top = Math.min(count.n, Math.floor(shown / before.per - easier))
  const least = fewestAfterMiss(count.n)
  if (top < least) return null
  return top === count.n ? {} : { repsFrom: least * count.per, repsTo: top * count.per }
}

/** One rep more, in the unit `reps` is in: a step with each leg. */
export const oneRepMore = (reps: string, than: number) => than + (countOf(reps)?.per ?? 1)

/** The reps of a bodyweight exercise that stands in for a weighted one. */
export const bodyweightRange = (reps: string) => repsUpTo(reps, MOST_REPS)

// ── When the weight can't grow (the ladder) ────────────────────────────────

/** Whether the most reps a row asks for are as hard as the plan, so doing them proves the plan. */
export function provesPlan(dose: FitDose, plan: Plan, owned: number, repsTo?: number) {
  const count = countOf(dose.reps)
  return !!count && repsToProve(dose, plan, owned) === (repsTo ? repsTo / count.per : count.n)
}

/**
 * What a row works up to: the plan their reps raised it to, or else the plan. For
 * the reps to do and for words on a screen, never for choosing a weight. They did
 * as much as the plan before it (`suggested`), and not yet this one.
 */
export const planToReach = ({ suggested, raisedTo }: Plan) => raisedTo ?? suggested

/** Whether a range goes to the most reps worth doing, so there are no more to add. */
export const isMostReps = (reps: string, repsTo: number | undefined) =>
  repsTo === MOST_REPS * (countOf(reps)?.per ?? 1)

/** The reps to open the first set at: last time's, inside what the row asks for now. Undefined for the row's own. */
export function repsToOpen(reps: string, { repsFrom, repsTo }: RepsRange, last: number) {
  const count = countOf(reps)
  if (!count) return undefined
  const own = count.n * count.per
  const least = repsFrom ?? own
  const open = Math.min(last, repsTo ?? own)
  return open > least ? open : undefined
}

/** A tempo ("2.1.2": lower, pause, lift) with a slower way down. Undefined where it has none to slow. */
export function slowTempo(tempo: string | undefined): string | undefined {
  const [down, ...rest] = tempo?.split('.') ?? []
  return rest.length === 2 && !(Number(down) >= SLOW_SECONDS)
    ? [SLOW_SECONDS, ...rest].join('.')
    : undefined
}

/** The next weight up, where that one step brings the plan within reach. */
export function nextWeightUp(dose: FitDose, planned: number, owned: number): number | undefined {
  // 1 lb over a 20 kg kettlebell is no step
  const next = Math.ceil((owned + LEAST_STEP) / WEIGHT_STEP) * WEIGHT_STEP
  return next <= planned && !isFarTooLight(dose, planned, next) ? next : undefined
}

/** The reps of a row as a range, in the unit they are in: "8" up to 20 is "8–20", "20 steps" up to 40 "20–40 steps". */
export function rangedReps(reps: string, { repsFrom, repsTo }: RepsRange): string {
  if (repsFrom === undefined && repsTo === undefined) return reps
  return reps.replace(/^\s*(\d+)(?:\s*[-–]\s*\d+)?/, (_, n: string) => {
    const [from, to] = [`${repsFrom ?? n}`, `${repsTo ?? n}`]
    return from === to ? to : `${from}–${to}`
  })
}
