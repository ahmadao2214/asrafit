import { useCallback, useEffect, useState } from 'react'
import { restReading, type RestClock, type RestReading } from '../lib/restTimer'

/**
 * The rest timer between two sets. `start` begins a rest of the prescribed
 * length; it counts up once a second and stays on its total until the next
 * set is logged or the athlete skips it.
 */
export function useRestTimer() {
  const [clock, setClock] = useState<RestClock | null>(null)
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    if (!clock) return
    setNow(Date.now())
    const interval = setInterval(() => {
      const at = Date.now()
      setNow(at)
      // Nothing left to count once the rest is over
      if (restReading(clock, at).done) clearInterval(interval)
    }, 1000)
    return () => clearInterval(interval)
  }, [clock])

  const start = useCallback((totalSeconds: number) => {
    const at = Date.now()
    setNow(at)
    setClock({ startedAt: at, totalSeconds })
  }, [])

  const skip = useCallback(() => setClock(null), [])

  const reading: RestReading | null = clock
    ? restReading(clock, Math.max(now, clock.startedAt))
    : null

  return {
    /** Null when the athlete isn't resting. */
    reading,
    start,
    /** End the rest early, or clear a finished one. */
    skip,
  }
}
