import React, { useEffect, type ReactNode } from 'react'
import type { StyleProp, ViewStyle } from 'react-native'
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated'

const OUT = Easing.bezier(0.23, 1, 0.32, 1)

/**
 * Something new on the screen: it fades in as it rises the last few points.
 *
 * Not Reanimated's `entering`: on the web a custom keyframe leaves its view out of
 * the layout once it has played, and rows end up on top of each other.
 */
export function Arrive({
  still,
  from,
  rise,
  duration,
  style,
  children,
}: {
  /** Just there: under Reduce Motion, or what was on the screen from the start. */
  still: boolean
  /** The opacity it starts at. */
  from: number
  /** How far below its place it starts, points. */
  rise: number
  duration: number
  style?: StyleProp<ViewStyle>
  children: ReactNode
}) {
  const here = useSharedValue(still ? 1 : 0)
  useEffect(() => {
    here.set(withTiming(1, { duration, easing: OUT }))
  }, [here, duration])
  const moving = useAnimatedStyle(() => ({
    opacity: from + (1 - from) * here.get(),
    transform: [{ translateY: rise * (1 - here.get()) }],
  }))
  return (
    <Animated.View style={[style, moving]} pointerEvents="box-none">
      {children}
    </Animated.View>
  )
}
