/**
 * Workout execution: the pure half of the Execute screen.
 *
 * A session keeps two arrays that must not be confused (see `executionOrder.ts`):
 * completions live in TEMPLATE order, warmup included, and `exerciseOrder`
 * lists the main exercises' template indices in the order the athlete does
 * them. While a workout runs the screen holds only the MAIN completions, one
 * per main exercise in template order; the warmup records are kept to one side
 * and put back when the session is saved.
 */
import {
  alignCompletionsToTemplate,
  isWarmupExercise,
  mainTemplateIndices,
  normalizeExerciseOrder,
  type SectionedExercise,
} from './executionOrder'
import { normalizeTrackedSets, type TrackableSetData } from './workout'

export type SetData = TrackableSetData

export interface ExerciseCompletion<TId extends string = string> {
  exerciseId: TId
  completed: boolean
  skipped: boolean
  notes?: string
  sets: SetData[]
}

/** What the execution logic reads from a template exercise. */
export interface ExecutionExercise<TId extends string = string> extends SectionedExercise {
  exerciseId: TId
  sets: number
  scaledSets?: number
  equipmentSkipped?: boolean
  /** The most sets the athlete's age and experience allow here. Older sessions don't say. */
  mostSets?: number
}

/** The warmup records set aside while the main exercises are logged. */
export interface WarmupRecords<TId extends string = string> {
  indices: Set<number>
  /** The saved warm-up records by template index. A warm-up never saved has none. */
  completions: Map<number, ExerciseCompletion<TId>>
  /** The records of lifts dropped from this workout, by template index. Saved back as they are. */
  dropped: Map<number, ExerciseCompletion<TId>>
  /**
   * The athlete finished or skipped the warm-up. Saves write the warm-up
   * records completed and skipped only from then on, so a session left during
   * the warm-up opens on the warm-up again, and one left after it doesn't.
   */
  done: boolean
  /** Explicit Skip writes skipped, uncompleted sets, distinct from old autosave placeholders. */
  skipped?: boolean
}

export interface ExecutionStart<TId extends string = string> {
  /** One completion per main exercise, in template order. */
  completions: ExerciseCompletion<TId>[]
  /** Template indices of the main exercises, in the athlete's order. Empty for a legacy session. */
  order: number[]
  /** Where to open: the first exercise in the athlete's order that isn't finished. */
  position: number
  warmup: WarmupRecords<TId> | null
  /** A main exercise already has something logged. */
  hasProgress: boolean
  /**
   * The warm-up is behind the athlete: finished, explicitly skipped, or a lift has progress.
   */
  warmupDone: boolean
}

/**
 * Turn a saved session into the state Execute starts from. Saves from earlier
 * builds could be misaligned (reordered positions, or main exercises only), so
 * each saved completion is matched back to its exercise by ID.
 */
