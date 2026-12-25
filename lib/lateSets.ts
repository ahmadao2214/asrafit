/**
 * Sets that reach a workout late: another phone finished it first, or the app
 * was closed before they were saved. Each logged set is taken where it still
 * fits. Nothing another phone logged is ever written over, and what can't be
 * kept is named, so the athlete is told. Used by the server when a late save
 * arrives, and by the phone when it opens a workout with sets of its own.
 */
import { alignCompletionsToTemplate, type SectionedExercise } from './executionOrder'
import { sameSet } from './sessionSetWrites'
import type { KeptLog } from './keptSets'
import type { ExerciseCompletion, SetData } from './workoutExecution'

const EMPTY_SET: SetData = { completed: false, skipped: false }
const isLogged = (set: SetData | undefined): set is SetData => !!set?.completed && !set.skipped

/** A row of the workout, in the order of its saved records. */
export interface LateRow extends SectionedExercise {
  /** The sets prescribed. Any past them were added by the athlete. */
  count: number
}

/** Whether this log has something its base doesn't: sets the server may not have. */
export const hasUnsaved = (
  log: readonly ExerciseCompletion[],
  base: readonly ExerciseCompletion[] | undefined
) =>
  log.some((record, i) => {
    const was = base?.[i]?.sets ?? []
    return (
      record.sets.some((set, j) => !sameSet(set, was[j])) ||
      was.slice(record.sets.length).some(isLogged)
    )
  })

export function takeLateSets<T extends string>({
  stored,
  log,
  base,
  rows,
  isFinished,
  mayRepeat,
}: {
  stored: readonly ExerciseCompletion<T>[]
  /** The late log, and what it was changed from. An old app doesn't say. */
  log: readonly ExerciseCompletion<T>[]
  base: readonly ExerciseCompletion<T>[] | undefined
  /** One for each record of `stored`. */
  rows: readonly LateRow[]
  /** The workout is over: only what was done counts now, not a skip or a plan. */
  isFinished: boolean
  /** This log may have been taken before, without this phone hearing of it. */
  mayRepeat: boolean
}): {
  exercises: ExerciseCompletion<T>[]
  changed: boolean
  /** The logged sets that couldn't be kept, as `row.set` in the late log. */
  notKept: string[]
} {
  const exercises = [...stored]
  const notKept: string[] = []
  let changed = false
  const places = alignCompletionsToTemplate(rows, log)

  log.forEach((record, i) => {
    const at = places.indexOf(record)
    const row = at === -1 || rows[at].dropped ? null : rows[at]
    const sameRow = base?.[i]?.exerciseId === record.exerciseId ? base[i] : undefined
    const was = sameRow?.sets ?? []
    const sets = row ? [...stored[at].sets] : []
    let touched = false
    let logged = false
    const put = (index: number, set: SetData) => {
      while (sets.length < index) sets.push(EMPTY_SET)
      sets[index] = set
      touched = true
      logged ||= isLogged(set)
    }

    record.sets.forEach((set, j) => {
      if (sameSet(set, was[j])) return
      if (!row) {
        if (isLogged(set)) notKept.push(`${i}.${j}`)
        return
      }
      const isAdded = j >= row.count && isLogged(set) && !isLogged(was[j])
      if (sameSet(set, sets[j]) && (mayRepeat || !isAdded)) return
      const unchangedThere = sameSet(sets[j], was[j])
      if (!isLogged(set)) {
        if (unchangedThere && (!isFinished || isLogged(sets[j]))) put(j, set)
        return
      }
      if (j < row.count) {
        if (!isLogged(sets[j]) || unchangedThere) put(j, set)
        else notKept.push(`${i}.${j}`)
        return
      }
      // An added set has no place of its own: the other phone may have added one too
      if (!isAdded) {
        if (unchangedThere) put(j, set)
        else notKept.push(`${i}.${j}`)
        return
      }
      // A set sent again and one just like it from the other phone look the same. Only then is the
      // second left out
      const like = (all: readonly SetData[]) =>
        all.slice(row.count).filter((other) => sameSet(other, set)).length
      if (mayRepeat && like(sets) >= like(record.sets.slice(0, j + 1))) return
      put(isLogged(sets[j]) ? sets.length : Math.max(j, row.count), set)
    })

    if (!row || !touched) return
    changed = true
    const kept = isFinished
      ? sets.filter((set, j) => j < row.count || set.completed || set.skipped)
      : sets
    const skipped =
      !isFinished && record.skipped !== (sameRow?.skipped ?? false)
        ? record.skipped
        : stored[at].skipped
    exercises[at] = {
      ...stored[at],
      sets: kept,
      skipped: skipped && !logged,
      completed: kept.slice(0, row.count).every((set) => set.completed || set.skipped),
    }
  })
  return { exercises, changed, notKept }
}

/**
 * A log this phone kept, taken into the workout as the server takes it. For the
 * screen that opens with it, and for the baseline of one it landed beside: there
 * only the sets the server took are this phone's own to correct.
 */
export const takeKept = <T extends string>(
  stored: readonly ExerciseCompletion<T>[],
  { exercises, base }: Pick<KeptLog, 'exercises' | 'base'>,
  rows: readonly (SectionedExercise & { sets: number; scaledSets?: number })[],
  isFinished = false
) =>
  takeLateSets({
    stored,
    log: exercises as ExerciseCompletion<T>[],
    base: base as ExerciseCompletion<T>[] | undefined,
    rows: rows.map((row) => ({ ...row, count: row.scaledSets ?? row.sets })),
    isFinished,
    mayRepeat: true,
  })
