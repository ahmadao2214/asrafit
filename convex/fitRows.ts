/**
 * Changes an exercise the athlete's own weights can't do justice to: far too
 * light, too heavy, one where it needs two, or one they did the most reps of
 * (ladder.ts). Runs after the swaps for missing
 * gear, wherever a workout is built (`fittedRows` in doses.ts), and only when
 * they saved weights for this place. The numbers and lists: gearFit.ts.
 */
import type { Doc } from './_generated/dataModel'
import type { ParameterRange } from './intensityScaling'
import { isWarmupRow } from './intensityScaling'
import { missingGear } from './equipmentCatalog'
import { allowsAdvanced, isRecommended, restricted } from './exerciseSelection'
import {
  CLOSER_BY,
  HARDER,
  PUSH_UPS_UNDER,
  bodyweightRange,
  harderPushUps,
  isFarTooLight,
  isPushUp,
  type RepsRange,
} from './gearFit'
import { isDone, type Ladder } from './ladder'
import { missedInPlaceOf, withLoads, type LoadFields, type Rack } from './suggestedLoads'
import type { EquipmentChange, WorkoutEquipment } from './workoutEquipment'
import type { SkillLevel } from './programShape'

type Exercise = Doc<'exercises'>

/** Why a weight made the app change an exercise. */
export type Misfit = 'light' | 'heavy' | 'pair'

interface FitRow extends RepsRange {
  exerciseId: Exercise['_id']
  exercise?: Exercise
  section?: string
  notes?: string
  scaledSets: number
  scaledReps: string
  scaledRestSeconds?: number
  rpeTarget?: ParameterRange
  percentOf1RM?: number
  targetWeight?: number
  isBodyweight: boolean
  tempo?: string
  ladder?: Ladder
  equipmentChange?: EquipmentChange
}

/** What is wrong with the weight a row got, or null when it will do. */
function misfitOf(row: FitRow & LoadFields): Misfit | null {
  const { ownedFit, targetWeight, isBodyweight } = row
  if (!ownedFit || isBodyweight) return null
  if (targetWeight === undefined) return ownedFit.needsTwo ? 'pair' : 'heavy'
  const dose = { reps: row.scaledReps, rpe: row.rpeTarget }
  return isFarTooLight(dose, ownedFit.suggested, targetWeight) ? 'light' : null
}

/** Whether a weight is over the plan, other than one they lifted already and got fewer reps for. */
const isOverPlan = ({ ownedFit, targetWeight, repsTo }: LoadFields) =>
  !!ownedFit && targetWeight! > ownedFit.suggested && repsTo === undefined

/**
 * The rows with the exercises that do their job with these weights, and for
 * each row changed, the row as it was. `doseOf` gives another exercise the dose
 * it gets in a row, as a swap for missing gear does.
 */
