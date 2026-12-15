import { useCallback } from 'react'
import { useFocusEffect } from 'expo-router'
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake'

/** One tag for the workout screen, so nothing else's keep-awake is released with it. */
export const WORKOUT_KEEP_AWAKE_TAG = 'workout'

/**
 * Keeps the screen on while the workout screen is focused and the workout is
 * under way, so the phone doesn't lock mid-set or mid-rest. Released when the
 * athlete leaves the screen, exits, or finishes.
 *
 * No permission prompt: iOS switches off its idle timer, Android sets the
 * window's keep-screen-on flag, and the web asks for a screen wake lock,
 * which a browser may refuse silently (the screen then just locks as usual).
 */
export function useKeepScreenAwake(active: boolean): void {
  useFocusEffect(
    useCallback(() => {
      if (!active) return undefined
      // Never let a refused wake lock surface: the workout works without it
      activateKeepAwakeAsync(WORKOUT_KEEP_AWAKE_TAG).catch(() => {})
      return () => {
        deactivateKeepAwake(WORKOUT_KEEP_AWAKE_TAG).catch(() => {})
      }
    }, [active])
  )
}
