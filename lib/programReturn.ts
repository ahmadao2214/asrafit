/**
 * Program's scrubbed season week survives one trip: opening a workout from
 * Program and coming straight Back from that workout's detail. Anything else
 * between the two (starting the workout, or reaching Program any other way)
 * brings the slider home, so the next Program visit opens on the athlete's
 * own week.
 *
 * Program and the workout detail are separate routes (Program is a tab, the
 * workout a stack beside the tabs), so the trip is held here, once for the app.
 *
 * - `open`: Program opened a workout, and keeps its week while it is away.
 * - `returning`: Back from that workout's detail is taking the athlete to Program.
 */
type ProgramReturn = 'idle' | 'open' | 'returning'

let state: ProgramReturn = 'idle'
const listeners = new Set<() => void>()

/** Program opened a workout from its board, week or month. */
export function openWorkoutFromProgram(): void {
  state = 'open'
}

/** Back from the workout's detail to Program: the one return that keeps the week. */
export function returnToProgram(): void {
  if (state === 'open') state = 'returning'
}

/**
 * The athlete went on from the workout (started it): the trip is over, and
 * Program brings its slider home now, while it is out of sight.
 */
export function leaveProgramWorkout(): void {
  if (state === 'idle') return
  state = 'idle'
  const snapshot = [...listeners]
  for (const listener of snapshot) listener()
}

/** A workout opened from Program is still open: Program keeps its week while blurred. */
export function isProgramWorkoutOpen(): boolean {
  return state !== 'idle'
}

/**
 * Program gained focus: true only for the direct Back from the workout it
 * opened. Either way the trip is over.
 */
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
