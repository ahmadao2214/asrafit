import { useContext, useEffect, useRef, useState } from 'react'
import { AccessibilityInfo, Platform } from 'react-native'
import { useReducedMotion } from '../../hooks/useReducedMotion'
import { useScreenFocused } from '../../hooks/useScreenFocused'
import {
  continuesLoadingMark,
  loadingMarkElapsed,
  loadingWordsHeard,
  wereLoadingWordsHeard,
} from '../../lib/loadingMark'
import { LaunchContext } from '../launch/LaunchContext'

/**
 * One wait, for the loading mark and the skeletons alike: nothing shows until
 * it has run `delayMs`, so a fast load never flashes (unless it carries on from a
 * loading mark that was already up), and a screen reader hears
 * `message` once when it does. A screen that carries the wait on with the same
 * message doesn't repeat it.
 */
export function useLoadingWait(message: string, delayMs: number) {
  const reduced = useReducedMotion()
  // Tabs and earlier stack screens stay mounted behind the focused one. A wait
  // back there neither counts down, moves nor speaks until its screen is focused.
  const focused = useScreenFocused()
  // The sign-in check's mark was just up, so this is the same wait to the athlete: no blank between.
  const [carried] = useState(() => focused && continuesLoadingMark())
  const [startMs] = useState(() => (carried ? loadingMarkElapsed() : 0))
  const [shown, setShown] = useState(carried || delayMs <= 0)
  useEffect(() => {
    if (!focused || delayMs <= 0) return
    const timer = setTimeout(() => setShown(true), delayMs)
    return () => clearTimeout(timer)
  }, [delayMs, focused])

  // Native screen readers skip a view at opacity 0 and iOS has no live
  // regions, so the status is announced when it shows on the focused screen,
  // and again if the athlete comes back to a wait that is still going.
  // Under the launch art it is ready to take over but says nothing: a normal launch never shows it.
  const covered = useContext(LaunchContext) !== null
  const heard = shown && focused && !covered
  const [saidBefore] = useState(() => carried && wereLoadingWordsHeard(message))
  const repeats = useRef(saidBefore)
  useEffect(() => {
    if (!heard || Platform.OS === 'web') return
    if (!repeats.current) AccessibilityInfo.announceForAccessibility(message)
    repeats.current = false
    return loadingWordsHeard(message)
  }, [heard, message])

  return {
    shown,
    heard,
    /** How far into its drawing the mark was when this screen took it over. */
    startMs,
    /** Unknown Reduce Motion (native's first tick) counts as reduced: nothing starts moving. */
    still: !focused || reduced !== false,
  }
}
