/**
 * Changing a workout after it started. The started rows become the same
 * `Workout` and `Draft` the workout screen edits, so every rule is the one it
 * has there (lib/workoutDraft.ts). Two things are new: a logged set is never
 * lost, and the log has to follow the rows. Pure: no clock, no storage.
 *
 * A row's position in the session is its name here. Positions never move.
 */
import {
  mainRows,
  rowsOf,
  type Draft,
  type DraftRow,
  type Hand,
  type HandAdded,
  type HandRow,
  type PlacedRow,
  type Workout,
} from './workoutDraft'
import type { EquipmentSetup } from './trainingEquipment'
import type { ExerciseCompletion, SetData } from './workoutExecution'

/** A main row of a started workout. */
export interface StartedRow {
  /** As planned, with the exercise that is in it now. Its id is its position. */
  planned: PlacedRow
  sets: number
  restSeconds: number
  /** Not in the plan: the athlete or the dial added it. */
  joined: boolean
  dropped: boolean
}

export const rowId = (position: number) => String(position)

/** What a started workout is now, as a draft. */
export function startedDraft(
  rows: readonly StartedRow[],
  place: EquipmentSetup,
  order: readonly number[]
): Draft {
  const own: Record<string, HandRow> = {}
  const added: HandAdded[] = []
  for (const { planned, sets, restSeconds, joined, dropped } of rows) {
    const { id, slug } = planned
    if (joined) {
      if (!dropped) added.push({ id, slug, sets, restSeconds })
      continue
    }
    const row: HandRow = dropped
      ? { removed: true }
      : {
          ...(sets !== planned.sets && { sets: { n: sets, held: true } }),
          ...(restSeconds !== planned.restSeconds && { rest: { n: restSeconds, held: true } }),
        }
    if (Object.keys(row).length > 0) own[id] = row
  }
  const hand: Hand = { rows: own, added, never: [] }
  return { place, time: { is: 'plan' }, hand, order: order.map(rowId) }
}

/**
 * Which numbers of a row the athlete changed since Edit opened. A started workout
 * doesn't keep who set what before that: the clock can have taken a set away.
 */
export const changedSince = (opened: readonly DraftRow[], row: DraftRow) => {
  const was = opened.find((one) => one.id === row.id)
  return { sets: row.sets !== was?.sets, rest: !!was && row.restSeconds !== was.restSeconds }
}

const isTouched = (set: SetData) => set.completed || set.skipped

/** How many sets a row has to keep: up to the last one logged or skipped. */
export const touchedSets = (record: Pick<ExerciseCompletion, 'sets'> | undefined) =>
  (record?.sets.findLastIndex(isTouched) ?? -1) + 1

type OpenRow = {
  dropped?: boolean
  equipmentSkipped?: boolean
  sets?: number
  scaledSets?: number
}

/** Skipped at Start for its equipment, and nothing done since: it can still change. */
export const isSkippedAtStart = (
  row: OpenRow | undefined,
  record: Pick<ExerciseCompletion, 'sets'> | undefined
) => !!row?.equipmentSkipped && !record?.sets.some((set) => set.completed && !set.skipped)

/** What was done to one row since `base`, undone. */
export function withoutChanges(base: Draft, draft: Draft, id: string): Draft {
  const { [id]: _changed, ...others } = draft.hand.rows
  const own = base.hand.rows[id]
  return {
    ...draft,
    hand: {
      ...draft.hand,
      rows: own ? { ...others, [id]: own } : others,
      added: draft.hand.added.map(
        (row) => (row.id === id && base.hand.added.find((was) => was.id === id)) || row
      ),
    },
  }
}

export type SetMark = 'logged' | 'skipped' | 'open'

export const setMarks = (sets: readonly SetData[]): SetMark[] =>
  sets.map((set) => (set.skipped ? 'skipped' : set.completed ? 'logged' : 'open'))

/** The sets each row has to keep: what the server knows of, and what is logged here since. */
export const keptSets = (
  known: Workout['logged'] = {},
  marks: Readonly<Record<string, readonly SetMark[]>>
): Record<string, number> =>
  Object.fromEntries(
    [...new Set([...Object.keys(known), ...Object.keys(marks)])].flatMap((id) => {
      const here = (marks[id] ?? []).findLastIndex((mark) => mark !== 'open') + 1
      const sets = marks[id] ? here : known[id]
      return sets > 0 ? [[id, sets] as const] : []
    })
  )

/** How far a row with this many sets is. */
export function rowProgress(marks: readonly SetMark[] | undefined, sets: number) {
  const all = Array.from({ length: Math.max(sets, marks?.length ?? 0) }, (_, i) => marks?.[i])
  const isDone = sets > 0 && all.slice(0, sets).every((mark) => mark && mark !== 'open')
  const skipped = all.filter((mark) => mark === 'skipped').length
  return {
    isBegun: !!marks?.some((mark) => mark !== 'open'),
    isDone,
    skipped,
    /** The skipped ones are the last. */
    isLastSkipped: skipped > 0 && all.slice(-skipped).every((mark) => mark === 'skipped'),
    isAllSkipped: skipped > 0 && skipped === all.length,
  }
}

