import { slotKey } from '../convex/blockCompletion'
import type { WorkoutSlot } from '../convex/trainingDays'

export type { WorkoutSlot }

/**
 * The workout screen's route for one copy of a workout. A phase longer than four
 * weeks repeats workouts, so the slot (`GPP-3-1`) says which week's copy.
 */
export function workoutRoute(
  templateId: string,
  { slot, from }: { slot?: WorkoutSlot | null; from?: 'program' } = {}
): string {
  const params = [from && `from=${from}`, slot && `slot=${slotKey(slot)}`].filter(Boolean)
  return `/(athlete)/workout/${templateId}${params.length ? `?${params.join('&')}` : ''}`
}

/** The slot in the route's `slot` param, or undefined when there is none to read. */
export function slotFromParam(param: string | undefined): WorkoutSlot | undefined {
  const match = /^(GPP|SPP|SSP)-(\d+)-(\d+)$/.exec(param ?? '')
  if (!match) return undefined
  return { phase: match[1] as WorkoutSlot['phase'], week: Number(match[2]), day: Number(match[3]) }
}
