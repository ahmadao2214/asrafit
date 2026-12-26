import React, { memo, useCallback, useMemo, useRef } from 'react'
import {
  PanResponder,
  Platform,
  Pressable,
  View,
  type HostInstance,
  type ScrollViewInstance,
  type ViewStyle,
} from 'react-native'
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated'
import Svg, { Circle } from 'react-native-svg'
import { XStack, YStack } from 'tamagui'
import { useReducedMotion } from '../../../hooks/useReducedMotion'
import { lineInk } from '../../../lib/calendarInk'
import {
  inPhase,
  liftInView,
  type HistoryLift,
  type HistoryPhase,
  type HistoryProgress,
  type LiftPoint,
} from '../../../lib/historyProgress'
import { weekOf, weekStart } from '../../../lib/weeksOnPlan'
import { Ink } from '../../calendar/CalendarMarks'
import {
  Body,
  MUTED_OPACITY,
  SectionTitle,
  Supporting,
  TextAction,
  useSystemRoles,
} from '../../system'
import { Fade, GUTTER, type TapeSize } from './HistoryTape'

const LINE_HEIGHT = 54
/** A line outside the picked phase. */
const FAINT = 0.22
/** Android can't draw one picture as wide as a year of weeks. */
const TILE = 900
/** How far a finger moves sideways before the weeks take it from the page. */
const DRAG_SLOP = 8
/** A release carries on this long at its speed. */
const CARRY_MS = 160
/** After a drag lets go, the browser's trailing click is not a tap. */
const TAP_SUPPRESS_MS = 150

/** Where a day sits over the weeks: a week's workouts side by side inside its column. */
export function dayX(day: number, first: number, pitch: number): number {
  const week = weekOf(day)
  return (week - first + 0.15 + (0.7 * (day - weekStart(week))) / 6) * pitch
}

/** The lift's hand-drawn line and the dot on one of its points, over every week. */
export const LiftLine = memo(function LiftLine({
  points,
  yOf,
  height,
  first,
  size,
  phase,
  stroke,
  dot,
  dotSize,
}: {
  points: readonly LiftPoint[]
  yOf: (weight: number) => number
  height: number
  /** The week the tape starts with. */
  first: number
  size: TapeSize
  phase: HistoryPhase | null
  stroke: number
  dot: LiftPoint | null
  dotSize: number
}) {
  const roles = useSystemRoles()
  const { pitch, width } = size
  const inkOf = useCallback(
    (list: readonly LiftPoint[]) =>
      lineInk(
        list.map(({ day, weight }) => [dayX(day, first, pitch), yOf(weight)] as const),
        { width: stroke, scheme: roles.scheme }
      ),
    [yOf, first, pitch, stroke, roles.scheme]
  )
  const whole = useMemo(() => inkOf(points), [inkOf, points])
  const part = useMemo(
    () => (phase ? inkOf(points.filter(({ day }) => inPhase(phase, weekOf(day)))) : []),
    [inkOf, points, phase]
  )

  const drawing = (children: React.ReactNode) => (
    <XStack>
      {Array.from({ length: Math.ceil(width / TILE) }, (_, i) => {
        const wide = Math.min(TILE, width - i * TILE)
        return (
          <Svg key={i} width={wide} height={height} viewBox={`${i * TILE} 0 ${wide} ${height}`}>
            {children}
          </Svg>
        )
      })}
    </XStack>
  )
  const ink = { color: roles.marker, ground: roles.instrumentBackground }
  return (
    <View style={{ width, height }} pointerEvents="none">
      <Fade to={phase ? FAINT : 1}>{drawing(<Ink strokes={whole} {...ink} />)}</Fade>
      <View style={{ position: 'absolute', top: 0, left: 0 }}>
        {drawing(
          <>
            <Ink strokes={part} {...ink} />
            {dot ? (
              <Circle
                cx={dayX(dot.day, first, pitch)}
                cy={yOf(dot.weight)}
                r={dotSize}
                fill={roles.marker as string}
                stroke={roles.instrumentBackground as string}
                strokeWidth={2}
              />
            ) : null}
          </>
        )}
      </View>
    </View>
  )
})

