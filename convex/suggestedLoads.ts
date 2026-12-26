/**
 * Puts a suggested weight on the rows of a workout not started yet: what the
 * athlete last lifted, or an estimate from the matching max. The rules are in
 * relatedLoads.ts. Preview, Today, Start and the assistant connector all add
 * them here, and Start saves them with the session, so an open or finished
 * workout keeps the weight it showed.
 */
import type { Infer } from 'convex/values'
import type { QueryCtx } from './_generated/server'
import type { Doc, Id } from './_generated/dataModel'
import type { ParameterRange, DoseProfile } from './intensityScaling'
import { isWarmupRow, normalizeAgeGroup, prescribeTemplateExercise } from './intensityScaling'
import {
  CORE_LIFTS,
  RELATED_LIFTS,
  carriedWeight,
  convertLoad,
  estimateLoad,
  canSwapBarForPair,
  isCoreLift,
  keepsPlan,
  keepsReps,
  loadFloor,
  raiseLimit,
  rescaleLoad,
  weightIsEachHand,
  type CoreLift,
  type LoadDose,
  type LoggedSet,
} from './relatedLoads'
import { parseDose } from './doseUnits'
import { lacksBarbell, loadIsOptional } from './equipmentCatalog'
import {
  PLAN_RAISE,
  bodyweightRange,
  fitsPlan,
  leastReps,
  mayGoOver,
  oneRepMore,
  planToReach,
  provesPlan,
  repsAfterMiss,
  repsRange,
  repsShown,
  type RepsRange,
} from './gearFit'
import { fitToOwned, hasWeightsAt, type HomeWeights, type OwnedFit } from './homeWeights'
import {
  didEverySet,
  onLadder,
  readRungs,
  type LadderFields,
  type Rung,
  type Rungs,
} from './ladder'
import {
  plannedSetsIn,
  savedMainRow,
  savedRowsByRecord,
  type SessionRow,
  type unfittedLoadValidator,
} from './sessionRows'

type Session = Doc<'gpp_workout_sessions'>
type Exercise = Doc<'exercises'>

/** A core lift by name, as a screen says it. */
export interface LiftName {
  slug: CoreLift
  name: string
}

export interface LoadFields extends RepsRange, LadderFields {
  targetWeight?: number
  /**
   * Where `targetWeight` came from when it is a suggestion: an estimate from a
   * max, or the athlete's own last weight. Absent on a share of a real max.
   */
  loadSource?: 'estimate' | 'logged'
  /** The max an estimate came from. */
  estimatedFrom?: LiftName & { oneRepMax: number }
  /** The weight is one dumbbell's, with one in each hand. */
  eachHand?: true
  /** There is no weight, and a max for this lift would give one. */
  maxNeeded?: LiftName
  /**
   * Set when the weights the athlete owns decided this row. `targetWeight` is
   * then one of them: `ownedFit.suggested`, the nearest under it, or for an
   * adult one step over it. Without one, nothing they own can be used.
   */
  ownedFit?: OwnedFit
  /** The plan behind the weight, which the next workout starts from. Start saves it. */
  unfitted?: Infer<typeof unfittedLoadValidator>
}

type Row = {
  exerciseId: Id<'exercises'>
  exercise?: Exercise
  section?: string
  notes?: string
  scaledReps: string
  rpeTarget?: ParameterRange
  percentOf1RM?: number
  targetWeight?: number
  isBodyweight: boolean
  tempo?: string
}

type Setup = Parameters<typeof hasWeightsAt>[0]

/**
 * How many finished workouts back to look for a lift's last weight: about
 * three months at five a week. Each is read whole, so there is a limit.
 */
export const WORKOUTS_SEARCHED = 60
/** The same for the last reps of an exercise with no weight to look for. */
const REPS_SEARCHED = 15

const doseOf = (row: Pick<Row, 'scaledReps' | 'rpeTarget' | 'percentOf1RM'>): LoadDose => ({
  reps: row.scaledReps,
  rpe: row.rpeTarget,
  percent: row.percentOf1RM,
})

