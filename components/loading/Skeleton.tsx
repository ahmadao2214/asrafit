import { useEffect, type ReactNode } from 'react'
import { Platform, StyleSheet, type DimensionValue } from 'react-native'
import Animated, {
  cancelAnimation,
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated'
import { Text, View, YStack } from 'tamagui'
import { LOADING_MARK_DELAY_MS, LOADING_MARK_FADE_MS } from '../../lib/loadingMark'
import { MAX_FONT_SCALE, TYPE_SCALE, type MaxFontScaleRole } from '../../lib/typeScale'
import { RADIUS_ROLES } from '../../lib/spaceScale'
import { hexWithAlpha, useFontScale, useSystemRoles } from '../system'
import { useLoadingWait } from './useLoadingWait'

/** A shape's strength: the words colour, quiet enough not to read as content. */
const FILL_OPACITY = 0.12
/** The outlines of cards and the lines between rows, which the content draws at 0.72. */
const LINE_OPACITY = 0.18
/** One breath: down to PULSE_LOW and back. */
const PULSE_MS = 900
const PULSE_LOW = 0.5

const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1)
const EASE_IN_OUT = Easing.bezier(0.77, 0, 0.175, 1)

const ROLE_CAP: Record<keyof typeof TYPE_SCALE, MaxFontScaleRole> = {
  display: 'display',
  title: 'heading',
  section: 'heading',
  body: 'running',
  supporting: 'running',
  caption: 'running',
}

/** The tint of a skeleton's own lines, for a border a shape can't draw. */
export function useSkeletonLine() {
  return hexWithAlpha(useSystemRoles().words, LINE_OPACITY)
}

/** A plain shape. */
export function SkeletonBlock({
  width = '100%',
  height,
  radius = 4,
}: {
  width?: DimensionValue
  height: number
  radius?: number
}) {
  const roles = useSystemRoles()
  return (
    <View
      width={width as number}
      height={height}
      rounded={radius}
      bg={hexWithAlpha(roles.words, FILL_OPACITY)}
      shrink={0}
    />
  )
}

/** One line of text to come: as tall as that role's line, with a bar where the letters go. */
export function SkeletonText({
  role = 'body',
  width,
  cap = ROLE_CAP[role],
}: {
  role?: keyof typeof TYPE_SCALE
  width: DimensionValue
  cap?: MaxFontScaleRole
}) {
  const scale = Math.min(useFontScale(), MAX_FONT_SCALE[cap])
  const { size, lineHeight } = TYPE_SCALE[role]
  return (
    <YStack width={width as number} maxW="100%" height={lineHeight * scale} justify="center">
      <SkeletonBlock height={Math.round(size * scale * 0.75)} />
    </YStack>
  )
}

/** The outline of a card. */
export function SkeletonCard({
  radius = RADIUS_ROLES.container,
  children,
}: {
  radius?: number
  children: ReactNode
}) {
  return (
    <YStack rounded={radius} borderWidth={1} borderColor={useSkeletonLine()} overflow="hidden">
      {children}
    </YStack>
  )
}

/** The line between two rows of a card. */
export function SkeletonDivider({ inset = 16 }: { inset?: number }) {
  return <View height={1} mx={inset} bg={useSkeletonLine()} shrink={0} />
}

export interface SkeletonProps {
  /** What a screen reader hears, once, when the shapes show. They have no words of their own. */
  message: string
  delayMs?: number
  children: ReactNode
}

/**
 * A screen's layout before its data arrives (#396), for the four tabs, whose
 * layout is known. Every other full-screen wait shows the loading mark
 * (LoadingScreen), and no wait shows both. The shapes hold the size of what
 * replaces them, appear after the mark's delay, breathe slowly, and stand
 * still under Reduce Motion.
 */
export function Skeleton({ message, delayMs = LOADING_MARK_DELAY_MS, children }: SkeletonProps) {
  const web = Platform.OS === 'web'
  const { shown, heard, still } = useLoadingWait(message, delayMs)

  const opacity = useSharedValue(shown ? 1 : 0)
  useEffect(() => {
    const to = shown ? 1 : 0
    opacity.value = still
      ? to
      : withTiming(to, {
          duration: LOADING_MARK_FADE_MS,
          easing: EASE_OUT,
          // Reanimated keeps the setting it read at startup; `still` is the current one.
          reduceMotion: ReduceMotion.Never,
        })
  }, [shown, still, opacity])
  const fade = useAnimatedStyle(() => ({ opacity: opacity.value }))

  const breath = useSharedValue(1)
  const breathing = shown && !still
  useEffect(() => {
    if (!breathing) return
    breath.value = withRepeat(
      withTiming(PULSE_LOW, {
        duration: PULSE_MS,
        easing: EASE_IN_OUT,
        reduceMotion: ReduceMotion.Never,
      }),
      -1,
      true,
      undefined,
      ReduceMotion.Never
    )
    return () => {
      cancelAnimation(breath)
      breath.value = 1
    }
  }, [breathing, breath])
  const pulse = useAnimatedStyle(() => ({ opacity: breath.value }))

  return (
    <View
      // Native reads one stop, "Loading…", in place of a pile of shapes
      accessible={!web && shown}
      accessibilityLabel={web ? undefined : message}
      aria-busy={web ? undefined : true}
      pointerEvents="none"
    >
      {web ? (
        // The live region is empty until the shapes show, so a fast load says nothing
        <Text aria-live="polite" style={styles.unseen}>
          {heard ? message : ''}
        </Text>
      ) : null}
      <Animated.View
        style={fade}
        aria-hidden
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <Animated.View style={pulse}>
          <YStack gap="$4">{children}</YStack>
        </Animated.View>
      </Animated.View>
    </View>
  )
}

const styles = StyleSheet.create({
  unseen: { position: 'absolute', width: 1, height: 1, overflow: 'hidden', opacity: 0 },
})