/** Whether these edits would take away a set that is logged. */
export function losesLog(workout: Workout, from: Draft, to: Draft): boolean {
  const before = new Map(rowsOf(workout, from).map((row) => [row.id, row]))
  const after = new Map(mainRows(rowsOf(workout, to)).map((row) => [row.id, row]))
  return Object.entries(workout.logged ?? {}).some(([id, sets]) => {
    const was = before.get(id)
    if (!was || was.removed || sets === 0) return false
    const is = after.get(id)
    // More sets logged than the row has is how it already was
    return !is || is.slug !== was.slug || is.sets < Math.min(sets, was.sets)
  })
}

/** What one row of a started workout becomes. Rows that stay as they are aren't here. */
export type RowChange =
  | { is: 'dropped'; position: number }
  /** Another exercise, or one back in the workout: it starts with an empty log. */
  | { is: 'new'; position: number; row: DraftRow }
  | { is: 'resized'; position: number; row: DraftRow }

/** The rows that differ, and the order. New rows get the next positions. */
export function rowChanges(
  workout: Workout,
  from: Draft,
  to: Draft,
  rowCount: number
): { changes: RowChange[]; order: number[] } {
  const before = mainRows(rowsOf(workout, from))
  const after = mainRows(rowsOf(workout, to))
  const was = new Map(before.map((row) => [row.id, row]))
  const at = new Map<string, number>()
  const changes: RowChange[] = []

  let next = rowCount
  for (const row of after) {
    const old = was.get(row.id)
    // A name the session has is a position. Any other is a row that joins now
    const isKnown = !!old || row.from === 'plan'
    const position = isKnown ? Number(row.id) : next++
    at.set(row.id, position)
    if (!old || old.slug !== row.slug) changes.push({ is: 'new', position, row })
    else if (old.sets !== row.sets || old.restSeconds !== row.restSeconds) {
      changes.push({ is: 'resized', position, row })
    }
  }
  for (const row of before) {
    if (!at.has(row.id)) changes.push({ is: 'dropped', position: Number(row.id) })
  }
  return { changes, order: after.map((row) => at.get(row.id)!) }
}

const isSameSet = (a: SetData | undefined, b: SetData | undefined) =>
  !!a?.completed === !!b?.completed &&
  !!a?.skipped === !!b?.skipped &&
  a?.repsCompleted === b?.repsCompleted &&
  a?.durationSeconds === b?.durationSeconds &&
  a?.weight === b?.weight &&
  a?.rpe === b?.rpe

const isSameLog = (a: ExerciseCompletion, b: ExerciseCompletion | undefined) =>
  Array.from({ length: Math.max(a.sets.length, b?.sets.length ?? 0) }).every((_, i) =>
    isSameSet(a.sets[i], b?.sets[i])
  )

/**
 * A log written on older rows, put on the rows there are now. A row that holds
 * another exercise since, or joined since, keeps what `now` has. Null when the
 * log has something new for an exercise that is gone: that can't be placed.
 */
export function ontoRows<T extends string>(
  log: readonly ExerciseCompletion<T>[],
  now: readonly ExerciseCompletion<T>[],
  /** What the log was changed from. */
  base: readonly ExerciseCompletion<T>[] | undefined
): ExerciseCompletion<T>[] | null {
  if (log.length > now.length) return null
  for (const [i, record] of log.entries()) {
    if (record.exerciseId !== now[i].exerciseId && !(base && isSameLog(record, base[i])))
      return null
  }
  return now.map((record, i) => (log[i]?.exerciseId === record.exerciseId ? log[i] : record))
}

/**
 * What an open workout does when its rows change under it: its own log and the
 * last one it saved, both on the new rows. `fresh`: the positions that start
 * over. `reopened`: those with an open set now that were finished, or skipped for
 * their equipment. `lost`: a set logged here was for an exercise that is gone.
 */
export function followRows<T extends string>({
  log,
  base,
  stored,
  was,
  now,
}: {
  log: readonly ExerciseCompletion<T>[]
  base: readonly ExerciseCompletion<T>[] | undefined
  /** The session's log on the new rows. */
  stored: readonly ExerciseCompletion<T>[]
  was: readonly OpenRow[]
  now: readonly OpenRow[]
}) {
  // A row taken out or put back starts over, like one with another exercise
  const isSameRow = (record: ExerciseCompletion<T> | undefined, i: number) =>
    record?.exerciseId === stored[i].exerciseId &&
    !!was[i]?.dropped === !!now[i]?.dropped &&
    (!!now[i]?.equipmentSkipped || !isSkippedAtStart(was[i], record))
  const onto = (records: readonly ExerciseCompletion<T>[] = []) =>
    stored.map((record, i) => {
      const own = records[i]
      if (!isSameRow(own, i)) return record
      if (own.skipped) return own
      // Finished is about the row's sets as they are now. The log can have more: an extra one
      // that was cleared keeps its place
      const count = now[i]?.scaledSets ?? now[i]?.sets ?? record.sets.length
      const sets = Array.from({ length: count }, (_, set) => own.sets[set])
      return { ...own, completed: sets.every((set) => !!set && isTouched(set)) }
    })
  const moved = onto(log)
  return {
    log: moved,
    base: onto(base),
    reopened: moved.flatMap((record, i) => {
      const wasOver = was[i]?.equipmentSkipped || (isSameRow(log[i], i) && log[i].completed)
      return wasOver && !now[i]?.equipmentSkipped && !record.completed ? [i] : []
    }),
    fresh: stored.flatMap((_, i) => (isSameRow(log[i], i) ? [] : [i])),
    lost: log.some((record, i) => !isSameRow(record, i) && !isSameLog(record, base?.[i])),
  }
}
