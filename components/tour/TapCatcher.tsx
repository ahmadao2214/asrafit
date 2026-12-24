import { useCallback, useEffect, useRef } from 'react'
import { StyleSheet, View } from 'react-native'
import { keepFocus } from './keepFocus'

/** Long enough for the second tap of a double tap, too short to notice. */
export const CATCH_TAPS_MS = 350
/** A browser sends the click just after the finger lifts. */
const CLICK_MS = 50

/**
 * Covers the app for a moment after a tap outside the card closed the tour. The
 * tour is gone at once, so the second tap of a double tap would press whatever
 * was under it. It takes touches only: focus, Back and screen readers go past it.
 */
export function TapCatcher({ onGone }: { onGone: () => void }) {
  const until = useRef(0)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const leaveIn = useCallback(
    (ms: number) => {
      clearTimeout(timer.current)
      timer.current = setTimeout(onGone, ms)
    },
    [onGone]
  )
  useEffect(() => {
    until.current = performance.now() + CATCH_TAPS_MS
    leaveIn(CATCH_TAPS_MS)
    return () => clearTimeout(timer.current)
  }, [leaveIn])
  // Gone under a finger, it would leave a browser's click to the button below
  const lift = () => leaveIn(Math.max(CLICK_MS, until.current - performance.now()))

  return (
    <View
      testID="tour-tap-catcher"
      style={StyleSheet.absoluteFill}
      collapsable={false}
      accessible={false}
      aria-hidden
      onStartShouldSetResponder={() => true}
      onResponderGrant={() => clearTimeout(timer.current)}
      onResponderRelease={lift}
      onResponderTerminate={lift}
      {...keepFocus}
    />
  )
}
