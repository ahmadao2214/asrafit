/**
 * The rows of a workout as Start showed them, saved with the session
 * (`gpp_workout_sessions.rows`), and the one place that writes and reads them.
 * A refreshed plan, a new max or a change to the dose rules never reaches a
 * workout already started.
 *
 * A row's position is its identity: `exercises`, `exerciseOrder` and
 * `setLogProtectedSets` all point at it. So rows are never moved or taken out
 * of the list, and new ones go at the end.
 *
 * Sessions from before rows were saved have none. `sessionDosedRows` (doses.ts)
 * works theirs out from the template, as it always did.
 */
import { v, type Infer } from 'convex/values'
import type { Doc, Id } from './_generated/dataModel'
import { alignCompletionsToTemplate, isWarmupExercise } from '../lib/executionOrder'
import { ownedFitValidator } from './equipmentValidators'
import type { PrescribedFields } from './intensityScaling'
import { canSwapBarForPair } from './relatedLoads'
import type { LoadFields } from './suggestedLoads'

export const sectionValidator = v.union(
  v.literal('warmup'),
  v.literal('main'),
  v.literal('circuit'),
  v.literal('finisher')
)

export const warmupPhaseValidator = v.union(
  v.literal('foam_rolling'),
  v.literal('mobility'),
  v.literal('core_isometric'),
  v.literal('core_dynamic'),
  v.literal('walking_drills'),
  v.literal('movement_prep'),
  v.literal('power_primer')
)

/** A lift's suggested weight comes from one of these maxes. */
const estimatedFromValidator = v.object({
  slug: v.union(v.literal('back_squat'), v.literal('bench_press'), v.literal('trap_bar_deadlift')),
  name: v.string(),
  oneRepMax: v.number(),
})

/** A related lift's weight as a workout showed it when it started. */
export const suggestedLoadValidator = v.object({
  weight: v.number(),
  source: v.union(v.literal('estimate'), v.literal('logged')),
  /** The max an estimate came from. */
  from: v.optional(estimatedFromValidator),
})

/**
 * The plan behind a suggested weight, also where none of the weights they own
 * could be used: the estimate, or the last weight they chose or missed, and the
 * dose it was for. While they lift what is shown, later workouts start from
 * this one, so neither fitting nor rounding adds up over the phases.
 */
export const unfittedLoadValidator = v.object({
  weight: v.number(),
  reps: v.string(),
  rpe: v.optional(v.object({ min: v.number(), max: v.number() })),
  percent: v.optional(v.number()),
  /** The max it came from, while it is an estimate. */
  from: v.optional(estimatedFromValidator),
})

/**
 * Where a row stands on the ladder (docs/RELATED_LIFT_WEIGHTS.md): `slow` with
 * nothing harder left, and `done` the exercises they did the most reps of on the
 * way here. Later workouts read it, so none of those comes back.
 */
export const ladderValidator = v.object({
  slow: v.optional(v.literal(true)),
  done: v.optional(v.array(v.object({ exerciseId: v.id('exercises'), weight: v.number() }))),
})

export const sessionRowValidator = v.object({
  // The plan's exercise, and the one done in its place (the same one mostly)
  sourceId: v.id('exercises'),
  exerciseId: v.id('exercises'),
  section: v.optional(sectionValidator),
  warmupPhase: v.optional(warmupPhaseValidator),
  // Marks the cooldown and the conditioning block
  notes: v.optional(v.string()),
  orderIndex: v.number(),
  // The dose
  sets: v.number(),
  reps: v.string(),
  // The other end of the reps, where the weight isn't the planned one (`RepsRange`)
  repsTo: v.optional(v.number()),
  repsFrom: v.optional(v.number()),
  // Last time's reps with this weight, for the first set to open at
  repsLast: v.optional(v.number()),
  restSeconds: v.number(),
  tempo: v.optional(v.string()),
  rpeTarget: v.optional(v.object({ min: v.number(), max: v.number() })),
  percentOf1RM: v.optional(v.number()),
  // The weight, and where it came from (`LoadFields`)
  targetWeight: v.optional(v.number()),
  loadSource: v.optional(v.union(v.literal('estimate'), v.literal('logged'))),
  estimatedFrom: v.optional(estimatedFromValidator),
  ownedFit: v.optional(ownedFitValidator),
  eachHand: v.optional(v.literal(true)),
  hasOneRepMax: v.boolean(),
  isBodyweight: v.boolean(),
  // Skipped at Start: the equipment for it isn't there
  equipmentSkipped: v.optional(v.literal(true)),
  // Not in this workout: its time went, or the athlete took it out. It keeps
  // its place in the list and the plan's sets, and no screen shows it
  dropped: v.optional(v.literal(true)),
  // The plan's own numbers, where the athlete or the dial changed them
  plannedSets: v.optional(v.number()),
  plannedRestSeconds: v.optional(v.number()),
  // Not one of the plan's: the athlete or the dial added it
  joined: v.optional(v.literal(true)),
})

export type SessionRow = Infer<typeof sessionRowValidator>
type SessionWithRows = Pick<Doc<'gpp_workout_sessions'>, 'rows' | 'exercises'>

type ShownRow = Pick<
  Doc<'program_templates'>['exercises'][number],
  'exerciseId' | 'section' | 'warmupPhase' | 'notes' | 'orderIndex'
> &
  PrescribedFields &
  LoadFields &
  RowOrigin