/** One lift: its name, the latest weight in view and how far it is up, over its line. */
const LiftRow = memo(function LiftRow({
  lift,
  progress,
  phase,
  size,
  offset,
  onOpen,
  testID,
}: {
  lift: HistoryLift
  progress: HistoryProgress
  phase: HistoryPhase | null
  size: TapeSize
  offset: SharedValue<number>
  onOpen: (exerciseId: string, from: unknown) => void
  testID: string
}) {
  const ref = useRef<HostInstance>(null)
  const { latest, up, repsFrom } = liftInView(lift, progress, phase)
  const yOf = useMemo(() => {
    const weights = lift.points.map(({ weight }) => weight)
    const low = Math.min(...weights)
    const high = Math.max(...weights)
    // One weight all along runs through the middle, clear of the next lift's name
    return (weight: number) =>
      high === low
        ? LINE_HEIGHT / 2
        : LINE_HEIGHT - 6 - ((weight - low) / (high - low)) * (LINE_HEIGHT - 14)
  }, [lift])
  // The names stay put while the lines keep to the weeks above them
  const follow = useAnimatedStyle(() => ({
    transform: [{ translateX: GUTTER - offset.get() }],
  }))
  const said = latest
    ? [
        `${latest.weight} pounds`,
        up !== null && `up ${up}`,
        repsFrom !== null && `${repsFrom} to ${latest.reps} reps`,
      ]
        .filter(Boolean)
        .join(', ')
    : 'none in this phase'

  return (
    <Pressable
      ref={ref}
      onPress={() => onOpen(lift.exerciseId, ref.current)}
      accessibilityRole="button"
      accessibilityLabel={`${lift.name}, ${said}. Open.`}
      style={({ pressed }) => ({
        opacity: pressed ? MUTED_OPACITY : 1,
        cursor: Platform.OS === 'web' ? 'pointer' : 'auto',
      })}
      testID={testID}
    >
      <YStack pointerEvents="none">
        <XStack justify="space-between" items="baseline" flexWrap="wrap" columnGap="$3">
          <Body fontWeight="600" text="left" shrink={1}>
            {lift.name}
          </Body>
          {latest ? (
            <XStack items="baseline" gap="$1">
              <Body numeric fontWeight="600">{`${latest.weight} lb`}</Body>
              {up === null ? null : <Supporting numeric>{`up ${up}`}</Supporting>}
              {repsFrom === null ? null : (
                <Supporting numeric>{`${repsFrom} → ${latest.reps}`}</Supporting>
              )}
            </XStack>
          ) : (
            <Supporting>None in this phase</Supporting>
          )}
        </XStack>
        <View style={{ marginHorizontal: -GUTTER, height: LINE_HEIGHT, overflow: 'hidden' }}>
          <Animated.View style={[{ width: size.width }, follow]}>
            <LiftLine
              points={lift.points}
              yOf={yOf}
              height={LINE_HEIGHT}
              first={progress.weeks[0].week}
              size={size}
              phase={phase}
              stroke={2.6}
              dot={latest}
              dotSize={4.5}
            />
          </Animated.View>
        </View>
      </YStack>
    </Pressable>
  )
})

export interface HistoryLiftsProps {
  progress: HistoryProgress
  /** What to show, in order. */
  lifts: readonly HistoryLift[]
  phase: HistoryPhase | null
  size: TapeSize
  offset: SharedValue<number>
  tapeRef: React.RefObject<ScrollViewInstance | null>
  onOpen: (exerciseId: string, from: unknown) => void
  onChoose: () => void
  testID: string
}

/** The lifts the athlete follows, on the same weeks as the tape. A sideways drag here moves it too. */
export function HistoryLifts({
  progress,
  lifts,
  phase,
  size,
  offset,
  tapeRef,
  onOpen,
  onChoose,
  testID,
}: HistoryLiftsProps) {
  const roles = useSystemRoles()
  const reduced = useReducedMotion()
  const live = useRef({ end: size.end, reduced, from: 0, at: 0, quietUntil: 0 })
  live.current.end = size.end
  live.current.reduced = reduced

  const drag = useMemo(() => {
    const move = (x: number, animated: boolean) => {
      const to = Math.max(0, Math.min(live.current.end, x))
      live.current.at = to
      tapeRef.current?.scrollTo({ x: to, animated })
    }
    const letGo = (vx: number) => {
      live.current.quietUntil = Date.now() + TAP_SUPPRESS_MS
      if (live.current.reduced === false) move(live.current.at - vx * CARRY_MS, true)
    }
    return PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_, g) =>
        live.current.end > 0 && Math.abs(g.dx) > DRAG_SLOP && Math.abs(g.dx) > Math.abs(g.dy),
      onPanResponderGrant: () => {
        live.current.from = offset.get()
        live.current.at = live.current.from
      },
      onPanResponderMove: (_, g) => move(live.current.from - g.dx, false),
      onPanResponderTerminationRequest: () => false,
      onPanResponderRelease: (_, g) => letGo(g.vx),
      onPanResponderTerminate: () => letGo(0),
    })
  }, [offset, tapeRef])
  const open = useRef(onOpen)
  open.current = onOpen
  const onRow = useMemo(
    () => (exerciseId: string, from: unknown) => {
      if (Date.now() >= live.current.quietUntil) open.current(exerciseId, from)
    },
    []
  )

  if (progress.lifts.length === 0) {
    return (
      <Supporting testID={`${testID}-none`}>
        Log the weight on a set and your lifts show here.
      </Supporting>
    )
  }
  return (
    <YStack testID={testID}>
      <XStack minH={44} items="center" justify="space-between">
        <SectionTitle>Lifts</SectionTitle>
        <TextAction
          label="Choose"
          accessibilityLabel="Choose lifts"
          color={roles.marker}
          onPress={onChoose}
          testID={`${testID}-choose`}
        />
      </XStack>
      <View
        {...drag.panHandlers}
        // The browser keeps the page's own scroll and leaves sideways drags to this
        style={
          Platform.OS === 'web' && size.end > 0
            ? ({ touchAction: 'pan-y', userSelect: 'none' } as ViewStyle)
            : null
        }
      >
        <YStack gap="$3" pt="$3">
          {lifts.map((lift) => (
            <LiftRow
              key={lift.exerciseId}
              lift={lift}
              progress={progress}
              phase={phase}
              size={size}
              offset={offset}
              onOpen={onRow}
              testID={`${testID}-${lift.exerciseId}`}
            />
          ))}
        </YStack>
      </View>
    </YStack>
  )
}
