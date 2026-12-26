/**
 * What moves on when the weight can't: more reps, a raised plan, a harder
 * exercise, then a slower way down. Nothing here is stored for the athlete. How
 * far they got is read back from their finished workouts, and only where a row
 * has a range of reps, so all of it goes once a weight fits. The numbers:
 * gearFit.ts. The rule in words: docs/RELATED_LIFT_WEIGHTS.md.
 */
import type { Infer } from 'convex/values'
import type { Doc, Id } from './_generated/dataModel'
import { isWarmupRow, type ParameterRange } from './intensityScaling'
import {
  isMostReps,
  nextWeightUp,
  repsToOpen,
  slowTempo,
  type FitDose,
  type RepsRange,
} from './gearFit'
import { MAX_OWNED_LB, type OwnedFit } from './homeWeights'
import {
  plannedCount,
  plannedSetsIn,
  savedRowsByRecord,
  type SessionRow,
  type ladderValidator,
} from './sessionRows'

type Session = Doc<'gpp_workout_sessions'>
export type Ladder = Infer<typeof ladderValidator>

/** What the last workout with an exercise says about the next, where its reps were a range. */
export interface Rung {
  /** The weight they used, 0 for none. */
  weight: number
  /** What their first set reached. */
  reps?: number
  slow: boolean
  /** Every set reached the top of the range. */
  isTopped: boolean
  /** They did the most reps worth doing: time for something harder. */
  isDone: boolean
}
/** By exercise. */
export type Rungs = ReadonlyMap<Id<'exercises'>, Rung>

type Done = Session['exercises'][number]['sets'][number]
/** The sets with the weight a row showed. Another weight says nothing about the reps with this one. */
const setsWith = (sets: readonly Done[], weight: number) =>
  sets.filter(
    (set) =>
      set.completed &&
      !set.skipped &&
      set.repsCompleted !== undefined &&
      (set.weight ?? 0) === weight
  )

/** Whether every set the coach planned was done, with the weight it showed, for `reps` or more. */
export function didEverySet(row: SessionRow, sets: readonly Done[], reps: number) {
  const done = setsWith(sets, row.targetWeight ?? 0)
  return (
    done.length >= plannedCount(row) && done.every(({ repsCompleted }) => repsCompleted! >= reps)
  )
}

function rungOf(row: SessionRow, record: Session['exercises'][number], slow: boolean) {
  if (isWarmupRow(row) || row.dropped) return null
  const isRanged = hasRange(row)
  // At the gym nothing changes about how far they got at home
  if (!isRanged && !row.ownedFit) return null
  const weight = row.targetWeight ?? 0
  const planned = plannedSetsIn(row, record.sets)
  const sets = setsWith(planned, weight)
  if (sets.length === 0) return null
  // They got a heavier weight since, so what they did all of before is over
  if (!isRanged) return { weight, slow: false, isTopped: false, isDone: false }
  const { repsTo } = row
  const isTopped = repsTo !== undefined && didEverySet(row, planned, repsTo)
  return {
    weight,
    reps: sets[0].repsCompleted,
    slow,
    isTopped,
    isDone: isTopped && isMostReps(row.reps, repsTo),
  }
}

/** Adds what one finished workout says. Read newest first: what is there already is newer. */
export function readRungs(session: Session, rungs: Map<Id<'exercises'>, Rung>) {
  const prescriptions = session.scalingSnapshot?.prescriptions ?? []
  const ladderOf = (id: Id<'exercises'>) =>
    prescriptions.find(({ exerciseId }) => exerciseId === id)?.ladder
  for (const [record, row] of savedRowsByRecord(session)) {
    if (rungs.has(row.exerciseId)) continue
    const rung = rungOf(row, record, !!ladderOf(row.exerciseId)?.slow)
    if (rung) rungs.set(row.exerciseId, rung)
  }
  for (const { ladder } of prescriptions) {
    for (const { exerciseId, weight } of ladder?.done ?? []) {
      if (rungs.has(exerciseId)) continue
      rungs.set(exerciseId, { weight, slow: false, isTopped: false, isDone: true })
    }
  }
}

export interface LadderFields {
  /** Last time's reps with this weight: what the first set opens at. */
  repsLast?: number
  /** The next weight up, where every set reached the top last time and it would do. */
  nextWeight?: number
  ladder?: Ladder
}

interface Row extends RepsRange, LadderFields {
  exerciseId: Id<'exercises'>
  scaledReps: string
  rpeTarget?: ParameterRange
  targetWeight?: number
  tempo?: string
  ownedFit?: OwnedFit
}

const hasRange = ({ repsTo, repsFrom }: RepsRange) => repsTo !== undefined || repsFrom !== undefined

/** Whether they did all there is to do of this exercise with the weight it has now. Never after a missed set, which asks for fewer reps. */
export function isDone(row: Row, rungs: Rungs): boolean {
  const isGoingUp = row.repsTo !== undefined && row.repsFrom === undefined
  const rung = isGoingUp ? rungs.get(row.exerciseId) : undefined
  return !!rung?.isDone && (row.targetWeight ?? 0) <= rung.weight
}

/**
 * A row with where its first set opens, its tempo, and the next weight up. Without
 * weights of their own in this place (`hasRack`), only where the first set opens.
 */
export function onLadder<R extends Row>(row: R, rungs: Rungs, hasRack: boolean): R {
  if (!hasRange(row)) return row
  const { exerciseId, scaledReps: reps, targetWeight, ownedFit, ladder } = row
  const weight = targetWeight ?? 0
  const last = rungs.get(exerciseId)
  const same = last?.weight === weight ? last : undefined
  // Slow until something harder comes up, or a missed set takes the reps down
  const isSlow = isDone(row, rungs) || (!!same?.slow && row.repsFrom === undefined)
  const slow = hasRack && isSlow ? slowTempo(row.tempo) : undefined
  // A slower way down starts again from the coach's reps
  const isAsLast = !!same && (slow === undefined || same.slow)
  const repsLast =
    isAsLast && same.reps !== undefined ? repsToOpen(reps, row, same.reps) : row.repsLast
  // They reached the top last time: of this one, or of the one it takes over from
  const before = ladder?.done?.at(-1)
  const isDue = !!same?.isTopped || !!(before && rungs.get(before.exerciseId)?.isTopped)
  const dose: FitDose = { reps, rpe: row.rpeTarget }
  const next =
    hasRack && isDue && weight > 0 && ownedFit
      ? nextWeightUp(dose, ownedFit.suggested, weight)
      : undefined
  return {
    ...row,
    ...(slow !== undefined && { tempo: slow, ladder: { ...ladder, slow: true as const } }),
    repsLast,
    ...(next !== undefined && next <= MAX_OWNED_LB && { nextWeight: next }),
  }
}