const asReps = (row: Pick<Row, 'scaledReps' | 'rpeTarget'>) => ({
  reps: row.scaledReps,
  rpe: row.rpeTarget,
})

interface Load {
  weight: number
  dose: LoadDose
}
/** `sourceId`: the plan's exercise, where the app had this one in its place. */
type Missed = Load & { reps: number; sourceId?: Id<'exercises'> }

/** What they lifted, and the suggestion behind it where they did what was shown. */
interface LastLogged extends Load {
  /** A weight that was too heavy for them (`failedWeight`). */
  failed?: number
  /** The weight they missed a set with, and the reps they showed with it. */
  missed?: Missed
  /**
   * `estimatedFrom` is set while it is still an estimate: they have not lifted
   * it. `suggested` is what it came to in that workout, before fitting. All of
   * it is proven: `isRaised` says their reps are working up to one step more,
   * `isMet` that they did all of it as asked, with nothing more to do.
   */
  plan?: Load &
    Pick<LoadFields, 'estimatedFrom'> & { suggested: number; isRaised?: boolean; isMet?: boolean }
}

/**
 * The last weight in one finished workout for one lift, with the dose it was
 * done at. A session saved its own `eachHand`: a pair's weight from before the
 * app said "each hand" could be one dumbbell or both, so it isn't used. Nor is
 * a bar lift's from a home workout then, which could have been dumbbells.
 *
 * Lifting the weight shown, as asked, says nothing new about the suggestion
 * behind it (`keepsPlan`). That one carries on, so rounding and fitting never
 * add up from one phase to the next. Every set at the top of a range that is as
 * hard as the plan they work up to proves that one, and the next goes up.
 */
function lastIn(
  session: Session,
  exercise: Exercise,
  eachHand: boolean,
  rung: Rung | undefined
): LastLogged | null {
  const snapshot = session.scalingSnapshot
  if (!snapshot || (snapshot.doseVersion ?? 1) < 2) return null
  const saved = snapshot.prescriptions?.find((row) => row.exerciseId === exercise._id)
  if ((saved?.eachHand ?? false) !== eachHand) return null
  // Only a home workout saved its warm-up's exercises
  const atHome = snapshot.warmupPrescriptions !== undefined
  if (saved?.eachHand === undefined && atHome && canSwapBarForPair(exercise.slug)) return null
  const records = session.exercises.filter((record) => record.exerciseId === exercise._id)
  if (records.length === 0) return null
  const rowOf = savedRowsByRecord(session)
  const sets: LoggedSet[] = records.flatMap((record) =>
    plannedSetsIn(rowOf.get(record), record.sets)
  )
  const row = savedMainRow(session, exercise._id)
  const dose = doseOf(
    row
      ? { ...row, scaledReps: row.reps }
      : prescribeTemplateExercise({
          row: { sets: 1, reps: '', restSeconds: 0, section: 'main' },
          exercise,
          profile: snapshot,
        })
  )
  // What they had proven, and what their reps were working up to
  const planned = row?.ownedFit?.suggested ?? row?.targetWeight
  const goal = row?.ownedFit ? planToReach(row.ownedFit) : planned
  const isRaised = goal !== planned
  // 0 where none of their own weights could be used
  const shown = row?.targetWeight ?? 0
  const fitted = planned !== undefined && shown < planned ? { shown, planned } : undefined
  const floor = loadFloor(exercise.slug, eachHand)
  const failed = failedWeight(sets, dose.reps)
  const missed = missedWith(row, sets, dose)
  const isAsAsked = !!row && didEverySet(row, sets, parseDose(row.reps)?.value ?? Infinity)
  if (saved?.unfitted && planned !== undefined && shown > planned) {
    const isMet = row?.repsFrom === undefined && isAsAsked
    const at = { planned, isRaised, isMet, failed, floor }
    const last = afterHeavier(sets, dose, saved.unfitted, at)
    // Kept after a missed set: all of what it asked for is worth a rep more, up
    // to the coach's
    if (missed && row?.repsTo && rung?.isTopped) {
      const reps = oneRepMore(row.reps, missed.reps)
      return last && { ...last, failed, missed: { ...missed, reps } }
    }
    return last && { ...last, failed, missed }
  }
  const weight = carriedWeight(sets, dose.reps, floor, fitted)
  if (weight === null) return null
  if (
    !saved?.unfitted ||
    planned === undefined ||
    goal === undefined ||
    !keepsPlan(sets, dose.reps, shown, planned)
  )
    return { weight, dose, failed, missed }
  const { weight: unfitted, from, ...unfittedDose } = saved.unfitted
  if (
    rung?.isTopped &&
    row?.ownedFit &&
    row.repsTo &&
    provesPlan(dose, row.ownedFit, shown, row.repsTo)
  ) {
    const plan = { weight: goal, dose, suggested: goal, estimatedFrom: from, isRaised: true }
    return { weight, dose, plan }
  }
  const isMet =
    !!row?.ownedFit &&
    !isRaised &&
    row.repsTo === undefined &&
    isAsAsked &&
    provesPlan(dose, row.ownedFit, shown)
  const plan = { weight: unfitted, dose: unfittedDose, suggested: planned, isRaised, isMet }
  return { weight, dose, plan: goal > weight ? { ...plan, estimatedFrom: from } : plan }
}