export function changeExercises<R extends FitRow>(
  rows: readonly R[],
  {
    rack,
    equipment,
    exercises,
    profile,
    level,
    doseOf,
  }: {
    rack: Rack
    equipment: Pick<WorkoutEquipment, 'setup' | 'swaps' | 'restored'>
    exercises: ReadonlyMap<string, Exercise>
    profile: Parameters<typeof withLoads>[1]
    level: SkillLevel
    doseOf: (index: number, exercise: Exercise) => R
  }
): { rows: R[]; was: (R | undefined)[] } {
  const { setup, swaps, restored } = equipment
  const isAdvancedAllowed = allowsAdvanced(profile, level)
  const keep = new Set(rack.homeWeights.keep)
  // The exercise it replaces stays taken: it is the first one Swap offers
  const used = new Set(rows.flatMap((row) => (isWarmupRow(row) ? [] : [row.exerciseId])))
  const loaded = (row: R) => withLoads([row], profile, { setup, rack }, rack.loads)[0]

  /** In place of a weighted one, an exercise without weights is worth more reps. */
  const candidateIn = (index: number, exercise: Exercise) => {
    const row = doseOf(index, exercise)
    return loaded({ ...row, ...(row.isBodyweight && bodyweightRange(row.scaledReps)) })
  }
  const sources = rows.map(
    ({ exercise, equipmentChange }) =>
      exercises.get(equipmentChange?.sourceSlug ?? exercise?.slug ?? '')?._id
  )
  /**
   * The exercises that could take a row's place. One they missed a set of stays
   * in the row it was in: there it comes first, and no other row takes it.
   */
  const candidates = function* (index: number, slugs: readonly string[] = []) {
    const found = slugs.flatMap((slug) => exercises.get(slug) ?? [])
    const isMissedHere = ({ _id }: Exercise) => missedInPlaceOf(rack.loads, _id) === sources[index]
    const ordered = [...found.filter(isMissedHere), ...found.filter((one) => !isMissedHere(one))]
    for (const exercise of ordered) {
      const missedIn = missedInPlaceOf(rack.loads, exercise._id)
      if (missedIn && missedIn !== sources[index] && sources.includes(missedIn)) continue
      if (used.has(exercise._id) || missingGear(exercise, setup).length > 0) continue
      if (!isAdvancedAllowed && restricted(exercise)) continue
      yield candidateIn(index, exercise)
    }
  }

  /** The first one hard enough, else the one that comes closest, and by more than `closerBy`. */
  const harder = (
    index: number,
    now: R & LoadFields,
    slugs = HARDER[now.exercise!.slug],
    closerBy = CLOSER_BY
  ) => {
    const weight = now.targetWeight!
    let best: { row: R & LoadFields; share: number } | undefined
    let least = weight / now.ownedFit!.suggested + closerBy
    for (const row of candidates(index, slugs)) {
      if (!isRecommended(row.exercise!, level)) continue
      if (row.isBodyweight || !row.ownedFit) {
        if (isPushUp(row.exercise!.slug) && weight < PUSH_UPS_UNDER) return row
        continue
      }
      const { suggested } = row.ownedFit
      if (row.targetWeight === undefined || isOverPlan(row)) continue
      if (!misfitOf(row)) return row
      const share = row.targetWeight / suggested
      if (share > least) {
        best = { row, share }
        least = share
      }
    }
    return best?.row
  }

  /** The first one they can do with what they own. */
  const usable = (index: number, now: R & LoadFields) => {
    for (const row of candidates(index, swaps[now.exercise!.slug])) {
      if (!isRecommended(row.exercise!, level)) continue
      const misfit = misfitOf(row)
      if (!isOverPlan(row) && misfit !== 'heavy' && misfit !== 'pair') return row
    }
  }

  /**
   * Up the ladder: past every exercise they did the most reps of with this
   * weight. Any harder one will do then, however little. The last one stays
   * where there is none.
   */
  const climb = (index: number, from: R & LoadFields) => {
    let row = from
    const passed = new Set<string>()
    const done: NonNullable<Ladder['done']> = []
    while (isDone(row, rack.loads.rungs)) {
      const { slug } = row.exercise!
      passed.add(slug)
      const listed = isPushUp(slug) ? harderPushUps(slug) : (HARDER[slug] ?? [])
      const slugs = listed.filter((one) => !passed.has(one))
      const next: (R & LoadFields) | undefined = row.isBodyweight
        ? [...candidates(index, slugs)].find(
            (one) => one.isBodyweight && isRecommended(one.exercise!, level)
          )
        : harder(index, row, slugs, 0)
      if (!next) break
      done.push({ exerciseId: row.exerciseId, weight: row.targetWeight ?? 0 })
      row = next
    }
    return { row, done }
  }

  const was: (R | undefined)[] = []
  const fitted = rows.map((row, index): R => {
    was.push(undefined)
    const { exercise, equipmentChange: swapped } = row
    if (!exercise || isWarmupRow(row) || keep.has(exercise.slug) || swapped?.restored) return row
    const now = loaded(row)
    const why = misfitOf(now)
    const fits = why && (why === 'light' ? harder(index, now) : usable(index, now))
    const { row: top, done } = climb(index, fits ?? now)
    const better = top.exercise!
    if (better._id === exercise._id) return row
    const change: EquipmentChange = {
      // Where gear was missing first, that stays the reason, with the plan's own exercise
      ...(swapped ?? {
        sourceSlug: exercise.slug,
        sourceName: exercise.name,
        missing: [],
        why: why ?? 'light',
      }),
      replacementName: better.name,
      restored: restored.has(index),
    }
    if (change.restored) return { ...row, equipmentChange: change }
    used.add(better._id)
    was[index] = row
    const next = doseOf(index, better)
    return {
      ...next,
      // The row's work stays as long as it was
      scaledSets: row.scaledSets,
      scaledRestSeconds: row.scaledRestSeconds,
      ...(next.isBodyweight && bodyweightRange(next.scaledReps)),
      ...(done.length > 0 && { ladder: { done } }),
      equipmentChange: change,
    }
  })
  return { rows: fitted, was }
}
