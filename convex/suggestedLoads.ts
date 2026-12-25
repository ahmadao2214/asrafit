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
import { isWarmupRow, prescribeTemplateExercise } from './intensityScaling'
import {
  CORE_LIFTS,
  RELATED_LIFTS,
  carriedWeight,
  convertLoad,
  estimateLoad,
  canSwapBarForPair,
  isCoreLift,
  keepsPlan,
  loadFloor,
  raiseLimit,
  rescaleLoad,
  weightIsEachHand,
  type CoreLift,
  type LoadDose,
  type LoggedSet,
} from './relatedLoads'
import { lacksBarbell } from './equipmentCatalog'
import { fitToOwned, type HomeWeights, type OwnedFit } from './homeWeights'
import { savedMainRow, type unfittedLoadValidator } from './sessionRows'

type Session = Doc<'gpp_workout_sessions'>
type Exercise = Doc<'exercises'>

/** A core lift by name, as a screen says it. */
export interface LiftName {
  slug: CoreLift
  name: string
}

export interface LoadFields {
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
   * then one of them, lighter than `ownedFit.suggested` unless they own that
   * too. Without a `targetWeight`, nothing they own can be used.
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
}

type Setup = Parameters<typeof lacksBarbell>[0]

/**
 * How many finished workouts back to look for a lift's last weight: about
 * three months at five a week. Each is read whole, so there is a limit.
 */
export const WORKOUTS_SEARCHED = 60

const doseOf = (row: Pick<Row, 'scaledReps' | 'rpeTarget' | 'percentOf1RM'>): LoadDose => ({
  reps: row.scaledReps,
  rpe: row.rpeTarget,
  percent: row.percentOf1RM,
})

interface Load {
  weight: number
  dose: LoadDose
}

/** What they lifted, and the suggestion behind it where they did what was shown. */
interface LastLogged extends Load {
  /**
   * `estimatedFrom` is set while it is still an estimate: they have not lifted
   * it. `suggested` is what it came to in that workout, before fitting.
   */
  plan?: Load & Pick<LoadFields, 'estimatedFrom'> & { suggested: number }
}

/**
 * The last weight in one finished workout for one lift, with the dose it was
 * done at. A session saved its own `eachHand`: a pair's weight from before the
 * app said "each hand" could be one dumbbell or both, so it isn't used. Nor is
 * a bar lift's from a home workout then, which could have been dumbbells.
 *
 * Lifting the weight shown, as asked, says nothing new about the suggestion
 * behind it (`keepsPlan`). That one carries on, so rounding and fitting never
 * add up from one phase to the next.
 */
function lastIn(session: Session, exercise: Exercise, eachHand: boolean): LastLogged | null {
  const snapshot = session.scalingSnapshot
  if (!snapshot || (snapshot.doseVersion ?? 1) < 2) return null
  const saved = snapshot.prescriptions?.find((row) => row.exerciseId === exercise._id)
  if ((saved?.eachHand ?? false) !== eachHand) return null
  // Only a home workout saved its warm-up's exercises
  const atHome = snapshot.warmupPrescriptions !== undefined
  if (saved?.eachHand === undefined && atHome && canSwapBarForPair(exercise.slug)) return null
  const sets: LoggedSet[] = session.exercises
    .filter((record) => record.exerciseId === exercise._id)
    .flatMap((record) => record.sets)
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
  const planned = row?.ownedFit?.suggested ?? row?.targetWeight
  // 0 where none of their own weights could be used
  const shown = row?.targetWeight ?? 0
  const fitted = planned !== undefined && shown < planned ? { shown, planned } : undefined
  const floor = loadFloor(exercise.slug, eachHand)
  const weight = carriedWeight(sets, dose.reps, floor, fitted)
  if (weight === null) return null
  if (!saved?.unfitted || planned === undefined || !keepsPlan(sets, dose.reps, shown, planned))
    return { weight, dose }
  const { weight: unfitted, from, ...unfittedDose } = saved.unfitted
  const plan = { weight: unfitted, dose: unfittedDose, suggested: planned }
  return { weight, dose, plan: planned > weight ? { ...plan, estimatedFrom: from } : plan }
}

/** Each lift's last logged weight, from the athlete's finished workouts, newest first. */
async function lastLogged(
  ctx: QueryCtx,
  userId: Id<'users'>,
  lifts: ReadonlyMap<Id<'exercises'>, { exercise: Exercise; eachHand: boolean }>
): Promise<Map<Id<'exercises'>, LastLogged>> {
  const found = new Map<Id<'exercises'>, LastLogged>()
  let searched = 0
  // By finish time, so a workout in progress is never read: logging a set
  // doesn't run this again
  const finished = ctx.db
    .query('gpp_workout_sessions')
    .withIndex('by_user_completedAt_startedAt', (q) => q.eq('userId', userId).gt('completedAt', 0))
    .order('desc')
  for await (const session of finished) {
    if (session.status === 'completed') {
      for (const [id, { exercise, eachHand }] of lifts) {
        if (found.has(id)) continue
        const last = lastIn(session, exercise, eachHand)
        if (last) found.set(id, last)
      }
    }
    if (found.size === lifts.size || ++searched >= WORKOUTS_SEARCHED) break
  }
  return found
}

const coreExercise = (ctx: QueryCtx, slug: CoreLift) =>
  ctx.db
    .query('exercises')
    .withIndex('by_slug', (q) => q.eq('slug', slug))
    .first()

