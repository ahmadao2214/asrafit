import { useCallback, useEffect, useState } from 'react'
import { streakGrownStore } from '../lib/streakGrownStorage'
import { useScreenFocused } from './useScreenFocused'

export interface StreakGrowth {
  /** The picture should play its move, or is playing it on this visit. */
  grow: boolean
  /** The move began: it won't play for this workout again. */
  onGrow: () => void
}

/**
 * Whether Today's fire grows for a finished workout: once, on the first visit
 * that shows it. `grow` stays true until Today loses focus, so the move isn't
 * cut short and nothing is asked over it. Null when there is nothing to grow for.
 */
export function useStreakGrowth(sessionId: string | null): StreakGrowth {
  const focused = useScreenFocused()
  const [growing, setGrowing] = useState<string | null>(null)
  useEffect(() => {
    if (!focused) setGrowing(null)
  }, [focused])
  const onGrow = useCallback(() => {
    if (sessionId === null) return
    streakGrownStore.remember(sessionId)
    setGrowing(sessionId)
  }, [sessionId])
  const grow = sessionId !== null && (growing === sessionId || !streakGrownStore.has(sessionId))
  return { grow, onGrow }
}
