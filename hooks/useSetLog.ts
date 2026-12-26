import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react'
import { AppState } from 'react-native'
import { ConvexError } from 'convex/values'
import { mainTemplateIndices } from '../lib/executionOrder'
import { WORKOUT_SET_CONFLICT } from '../lib/sessionSetWrites'
import {
  appendSet,
  canAddSet,
  dropUnloggedExtras,
  logSet as writeSet,
  setsLeftToday,
  withWarmupRecords,
  type ExecutionExercise,
  type ExerciseCompletion,
  type SetData,
  type WarmupRecords,
} from '../lib/workoutExecution'

/** How long the log waits after the last change before it saves. */
export const AUTOSAVE_DELAY_MS = 2000
/** The longest wait between two tries after saves have failed. */
export const AUTOSAVE_RETRY_MAX_MS = 30_000

/** Another device changed the same set. The athlete is asked; sending it again can't help. */
export const isConflict = (error: unknown) =>
  error instanceof ConvexError && error.data?.code === WORKOUT_SET_CONFLICT

const mainExercises = <TId extends string>(
  rows: readonly ExecutionExercise<TId>[] | undefined
): ExecutionExercise<TId>[] => (rows ? mainTemplateIndices(rows).map((index) => rows[index]) : [])

const prescribedSets = (row: Pick<ExecutionExercise, 'sets' | 'scaledSets'>) =>
  row.scaledSets ?? row.sets ?? 1

export interface SetLogSave<TId extends string> {
  exercises: ExerciseCompletion<TId>[]
  exerciseOrder?: number[]
}

/**
 * The set log: what the athlete has logged for each main exercise, and the
 * debounced save that keeps the session up to date.
 *
 * The log holds main exercises only, in template order. The warmup records
 * are kept to one side and put back in every save, so a saved session always
 * lines up with its template.
 */
