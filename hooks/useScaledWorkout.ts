import { useQuery } from 'convex/react'
import { api } from '../convex/_generated/api'
import type { Id } from '../convex/_generated/dataModel'
import { athleteDayOf } from '../lib/trainingScreens'

/**
 * A workout at the dose Start would give this athlete now. Undefined while it
 * loads, null when it doesn't exist.
 *
 * The preview needs the athlete's day, as Start gets it, so a workout started
 * ahead of its week shows the sets of the week it lands in. But the app ships
 * before the backend, and Convex refuses a call with an argument it doesn't
 * know. So the first call goes without the day; `scheduledWeek` in its answer
 * marks a backend that takes it, and only then is the day sent. Once every
 * backend returns `scheduledWeek`, the first call can go.
 */
export function useScaledWorkout(id: Id<'program_templates'> | undefined, now: Date) {
  const undated = useQuery(
    api.programTemplates.getWorkoutWithScaling,
    id ? { templateId: id } : 'skip'
  )
  const takesDay = undated?.scheduledWeek !== undefined
  const dated = useQuery(
    api.programTemplates.getWorkoutWithScaling,
    id && takesDay ? { templateId: id, ...athleteDayOf(now) } : 'skip'
  )
  return takesDay ? dated : undated
}
