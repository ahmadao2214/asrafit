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
  /** The most sets it takes in all, the added ones too. Left out, there is no limit. */
  most?: number
}

type Log<T extends string = string> = readonly ExerciseCompletion<T>[]

/** The sets this phone had before in the row of `record`: in its base, then in what it sent unanswered. */
const earlierSets = <T extends string>(
  record: ExerciseCompletion<T>,
  i: number,
  base: Log<T> | undefined,
  sent: readonly Log<T>[]
) => [
  base?.[i]?.exerciseId === record.exerciseId ? base[i].sets : [],
  ...sent.flatMap((log) => (log[i]?.exerciseId === record.exerciseId ? [log[i].sets] : [])),
]

/** Whether this log has something the server may not have. `sent`: logs on their way, without an answer. */
export const hasUnsaved = (log: Log, base: Log | undefined, sent: readonly Log[] = []) =>
  log.some((record, i) =>
    earlierSets(record, i, base, sent).some(
      (was) =>
        record.sets.some((set, j) => !sameSet(set, was[j])) ||
        was.slice(record.sets.length).some(isLogged)
    )
  )

/** More than this is a slip or a hand-made request. A set done for time can count its seconds as reps. */
const MOST = { weight: 5000, repsCompleted: 10_000, durationSeconds: 86_400, rpe: 10 } as const
/** Places in one exercise, the blank ones too: no athlete gets here. */
const MOST_PLACES = 100
const isPossible = (set: SetData) =>
  (Object.keys(MOST) as (keyof typeof MOST)[]).every((key) => {
    const value = set[key]
    return value === undefined || (value >= 0 && value <= MOST[key])
  })

export function takeLateSets<T extends string>({
  stored,
  log,
  base,
  sent = [],
  rows,
  isFinished,
  mayRepeat,
  mayCorrect = true,
}: {
  stored: readonly ExerciseCompletion<T>[]
  /** The late log, and what it was changed from. An old app doesn't say. */
  log: readonly ExerciseCompletion<T>[]
  base: readonly ExerciseCompletion<T>[] | undefined
  /**
   * Earlier logs of this phone that it had no answer to. A saved set like one of
   * these is its own, so the late log corrects it.
   */
  sent?: readonly (readonly ExerciseCompletion<T>[])[]
  /** One for each record of `stored`. */
  rows: readonly LateRow[]
  /** The workout is over: only what was done counts now, not a skip or a plan. */
  isFinished: boolean
  /** This log may have been taken before, without this phone hearing of it. */
  mayRepeat: boolean
  /** Whether a set that is logged there can still change. An empty one can always be filled. */
  mayCorrect?: boolean
}): {
  exercises: ExerciseCompletion<T>[]
  changed: boolean
  /** The changes to logged sets that couldn't be kept, as `row.set` in the late log. */
  notKept: string[]
  /** Those of `notKept` refused only because corrections are over (`mayCorrect`). */
  tooLate: string[]
} {
  const exercises = [...stored]
  const notKept: string[] = []
  const tooLate: string[] = []
  let changed = false
  const places = alignCompletionsToTemplate(rows, log)

  log.forEach((record, i) => {
    const at = places.indexOf(record)
    const row = at === -1 || rows[at].dropped ? null : rows[at]
    const sameRow = base?.[i]?.exerciseId === record.exerciseId ? base[i] : undefined
    const [was, ...unanswered] = earlierSets(record, i, base, sent)
    const sets = row ? [...stored[at].sets] : []
    let touched = false
    let logged = false
    // An added set that was un-logged leaves its place blank, so the places say little
    const isFull = (index: number) =>
      !!row?.most &&
      index >= row.count &&
      (row.count + sets.slice(row.count).filter(isLogged).length >= row.most ||
        index >= MOST_PLACES)
    const put = (index: number, set: SetData, j: number) => {
      const isThere = isLogged(sets[index])
      const isRefused = isThere ? !mayCorrect : isFull(index)
      if (isRefused || (isLogged(set) && !isPossible(set))) {
        // A set that stays though it was un-logged here is news too
        if (isLogged(set) || isThere) notKept.push(`${i}.${j}`)
        if (isThere && !mayCorrect) tooLate.push(`${i}.${j}`)
        return
      }
      while (sets.length < index) sets.push(EMPTY_SET)
      sets[index] = set
      touched = true
      logged ||= isLogged(set)
    }

    record.sets.forEach((set, j) => {
      const mine = [was[j], ...unanswered.map((earlier) => earlier[j])]
      if (mine.every((one) => sameSet(set, one))) return
      const isNews = isLogged(set) && !sameSet(set, was[j])
      if (!row) {
        if (isNews) notKept.push(`${i}.${j}`)
        return
      }
      const isAdded = j >= row.count && isLogged(set) && !mine.every(isLogged)
      if (j < sets.length && sameSet(set, sets[j]) && (mayRepeat || !isAdded)) return

      /** Added sets like this one. */
      const like = (all: readonly SetData[], one: SetData) =>
        all.slice(row.count).filter((other) => sameSet(other, one)).length
      const isMine = (one: SetData | undefined) => mine.some((earlier) => sameSet(one, earlier))
      // An added set can have another place there than here. One that is like another of this
      // log's own sets is that one
      const isMoved = (one: SetData, index: number) =>
        index >= row.count &&
        isLogged(one) &&
        isMine(one) &&
        like(sets, one) > like(record.sets, one)
      const isInPlace = isMine(sets[j]) && (j < row.count || sameSet(sets[j], was[j]))
      const moved = j < row.count || (isInPlace && isLogged(sets[j])) ? -1 : sets.findIndex(isMoved)
      const place = moved >= 0 ? moved : isInPlace ? j : -1

      if (!isLogged(set)) {
        if (place >= 0 && (!isFinished || isLogged(sets[place]))) put(place, set, j)
        return
      }
      if (place >= 0 && (!isAdded || isLogged(sets[place]))) return put(place, set, j)
      if (j < row.count && !isLogged(sets[j])) return put(j, set, j)
      // A set sent again and one just like it from the other phone look the same. Only then is the
      // second left out
      if (mayRepeat && j >= row.count && like(sets, set) >= like(record.sets.slice(0, j + 1), set))
        return
      if (!isAdded) {
        if (isNews) notKept.push(`${i}.${j}`)
        return
      }
      put(isLogged(sets[j]) ? sets.length : Math.max(j, row.count), set, j)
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
  return { exercises, changed, notKept, tooLate }
}

/**
 * A log this phone kept, taken into the workout as the server takes it. For the
 * screen that opens with it, and for the baseline of one it landed beside: there
 * only the sets the server took are this phone's own to correct.
 */
export const takeKept = <T extends string>(
  stored: readonly ExerciseCompletion<T>[],
  { exercises, base, sent }: Pick<KeptLog, 'exercises' | 'base' | 'sent'>,
  rows: readonly (SectionedExercise & { sets: number; scaledSets?: number })[],
  isFinished = false
) =>
  takeLateSets({
    stored,
    log: exercises as ExerciseCompletion<T>[],
    base: base as ExerciseCompletion<T>[] | undefined,
    sent: sent as ExerciseCompletion<T>[][] | undefined,
    rows: rows.map((row) => ({ ...row, count: row.scaledSets ?? row.sets })),
    isFinished,
    mayRepeat: true,
  })
