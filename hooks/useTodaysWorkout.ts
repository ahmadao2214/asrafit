import { useState } from 'react'
import { useQuery } from 'convex/react'
import { api } from '../convex/_generated/api'
import type { athleteDayOf } from '../lib/trainingScreens'

/**
 * Today's workout, with the sets a start naming its `slot` gives. Undefined
 * while it loads. As in useScaledWorkout, a `slot` in the first answer marks a
 * backend that takes `namesSlot`; an older one would refuse it.
 *
 * The first answer's sets can be another week's, so one that names a slot
 * waits for the second. To keep that wait to the first load, both are asked
 * for once the backend is known to take it, whatever the slot: they then
 * change together when a workout is finished, and load together at midnight.
 */
export function useTodaysWorkout(athleteDay: ReturnType<typeof athleteDayOf> | 'skip') {
  const [knownToTakeSlot, setKnownToTakeSlot] = useState(false)
  const plain = useQuery(api.scheduleOverrides.getTodayWorkout, athleteDay)
  // No workout, or none yet, says nothing about the backend
  const takesSlot = plain ? plain.slot !== undefined : knownToTakeSlot
  if (takesSlot !== knownToTakeSlot) setKnownToTakeSlot(takesSlot)
  const exact = useQuery(
    api.scheduleOverrides.getTodayWorkout,
    athleteDay !== 'skip' && takesSlot ? { ...athleteDay, namesSlot: true } : 'skip'
  )
  return plain?.slot ? exact : plain
}