/**
 * The rows with their suggested weights. Back squat, bench press and trap bar
 * deadlift keep the share of their own max they already have; without one, they
 * say which max is missing. At home, a suggestion then becomes a weight the
 * athlete owns (homeWeights.ts).
 */
export async function suggestLoads<R extends Row>(
  ctx: QueryCtx,
  userId: Id<'users'>,
  rows: readonly R[],
  profile: Pick<DoseProfile, 'ageGroup' | 'yearsOfExperience'>,
  maxes: Readonly<Record<string, number>>,
  setup: Setup,
  homeWeights: HomeWeights | undefined
): Promise<(R & LoadFields)[]> {
  const noBarbell = lacksBarbell(setup)
  const eachHand = (row: R) => weightIsEachHand(row.exercise?.slug, noBarbell)
  const open = (row: R) =>
    !isWarmupRow(row) && !row.isBodyweight && row.targetWeight === undefined && row.exercise
  const related = new Map(
    rows.flatMap((row) =>
      open(row) && RELATED_LIFTS[row.exercise!.slug]
        ? [[row.exerciseId, { exercise: row.exercise!, eachHand: eachHand(row) }] as const]
        : []
    )
  )
  const parents = new Set<CoreLift>()
  for (const row of rows) {
    const slug = row.exercise?.slug
    if (!open(row) || !slug) continue
    if (isCoreLift(slug)) parents.add(slug)
    else if (RELATED_LIFTS[slug]) parents.add(RELATED_LIFTS[slug].parent)
  }

  const [logged, core] = await Promise.all([
    related.size > 0 ? lastLogged(ctx, userId, related) : new Map<Id<'exercises'>, LastLogged>(),
    Promise.all(
      CORE_LIFTS.filter((slug) => parents.has(slug)).map(async (slug) => {
        const doc = await coreExercise(ctx, slug)
        return doc && ([slug, { name: doc.name, oneRepMax: maxes[doc._id] }] as const)
      })
    ).then((found) => new Map(found.filter((entry) => entry !== null))),
  ])

  /** The row with its suggestion, as a weight they own where they saved some. */
  const withLoad = (
    row: R & LoadFields,
    load: { targetWeight: number } & Pick<LoadFields, 'loadSource' | 'estimatedFrom'>,
    { weight, dose }: Load
  ): R & LoadFields => {
    const owned = fitToOwned({
      slug: row.exercise!.slug,
      suggested: load.targetWeight,
      eachHand: !!row.eachHand,
      setup,
      homeWeights,
    })
    const { reps, rpe, percent } = dose
    const unfitted = {
      weight,
      reps,
      rpe: rpe && { min: rpe.min, max: rpe.max },
      percent,
      from: load.estimatedFrom,
    }
    if (!owned) return { ...row, ...load, unfitted }
    // Nothing they own can be used: back to effort, and the plan is kept
    if (owned.weight === undefined) return { ...row, ownedFit: owned.fit, unfitted }
    return { ...row, ...load, targetWeight: owned.weight, ownedFit: owned.fit, unfitted }
  }

  return rows.map((row): R & LoadFields => {
    const weighted = !isWarmupRow(row) && !row.isBodyweight
    const hand = weighted && eachHand(row) ? { eachHand: true as const } : {}
    const slug = row.exercise?.slug
    if (!open(row) || !slug) return { ...row, ...hand }
    const lift = RELATED_LIFTS[slug]
    const parent = isCoreLift(slug) ? slug : lift?.parent
    const last = lift && logged.get(row.exerciseId)
    const max = parent && core.get(parent)
    const asked = doseOf(row)
    const floor = loadFloor(slug, noBarbell)
    const convert = ({ weight, dose }: Load) => convertLoad(weight, dose, asked, floor)
    const estimate =
      lift && max?.oneRepMax
        ? estimateLoad({ slug, dose: asked, parentMax: max.oneRepMax, noBarbell, ...profile })
        : null
    // A plan they have not lifted is estimated again from the max they have
    // now, up or down, but never under what their last workout did
    const stillEstimate = !!last?.plan?.estimatedFrom && !!max?.oneRepMax
    if (last && !(stillEstimate && estimate && estimate >= convert(last))) {
      const plan = stillEstimate ? undefined : last.plan
      const from: Load & Pick<LoadFields, 'estimatedFrom'> = plan ?? last
      // The limit on a raise counts from their last workout, not from the plan,
      // which can be phases old
      const weight = plan
        ? Math.min(
            rescaleLoad(plan.weight, plan.dose, asked, floor),
            raiseLimit(plan.suggested, last.dose, asked)
          )
        : convert(last)
      // Nothing lighter to offer after a miss: back to effort, never to an
      // estimate, which could be heavier than what they missed
      return weight > 0
        ? withLoad(
            { ...row, ...hand },
            from.estimatedFrom
              ? { targetWeight: weight, loadSource: 'estimate', estimatedFrom: from.estimatedFrom }
              : { targetWeight: weight, loadSource: 'logged' },
            from
          )
        : { ...row, ...hand }
    }
    if (!parent || !max) return { ...row, ...hand }
    if (!max.oneRepMax) return { ...row, ...hand, maxNeeded: { slug: parent, name: max.name } }
    return estimate
      ? withLoad(
          { ...row, ...hand },
          {
            targetWeight: estimate,
            loadSource: 'estimate',
            estimatedFrom: { slug: parent, name: max.name, oneRepMax: max.oneRepMax },
          },
          { weight: estimate, dose: asked }
        )
      : { ...row, ...hand }
  })
}
