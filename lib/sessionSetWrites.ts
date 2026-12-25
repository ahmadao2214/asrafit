import { withoutUnloggedExtras, type ExerciseCompletion, type SetData } from './workoutExecution'

export const WORKOUT_SET_CONFLICT = 'WORKOUT_SET_CONFLICT'

const EMPTY_SET: SetData = { completed: false, skipped: false }

export function sameSet(left = EMPTY_SET, right = EMPTY_SET) {
  return (
    left.completed === right.completed &&
    left.skipped === right.skipped &&
    left.repsCompleted === right.repsCompleted &&
    left.durationSeconds === right.durationSeconds &&
    left.weight === right.weight &&
    left.rpe === right.rpe
  )
}

/** Match occurrences in template order, even if an older client reordered distinct exercises. */
function occurrences<T extends string>(rows: ExerciseCompletion<T>[]) {
  const byId = new Map<T, ExerciseCompletion<T>[]>()
  for (const row of rows) {
    const list = byId.get(row.exerciseId) ?? []
    list.push(row)
    byId.set(row.exerciseId, list)
  }
  return byId
}

export function mergeSessionLog<T extends string>(
  stored: ExerciseCompletion<T>[],
  incoming: ExerciseCompletion<T>[],
  baseline: ExerciseCompletion<T>[] | undefined,
  protectedByRow: ReadonlyMap<ExerciseCompletion<T>, number[]>,
  prescribed: ReadonlyMap<ExerciseCompletion<T>, number>
): { exercises: ExerciseCompletion<T>[]; setLogProtectedSets?: number[][] } | null {
  const currentRows = occurrences(stored)
  const baseRows = occurrences(baseline ?? [])
  const exercises: ExerciseCompletion<T>[] = []
  const setLogProtectedSets: number[][] = []

  for (const proposed of incoming) {
    const current = currentRows.get(proposed.exerciseId)?.shift()
    const base = baseRows.get(proposed.exerciseId)?.shift()
    const protectedSets = new Set(current && protectedByRow.get(current))
    const count = current && prescribed.get(current)
    // Installed clients compact cleared extras before saving. An exact replay
    // of the remaining sets changes nothing, so retain the original positions.
    let submitted = proposed.sets
    if (!baseline && current && protectedSets.size && submitted.length < current.sets.length) {
      const compact = withoutUnloggedExtras(current, count).sets
      if (
        compact.length === submitted.length &&
        compact.every((set, i) => sameSet(set, submitted[i]))
      ) {
        submitted = current.sets
      }
    }
    const sets: (SetData | undefined)[] = []
    const size = Math.max(submitted.length, current?.sets.length ?? 0, base?.sets.length ?? 0)
    for (let index = 0; index < size; index++) {
      const saved = current?.sets[index]
      const next = submitted[index]
      const previous = base?.sets[index]
      // An omitted entry is not an edit. Clearing requires an explicit empty set.
      if (!next || sameSet(next, saved)) {
        // A prescribed set has a shared position. For an extra, matching reps
        // alone cannot tell whether this device saw the other device's log.
        if (
          baseline &&
          next?.completed &&
          !next.skipped &&
          (!previous?.completed || previous.skipped)
        ) {
          if (count === undefined || index >= count) return null
        }
        sets.push(saved ?? next)
      } else if (sameSet(next, baseline ? previous : undefined)) {
        sets.push(saved)
      } else if (baseline) {
        // Logging a set that was opened again elsewhere since it was skipped loses nothing
        const isOpenAgain = !!previous?.skipped && sameSet(saved)
        if (!sameSet(saved, previous) && !(isOpenAgain && next?.completed && !next.skipped)) {
          return null
        }
        // Even a device opened before the first add must append past cleared extras.
        if (protectedSets.has(index) && (count === undefined || index >= count)) return null
        sets.push(next)
        if (!sameSet(saved) && !next?.completed && !next?.skipped) protectedSets.add(index)
      } else {
        // A whole-log client can log a planned set or fill a new slot. An
        // un-logged set requires a baseline to distinguish a new log from a replay.
        if (protectedSets.has(index) || saved?.completed || saved?.skipped) return null
        if (!sameSet(saved) && !next?.completed && !next?.skipped) return null
        sets.push(next)
      }
    }
    while (sets.length && sets.at(-1) === undefined) sets.pop()
    const savedSets = sets.map((set) => set ?? EMPTY_SET)
    const skipped =
      baseline && proposed.skipped === (base?.skipped ?? false)
        ? (current?.skipped ?? proposed.skipped)
        : proposed.skipped || (!baseline && Boolean(current?.skipped))
    let notes = current?.notes
    if (baseline && proposed.notes !== base?.notes) {
      if (notes !== base?.notes && notes !== proposed.notes) return null
      notes = proposed.notes
    } else if (!baseline) {
      notes ??= proposed.notes
    }
    exercises.push({
      exerciseId: proposed.exerciseId,
      completed: skipped
        ? proposed.completed || Boolean(current?.completed)
        : savedSets.length > 0 && savedSets.every((set) => set.completed || set.skipped),
      skipped,
      notes,
      sets: savedSets,
    })
    setLogProtectedSets.push([...protectedSets])
  }
  for (const rows of currentRows.values()) {
    for (const row of rows) {
      exercises.push(row)
      setLogProtectedSets.push(protectedByRow.get(row) ?? [])
    }
  }
  return {
    exercises,
    setLogProtectedSets: setLogProtectedSets.some((indices) => indices.length)
      ? setLogProtectedSets
      : undefined,
  }
}