export function useSetLog<TId extends string>({
  templateExercises,
  setRoom,
  order,
  ready,
  endedRef,
  isOver,
  save,
  onOrderSaved,
}: {
  templateExercises: readonly ExecutionExercise<TId>[] | undefined
  /** Sets the day takes past the prescribed ones, null for no limit. */
  setRoom: number | null
  /**
   * A reorder made here that the server hasn't acknowledged: saved with the
   * sets. Null (or empty) when the server's order stands, so a save leaves
   * it alone and never writes back an order another device replaced.
   */
  order: readonly number[] | null
  /** The log has been loaded from the session; nothing saves before that. */
  ready: boolean
  /** True once the session was completed or paused; nothing saves after that. */
  endedRef: MutableRefObject<boolean>
  /**
   * Whether the server says the session was discarded, here or on another
   * device: it takes no more sets. One finished on another device still takes
   * the sets logged here. Production hides the text of a refused save, so the
   * error can't say it.
   */
  isOver: () => boolean
  /** Saves progress. A rejection is handled here, see `saveNow`. */
  save: (progress: SetLogSave<TId>) => Promise<unknown>
  /** A save that carried `order` succeeded. */
  onOrderSaved?: (order: readonly number[]) => void
}) {
  const [completions, setCompletions] = useState<ExerciseCompletion<TId>[]>([])
  const warmupRef = useRef<WarmupRecords<TId> | null>(null)
  // Per lift, each saved extra points to its current on-screen index.
  // A removed extra keeps its server position until Finish.
  const extraSlots = useRef<number[][]>([])
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  /** The main exercises, in template order (the slots), and the sets prescribed for each. */
  const mains = useMemo(() => mainExercises(templateExercises), [templateExercises])
  const prescribed = useMemo(() => mains.map(prescribedSets), [mains])

  /** `rows`: the exercises `saved` lines up with, when they aren't the ones on screen yet. */
  const load = useCallback(
    (
      saved: ExerciseCompletion<TId>[],
      warmup: WarmupRecords<TId> | null,
      reserved?: number[],
      rows: readonly ExecutionExercise<TId>[] | undefined = templateExercises
    ) => {
      const counts = mainExercises(rows).map(prescribedSets)
      warmupRef.current = warmup
      extraSlots.current = saved.map((row, slot) => {
        const count = counts[slot] ?? row.sets.length
        let visible = count
        const positions = row.sets
          .slice(count)
          .map((set) => (set.completed && !set.skipped ? visible++ : -1))
        while (positions.length + count < (reserved?.[slot] ?? 0)) positions.push(-1)
        return positions
      })
      setCompletions(dropUnloggedExtras(saved, counts) as ExerciseCompletion<TId>[])
    },
    [templateExercises]
  )

  /**
   * The rows changed while the log is open: `saved` is this log on the new
   * ones. A warm-up that is done stays done, and nothing is saved for it.
   */
  const reload = useCallback(
    (
      rows: readonly ExecutionExercise<TId>[],
      saved: ExerciseCompletion<TId>[],
      warmup: WarmupRecords<TId> | null,
      reserved: number[]
    ) => {
      const { done = false, skipped } = warmupRef.current ?? {}
      load(saved, warmup && { ...warmup, done, skipped }, reserved, rows)
    },
    [load]
  )

  const payload = useCallback(
    (main: readonly ExerciseCompletion<TId>[], onlyLooking = false) => {
      const rows = main.map((row, slot) => {
        const count = prescribed[slot] ?? row.sets.length
        const slots = extraSlots.current[slot]
        const positions = onlyLooking && slots ? [...slots] : slots
        if (!positions || (!positions.length && row.sets.length <= count)) return row
        // Only a logged extra needs a slot. Undo before the first save sends nothing.
        for (let i = count; i < row.sets.length; i++) {
          if (!row.sets[i].completed || row.sets[i].skipped || positions.includes(i)) continue
          positions.push(i)
        }
        const sets = row.sets.slice(0, count)
        positions.forEach((index, i) => {
          const set = row.sets[index]
          if (set?.completed && !set.skipped) sets.push(set)
          else {
            // A stale client can still clear this position. Never assign it to a new log.
            positions[i] = -1
            sets.push({ completed: false, skipped: false })
          }
        })
        return {
          ...row,
          sets,
          completed: sets.slice(0, count).every((set) => set.completed || set.skipped),
        }
      })
      return withWarmupRecords(templateExercises, warmupRef.current, rows)
    },
    [templateExercises, prescribed]
  )

  /** Save the log with the unsaved order, if any, and report the order saved. */
  const saveWith = useCallback(
    async (main: readonly ExerciseCompletion<TId>[], pendingOrder: readonly number[] | null) => {
      const exerciseOrder = pendingOrder && pendingOrder.length > 0 ? [...pendingOrder] : undefined
      await save({ exercises: payload(main), exerciseOrder })
      if (exerciseOrder) onOrderSaved?.(exerciseOrder)
    },
    [save, payload, onOrderSaved]
  )

  const cancelPendingSave = useCallback(() => {
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current)
      timeoutRef.current = null
    }
  }, [])

  // Saves failed in a row. One is retried quietly; from the second the athlete is told.
  const failuresRef = useRef(0)
  const [saveFailing, setSaveFailing] = useState(false)
  // What a save sends, read when it runs: a retry sends the log as it stands by
  // then, and a previous save can acknowledge the order while one waits.
  const latestRef = useRef({ completions, order, saveWith })
  latestRef.current = { completions, order, saveWith }

  const unmountedRef = useRef(false)
  const saveNowRef = useRef<() => Promise<void>>(async () => {})

  /** Save after `delay`, in place of any save already waiting. */
  const saveAfter = useCallback(
    (delay: number) => {
      cancelPendingSave()
      timeoutRef.current = setTimeout(() => {
        timeoutRef.current = null
        void saveNowRef.current()
      }, delay)
    },
    [cancelPendingSave]
  )

  /**
   * Save the log as it stands, without waiting. Never rejects: a failed save is
   * tried again, with the sets logged since, until one lands or the session ends.
   */
  const saveNow = useCallback(async () => {
    cancelPendingSave()
    // The session may have ended while the save was waiting
    if (endedRef.current || isOver()) return
    const latest = latestRef.current
    if (latest.completions.length === 0) return
    try {
      await latest.saveWith(latest.completions, latest.order)
      failuresRef.current = 0
      setSaveFailing(false)
    } catch (error) {
      if (isOver() || isConflict(error)) return
      console.error('Failed to save progress')
      failuresRef.current += 1
      if (failuresRef.current > 1) setSaveFailing(true)
      // A newer change already has a save waiting: it carries these sets too
      if (endedRef.current || unmountedRef.current || timeoutRef.current) return
      saveAfter(Math.min(AUTOSAVE_DELAY_MS * 2 ** failuresRef.current, AUTOSAVE_RETRY_MAX_MS))
    }
  }, [endedRef, isOver, cancelPendingSave, saveAfter])
  saveNowRef.current = saveNow

  const autosave = useCallback(() => {
    if (!endedRef.current) saveAfter(AUTOSAVE_DELAY_MS)
  }, [endedRef, saveAfter])

  const armedRef = useRef<{ completions: typeof completions; order: typeof order } | null>(null)
  // A change to the log, or a reorder made here, arms the save. The order
  // going back to null (its save acknowledged) or a waiting save's other
  // inputs changing re-arm it only when something is left to send.
  useEffect(() => {
    if (endedRef.current) return
    if (!ready || completions.length === 0) return
    const last = armedRef.current
    armedRef.current = { completions, order }
    if (last && last.completions === completions && (last.order === order || !order)) return
    autosave()
  }, [completions, order, ready, autosave, endedRef])

  // A save still waiting when the screen goes away (the browser's Back) or the
  // app is put away goes out now: nothing is left later to send it
  useEffect(() => {
    unmountedRef.current = false
    const sendWaiting = () => {
      if (timeoutRef.current) void saveNowRef.current()
    }
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'background') sendWaiting()
    })
    return () => {
      unmountedRef.current = true
      subscription.remove()
      sendWaiting()
    }
  }, [])

  /**
   * The warm-up is done (finished or skipped): from now on saves write its
   * records done, and this saves at once, so leaving before the first set
   * still opens on the first lift next time.
   */
  const finishWarmup = useCallback(
    async (skipped: boolean) => {
      const warmup = warmupRef.current
      if (!warmup || warmup.done) return
      warmupRef.current = { ...warmup, done: true, skipped }
      await saveNow()
    },
    [saveNow]
  )

  /** Write one set of the exercise in `slot` (see `completionSlotAt`). */
  const logSet = useCallback((slot: number | undefined, setIndex: number, data: SetData) => {
    setCompletions((prev) => writeSet(prev, slot, setIndex, data) as ExerciseCompletion<TId>[])
  }, [])

  /** "+ Add set": one open set on the exercise in `slot`, while it and the day have room. */
  const addSet = useCallback(
    (slot: number | undefined, set: SetData) => {
      setCompletions((prev) => {
        if (slot === undefined || !prev[slot] || !mains[slot]) return prev
        const left = setsLeftToday(prev, prescribed, setRoom)
        if (!canAddSet(prev[slot].sets.length, mains[slot], left)) return prev
        return appendSet(prev, slot, set) as ExerciseCompletion<TId>[]
      })
    },
    [mains, prescribed, setRoom]
  )

  /** Drop the added sets left unlogged, on every exercise but the one in `keepSlot`. */
  const dropExtras = useCallback(
    (keepSlot?: number) => {
      const compact = dropUnloggedExtras(completions, prescribed, keepSlot)
      if (compact === completions) return
      completions.forEach((row, slot) => {
        if (row === compact[slot]) return
        const count = prescribed[slot]
        let visible = count
        const next = row.sets.map((set, i) =>
          i >= count && set.completed && !set.skipped ? visible++ : -1
        )
        extraSlots.current[slot] = extraSlots.current[slot].map((index) => next[index] ?? -1)
      })
      setCompletions(compact as ExerciseCompletion<TId>[])
    },
    [completions, prescribed]
  )

  return {
    /** One completion per main exercise, in template order. */
    completions,
    /** Sets prescribed for each slot of `completions`. */
    prescribed,
    load,
    reload,
    logSet,
    addSet,
    dropExtras,
    finishWarmup,
    /** The exercises array to send for the log as it stands. */
    currentPayload: useCallback(() => payload(completions), [payload, completions]),
    /** The same, without giving an added set its place in the session: nothing is sent. */
    lookAtPayload: useCallback(() => payload(completions, true), [payload, completions]),
    cancelPendingSave,
    saveNow,
    /** Saves keep failing: the latest sets are only on this device. */
    saveFailing,
    /** Arm the debounced save again, e.g. after a pause that didn't save. */
    scheduleSave: autosave,
  }
}