export function startExecution<TId extends string>(
  templateExercises: readonly ExecutionExercise<TId>[] | undefined,
  saved: readonly ExerciseCompletion<TId>[],
  savedOrder: readonly number[] | undefined,
  /**
   * The session's `workoutStartedAt` is set by a finished warm-up or a logged set.
   * Older builds also set it on Skip.
   */
  workoutStarted = false
): ExecutionStart<TId> {
  const hasProgress = saved.some((completion) => completion.completed || completion.skipped)

  // Legacy sessions with no template exercises: the saved records are the list
  if (!templateExercises) {
    const firstIncomplete = saved.findIndex(
      (completion) => !completion.completed && !completion.skipped
    )
    return {
      completions: [...saved],
      order: [],
      position: firstIncomplete === -1 ? 0 : firstIncomplete,
      warmup: null,
      hasProgress,
      warmupDone: hasProgress || workoutStarted,
    }
  }

  const aligned = alignCompletionsToTemplate(templateExercises, saved)

  const warmupIndices = new Set(
    templateExercises
      .map((_, index) => index)
      .filter((index) => isWarmupExercise(templateExercises[index]))
  )
  const warmupCompletions = new Map<number, ExerciseCompletion<TId>>()
  for (const index of warmupIndices) {
    const saved = aligned[index]
    if (saved) warmupCompletions.set(index, saved)
  }

  const dropped = new Map<number, ExerciseCompletion<TId>>()
  aligned.forEach((record, index) => {
    if (record && templateExercises[index].dropped && !warmupIndices.has(index)) {
      dropped.set(index, record)
    }
  })

  const mainIndices = mainTemplateIndices(templateExercises)
  const completions = mainIndices.map((index) => {
    const template = templateExercises[index]
    const prescribedSets = template.scaledSets ?? template.sets ?? 1
    const completion: ExerciseCompletion<TId> = aligned[index] ?? {
      exerciseId: template.exerciseId,
      completed: false,
      skipped: false,
      sets: [],
    }
    return { ...completion, sets: normalizeTrackedSets(completion.sets, prescribedSets) }
  })

  // Main-exercise progress only: the warm-up records don't count (see `workoutStarted`)
  const mainHasProgress = completions.some((completion, slot) => {
    if (
      templateExercises[mainIndices[slot]].equipmentSkipped &&
      completion.sets.every((set) => set.skipped)
    )
      return false
    return (
      completion.completed ||
      completion.skipped ||
      completion.sets.some((set) => set.completed || set.skipped)
    )
  })

  // A complete order of the main exercises (repairs truncated or stale saves)
  const order = normalizeExerciseOrder(savedOrder, templateExercises)

  // Older builds autosaved completed-and-skipped rows even during warm-up.
  // Only an explicit Skip has sets marked skipped but not completed.
  const warmupSkipped = Array.from(warmupCompletions).some(
    ([index, row]) =>
      !templateExercises[index].equipmentSkipped &&
      !templateExercises[index].dropped &&
      row.completed &&
      row.skipped &&
      row.sets.some((set) => set.skipped && !set.completed)
  )
  const warmupDone = workoutStarted || mainHasProgress || warmupSkipped

  const slotOf = new Map(mainIndices.map((index, slot) => [index, slot]))
  const firstIncomplete = order.findIndex((index) => {
    const completion = completions[slotOf.get(index) ?? -1]
    return completion && !completion.completed && !completion.skipped
  })

  return {
    completions,
    order,
    position: firstIncomplete === -1 ? 0 : firstIncomplete,
    warmup: {
      indices: warmupIndices,
      completions: warmupCompletions,
      dropped,
      done: warmupDone,
    },
    hasProgress: mainHasProgress,
    warmupDone,
  }
}

/**
 * Position in the athlete's order → slot in the main completions. With no
 * order (a legacy session) the position is the slot.
 */
export function completionSlotAt(
  order: readonly number[],
  templateExercises: readonly SectionedExercise[],
  position: number
): number | undefined {
  if (order.length === 0) return position
  const templateIndex = order[position]
  if (templateIndex === undefined) return undefined
  const slot = mainTemplateIndices(templateExercises).indexOf(templateIndex)
  return slot === -1 ? undefined : slot
}

/**
 * The full exercises array (warmup + main) a save sends, in template order.
 * Once the warm-up is done its records are written completed and skipped (the
 * server reads that as "a warm-up", see `isMainRecord`); before that they are
 * written open, as the session started them.
 */
export function withWarmupRecords<TId extends string>(
  templateExercises: readonly ExecutionExercise<TId>[] | undefined,
  warmup: WarmupRecords<TId> | null,
  mainCompletions: readonly ExerciseCompletion<TId>[]
): ExerciseCompletion<TId>[] {
  if (!warmup || !templateExercises) return [...mainCompletions]
  if (warmup.indices.size + warmup.dropped.size === 0) return [...mainCompletions]

  const full: ExerciseCompletion<TId>[] = []
  let mainIndex = 0
  for (let index = 0; index < templateExercises.length; index++) {
    if (warmup.indices.has(index)) {
      const stored = warmup.completions.get(index)
      const done = warmup.done
      const sets =
        stored && !warmup.skipped
          ? stored.sets
          : Array.from(
              { length: stored?.sets.length || templateExercises[index].sets || 1 },
              () => ({
                completed: done && !warmup.skipped,
                skipped: done,
              })
            )
      full.push({
        exerciseId: templateExercises[index].exerciseId,
        ...stored,
        completed: done,
        skipped: done,
        sets,
      })
    } else if (templateExercises[index].dropped) {
      const record = warmup.dropped.get(index)
      if (record) full.push(record)
    } else if (mainIndex < mainCompletions.length) {
      full.push(mainCompletions[mainIndex++])
    }
  }
  return full
}

