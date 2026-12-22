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

const ROW_MARK = 28

/** The same mark beside a workout in a list. Decoration: the row's label says it. */
export const RowMark = memo(function RowMark({ id, done }: { id: string; done: boolean }) {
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
        <Ink strokes={strokes} color={roles.words} ground={roles.instrumentBackground} />
      </Svg>
    </View>
  )
})

/** A beat for the athlete to find the day, then two quick pulls of the hand. */
const PULLS = [
  { delay: 420, duration: 130 },
  { delay: 580, duration: 150 },
] as const
/** How long a second cross waits for the first. */
const NEXT_CROSS_MS = 380
/** From mounting to the last finished cross, with a frame to spare. */
export const crossOffMs = (crosses: number) =>
  PULLS[1].delay + PULLS[1].duration + 50 + (crosses - 1) * NEXT_CROSS_MS

const REACH = 20

/**
 * Today's cross, drawing itself: each stroke is uncovered from its top to its
 * end. It lands exactly on the still mark that replaces it.
 */
export function CrossBeingDrawn({
  strokes,
  x,
  y,
  ground,
  order,
}: {
  strokes: readonly InkStroke[]
  x: number
  y: number
  ground: ColorTokens
  /** Which one this is, when more than one is crossed off. */
  order: number
}) {
  return (
    <View
      style={[styles.reach, { left: x - REACH, top: y - REACH }]}
      pointerEvents="none"
      testID="calendar-cross-drawing"
    >
      {strokes.map((stroke, index) => (
        <Pull
          key={index}
          stroke={stroke}
          x={x}
          y={y}
          ground={ground}
          delay={PULLS[index].delay + order * NEXT_CROSS_MS}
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
  ground,
  delay,
  duration,
}: {
  stroke: InkStroke
  x: number
  y: number
  ground: ColorTokens
  delay: number
  duration: number
}) {
  const roles = useSystemRoles()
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
        <Ink strokes={[stroke]} color={roles.words} ground={ground} />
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
