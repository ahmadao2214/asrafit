import { useQuery } from 'convex/react'
import { api } from '../convex/_generated/api'
import type { athleteDayOf } from '../lib/trainingScreens'

/**
 * Today's workout, with the sets a start naming its `slot` gives. As in
 * useScaledWorkout, a `slot` in the first answer marks a backend that takes
 * `namesSlot`; an older one would refuse it. The first answer shows until the
 * second arrives: they differ only when a workout was swapped between weeks.
 */
export function useTodaysWorkout(athleteDay: ReturnType<typeof athleteDayOf> | 'skip') {
  const plain = useQuery(api.scheduleOverrides.getTodayWorkout, athleteDay)
  const exact = useQuery(
    api.scheduleOverrides.getTodayWorkout,
    athleteDay !== 'skip' && plain?.slot ? { ...athleteDay, namesSlot: true } : 'skip'
  )
  return exact === undefined ? plain : exact
}
