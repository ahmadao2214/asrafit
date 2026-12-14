import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { SectionedExercise } from '../lib/executionOrder'
import { moveUpcoming, orderedMainExercises } from '../lib/workoutExecution'

/**
 * The exercise queue: the order the athlete does the main exercises in, and
 * which one is in hand. Only the order moves when the athlete reorders;
 * completions stay in template order (`useSetLog`).
 */
export function useExerciseQueue<E extends SectionedExercise>(templateExercises: readonly E[]) {
  const [order, setOrder] = useState<number[]>([])
  const [position, setPosition] = useState(0)

  // Gesture handlers are built once, so they read the live values from refs
  const positionRef = useRef(position)
  const countRef = useRef(0)
  useEffect(() => {
    positionRef.current = position
  }, [position])

  // order is normalized on load: every main exercise once, by template index
  const exercises = useMemo(
    () => orderedMainExercises(templateExercises, order),
    [templateExercises, order]
  )

  // Follow the list actually shown, so the bounds hold even when a stale order
  // names fewer exercises than were loaded
  useEffect(() => {
    if (exercises.length > 0) countRef.current = exercises.length
  }, [exercises.length])

  /** Seed the queue from a saved session. */
  const load = useCallback(
    (savedOrder: readonly number[], startPosition: number, count: number) => {
      setOrder([...savedOrder])
      setPosition(startPosition)
      countRef.current = count
    },
    []
  )

  const goTo = useCallback((next: number) => setPosition(next), [])

  /** One back. False at the first exercise. */
  const stepBack = useCallback((): boolean => {
    if (positionRef.current <= 0) return false
    setPosition((prev) => Math.max(0, prev - 1))
    return true
  }, [])

  /** One on. False at the last exercise, where the workout is finished instead. */
  const stepForward = useCallback((): boolean => {
    if (positionRef.current >= countRef.current - 1) return false
    setPosition((prev) => Math.min(countRef.current - 1, prev + 1))
    return true
  }, [])

  /** Move an upcoming exercise. False when the move isn't allowed. */
  const reorder = useCallback(
    (fromPosition: number, toPosition: number): boolean => {
      if (moveUpcoming(order, fromPosition, toPosition, positionRef.current) === order) return false
      setOrder((prev) => [...moveUpcoming(prev, fromPosition, toPosition, positionRef.current)])
      return true
    },
    [order]
  )

  return {
    /** Template indices of the main exercises, in the athlete's order. */
    order,
    /** Index into `exercises` of the one in hand. */
    position,
    /** The main exercises in the athlete's order. */
    exercises,
    current: exercises[position] as E | undefined,
    isLast: position === exercises.length - 1,
    load,
    goTo,
    stepBack,
    stepForward,
    reorder,
  }
}
