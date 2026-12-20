import type { ExerciseCompletion, SetData } from './workoutExecution'

export const WORKOUT_SET_CONFLICT = 'WORKOUT_SET_CONFLICT'

const EMPTY_SET: SetData = { completed: false, skipped: false }

function sameSet(left = EMPTY_SET, right = EMPTY_SET) {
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
  baseline?: ExerciseCompletion<T>[],
  requiresBaseline = false
): { exercises: ExerciseCompletion<T>[]; wroteSetChanges: boolean } | null {
  const currentRows = occurrences(stored)
  const baseRows = occurrences(baseline ?? [])
  const merged: ExerciseCompletion<T>[] = []
  let wroteSetChanges = false

  for (const proposed of incoming) {
    const current = currentRows.get(proposed.exerciseId)?.shift()
    const base = baseRows.get(proposed.exerciseId)?.shift()
    const sets: (SetData | undefined)[] = []
    const size = Math.max(proposed.sets.length, current?.sets.length ?? 0, base?.sets.length ?? 0)
    for (let index = 0; index < size; index++) {
      const saved = current?.sets[index]
      const next = proposed.sets[index]
      const previous = base?.sets[index]
      if (baseline) {
        if (sameSet(next, previous)) {
          sets.push(saved ?? (sameSet(next) ? next : undefined))
        } else if (sameSet(next, saved)) {
          sets.push(saved ?? next)
        } else if (sameSet(saved, previous)) {
          sets.push(next)
          wroteSetChanges = true
        } else {
          return null
        }
      } else if (sameSet(next) || sameSet(next, saved)) {
        // Whole-log clients can leave placeholders behind a newer log.
        sets.push(saved ?? next)
      } else if (requiresBaseline || !sameSet(saved)) {
        return null
      } else {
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
    } else if (!baseline && !requiresBaseline) {
      notes ??= proposed.notes
    }
    merged.push({
      exerciseId: proposed.exerciseId,
      completed: skipped
        ? proposed.completed || Boolean(current?.completed)
        : savedSets.length > 0 && savedSets.every((set) => set.completed || set.skipped),
      skipped,
      notes,
      sets: savedSets,
    })
  }
  for (const rows of currentRows.values()) merged.push(...rows)
  return { exercises: merged, wroteSetChanges }
}
