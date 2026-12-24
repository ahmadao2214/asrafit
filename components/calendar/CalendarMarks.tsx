import React, { memo, useEffect, useMemo } from 'react'
import { StyleSheet, View } from 'react-native'
import Svg, { G, Path } from 'react-native-svg'
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated'
import type { ColorTokens } from 'tamagui'
import { crossInk, type InkStroke } from '../../lib/calendarInk'
import { useSystemRoles } from '../system'

/** Strokes painted as one mark. `ground` is what shows where chalk skipped. */
export function Ink({
  strokes,
  color,
  ground,
  opacity = 1,
}: {
  strokes: readonly InkStroke[]
  color: ColorTokens
  ground: ColorTokens
  opacity?: number
}) {
  const skips = strokes.map((s) => s.skips).join('')
  return (
    <G opacity={opacity}>
      <Path d={strokes.map((s) => s.outline).join('')} fill={color as string} />
      {skips ? (
        <Path
          d={skips}
          fill="none"
          stroke={ground as string}
          strokeWidth={0.65}
          strokeLinecap="round"
        />
      ) : null}
    </G>
  )
}

export const ROW_MARK = 28

/** The same mark beside a workout in a list. Decoration: the row's label says it. */
export const RowMark = memo(function RowMark({
  id,
  done,
  color,
}: {
  id: string
  done: boolean
  /** In place of the words, for the week the athlete chose on History. */
  color?: ColorTokens
}) {
  const roles = useSystemRoles()
  const strokes = useMemo(
    () =>
      crossInk(id, {
        x: ROW_MARK / 2,
        y: ROW_MARK / 2,
        size: 10,
        done,
        scheme: roles.scheme,
      }),
    [id, done, roles.scheme]
  )
  return (
    <View
      style={styles.rowMark}
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      aria-hidden
    >
      <Svg width={ROW_MARK} height={ROW_MARK} viewBox={`0 0 ${ROW_MARK} ${ROW_MARK}`}>
        <Ink strokes={strokes} color={color ?? roles.words} ground={roles.instrumentBackground} />
      </Svg>
    </View>
  )
})

/** Two quick pulls of the hand. */
const PULLS = [
  { delay: 0, duration: 130 },
  { delay: 160, duration: 150 },
] as const
/** From mounting to the finished cross, with a frame to spare. */
export const CROSS_MS = PULLS[1].delay + PULLS[1].duration + 50

const REACH = 20

/**
 * A new cross, drawing itself: each stroke is uncovered from its top to its
 * end. It lands exactly on the still mark that replaces it.
 */
export function CrossBeingDrawn({
  strokes,
  x,
  y,
  color,
  ground,
}: {
  strokes: readonly InkStroke[]
  x: number
  y: number
  color: ColorTokens
  ground: ColorTokens
}) {
  return (
    <View
      style={[styles.reach, { left: x - REACH, top: y - REACH }]}
      pointerEvents="none"
      testID="cross-drawing"
    >
      {strokes.map((stroke, index) => (
        <Pull
          key={index}
          stroke={stroke}
          x={x}
          y={y}
          color={color}
          ground={ground}
          delay={PULLS[index].delay}
          duration={PULLS[index].duration}
        />
      ))}
    </View>
  )
}

function Pull({
  stroke,
  x,
  y,
  color,
  ground,
  delay,
  duration,
}: {
  stroke: InkStroke
  x: number
  y: number
  color: ColorTokens
  ground: ColorTokens
  delay: number
  duration: number
}) {
  const shown = useSharedValue(0)
  useEffect(() => {
    shown.value = withDelay(
      delay,
      withTiming(REACH * 2, {
        duration,
        easing: Easing.bezier(0.23, 1, 0.32, 1),
      })
    )
  }, [shown, delay, duration])
  const style = useAnimatedStyle(() => ({ height: shown.value }))
  return (
    <Animated.View style={[styles.pull, style]}>
      <Svg
        width={REACH * 2}
        height={REACH * 2}
        viewBox={`${x - REACH} ${y - REACH} ${REACH * 2} ${REACH * 2}`}
      >
        <Ink strokes={[stroke]} color={color} ground={ground} />
      </Svg>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  rowMark: { width: ROW_MARK, height: ROW_MARK },
  reach: { position: 'absolute', width: REACH * 2, height: REACH * 2 },
  pull: {
    position: 'absolute',
    left: 0,
    top: 0,
    width: REACH * 2,
    overflow: 'hidden',
  },
})
