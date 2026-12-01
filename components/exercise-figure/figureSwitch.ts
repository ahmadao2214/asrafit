import { useSyncExternalStore } from 'react'

/**
 * Development switch: draw the live exercise figure in the workout. It is off until a
 * developer turns it on from the figure's dev screen, it lasts until the app reloads, and it
 * is always off in a release build, so athletes see no change.
 */
let on = false
const listeners = new Set<() => void>()

const isDev = () => typeof __DEV__ !== 'undefined' && __DEV__

export function isFigureInWorkoutOn(): boolean {
  return isDev() && on
}

export function setFigureInWorkout(value: boolean): void {
  if (on === value) return
  on = value
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useFigureInWorkout(): boolean {
  return useSyncExternalStore(subscribe, isFigureInWorkoutOn, isFigureInWorkoutOn)
}