/**
 * After a weight one step over the plan. All the plan's reps make it the plan.
 * Fewer, but as many as were asked for, leave the plan as it was.
 */
function afterHeavier(
  sets: readonly LoggedSet[],
  dose: LoadDose,
  { weight: unfitted, from, ...unfittedDose }: Infer<typeof unfittedLoadValidator>,
  at: {
    planned: number
    isRaised: boolean
    isMet: boolean
    failed: number | undefined
    floor: number
  }
): LastLogged | null {
  const { planned, isRaised, isMet, failed, floor } = at
  const weight = carriedWeight(sets, dose.reps, floor)
  if (weight === null) return null
  // A weight they did all the reps with says what they can lift
  if (keepsReps(sets, dose.reps, weight))
    return { weight, dose, ...(isMet && { plan: { weight, dose, suggested: weight, isMet } }) }
  // A set they didn't make can't raise the plan
  if (failed !== undefined) return { weight: Math.min(weight, planned), dose }
  const plan = {
    weight: unfitted,
    dose: unfittedDose,
    suggested: planned,
    estimatedFrom: from,
    isRaised,
  }
  return { weight: planned, dose, plan }
}

/** The lightest weight they couldn't do even the fewest reps with, so it isn't offered over a plan. */
function failedWeight(sets: readonly LoggedSet[], reps: string): number | undefined {
  const least = leastReps(reps)
  const failed = sets.flatMap(({ completed, skipped, weight, repsCompleted }) =>
    completed && !skipped && weight && repsCompleted !== undefined && repsCompleted < least
      ? [weight]
      : []
  )
  return failed.length > 0 ? Math.min(...failed) : undefined
}

/** The weight a row showed, where a set with it fell short, with the reps its sets showed. */
function missedWith(
  row: SessionRow | undefined,
  sets: readonly LoggedSet[],
  dose: LoadDose
): Missed | undefined {
  const shown = row?.targetWeight ?? 0
  const asked = parseDose(dose.reps)?.value ?? 0
  const did = sets.flatMap(({ completed, skipped, weight, repsCompleted }) =>
    completed && !skipped && weight === shown ? [repsCompleted ?? asked] : []
  )
  return shown > 0 && did.some((reps) => reps < asked)
    ? { weight: shown, dose, reps: repsShown(dose.reps, did), sourceId: row?.sourceId }
    : undefined
}

/**
 * [Coach] Whether a gym workout since shows less than the last one at home did: any missed set
 * with that weight, or most sets missed with a lighter one.
 */
function showsLess({ missed }: LastLogged, atHome: LastLogged): boolean {
  if (!missed) return false
  const had = atHome.missed?.weight ?? atHome.weight
  if (missed.weight === had) return true
  return missed.weight < had && !repsAfterMiss(missed.dose, missed.dose, missed.reps)
}

