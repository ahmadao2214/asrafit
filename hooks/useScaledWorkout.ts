import { useQuery } from 'convex/react'
import { api } from '../convex/_generated/api'
import type { Id } from '../convex/_generated/dataModel'
import { athleteDayOf } from '../lib/trainingScreens'
import type { WorkoutSlot } from '../lib/workoutSlot'

/**
 * A workout at the dose Start would give this athlete now. Undefined while it
 * loads, null when it doesn't exist. With a slot, it is that week's copy.
 *
 * The preview needs the athlete's day, as Start gets it, so a workout started
 * ahead of its week shows the sets of the week it lands in. But Convex refuses
 * a call with an argument it doesn't know, and the release check compares only
 * function names, so this code can reach phones before the backend takes a new
 * argument. So the first call goes without either; `scheduledWeek` in its
 * answer marks a backend that takes the day, and `slot` one that takes the
 * slot, here and in every other call that has one (`takesSlot`). Once every
 * backend returns both, the first call can go.
 */
export function useScaledWorkout(
  id: Id<'program_templates'> | undefined,
  now: Date,
  slot?: WorkoutSlot
) {
  const plain = useQuery(
    api.programTemplates.getWorkoutWithScaling,
    id ? { templateId: id } : 'skip'
  )
  const takesDay = plain?.scheduledWeek !== undefined
  const takesSlot = plain?.slot !== undefined
  const exact = useQuery(
    api.programTemplates.getWorkoutWithScaling,
    id && takesDay
      ? { templateId: id, ...athleteDayOf(now), ...(slot && takesSlot ? { slot } : {}) }
      : 'skip'
  )
  return {
    workout: takesDay ? exact : plain,
    /** Undefined until the backend has answered. */
    takesSlot: plain === undefined ? undefined : takesSlot,
  }
}
