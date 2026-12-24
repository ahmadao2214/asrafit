/**
 * Every visit to Program opens on Week, this week. A trip out of Program that
 * comes straight back is the exception: Back from a workout it opened, or the
 * next look after See in History, finds it where it was left. Anything else in
 * between (starting the workout, or reaching Program any other way) ends the
 * trip, so Program opens on this week again.
 *
 * Program and the workout detail are separate routes (Program is a tab, the
 * workout a stack beside the tabs), so the trip is held here, once for the app.
 *
 * - `open`: Program opened a workout, and keeps its place while it is away.
 * - `returning`: the next time Program shows, it keeps its place.
 */
type ProgramReturn = 'idle' | 'open' | 'returning'

let state: ProgramReturn = 'idle'
const listeners = new Set<() => void>()

/** Program opened a workout from its week or month. */
export function openWorkoutFromProgram(): void {
  state = 'open'
}

/** Back from the workout's detail to Program. */
export function returnToProgram(): void {
  if (state === 'open') state = 'returning'
}

/** See in History, from Program's month: Program keeps the day it was on. */
export function openHistoryFromProgram(): void {
  state = 'returning'
}

/**
 * The athlete went on from the workout (started it): the trip is over, and
 * Program goes back to this week now, while it is out of sight.
 */
export function leaveProgramWorkout(): void {
  if (state === 'idle') return
  state = 'idle'
  const snapshot = [...listeners]
  for (const listener of snapshot) listener()
}

/** On a trip out of Program: it keeps its place while blurred. */
export function isProgramTripOpen(): boolean {
  return state !== 'idle'
}

/** Program gained focus: true when it keeps its place. Either way the trip is over. */
export function consumeProgramReturn(): boolean {
  const keep = state === 'returning'
  state = 'idle'
  return keep
}

/** Called when `leaveProgramWorkout` ends a trip. Returns the unsubscribe. */
export function onProgramWorkoutLeft(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Tests only: forget any trip in progress. */
export function resetProgramReturn(): void {
  state = 'idle'
  listeners.clear()
}