/** What the athlete last lifted, and the maxes: all a weight is worked out from. */
export interface LoadBook {
  /** By `bookKey`. Null: looked for, and not found. */
  logged: ReadonlyMap<string, LastLogged | null>
  /** The same from their last workout with their own weights. Only filled for a rack. */
  atHome: ReadonlyMap<string, LastLogged>
  core: ReadonlyMap<CoreLift, { name: string; oneRepMax: number | undefined }>
  /** How far they got where the weight can't grow. */
  rungs: Rungs
}
/** The same lift with a bar and with a dumbbell in each hand are two weights. */
const bookKey = (id: Id<'exercises'>, eachHand: boolean) => `${id}:${eachHand ? 2 : 1}`

/** The plan's exercise this one was in place of when they last did it, if they missed a set. */
export const missedInPlaceOf = ({ atHome }: LoadBook, id: Id<'exercises'>) =>
  (atHome.get(bookKey(id, false)) ?? atHome.get(bookKey(id, true)))?.missed?.sourceId

/** The weights an athlete owns, with what it takes to give any exercise one of them. */
export interface Rack {
  homeWeights: HomeWeights
  loads: LoadBook
}

type Lifts = ReadonlyMap<string, { exercise: Exercise; eachHand: boolean }>
/** The exercises to look up the reps of. All: for a rack, where any can come up. */
type Ranged = ReadonlySet<Id<'exercises'>> | 'all'

/** Each lift's last logged weight, and how far each got, from the finished workouts, newest first. */
async function lastLogged(ctx: QueryCtx, userId: Id<'users'>, lifts: Lifts, ranged: Ranged) {
  const found = new Map<string, LastLogged>()
  const atHome = new Map<string, LastLogged>()
  const rungs = new Map<Id<'exercises'>, Rung>()
  let searched = 0
  const isOver = () => {
    if (searched >= WORKOUTS_SEARCHED) return true
    if (ranged === 'all' || found.size < lifts.size) return false
    return searched >= REPS_SEARCHED || [...ranged].every((id) => rungs.has(id))
  }
  // By finish time, so a workout in progress is never read: logging a set
  // doesn't run this again
  const finished = ctx.db
    .query('gpp_workout_sessions')
    .withIndex('by_user_completedAt_startedAt', (q) => q.eq('userId', userId).gt('completedAt', 0))
    .order('desc')
  for await (const session of finished) {
    if (session.status === 'completed') {
      const here = new Map<Id<'exercises'>, Rung>()
      readRungs(session, here)
      for (const [id, { exercise, eachHand }] of lifts) {
        const isOwn = ranged === 'all' && !!savedMainRow(session, exercise._id)?.ownedFit
        if (found.has(id) && (!isOwn || atHome.has(id))) continue
        const last = lastIn(session, exercise, eachHand, here.get(exercise._id))
        if (!last) continue
        if (!found.has(id)) found.set(id, last)
        if (isOwn && !atHome.has(id)) atHome.set(id, last)
      }
      for (const [id, rung] of here) if (!rungs.has(id)) rungs.set(id, rung)
    }
    searched++
    if (isOver()) break
  }
  const logged = new Map([...lifts.keys()].map((key) => [key, found.get(key) ?? null]))
  return { logged, atHome, rungs }
}

const coreExercise = (ctx: QueryCtx, slug: CoreLift) =>
  ctx.db
    .query('exercises')
    .withIndex('by_slug', (q) => q.eq('slug', slug))
    .first()

const loadsOf = async (
  ctx: QueryCtx,
  userId: Id<'users'>,
  lifts: Lifts,
  ranged: Ranged,
  parents: ReadonlySet<CoreLift>,
  maxes: Readonly<Record<string, number>>
): Promise<LoadBook> => {
  const isNeeded = lifts.size > 0 || ranged === 'all' || ranged.size > 0
  const [read, core] = await Promise.all([
    isNeeded
      ? lastLogged(ctx, userId, lifts, ranged)
      : { logged: new Map(), atHome: new Map(), rungs: new Map() },
    Promise.all(
      CORE_LIFTS.filter((slug) => parents.has(slug)).map(async (slug) => {
        const doc = await coreExercise(ctx, slug)
        return doc && ([slug, { name: doc.name, oneRepMax: maxes[doc._id] }] as const)
      })
    ).then((found) => new Map(found.filter((entry) => entry !== null))),
  ])
  return { ...read, core }
}