/** How a row differs from the plan's. */
export type RowOrigin = Pick<
  Infer<typeof sessionRowValidator>,
  'dropped' | 'joined' | 'plannedSets' | 'plannedRestSeconds'
>

/** The rows Start showed, ready to save. */
export function rowsToSave(
  rows: readonly ShownRow[],
  sourceIds: readonly Id<'exercises'>[],
  skipped: ReadonlySet<number>
): SessionRow[] {
  return rows.map((row, i) => ({
    sourceId: sourceIds[i],
    exerciseId: row.exerciseId,
    section: row.section,
    warmupPhase: row.warmupPhase,
    notes: row.notes,
    orderIndex: row.orderIndex,
    sets: row.scaledSets,
    reps: row.scaledReps,
    repsTo: row.repsTo,
    repsFrom: row.repsFrom,
    repsLast: row.repsLast,
    restSeconds: row.scaledRestSeconds,
    tempo: row.tempo,
    rpeTarget: row.rpeTarget && { min: row.rpeTarget.min, max: row.rpeTarget.max },
    percentOf1RM: row.percentOf1RM,
    targetWeight: row.targetWeight,
    loadSource: row.loadSource,
    estimatedFrom: row.estimatedFrom,
    ownedFit: row.ownedFit,
    eachHand: row.eachHand,
    hasOneRepMax: row.hasOneRepMax,
    isBodyweight: row.isBodyweight,
    ...(skipped.has(i) && { equipmentSkipped: true as const }),
    ...(row.dropped && { dropped: true as const }),
    ...(row.joined && { joined: true as const }),
    ...(row.plannedSets !== undefined && { plannedSets: row.plannedSets }),
    ...(row.plannedRestSeconds !== undefined && { plannedRestSeconds: row.plannedRestSeconds }),
  }))
}

/** A main row's entry in the session's `scalingSnapshot.prescriptions`. */
export const prescriptionOf = (
  row: Pick<ShownRow, 'exerciseId' | 'hasOneRepMax' | 'targetWeight'> &
    LoadFields & { exercise?: Pick<Doc<'exercises'>, 'slug'> },
  sourceId: Id<'exercises'>,
  maxes: Readonly<Record<string, number>>
) => ({
  sourceId,
  exerciseId: row.exerciseId,
  oneRepMax: row.hasOneRepMax ? maxes[row.exerciseId] : undefined,
  ...(row.loadSource &&
    row.targetWeight !== undefined && {
      suggested: { weight: row.targetWeight, source: row.loadSource, from: row.estimatedFrom },
    }),
  unfitted: row.unfitted,
  ladder: row.ladder,
  // A lift done with a bar or dumbbells says which, even when it is the
  // bar: one that doesn't is from before the app asked
  eachHand: row.eachHand ?? (canSwapBarForPair(row.exercise?.slug) ? false : undefined),
})

/** Saved rows in the shape every screen reads, with each exercise's catalogue entry. */
export function shownRows(
  rows: readonly SessionRow[],
  exercises: ReadonlyMap<string, Doc<'exercises'>>
) {
  return rows.map(({ sourceId, ...row }) => {
    const exercise = exercises.get(row.exerciseId)
    const isSubstituted = row.exerciseId !== sourceId
    return {
      ...row,
      exercise,
      scaledSets: row.sets,
      scaledReps: row.reps,
      scaledRestSeconds: row.restSeconds,
      isSubstituted,
      substitutedExerciseSlug: isSubstituted ? exercise?.slug : undefined,
    }
  })
}

/** The saved row each log record belongs to, whatever order an older app sent the log in. */
export function savedRowsByRecord(session: SessionWithRows) {
  const rows = session.rows ?? []
  const records = alignCompletionsToTemplate(rows, session.exercises)
  return new Map(records.flatMap((record, i) => (record ? [[record, rows[i]] as const] : [])))
}

/**
 * How many of a row's sets were the plan's: fewer when the athlete took some
 * out, never more when they added some.
 */
export const plannedCount = ({ sets, plannedSets = sets }: SessionRow) =>
  Math.min(sets, plannedSets)

/**
 * [Coach] The planned sets of a log, which are all that says what comes next: a
 * set the athlete added is no reason for more or less. Added ones are at the
 * end. Read a log through this before any rule about the next workout. History,
 * records and the finish count every set. Without a saved row, from before rows
 * were saved, it is the whole log.
 */
export const plannedSetsIn = <S>(row: SessionRow | undefined, sets: readonly S[]) =>
  row ? sets.slice(0, plannedCount(row)) : sets

/**
 * Whether the plan still lists what the session started from, place by place.
 * If not, the session's order means nothing for the plan's exercises.
 */
export function matchesPlan(
  session: Pick<SessionWithRows, 'rows'>,
  plan: Doc<'program_templates'>['exercises']
) {
  const { rows } = session
  return (
    !rows ||
    (rows.length === plan.length &&
      rows.every(
        (row, i) =>
          row.sourceId === plan[i].exerciseId && isWarmupExercise(row) === isWarmupExercise(plan[i])
      ))
  )
}

/** The first saved main row for an exercise. */
export function savedMainRow(session: Pick<SessionWithRows, 'rows'>, exerciseId: Id<'exercises'>) {
  return session.rows?.find(
    (row) => row.exerciseId === exerciseId && !row.dropped && !isWarmupExercise(row)
  )
}
