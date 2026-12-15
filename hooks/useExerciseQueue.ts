import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { SectionedExercise } from '../lib/executionOrder'
import { adoptOrderKeepingLift, moveUpcoming, orderedMainExercises } from '../lib/workoutExecution'

const sameOrder = (a: readonly number[], b: readonly number[]) =>
  a.length === b.length && a.every((index, i) => index === b[i])

/**
 * The exercise queue: the order the athlete does the main exercises in, and
 * which one is in hand. Only the order moves when the athlete reorders;
 * completions stay in template order (`useSetLog`).
 */
export function useExerciseQueue<E extends SectionedExercise>(templateExercises: readonly E[]) {
  const [order, setOrder] = useState<number[]>([])
  const [position, setPosition] = useState(0)
  /**
   * The order the athlete chose here and the server hasn't acknowledged yet:
   * the only order a save sends. null when the server's order stands.
   */
  const [unsavedOrder, setUnsavedOrder] = useState<number[] | null>(null)

  // Gesture handlers are built once, so they read the live values from refs
  const positionRef = useRef(position)
  const orderRef = useRef(order)
  const unsavedRef = useRef(unsavedOrder)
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
      orderRef.current = [...savedOrder]
      unsavedRef.current = null
      setOrder(orderRef.current)
      setUnsavedOrder(null)
      setPosition(startPosition)
      positionRef.current = startPosition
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
  const reorder = useCallback((fromPosition: number, toPosition: number): boolean => {
    const moved = moveUpcoming(orderRef.current, fromPosition, toPosition, positionRef.current)
    if (moved === orderRef.current) return false
    orderRef.current = [...moved]
    unsavedRef.current = orderRef.current
    setOrder(orderRef.current)
    setUnsavedOrder(orderRef.current)
    return true
  }, [])

  /**
   * Take an order saved elsewhere (another device, chat) while this screen is
   * open, keeping the lift in hand. Ignored while a reorder made here waits
   * for its save: that save writes it over the server's. True when the queue
   * changed.
   */
  const adopt = useCallback((remoteOrder: readonly number[]): boolean => {
    if (unsavedRef.current) return false
    const adopted = adoptOrderKeepingLift(orderRef.current, positionRef.current, remoteOrder)
    if (!adopted || sameOrder(adopted.order, orderRef.current)) return false
    orderRef.current = adopted.order
    positionRef.current = adopted.position
    setOrder(adopted.order)
    setPosition(adopted.position)
    return true
  }, [])

  /** A save that sent `savedOrder` succeeded: the server has it, unless the athlete moved on. */
  const acknowledge = useCallback((savedOrder: readonly number[]) => {
    if (!unsavedRef.current || !sameOrder(unsavedRef.current, savedOrder)) return
    unsavedRef.current = null
    setUnsavedOrder(null)
  }, [])

  return {
    /** Template indices of the main exercises, in the athlete's order. */
    order,
    /** A reorder made here that no save has acknowledged; null when the server's order stands. */
    unsavedOrder,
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
    adopt,
    acknowledge,
  }
}
