import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react'
import { mainTemplateIndices } from '../lib/executionOrder'
import {
  appendSet,
  dropUnloggedExtras,
  logSet as writeSet,
  withWarmupRecords,
  type ExecutionExercise,
  type ExerciseCompletion,
  type SetData,
  type WarmupRecords,
} from '../lib/workoutExecution'

/** How long the log waits after the last change before it saves. */
export const AUTOSAVE_DELAY_MS = 2000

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
  order,
  ready,
  endedRef,
  save,
  onOrderSaved,
}: {
  templateExercises: readonly ExecutionExercise<TId>[] | undefined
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
  /** Saves progress. Rejections are swallowed here, see `autosave`. */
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

  /** Sets prescribed for each main exercise, in template order (the slots). */
  const prescribed = useMemo(
    () =>
      templateExercises
        ? mainTemplateIndices(templateExercises).map((index) => {
            const exercise = templateExercises[index]
            return exercise.scaledSets ?? exercise.sets ?? 1
          })
        : [],
    [templateExercises]
  )

  const load = useCallback(
    (saved: ExerciseCompletion<TId>[], warmup: WarmupRecords<TId> | null, reserved?: number[]) => {
      warmupRef.current = warmup
      extraSlots.current = saved.map((row, slot) => {
        const count = prescribed[slot] ?? row.sets.length
        let visible = count
        const positions = row.sets
          .slice(count)
          .map((set) => (set.completed && !set.skipped ? visible++ : -1))
        while (positions.length + count < (reserved?.[slot] ?? 0)) positions.push(-1)
        return positions
      })
      setCompletions(dropUnloggedExtras(saved, prescribed) as ExerciseCompletion<TId>[])
    },
    [prescribed]
  )

  const payload = useCallback(
    (main: readonly ExerciseCompletion<TId>[]) => {
      const rows = main.map((row, slot) => {
        const count = prescribed[slot] ?? row.sets.length
        const positions = extraSlots.current[slot]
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

  // A previous save can acknowledge the order during the debounce window.
  const armedRef = useRef<{ completions: typeof completions; order: typeof order } | null>(null)
  const autosave = useCallback(() => {
    if (endedRef.current) return
    cancelPendingSave()
    timeoutRef.current = setTimeout(async () => {
      // The session may have ended while the save was waiting
      if (endedRef.current) return
      if (completions.length === 0) return
      try {
        await saveWith(completions, armedRef.current?.order ?? null)
      } catch (error) {
        // "Already completed or abandoned" is expected when the workout ends
        // while a save is in flight
        if (!String(error).includes('completed or abandoned')) {
          console.error('Failed to save progress')
        }
      }
    }, AUTOSAVE_DELAY_MS)
  }, [endedRef, cancelPendingSave, completions, saveWith])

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

  useEffect(() => cancelPendingSave, [cancelPendingSave])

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
      if (endedRef.current || completions.length === 0) return
      cancelPendingSave()
      try {
        await saveWith(completions, order)
      } catch (error) {
        if (!String(error).includes('completed or abandoned')) {
          console.error('Failed to save the warm-up')
        }
        // The next set or pause saves it with everything else
      }
    },
    [endedRef, completions, cancelPendingSave, saveWith, order]
  )

  /** Write one set of the exercise in `slot` (see `completionSlotAt`). */
  const logSet = useCallback((slot: number | undefined, setIndex: number, data: SetData) => {
    setCompletions((prev) => writeSet(prev, slot, setIndex, data) as ExerciseCompletion<TId>[])
  }, [])

  /** "+ Add set": one open set on the exercise in `slot`, up to the cap. */
  const addSet = useCallback(
    (slot: number | undefined, set: SetData) => {
      if (slot === undefined) return
      setCompletions(
        (prev) => appendSet(prev, slot, set, prescribed[slot] ?? 1) as ExerciseCompletion<TId>[]
      )
    },
    [prescribed]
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
    logSet,
    addSet,
    dropExtras,
    finishWarmup,
    /** The exercises array to send for the log as it stands. */
    currentPayload: useCallback(() => payload(completions), [payload, completions]),
    cancelPendingSave,
    /** Arm the debounced save again, e.g. after a pause that didn't save. */
    scheduleSave: autosave,
  }
}