/**
 * Write one set. The exercise is completed once every set is completed or
 * skipped, and not before. Returns the same array when the slot doesn't exist.
 */
export function logSet<C extends ExerciseCompletion>(
  completions: readonly C[],
  slot: number | undefined,
  setIndex: number,
  data: SetData
): readonly C[] {
  if (slot === undefined || !completions[slot]) return completions
  const sets = [...completions[slot].sets]
  sets[setIndex] = data
  const updated = [...completions]
  updated[slot] = {
    ...completions[slot],
    sets,
    completed: sets.every((set) => set.completed || set.skipped),
  }
  return updated
}

/**
 * Sets the athlete can add past a lift's prescription ("+ Add set") in a
 * session that doesn't say what the athlete's own limit is. Extra
 * sets count in the log, the review and the totals; they don't change the
 * plan.
 */
export const MAX_EXTRA_SETS = 4

type SetLimit = Pick<ExecutionExercise, 'sets' | 'scaledSets' | 'mostSets'>

const prescribedSetsOf = (row: SetLimit) => Math.max(1, row.scaledSets ?? row.sets ?? 1)

/**
 * "+ Add set" is offered while the lift has room for another set. `leftToday`:
 * the sets the day can still take, null for no limit (`setsLeftToday`).
 */
export function canAddSet(
  setCount: number,
  exercise: SetLimit,
  leftToday: number | null = null
): boolean {
  if (leftToday !== null && leftToday < 1) return false
  return setCount < (exercise.mostSets ?? prescribedSetsOf(exercise) + MAX_EXTRA_SETS)
}

/** What the day still takes after the sets added to these lifts (template order). */
export function setsLeftToday(
  completions: readonly Pick<ExerciseCompletion, 'sets'>[],
  prescribedSets: readonly number[],
  room: number | null
): number | null {
  if (room === null) return null
  return completions.reduce(
    (left, { sets }, slot) =>
      left - Math.max(0, sets.length - (prescribedSets[slot] ?? sets.length)),
    room
  )
}

/**
 * Append one open set to the exercise in `slot`. The exercise is no longer
 * completed: the new set is in hand. Returns the same array when the slot
 * doesn't exist.
 */
export function appendSet<C extends ExerciseCompletion>(
  completions: readonly C[],
  slot: number | undefined,
  set: SetData
): readonly C[] {
  if (slot === undefined || !completions[slot]) return completions
  const current = completions[slot]
  const updated = [...completions]
  updated[slot] = { ...current, sets: [...current.sets, set], completed: false }
  return updated
}

/**
 * One exercise without the extra sets the athlete added and didn't log (sets
 * past the prescription that aren't logged), so an added set left undone
 * never makes the lift read Partial or holds up the finish. The exercise is
 * completed again once what is left is all done or skipped. Returns the same
 * completion when there is nothing to drop.
 */
export function withoutUnloggedExtras<C extends ExerciseCompletion>(
  completion: C,
  prescribedSets: number | undefined
): C {
  if (prescribedSets === undefined) return completion
  const keep = Math.max(1, prescribedSets)
  if (completion.sets.length <= keep) return completion
  const sets = completion.sets.filter(
    (set, index) => index < keep || (set.completed && !set.skipped)
  )
  if (sets.length === completion.sets.length) return completion
  return {
    ...completion,
    sets,
    completed: sets.every((set) => set.completed || set.skipped),
  }
}

/**
 * `withoutUnloggedExtras` over the main completions (template order), each
 * against its own prescription, except the exercise in `keepSlot` (the one in
 * hand, whose added set is still to come). Returns the same array when
 * nothing changed.
 */
