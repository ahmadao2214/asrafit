import { useEffect } from 'react'
import { useAppInForeground } from './appForeground'
import { useScreenFocused } from './useScreenFocused'

/**
 * Calls `quiet` whenever what is on this screen stops being seen: another screen, the background,
 * or gone. Keep `quiet` the same function between renders, or it is called for each new one.
 */
export function useOutOfSight(quiet: () => void): void {
  const focused = useScreenFocused()
  const inFront = useAppInForeground() && focused
  useEffect(() => {
    if (!inFront) quiet()
    return quiet
  }, [quiet, inFront])
}