/**
 * The athlete's rack for any workout made of these exercises, in any place.
 * Undefined when they saved no weights: nothing here applies to them.
 */
export async function loadRack(
  ctx: QueryCtx,
  userId: Id<'users'>,
  homeWeights: HomeWeights | undefined,
  exercises: Iterable<Exercise>,
  maxes: Readonly<Record<string, number>>
): Promise<Rack | undefined> {
  if (!homeWeights) return undefined
  const lifts = new Map(
    [...exercises].flatMap((exercise) =>
      RELATED_LIFTS[exercise.slug]
        ? [false, true].flatMap((noBarbell) => {
            const eachHand = weightIsEachHand(exercise.slug, noBarbell)
            return [[bookKey(exercise._id, eachHand), { exercise, eachHand }] as const]
          })
        : []
    )
  )
  const loads = await loadsOf(ctx, userId, lifts, 'all', new Set(CORE_LIFTS), maxes)
  return { homeWeights, loads }
}

/** Where a workout is done, for its weights. */
export interface LoadPlace {
  setup: Setup
  rack?: Rack
}

/** The rack, where this place uses it. */
export const rackAt = ({ setup, rack }: LoadPlace) =>
  rack && hasWeightsAt(setup, rack.homeWeights) ? rack : undefined

/** A weight to suggest. They have shown they can do it, or it is an estimate `from` a max. */
interface Suggestion {
  weight: number
  from?: LoadFields['estimatedFrom']
  /** How much more their reps are working up to. */
  raise?: number
  /** They did the plan as asked, so more reps can start here. */
  isMet?: boolean
  /** The weight they last lifted. A heavier one starts again from the coach's reps. */
  lifted?: number
  /** The plan it comes from, which the next workout starts from. */
  plan: Load
  failed: number | undefined
  missed?: Missed
}

/** A plan as a workout saves it, for the next one to start from. */
const unfittedOf = ({ weight, dose }: Load, from?: LoadFields['estimatedFrom']) => {
  const { reps, rpe, percent } = dose
  return { weight, reps, rpe: rpe && { min: rpe.min, max: rpe.max }, percent, from }
}

type Who = Pick<DoseProfile, 'ageGroup' | 'yearsOfExperience' | 'phase'>

const isOpen = (row: Row) =>
  !isWarmupRow(row) && !row.isBodyweight && row.targetWeight === undefined && !!row.exercise

/**
 * The rows with their suggested weights. Back squat, bench press and trap bar
 * deadlift keep the share of their own max they already have; without one, they
 * say which max is missing. At home, a suggestion then becomes a weight the
 * athlete owns (homeWeights.ts), with the reps that go with it (gearFit.ts).
 */
export async function suggestLoads<R extends Row & RepsRange>(
  ctx: QueryCtx,
  userId: Id<'users'>,
  rows: readonly R[],
  profile: Who,
  maxes: Readonly<Record<string, number>>,
  place: LoadPlace
): Promise<(R & LoadFields)[]> {
  const noBarbell = lacksBarbell(place.setup)
  const lifts = new Map<string, { exercise: Exercise; eachHand: boolean }>()
  const parents = new Set<CoreLift>()
  const ranged = new Set<Id<'exercises'>>()
  for (const row of rows) {
    const { exercise, exerciseId, repsTo } = row
    if (repsTo !== undefined) ranged.add(exerciseId)
    if (!isOpen(row) || !exercise) continue
    if (isCoreLift(exercise.slug)) parents.add(exercise.slug)
    const lift = RELATED_LIFTS[exercise.slug]
    if (!lift) continue
    parents.add(lift.parent)
    const eachHand = weightIsEachHand(exercise.slug, noBarbell)
    lifts.set(bookKey(exercise._id, eachHand), { exercise, eachHand })
  }
  const known = place.rack?.loads
  const isKnown = known && [...lifts.keys()].every((key) => known.logged.has(key))
  const loads = isKnown ? known : await loadsOf(ctx, userId, lifts, ranged, parents, maxes)
  return withLoads(rows, profile, place, loads)
}

