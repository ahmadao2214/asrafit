import { useEffect, useState } from 'react'

/** How long a save may run before the screen says so and lets the athlete go. */
export const SLOW_SAVE_MS = 5000

/**
 * True once `busy` has lasted `ms`, until it ends. A Convex save has no time
 * limit of its own: with no connection it waits in the client's queue and is
 * sent on reconnect. So a slow save isn't a failed one, and it is never sent
 * again while it waits. The screen says it is still going and stops holding
 * the athlete.
 */
export function useSlow(busy: boolean, ms: number = SLOW_SAVE_MS): boolean {
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    if (!busy) return
    const timer = setTimeout(() => setSlow(true), ms)
    return () => {
      clearTimeout(timer)
      setSlow(false)
    }
  }, [busy, ms])
  // The render that ends the wait must not still read slow
  return busy && slow
}
