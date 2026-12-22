import React, { useEffect, useRef } from 'react'
import { Platform, Pressable, type PressableProps, type ViewStyle } from 'react-native'
import Animated, {
  Easing,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated'
import { Path } from 'react-native-svg'
import { Check } from '@tamagui/lucide-icons'
import { useReducedMotion } from '../../../hooks/useReducedMotion'
import type { ColorTokens } from 'tamagui'

const AnimatedPressable = Animated.createAnimatedComponent(Pressable)
const AnimatedPath = Animated.createAnimatedComponent(Path)

const PRESS_MS = 140
const PRESSED_SCALE = 0.975
/** The most a press can dim and leave marker and muted labels at 4.5:1 on both boards. */
export const PRESSED_OPACITY = 0.9
const CHECK_MS = 160
const CIRCLE_MS = 240
const OUT = Easing.out(Easing.cubic)

export interface ChoicePressableProps extends Omit<PressableProps, 'style' | 'children'> {
  style?: ViewStyle
  children: React.ReactNode
  ref?: React.Ref<unknown>
}

/**
 * Every First Run choice answers a press the same way: it gives a little under
 * the finger at once, before the answer is saved. Reduce Motion dims it instead.
 */
export function ChoicePressable({
  style,
  children,
  onPressIn,
  onPressOut,
  ref,
  ...rest
}: ChoicePressableProps) {
  const reduced = useReducedMotion()
  const press = useSharedValue(0)
  const still = reduced !== false
  const animated = useAnimatedStyle(() =>
    still
      ? { opacity: press.value > 0 ? PRESSED_OPACITY : 1, transform: [{ scale: 1 }] }
      : { opacity: 1, transform: [{ scale: 1 - (1 - PRESSED_SCALE) * press.value }] }
  )
  const to = (value: number) => {
    press.value = still ? value : withTiming(value, { duration: PRESS_MS, easing: OUT })
  }
  return (
    <AnimatedPressable
      ref={ref as never}
      {...rest}
      onPressIn={(event) => {
        to(1)
        onPressIn?.(event)
      }}
      onPressOut={(event) => {
        to(0)
        onPressOut?.(event)
      }}
      style={[Platform.OS === 'web' ? ({ cursor: 'pointer' } as ViewStyle) : null, style, animated]}
    >
      {children}
    </AnimatedPressable>
  )
}

/** The check on a chosen item. It pops in on a new choice; one already made is just there. */
export function ChoiceCheck({
  checked,
  shape = 'round',
  fill,
  ink,
  border,
  size = 22,
}: {
  checked: boolean
  shape?: 'round' | 'square'
  fill: string
  ink: ColorTokens
  border: string
  size?: number
}) {
  const reduced = useReducedMotion()
  const pop = useSharedValue(1)
  const was = useRef(checked)
  useEffect(() => {
    if (was.current === checked) return
    was.current = checked
    if (!checked || reduced !== false) {
      pop.value = 1
      return
    }
    pop.value = 0
    pop.value = withTiming(1, { duration: CHECK_MS, easing: OUT })
  }, [checked, reduced, pop])
  const animated = useAnimatedStyle(() => ({
    opacity: 0.65 + 0.35 * pop.value,
    transform: [{ scale: 0.82 + 0.18 * pop.value }],
  }))
  return (
    <Animated.View
      aria-hidden
      pointerEvents="none"
      style={[
        {
          width: size,
          height: size,
          borderRadius: shape === 'round' ? size / 2 : 6,
          borderWidth: checked ? 0 : 1.5,
          borderColor: border,
          backgroundColor: checked ? fill : 'transparent',
          alignItems: 'center',
          justifyContent: 'center',
        },
        animated,
      ]}
    >
      {checked ? <Check size={size - 7} strokeWidth={3} color={ink} /> : null}
    </Animated.View>
  )
}

/** One stroke of the coach's circle, drawn on when it arrives. */
export function MarkerStroke({
  d,
  color,
  width,
  length,
  drawn = false,
}: {
  d: string
  color: string
  width: number
  /** At least the path's length, in its own units. */
  length: number
  /** The answer was already there: show the stroke finished. */
  drawn?: boolean
}) {
  const reduced = useReducedMotion()
  const progress = useSharedValue(drawn || reduced !== false ? 1 : 0)
  useEffect(() => {
    progress.value =
      reduced === false && !drawn ? withTiming(1, { duration: CIRCLE_MS, easing: OUT }) : 1
  }, [drawn, reduced, progress])
  const animatedProps = useAnimatedProps(() => ({
    strokeDashoffset: length * (1 - progress.value),
  }))
  return (
    <AnimatedPath
      d={d}
      fill="none"
      stroke={color}
      strokeWidth={width}
      strokeLinecap="round"
      strokeDasharray={[length, length]}
      animatedProps={animatedProps}
    />
  )
}
