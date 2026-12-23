// components/system's Button draws this, and LoadingScreen imports components/system:
// import nothing from ../system or ./index here, or the two become a cycle.
import { useEffect } from 'react'
import { StyleSheet, View } from 'react-native'
import Animated, {
  Easing,
  ReduceMotion,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated'
import { useReducedMotion } from '../../hooks/useReducedMotion'
import { useScreenFocused } from '../../hooks/useScreenFocused'
import { clamp, easeInOut } from '../../lib/boardInk'

export const WAIT_BAR_HEIGHT = 4
export const WAIT_BAR_MS = 1500

/** Where the line runs along the foot at `share` of one pass: its two ends, from 0 to 1. */
export function waitBarSpan(share: number): readonly [from: number, to: number] {
  'worklet'
  return [easeInOut(clamp((share - 0.38) / 0.62)), easeInOut(clamp(share / 0.62))]
}

/**
 * A button that is waiting: a line runs along its foot, again and again, under
 * the label, which stays. Under Reduce Motion the line lies still. Decoration
 * only: the button carries the status.
 */
export function WaitBar({ color, testID }: { color: string; testID?: string }) {
  const reduced = useReducedMotion()
  const focused = useScreenFocused()
  // Unknown Reduce Motion (native's first tick) counts as reduced. A tab the
  // athlete has left stays mounted, so its button stops moving too.
  const still = !focused || reduced !== false
  const share = useSharedValue(0)
  useEffect(() => {
    if (still) return
    share.value = 0
    share.value = withRepeat(
      withTiming(1, {
        duration: WAIT_BAR_MS,
        easing: Easing.linear,
        // Reanimated keeps the setting it read at startup; `still` is the current one.
        reduceMotion: ReduceMotion.Never,
      }),
      -1,
      false,
      undefined,
      ReduceMotion.Never
    )
    return () => cancelAnimation(share)
  }, [still, share])
  const run = useAnimatedStyle(() => {
    const [from, to] = still ? [0, 1] : waitBarSpan(share.value)
    return { transform: [{ translateX: `${from * 100}%` as const }, { scaleX: to - from }] }
  }, [still])
  return (
    <View style={styles.foot} testID={testID} aria-hidden pointerEvents="none">
      <Animated.View style={[styles.line, { backgroundColor: color }, run]} />
    </View>
  )
}

const styles = StyleSheet.create({
  foot: { position: 'absolute', left: 0, right: 0, bottom: 0, height: WAIT_BAR_HEIGHT },
  line: { flex: 1, transformOrigin: 'left center' },
})