export function dropUnloggedExtras<C extends ExerciseCompletion>(
  completions: readonly C[],
  prescribedSets: readonly (number | undefined)[],
  keepSlot?: number
): readonly C[] {
  let changed = false
  const updated = completions.map((completion, slot) => {
    if (slot === keepSlot) return completion
    const next = withoutUnloggedExtras(completion, prescribedSets[slot])
    if (next !== completion) changed = true
    return next
  })
  return changed ? updated : completions
}

/**
 * Move an upcoming exercise in the athlete's order. Only what comes after the
 * current exercise can move, and only to a place after it. Returns the same
 * array when the move isn't allowed.
 */
export function moveUpcoming(
  order: readonly number[],
  fromPosition: number,
  toPosition: number,
  currentPosition: number
): readonly number[] {
  if (fromPosition <= currentPosition || toPosition <= currentPosition) return order
  if (fromPosition < 0 || toPosition < 0) return order
  if (fromPosition >= order.length || toPosition >= order.length) return order
  const updated = [...order]
  const [moved] = updated.splice(fromPosition, 1)
  updated.splice(toPosition, 0, moved)
  return updated
}

/** The main exercises in the athlete's order. With no order, the template's main exercises. */
export function orderedMainExercises<E extends SectionedExercise>(
  templateExercises: readonly E[],
  order: readonly number[]
): E[] {
  if (order.length === 0) {
    return mainTemplateIndices(templateExercises).map((index) => templateExercises[index])
  }
  return order
    .map((index) => templateExercises[index])
    .filter((exercise): exercise is E => exercise != null && !isWarmupExercise(exercise))
}

/** The warm-up steps in the workout, in template order. */
export function warmupExercises<E extends SectionedExercise>(templateExercises: readonly E[]): E[] {
  return templateExercises.filter((exercise) => isWarmupExercise(exercise) && !exercise.dropped)
}

/** "1:14" from 74 seconds. Minutes are not padded and not capped at an hour. */
export function formatClock(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds))
  return `${Math.floor(whole / 60)}:${(whole % 60).toString().padStart(2, '0')}`
}

/** What a session adds up to: exercises finished and sets actually done. */
export function sessionTotals(completions: readonly ExerciseCompletion[]): {
  exercisesCompleted: number
  setsLogged: number
} {
  return {
    exercisesCompleted: completions.filter(
      (completion) => completion.completed && completion.sets.some((set) => !set.skipped)
    ).length,
    setsLogged: completions.reduce(
      (total, completion) =>
        total + completion.sets.filter((set) => set.completed && !set.skipped).length,
      0
    ),
  }
}

export interface PreviousSet {
  repsCompleted?: number
  weight?: number
  completed: boolean
  skipped: boolean
}

/** The sets logged for one exercise the last time this workout was completed. */
export function previousSetsFor(
  lastExercises:
    | readonly { exerciseId: string; sets?: readonly PreviousSet[] }[]
    | undefined
    | null,
  exerciseId: string | undefined
): PreviousSet[] | undefined {
  if (!lastExercises || exerciseId === undefined) return undefined
  const previous = lastExercises.find(
    (exercise) => String(exercise.exerciseId) === String(exerciseId)
  )
  if (!previous?.sets) return undefined
  return previous.sets.map((set) => ({
    repsCompleted: set.repsCompleted,
    weight: set.weight,
    completed: set.completed,
    skipped: set.skipped,
  }))
}

/**
 * An order saved elsewhere, taken while the workout is open: the lift in hand
 * stays in hand, wherever the new order puts it. Logged sets live in template
 * order, so they need no moving. Null when there is no order to take (a
 * legacy session runs without one).
 */
export function adoptOrderKeepingLift(
  currentOrder: readonly number[],
  currentPosition: number,
  remoteOrder: readonly number[]
): { order: number[]; position: number } | null {
  if (remoteOrder.length === 0) return null
  const inHand = currentOrder[currentPosition]
  const found = inHand === undefined ? -1 : remoteOrder.indexOf(inHand)
  const position =
    found !== -1 ? found : Math.min(Math.max(0, currentPosition), remoteOrder.length - 1)
  return { order: [...remoteOrder], position }
}
