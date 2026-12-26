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
export function useExerciseQueue<E extends SectionedExercise & { equipmentSkipped?: boolean }>(
  templateExercises: readonly E[]
) {
  const [order, setOrder] = useState<number[]>([])
  const [position, setPosition] = useState(0)
  /**
   * The order the athlete chose here and the server hasn't acknowledged yet:
   * the only order a save sends. null when the server's order stands.
   */
  const [unsavedOrder, setUnsavedOrder] = useState<number[] | null>(null)
  /** Exercises before the one in hand that have open sets again: Next leads back before Finish. */
  const [behind, setBehind] = useState<readonly number[]>([])

  // Gesture handlers are built once, so they read the live values from refs
  const positionRef = useRef(position)
  const orderRef = useRef(order)
  const unsavedRef = useRef(unsavedOrder)
  useEffect(() => {
    positionRef.current = position
  }, [position])

  // order is normalized on load: every main exercise once, by template index
  const exercises = useMemo(
    () => orderedMainExercises(templateExercises, order),
    [templateExercises, order]
  )

  /** Seed the queue from a saved session. */
  const load = useCallback((savedOrder: readonly number[], startPosition: number) => {
    orderRef.current = [...savedOrder]
    unsavedRef.current = null
    setOrder(orderRef.current)
    setUnsavedOrder(null)
    setBehind([])
    setPosition(startPosition)
    positionRef.current = startPosition
  }, [])

  const goTo = useCallback((next: number) => setPosition(next), [])

  // Swipes, accessibility actions and Next all follow the same remaining lifts.
  const inHand = order[position]
  if (behind.includes(inHand)) setBehind(behind.filter((index) => index !== inHand))
  const ahead = exercises.findIndex((row, i) => i > position && !row.equipmentSkipped)
  const next =
    ahead >= 0 ? ahead : order.findIndex((index, i) => i < position && behind.includes(index))
  let previous = position - 1
  while (previous >= 0 && exercises[previous]?.equipmentSkipped) previous--
  const stepBack = useCallback(() => {
    if (previous < 0) return false
    setPosition(previous)
    return true
  }, [previous])
  const stepForward = useCallback(() => {
    if (next < 0) return false
    setPosition(next)
    return true
  }, [next])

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

  /**
   * The exercises themselves changed: their new order, with the lift in hand
   * kept in hand. Taken out, the one after it is. One ahead of it that joined,
   * as before the cooldown, or was over and has open sets again (`reopened`),
   * comes first, or after the last one when the athlete is in the middle of a
   * lift (`stays`): nothing else would lead back to it. One `skipped` for its
   * equipment is passed by, unless that is all there is. A reorder made here
   * is part of `next` already.
   */
  const replace = useCallback(
    (
      next: readonly number[],
      reopened: readonly number[],
      stays: boolean,
      skipped: readonly number[] = []
    ) => {
      const inHand = orderRef.current[positionRef.current]
      const upcoming = orderRef.current.slice(positionRef.current)
      const open = next.filter((index) => index === inHand || !skipped.includes(index))
      const places = open.length > 0 ? open : next
      const at = next.indexOf(upcoming.find((index) => places.includes(index)) ?? inHand)
      const isNewWork = (index: number) =>
        !orderRef.current.includes(index) || reopened.includes(index)
      const newWork = next.filter((index, i) => (at < 0 || i < at) && isNewWork(index))
      // With nothing left to stay on, the new work is next
      const isStaying = stays && at >= 0
      const back = isStaying || newWork.length === 0 ? -1 : next.indexOf(newWork[0])
      if (isStaying) setBehind((was) => [...was, ...newWork])
      orderRef.current = [...next]
      positionRef.current =
        back >= 0 ? back : at >= 0 ? at : Math.max(0, next.indexOf(places[places.length - 1]))
      if (unsavedRef.current) unsavedRef.current = orderRef.current
      setOrder(orderRef.current)
      setUnsavedOrder(unsavedRef.current)
      setPosition(positionRef.current)
    },
    []
  )

  /**
   * A save that sent `savedOrder` succeeded: the server has it, unless the athlete moved on.
   * True when a move was waiting for it.
   */
  const acknowledge = useCallback((savedOrder: readonly number[]): boolean => {
    if (!unsavedRef.current || !sameOrder(unsavedRef.current, savedOrder)) return false
    unsavedRef.current = null
    setUnsavedOrder(null)
    return true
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
    isFirst: previous < 0,
    isLast: next < 0,
    /** The position Next goes to, -1 after the last. */
    next,
    load,
    goTo,
    stepBack,
    stepForward,
    reorder,
    adopt,
    replace,
    acknowledge,
  }
}
