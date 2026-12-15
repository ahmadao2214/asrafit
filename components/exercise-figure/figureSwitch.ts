import { useSyncExternalStore } from 'react'
import { teachingClipForSlug } from '../../lib/exerciseFigure/clips'
import { loadWebGPU } from './loadWebGPU'

/**
 * Draw the live exercise figure in the workout (Execute and Exercise detail). It is on by
 * default in every build. A development build lets a developer turn it off from the figure's
 * dev screen until the app reloads; a release build has no off switch, so athletes always get
 * the demo where their device can draw it (see `useLiveDemo`).
 */
let on = true
const listeners = new Set<() => void>()

const isDev = () => typeof __DEV__ !== 'undefined' && __DEV__

export function isFigureInWorkoutOn(): boolean {
  return isDev() ? on : true
}

/** Development only: a release build ignores it and keeps the figure on. */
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

/**
 * True while an exercise's live form demo can be shown: the switch is on, the exercise has a
 * motion, and this device can run WebGPU. An unknown exercise, Expo Go, or a browser without
 * WebGPU gets false, so the screen keeps its plain layout and never offers a demo it can't
 * draw. WebGPU is only loaded once a lift with a motion asks.
 */
export function hasLiveDemo(slug: string | null | undefined, enabled: boolean): boolean {
  return enabled && teachingClipForSlug(slug) !== null && loadWebGPU() !== null
}

export function useLiveDemo(slug: string | null | undefined): boolean {
  return hasLiveDemo(slug, useFigureInWorkout())
}

/**
 * Development switch: measure the figure's GPU time per pass (where the GPU has timestamp
 * queries) and show it under the frame-time readout, on the dev screen and in the workout.
 * Off after every reload, and always off in a release build.
 */
let timingOn = false

export function isFigureTimingOn(): boolean {
  return isDev() && timingOn
}

export function setFigureTiming(value: boolean): void {
  if (timingOn === value) return
  timingOn = value
  for (const listener of listeners) listener()
}

export function useFigureTiming(): boolean {
  return useSyncExternalStore(subscribe, isFigureTimingOn, isFigureTimingOn)
}