/** The same with everything already read (`Rack`). */
export function withLoads<R extends Row>(
  rows: readonly R[],
  profile: Who,
  { setup, rack }: LoadPlace,
  { logged, atHome, core, rungs }: LoadBook
): (R & LoadFields)[] {
  const homeWeights = rack?.homeWeights
  const hasRack = !!rackAt({ setup, rack })
  const noBarbell = lacksBarbell(setup)
  const isTeen = normalizeAgeGroup(profile.ageGroup) === '14-17'
  const isPeaking = profile.phase === 'SSP'
  const eachHand = (row: R) => weightIsEachHand(row.exercise?.slug, noBarbell)

  /**
   * One missed set doesn't take the exercise away: the row with the weight they
   * missed it with again, for the reps they showed. Null where that is too few,
   * and where they have no such weight here.
   */
  const sameAgain = (row: R & LoadFields, { weight: proven, plan, missed }: Suggestion) => {
    const reps = missed && repsAfterMiss(asReps(row), missed.dose, missed.reps)
    if (!reps) return null
    const { weight } = missed
    const eachHand = !!row.eachHand
    const { slug } = row.exercise!
    const owned = fitToOwned({ slug, suggested: weight, eachHand, setup, homeWeights })
    if (owned?.weight !== weight) return null
    // Back at the coach's reps, that weight is the plan again
    const isBack = reps.repsTo === undefined
    return {
      ...row,
      ...reps,
      ...(reps.repsTo && { repsLast: reps.repsTo }),
      targetWeight: weight,
      loadSource: 'logged' as const,
      ownedFit: { ...owned.fit, suggested: isBack ? weight : proven },
      unfitted: unfittedOf(isBack ? { weight, dose: doseOf(row) } : plan),
    }
  }

  /** The row with its suggestion, as a weight they own where they saved some. */
  const withLoad = (row: R & LoadFields, suggestion: Suggestion): R & LoadFields => {
    const { weight: proven, from, isMet, plan, failed, lifted = Infinity } = suggestion
    const fitted = fitToOwned({
      slug: row.exercise!.slug,
      suggested: proven,
      eachHand: !!row.eachHand,
      mayGoOver: (lb) =>
        !isTeen &&
        // The effort formula knows reps, not a share of a max
        row.percentOf1RM === undefined &&
        lb < (failed ?? Infinity) &&
        mayGoOver(asReps(row), proven, lb),
      setup,
      homeWeights,
    })
    const unfitted = unfittedOf(plan, from)
    const load = (isEstimate: boolean) => ({
      targetWeight: proven,
      ...(isEstimate
        ? { loadSource: 'estimate' as const, estimatedFrom: from }
        : { loadSource: 'logged' as const }),
    })
    const { weight } = fitted ?? {}
    // Not where a lighter one fits, or one over the plan that isn't the one they missed
    const isOther = !!weight && (weight > proven || fitsPlan(proven, weight))
    const again = sameAgain(row, suggestion)
    if (again && (!isOther || weight === again.targetWeight)) return again
    // Only reps with their own weights work up to a raised plan
    if (!fitted) return { ...row, ...load(!!from), unfitted }
    // In Sharpen the reps are low on purpose, so a weight that fits keeps them
    const isAsAsked =
      isPeaking && weight !== undefined && weight <= proven && fitsPlan(proven, weight)
    const isDue = !!isMet && !!weight && provesPlan(asReps(row), fitted.fit, weight)
    const isSame = !isAsAsked && (weight ?? 0) <= lifted
    const raise = isSame ? suggestion.raise || (isDue ? PLAN_RAISE : 0) : 0
    const ownedFit = { ...fitted.fit, ...(raise > 0 && { raisedTo: proven + raise }) }
    // Nothing they own can be used: back to effort, and the plan is kept. A lunge goes on without
    if (weight === undefined) {
      const isDropped = loadIsOptional(row.exercise!.slug)
      return {
        ...row,
        ...(isDropped && { isBodyweight: true, ...bodyweightRange(row.scaledReps) }),
        ownedFit,
        unfitted,
      }
    }
    return {
      ...row,
      ...load(!!from && !raise),
      ...(!isAsAsked && repsRange(asReps(row), ownedFit, weight)),
      targetWeight: weight,
      ownedFit,
      unfitted,
    }
  }

  const loaded = (row: R): R & LoadFields => {
    const weighted = !isWarmupRow(row) && !row.isBodyweight
    const hand = weighted && eachHand(row) ? { eachHand: true as const } : {}
    const slug = row.exercise?.slug
    if (!isOpen(row) || !slug) return { ...row, ...hand }
    const lift = RELATED_LIFTS[slug]
    const parent = isCoreLift(slug) ? slug : lift?.parent
    const max = parent && core.get(parent)
    const asked = doseOf(row)
    const floor = loadFloor(slug, noBarbell)
    const estimate =
      lift && max?.oneRepMax
        ? estimateLoad({ slug, dose: asked, parentMax: max.oneRepMax, noBarbell, ...profile })
        : null
    // A plan they have not lifted is estimated again from the max they have
    // now, up or down, but never under what their last workout did. One their
    // reps raised holds, until that max is lower or gives more
    const carriedOn = (last: LastLogged) => {
      const { plan: before } = last
      const isRaised =
        !!before?.isRaised &&
        !(max?.oneRepMax && max.oneRepMax < (before.estimatedFrom?.oneRepMax ?? 0))
      const stillEstimate = !!before?.estimatedFrom && !!max?.oneRepMax
      const plan = stillEstimate && !isRaised ? undefined : before
      // The limit on a raise counts from their last workout, not from the plan,
      // which can be phases old
      const weight = plan
        ? Math.min(
            rescaleLoad(plan.weight, plan.dose, asked, floor),
            raiseLimit(plan.suggested, last.dose, asked)
          )
        : convertLoad(last.weight, last.dose, asked, floor)
      return { last, before, plan, weight, raise: isRaised ? PLAN_RAISE : 0, stillEstimate }
    }
    const key = bookKey(row.exerciseId, eachHand(row))
    const newest = lift && logged.get(key)
    const own = hasRack ? atHome.get(key) : undefined
    let carried = newest && carriedOn(newest)
    // With their own weights they go on from the last time they had them. A gym
    // workout since counts where it showed more, or less of that weight
    if (carried && own && own !== newest && !showsLess(carried.last, own)) {
      const before = carriedOn(own)
      if (carried.weight <= before.weight) carried = before
    }
    const { last, before, plan, stillEstimate, weight = 0, raise = 0 } = carried || {}
    if (last && !(stillEstimate && estimate && estimate >= weight + raise)) {
      // Nothing lighter to offer after a miss: back to effort, never to an
      // estimate, which could be heavier than what they missed
      const suggestion: Suggestion = {
        weight,
        from: plan?.estimatedFrom,
        raise,
        isMet: before?.isMet,
        lifted: last.weight,
        plan: plan ?? last,
        failed: last.failed,
        missed: last.missed,
      }
      const open = { ...row, ...hand }
      return weight > 0 ? withLoad(open, suggestion) : (sameAgain(open, suggestion) ?? open)
    }
    if (!parent || !max) return { ...row, ...hand }
    if (!max.oneRepMax) return { ...row, ...hand, maxNeeded: { slug: parent, name: max.name } }
    if (!estimate) return { ...row, ...hand }
    return withLoad(
      { ...row, ...hand },
      {
        weight: estimate,
        from: { slug: parent, name: max.name, oneRepMax: max.oneRepMax },
        // A max that gives more than they did starts from that
        isMet: before?.isMet && estimate <= before.suggested,
        lifted: last?.weight,
        plan: { weight: estimate, dose: asked },
        failed: last?.failed,
        missed: last?.missed,
      }
    )
  }
  return rows.map((row) => onLadder(loaded(row), rungs, hasRack))
}
