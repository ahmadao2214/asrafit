/**
 * Pieces the three Today lab directions share: the screen shell, the sport's
 * board ground, the week instrument, the entrance motion and the action block.
 *
 * Design exploration, dev only (app/(athlete)/today-lab.tsx). Nothing in the
 * shipping app imports this folder.
 */
import React, { createContext, useContext, useEffect, useId, useMemo, useRef, type ReactNode } from 'react'
import { Platform, ScrollView, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated'
import Svg, { Circle, Defs, G, LinearGradient, Path, Rect, Stop } from 'react-native-svg'
import { Text, XStack, YStack, type ColorTokens } from 'tamagui'
import { useReducedMotion } from '../../../../hooks/useReducedMotion'
import { boardGeometry } from '../../../../lib/sportBoards'
import type { Scheme, SportSlug } from '../../../../lib/sportTokens'
import type { TodayLabDay, TodayLabModel } from '../../../../lib/todayLab'
import {
  ActionButton,
  MUTED_OPACITY,
  TabBar,
  TextAction,
  hexWithAlpha,
  useSystemRoles,
  type SystemTabId,
} from '../../../system'

/** The lab's actions. Every direction wires the same ones. */
export interface TodayLabActions {
  onStartWorkout?: () => void
  onResumeWorkout?: () => void
  onDiscardWorkout?: () => void
  onOpenWorkout?: () => void
  onOpenUpNext?: (templateId?: string) => void
  onOpenCheckIn?: () => void
  onGetStarted?: () => void
  onSelectTab?: (tab: SystemTabId) => void
}

export interface TodayDirectionProps {
  model: TodayLabModel
  sport: SportSlug
  scheme: Scheme
  /** Start Workout is starting the session. */
  starting?: boolean
  actions?: TodayLabActions
  /**
   * The play only: what stands at the athlete's spot. Defaults to the marker
   * dot. The animated athlete figure (another branch) drops in here.
   */
  athlete?: ReactNode
  testID?: string
}

// ─────────────────────────────────────────────────────────────────────────────
// MOTION
// ─────────────────────────────────────────────────────────────────────────────

/** Strong ease-out for things arriving (emil-animations). */
export const ENTER_EASE = Easing.bezier(0.23, 1, 0.32, 1)
/** Ease-in-out for something already on screen changing (the ground's light). */
export const MOVE_EASE = Easing.bezier(0.65, 0, 0.35, 1)
/** The whole entrance stays inside this (brief: ≤ 600 ms, staggered). */
export const ENTRANCE_MS = 600
export const RISE_MS = 360
export const STAGGER_MS = 60

/**
 * The lab's motion dials: entrance on or off, and a speed factor (4 is
 * slow motion: every duration and delay stretched, the curve unchanged).
 */
export const LabMotionContext = createContext<{ entrance: boolean; slow: number }>({ entrance: true, slow: 1 })

/** The lab's slow-motion factor (1 at normal speed). */
export function useSlow(): number {
  return useContext(LabMotionContext).slow
}

/**
 * Whether this screen may move. Decided once at mount: Reduce Motion, or not
 * known yet, shows the final state with no movement.
 */
export function useMayMove(): boolean {
  const reduced = useReducedMotion()
  // Decided at mount: if Reduce Motion isn't known yet, this screen doesn't
  // move at all, so an entrance never starts late and flashes.
  const { entrance } = useContext(LabMotionContext)
  const decided = useRef<boolean | null>(null)
  if (decided.current === null) decided.current = reduced === false
  return decided.current && reduced === false && entrance
}

/**
 * Arrives: opacity 0 → 1 and a short rise, after `delay`. Re-runs when
 * `cue` changes (a state change), retargeting from wherever it is, so a
 * quick second change never jumps.
 */
export function Rise({
  delay = 0,
  distance = 10,
  duration = RISE_MS,
  cue,
  children,
  style,
}: {
  delay?: number
  distance?: number
  duration?: number
  cue?: string | number
  children: ReactNode
  style?: StyleProp<ViewStyle>
}) {
  const move = useMayMove()
  const slow = useSlow()
  const shown = useSharedValue(move ? 0 : 1)
  useEffect(() => {
    if (!move) {
      shown.value = 1
      return
    }
    shown.value = 0
    shown.value = withDelay(delay * slow, withTiming(1, { duration: duration * slow, easing: ENTER_EASE }))
  }, [cue, move, delay, duration, slow, shown])
  const animated = useAnimatedStyle(() => ({
    opacity: shown.value,
    transform: [{ translateY: (1 - shown.value) * distance }],
  }))
  return <Animated.View style={[animated, style]}>{children}</Animated.View>
}

/** An opacity that eases to `to` whenever it changes (the ground's light between states). */
export function useEasedOpacity(to: number, duration = 320) {
  // The light between states eases even with the entrance off; only Reduce Motion stills it.
  const reduced = useReducedMotion()
  const slow = useSlow()
  const value = useSharedValue(to)
  useEffect(() => {
    value.value = reduced === false ? withTiming(to, { duration: duration * slow, easing: MOVE_EASE }) : to
  }, [to, reduced, duration, slow, value])
  return useAnimatedStyle(() => ({ opacity: value.value }))
}

// ─────────────────────────────────────────────────────────────────────────────
// SHELL
// ─────────────────────────────────────────────────────────────────────────────

/** The screen: its ground, a scroll body with no side padding, then the tab bar. */
export function LabScreen({
  sport,
  scheme,
  ground,
  onSelectTab,
  testID,
  children,
}: {
  sport: SportSlug
  scheme: Scheme
  ground: ColorTokens
  onSelectTab?: (tab: SystemTabId) => void
  testID: string
  children: ReactNode
}) {
  return (
    <YStack testID={testID} flex={1} bg={ground}>
      <ScrollView
        testID={`${testID}-scroll`}
        style={{ flex: 1 }}
        contentContainerStyle={{ flexGrow: 1 }}
        showsVerticalScrollIndicator={false}
      >
        {children}
      </ScrollView>
      <TabBar
        activeTab="today"
        onSelect={onSelectTab ?? (() => {})}
        sport={sport}
        scheme={scheme}
        testID={`${testID}-tab-bar`}
      />
    </YStack>
  )
}

/** The widest phone the type is sized for; wider windows (Storybook on a desktop) keep the phone size. */
export const MAX_PHONE_WIDTH = 402

/** The content width: the window less the 16pt gutters. Type and readouts are sized to it. */
export function useContentWidth(): number {
  return Math.min(useWindowDimensions().width, MAX_PHONE_WIDTH) - 32
}

/** The safe-area top padding a direction's first row needs. */
export function useTopPad(extra = 12): number {
  return useSafeAreaInsets().top + extra
}

// ─────────────────────────────────────────────────────────────────────────────
// THE SPORT'S BOARD, AS GROUND
// ─────────────────────────────────────────────────────────────────────────────

/**
 * The sport's field markings (its Program board, without the play), filling
 * the box edge to edge. Decorative: hidden from the screen reader.
 */
export function BoardField({
  sport,
  scheme,
  lineOpacity = 1,
  testID,
}: {
  sport: SportSlug
  scheme: Scheme
  /** Scales every line and tint: the ground's light. */
  lineOpacity?: number
  testID?: string
}) {
  const roles = useSystemRoles({ sport, scheme })
  const g = useMemo(() => boardGeometry(sport, 'program'), [sport])
  const paint = { words: roles.words, marker: roles.marker, boardSurface: roles.boardSurface }
  return (
    <YStack
      testID={testID}
      position="absolute"
      t={0}
      r={0}
      b={0}
      l={0}
      pointerEvents="none"
      aria-hidden
      accessible={false}
      importantForAccessibility="no-hide-descendants"
    >
      <Svg width="100%" height="100%" viewBox={g.viewBox} preserveAspectRatio="xMidYMid slice">
        <G transform={g.transform} opacity={lineOpacity}>
          {g.tints.map((t) => (
            <Path
              key={t.id}
              d={t.d}
              fill={String(roles.marker)}
              fillOpacity={t.opacity}
              fillRule={t.evenOdd ? 'evenodd' : 'nonzero'}
            />
          ))}
          {g.field.map((s) => (
            <Path
              key={s.id}
              d={s.d}
              fill="none"
              stroke={String(paint[s.paint])}
              strokeWidth={s.width}
              strokeOpacity={s.opacity}
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeDasharray={s.dash ? [...s.dash] : undefined}
            />
          ))}
          {g.dots.map((d) => (
            <Circle key={d.id} cx={d.x} cy={d.y} r={d.r} fill={String(paint[d.paint])} opacity={d.opacity} />
          ))}
        </G>
      </Svg>
    </YStack>
  )
}

/** Eased stops for a fade, so it never bands into a visible edge. */
const EASED = [0, 0.05, 0.14, 0.27, 0.43, 0.6, 0.76, 0.89, 1]

/** An SVG-safe id, unique per instance. */
function useGradientId(prefix: string): string {
  return `${prefix}${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`
}

/**
 * A vertical gradient of one colour filling its box, from `from` opacity at
 * the top to `to` at the bottom, along an eased curve. Decorative.
 */
export function VerticalFade({ color, from, to }: { color: ColorTokens; from: number; to: number }) {
  const id = useGradientId('fade')
  return (
    <YStack
      position="absolute"
      t={0}
      r={0}
      b={0}
      l={0}
      pointerEvents="none"
      aria-hidden
      accessible={false}
      importantForAccessibility="no-hide-descendants"
    >
      <Svg width="100%" height="100%" preserveAspectRatio="none" viewBox="0 0 10 100">
        <Defs>
          <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            {EASED.map((t, i) => (
              <Stop key={i} offset={i / (EASED.length - 1)} stopColor={String(color)} stopOpacity={from + (to - from) * t} />
            ))}
          </LinearGradient>
        </Defs>
        <Rect x={0} y={0} width={10} height={100} fill={`url(#${id})`} />
      </Svg>
    </YStack>
  )
}

/** A full-bleed fade from transparent to `to`, at the bottom of its box (the poster's lower edge). */
export function FadeTo({ to, height }: { to: ColorTokens; height: number }) {
  return (
    <YStack position="absolute" l={0} r={0} b={0} height={height} pointerEvents="none">
      <VerticalFade color={to} from={0} to={1} />
    </YStack>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// TYPE
// ─────────────────────────────────────────────────────────────────────────────

const TABULAR = { fontVariant: ['tabular-nums' as const] }

/** Barlow Condensed at any size: the headline face, set as the art. */
export function Headline({
  size,
  color,
  weight = '800',
  uppercase = true,
  tabular = false,
  lineHeight,
  halo,
  testID,
  children,
  ...rest
}: {
  size: number
  color: ColorTokens
  /** An opaque backing in this colour, hugging the text (DESIGN.md's halo over lines). */
  halo?: ColorTokens
  weight?: '600' | '700' | '800'
  uppercase?: boolean
  tabular?: boolean
  lineHeight?: number
  testID?: string
  children: ReactNode
  accessibilityRole?: 'header' | 'text'
  accessibilityLabel?: string
  opacity?: number
  numberOfLines?: number
}) {
  return (
    <Text
      testID={testID}
      fontFamily="$display"
      fontWeight={weight}
      fontSize={size}
      // At the system's Display size the leading is Display's own (28/34).
      lineHeight={lineHeight ?? (size <= 28 ? 34 : Math.round(size * 0.92))}
      letterSpacing={size >= 48 ? -size * 0.01 : 0}
      {...(halo ? { bg: halo, px: '$1', self: 'flex-start' as const } : null)}
      textTransform={uppercase ? 'uppercase' : 'none'}
      color={color}
      style={tabular ? TABULAR : undefined}
      {...rest}
    >
      {children}
    </Text>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// THE WEEK, AS AN INSTRUMENT
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Monday to Sunday as a ruler: a tall tick for a training day, a short one for
 * a day off, an X for a day done, and today's tick in the pen with its date.
 * Reads aloud as one line.
 */
export function WeekRuler({
  days,
  sport,
  scheme,
  accent = true,
  testID,
}: {
  days: readonly TodayLabDay[]
  sport: SportSlug
  scheme: Scheme
  /** Today's tick in the pen (the chosen item). False keeps it in the words. */
  accent?: boolean
  testID?: string
}) {
  const roles = useSystemRoles({ sport, scheme })
  if (days.length === 0) return null
  const planned = days.filter((d) => d.training).length
  const done = days.filter((d) => d.done).length
  const label = `This week: ${planned} training ${planned === 1 ? 'day' : 'days'}, ${done} done.`
  return (
    <XStack
      testID={testID}
      accessible
      accessibilityRole="text"
      accessibilityLabel={label}
      gap="$2"
      items="flex-end"
    >
      {days.map((day, i) => {
        const color = day.isToday && accent ? roles.marker : roles.words
        const tickH = day.isToday ? 22 : day.training ? 14 : 5
        return (
          <YStack key={i} width={22} items="center" gap="$1" aria-hidden>
            <Text
              fontFamily="$body"
              fontWeight="700"
              fontSize={12}
              lineHeight={16}
              color={color}
              opacity={day.isToday ? 1 : MUTED_OPACITY}
            >
              {day.letter}
            </Text>
            <YStack height={22} justify="flex-end" items="center">
              {day.done && !day.isToday ? (
                <Svg width={12} height={12} viewBox="0 0 12 12">
                  <Path d="M2 2 L10 10 M10 2 L2 10" stroke={String(roles.words)} strokeWidth={1.8} strokeLinecap="round" />
                </Svg>
              ) : (
                <YStack
                  width={day.isToday ? 3 : 2}
                  height={tickH}
                  rounded={2}
                  bg={color}
                  opacity={day.isToday ? 1 : day.training ? MUTED_OPACITY : 0.4}
                />
              )}
            </YStack>
          </YStack>
        )
      })}
    </XStack>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// THE ONE ACTION (identical in every direction, so only the hero differs)
// ─────────────────────────────────────────────────────────────────────────────

export function LabActions({
  model,
  sport,
  scheme,
  starting = false,
  actions = {},
  testID,
}: {
  model: TodayLabModel
  sport: SportSlug
  scheme: Scheme
  starting?: boolean
  actions?: TodayLabActions
  testID: string
}) {
  const next = model.upcoming[0]
  switch (model.state) {
    case 'ready':
      return (
        <YStack gap="$1">
          <ActionButton
            label="Start Workout"
            onPress={actions.onStartWorkout}
            loading={starting}
            loadingLabel="Starting…"
            sport={sport}
            scheme={scheme}
            testID={`${testID}-primary`}
          />
          <TextAction label="See the exercises" onPress={actions.onOpenWorkout} sport={sport} scheme={scheme} testID={`${testID}-secondary`} />
        </YStack>
      )
    case 'live':
      return (
        <YStack gap="$1">
          <ActionButton label="Resume Workout" onPress={actions.onResumeWorkout} sport={sport} scheme={scheme} testID={`${testID}-primary`} />
          <TextAction label="Discard workout" onPress={actions.onDiscardWorkout} sport={sport} scheme={scheme} testID={`${testID}-secondary`} />
        </YStack>
      )
    case 'done':
      return (
        <ActionButton label="View Workout" onPress={actions.onOpenWorkout} sport={sport} scheme={scheme} testID={`${testID}-primary`} />
      )
    case 'locked':
      return (
        <YStack gap="$1">
          <ActionButton label="View Workout" onPress={actions.onOpenWorkout} sport={sport} scheme={scheme} testID={`${testID}-primary`} />
          {model.locked?.actionLabel ? (
            <TextAction label={model.locked.actionLabel} onPress={actions.onOpenCheckIn} sport={sport} scheme={scheme} testID={`${testID}-secondary`} />
          ) : null}
        </YStack>
      )
    case 'setup':
      return (
        <ActionButton label="Get Started" onPress={actions.onGetStarted} sport={sport} scheme={scheme} testID={`${testID}-primary`} />
      )
    case 'rest':
      return next ? (
        <TextAction
          label={`Preview ${next.dayName}'s workout`}
          onPress={() => actions.onOpenUpNext?.(next.templateId)}
          sport={sport}
          scheme={scheme}
          testID={`${testID}-secondary`}
        />
      ) : null
  }
}

/** The words colour at a share, for hairlines and quiet fills. */
export function wordsAt(roles: { words: ColorTokens }, opacity: number): ColorTokens {
  return hexWithAlpha(String(roles.words), opacity)
}

/** Web: no text selection on the poster's type (it's art, and drag-selecting it looks broken). */
export const NO_SELECT: ViewStyle | undefined =
  Platform.OS === 'web' ? ({ userSelect: 'none' } as ViewStyle) : undefined

/** "5 exercises" / "1 exercise" */
export function exercisesWord(count: number): string {
  return count === 1 ? 'exercise' : 'exercises'
}
