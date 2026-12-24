/**
 * Every visit to Program opens on Week, this week. A trip out of Program that
 * comes back is the exception: from a workout it opened, or from See in
 * History, it is found where it was left. Starting the workout or showing
 * another tab ends the trip, so Program opens on this week again.
 *
 * Program and the workout detail are separate routes (Program is a tab, the
 * workout a stack beside the tabs), so the trip is held here, once for the app.
 */
type ProgramTrip = 'none' | 'workout' | 'history'

let trip: ProgramTrip = 'none'
const listeners = new Set<() => void>()

/** The athlete routes a trip can pass through. Any other one ends it. */
const ON_THE_WAY: Record<ProgramTrip, readonly string[]> = {
  none: [],
  workout: ['program', 'workout'],
  // History opens finished workouts, and comes back to itself
  history: ['program', 'history', 'workout'],
}

/** Program opened a workout from its week or month. */
export function openWorkoutFromProgram(): void {
  trip = 'workout'
}

/** See in History, from Program's month: Program keeps the day it was on. */
export function openHistoryFromProgram(): void {
  trip = 'history'
}

/**
 * The trip is over without coming back (the workout was started, or another
 * tab shown): Program goes back to this week now, while it is out of sight.
 */
export function endProgramTrip(): void {
  if (trip === 'none') return
  trip = 'none'
  const snapshot = [...listeners]
  for (const listener of snapshot) listener()
}

/** An athlete route is on screen, by its name in app/(athlete)/_layout.tsx. */
export function athleteRouteShown(route: string): void {
  if (!ON_THE_WAY[trip].includes(route)) endProgramTrip()
}

/** On a trip out of Program: it keeps its place while blurred. */
export function isProgramTripOpen(): boolean {
  return trip !== 'none'
}

/** Program gained focus: true when it keeps its place. Either way the trip is over. */
export function consumeProgramReturn(): boolean {
  const keep = isProgramTripOpen()
  trip = 'none'
  return keep
}

/** Called when `endProgramTrip` ends a trip. Returns the unsubscribe. */
export function onProgramTripEnded(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Tests only: forget any trip in progress. */
export function resetProgramReturn(): void {
  trip = 'none'
  listeners.clear()
}
