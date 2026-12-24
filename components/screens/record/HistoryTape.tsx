import React, { memo, useEffect, useLayoutEffect, useMemo, useState } from 'react'
import {
  Platform,
  Pressable,
  View,
  useWindowDimensions,
  type HostInstance,
  type ScrollViewInstance,
  type StyleProp,
  type ViewStyle,
} from 'react-native'
import Animated, {
  Easing,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated'
import Svg, { Circle, Path } from 'react-native-svg'
import { Lock } from '@tamagui/lucide-icons'
import { XStack } from 'tamagui'
import type { CrossOff } from '../../../hooks/useCrossOff'
import { useReducedMotion } from '../../../hooks/useReducedMotion'
import { crossInk } from '../../../lib/calendarInk'
import {
  canPick,
  inPhase,
  monthLabels,
  phaseLabel,
  weekLabel,
  type HistoryPhase,
  type HistoryProgress,
  type HistoryWeek,
} from '../../../lib/historyProgress'
import { rulerInks } from '../../board/SeasonSlider'
import { CrossBeingDrawn, Ink } from '../../calendar/CalendarMarks'
import {
  Caption,
  MUTED_OPACITY,
  Supporting,
  hexWithAlpha,
  useFontScale,
  useSystemRoles,
} from '../../system'

/** The screen's own gutter. The tape runs past it to both edges. */
export const GUTTER = 16
/**
 * Twelve weeks, one plan, fit a 360pt phone. One that starts midweek has a
 * thirteenth, which fits from 383pt. A wide window doesn't pull them apart.
 */
const MIN_PITCH = 27
const MAX_PITCH = 44
/** A mark's own row. More than seven workouts in a week share the height of seven. */
const ROW = 22
const MOST_ROWS = 7
const MARK = 7.2
/** What isn't in the picked phase. */
const DIMMED = 0.26
const DIMMED_BRACKET = 0.45
const FADE_MS = 150
const PRESSED = 0.6
export const RULER_HEIGHT = 52
const WORD_TOP = 18

const pointer = Platform.OS === 'web' ? ({ cursor: 'pointer' } as const) : null

export interface TapeSize {
  /** The width of a week. */
  pitch: number
  /** The width of every week together. */
  width: number
  /** How far it scrolls. */
  end: number
}

export function useTapeSize(weeks: number): TapeSize {
  const window = useWindowDimensions()
  const pitch = Math.min(
    MAX_PITCH,
    Math.max(MIN_PITCH, (window.width - GUTTER * 2) / (weeks === 13 ? 13 : 12))
  )
  // The same object while it is the same size: every line on the screen is drawn to it
  return useMemo(() => {
    const width = weeks * pitch
    return { pitch, width, end: Math.max(0, Math.round(width + GUTTER * 2 - window.width)) }
  }, [weeks, pitch, window.width])
}

/** Fades its children to an opacity, at once under Reduce Motion. */
export function Fade({
  to,
  style,
  children,
}: {
  to: number
  style?: StyleProp<ViewStyle>
  children: React.ReactNode
}) {
  const reduced = useReducedMotion()
  const shown = useSharedValue(to)
  useEffect(() => {
    shown.set(
      // Unknown counts as reduced: never move before we know
      reduced === false
        ? withTiming(to, { duration: FADE_MS, easing: Easing.out(Easing.quad) })
        : to
    )
  }, [shown, to, reduced])
  const fade = useAnimatedStyle(() => ({ opacity: shown.get() }))
  return <Animated.View style={[style, fade]}>{children}</Animated.View>
}

interface WeekColumnProps {
  week: HistoryWeek
  pitch: number
  /** How many marks the tallest week needs room for. */
  rows: number
  now: boolean
  chosen: boolean
  label: string
  onPress: (week: number) => void
  ref?: React.Ref<HostInstance>
  crossOff: CrossOff | null
  testID: string
}

const gridHeight = (rows: number) => Math.max(44, Math.min(rows, MOST_ROWS) * ROW + 14)

/** One week: its crosses from the bottom up, then a dot for each workout still short. */
const WeekColumn = memo(function WeekColumn({
  week,
  pitch,
  rows,
  now,
  chosen,
  label,
  onPress,
  ref,
  crossOff,
  testID,
}: WeekColumnProps) {
  const roles = useSystemRoles()
  const height = gridHeight(rows)
  const row = (Math.min(rows, MOST_ROWS) * ROW) / rows
  const x = pitch / 2
  const yOf = (slot: number) => height - 12 - (slot + 0.5) * row
  const marks = useMemo(
    () =>
      [...week.done, ...week.open].map((session, slot) => {
        const y = height - 12 - (slot + 0.5) * row
        return {
          id: session.id,
          y,
          strokes: crossInk(session.id, {
            x,
            y,
            size: Math.min(MARK, row / 2.9),
            done: session.status === 'done',
            scheme: roles.scheme,
          }),
        }
      }),
    [week, height, row, x, roles.scheme]
  )
  const drawing = marks.find(({ id }) => id === crossOff?.drawing)
  const waiting = (id: string) => crossOff?.heldBack.includes(id) ?? false
  const still = marks.filter((mark) => mark !== drawing && !waiting(mark.id))
  // A cross still to be drawn is a dot until then
  const dots = [
    ...marks.filter(({ id }) => waiting(id)).map(({ y }) => y),
    ...Array.from({ length: Math.max(0, week.target - marks.length) }, (_, i) =>
      yOf(marks.length + i)
    ),
  ]
  const color = chosen ? roles.marker : roles.words

  const art = (
    <View pointerEvents="none" aria-hidden importantForAccessibility="no-hide-descendants">
      <Svg width={pitch} height={height}>
        {week.loaded
          ? dots.map((y) => (
              <Circle
                key={y}
                cx={x}
                cy={y}
                r={1.8}
                fill={roles.words as string}
                opacity={week.locked ? 0.28 : 0.5}
              />
            ))
          : null}
        <Ink
          strokes={still.flatMap(({ strokes }) => strokes)}
          color={color}
          ground={roles.instrumentBackground}
        />
        {now ? (
          <Circle
            cx={x}
            cy={height - 4}
            r={2.8}
            fill={roles.marker as string}
            testID={`${testID}-now`}
          />
        ) : null}
      </Svg>
      {drawing ? (
        <CrossBeingDrawn
          key={drawing.id}
          strokes={drawing.strokes}
          x={x}
          y={drawing.y}
          color={color}
          ground={roles.instrumentBackground}
        />
      ) : null}
    </View>
  )

  if (!canPick(week)) return <View ref={ref}>{art}</View>
  return (
    <Pressable
      ref={ref}
      onPress={() => onPress(week.week)}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: chosen }}
      aria-pressed={chosen}
      style={({ pressed }) => [pointer, pressed ? { opacity: PRESSED } : null]}
      testID={testID}
    >
      {art}
    </Pressable>
  )
})

/** Build, Train and Sharpen under their weeks. A tap keeps one bright, another lets it go. */
export function PhaseRuler({
  progress,
  phase,
  onPhase,
  pitch,
  testID,
}: {
  progress: HistoryProgress
  phase: HistoryPhase | null
  onPhase: (id: number | null) => void
  pitch: number
  testID: string
}) {
  const roles = useSystemRoles()
  const scale = Math.min(useFontScale(), 1.35)
  const inks = rulerInks(roles.sport, roles.scheme)
  const muted = hexWithAlpha(roles.words, MUTED_OPACITY)
  if (progress.phases.length === 0) return null
  return (
    <XStack height={RULER_HEIGHT}>
      {progress.phases.map((each) => {
        const width = (each.to - each.from + 1) * pitch
        const picked = each.id === phase?.id
        const ink = each.locked ? (muted as string) : inks.phase(each.phase)
        // About what the word takes; one that would run into the next phase is only spoken
        const fits = width >= each.word.length * 8 * scale + (each.locked ? 20 : 4)
        return (
          <Fade
            key={each.id}
            to={phase === null || picked ? 1 : DIMMED_BRACKET}
            style={{ width, height: RULER_HEIGHT }}
          >
            <Pressable
              disabled={each.locked}
              onPress={() => onPhase(picked ? null : each.id)}
              accessibilityRole="button"
              accessibilityLabel={phaseLabel(progress, each)}
              accessibilityState={{ selected: picked, disabled: each.locked }}
              aria-pressed={each.locked ? undefined : picked}
              aria-disabled={each.locked}
              style={({ pressed }) => [
                { width, height: RULER_HEIGHT },
                each.locked ? null : pointer,
                pressed ? { opacity: PRESSED } : null,
              ]}
              testID={`${testID}-phase-${each.id}`}
            >
              <View pointerEvents="none">
                <Svg width={width} height={16}>
                  {each.locked
                    ? Array.from({ length: Math.max(0, Math.floor((width - 10) / 7)) }, (_, i) => (
                        <Path
                          key={i}
                          d={`M${5 + i * 7} 12l5 -7`}
                          stroke={ink}
                          strokeWidth={1}
                          opacity={0.6}
                        />
                      ))
                    : null}
                  <Path
                    d={`M2 14V4${each.locked ? '' : `M2 9H${width - 3}`}M${width - 3} 14V4`}
                    stroke={ink}
                    strokeWidth={picked ? 4 : 2.5}
                    strokeLinecap="round"
                    fill="none"
                  />
                </Svg>
                {fits ? (
                  <XStack position="absolute" t={WORD_TOP} l={0} items="center" gap="$1">
                    <Supporting
                      fontWeight="600"
                      opacity={each.locked ? MUTED_OPACITY : 1}
                      maxFontSizeMultiplier={1.35}
                      numberOfLines={1}
                      selectable={false}
                    >
                      {each.word}
                    </Supporting>
                    {each.locked ? <Lock size={12} color={muted} /> : null}
                  </XStack>
                ) : null}
              </View>
            </Pressable>
          </Fade>
        )
      })}
    </XStack>
  )
}

/** Where the tape should go: a week's column, or this week when null. A new object goes there again. */
export interface TapeJump {
  week: number | null
}

export interface HistoryTapeProps {
  progress: HistoryProgress
  size: TapeSize
  phase: HistoryPhase | null
  onPhase: (id: number | null) => void
  /** The week whose workouts are listed under the tape. */
  chosen: number | null
  onWeek: (week: number) => void
  jump: TapeJump
  /** How far it is scrolled, for what else follows the weeks. */
  offset: SharedValue<number>
  tapeRef: React.RefObject<ScrollViewInstance | null>
  /** This week's column. */
  nowRef?: React.Ref<HostInstance>
  crossOff: CrossOff | null
  testID: string
}

/**
 * The weeks, side by side: months along the top, a cross for each finished
 * workout, one stroke for one not finished, a dot for one still short of the
 * week's target, and Program's phases underneath. It opens on this week and
 * scrolls back.
 */
export function HistoryTape({
  progress,
  size,
  phase,
  onPhase,
  chosen,
  onWeek,
  jump,
  offset,
  tapeRef,
  nowRef,
  crossOff,
  testID,
}: HistoryTapeProps) {
  const { weeks, phases, thisWeek } = progress
  const { pitch, width, end } = size
  const first = weeks[0].week
  const window = useWindowDimensions()
  const scale = Math.min(useFontScale(), 1.25)
  const rows = Math.max(1, ...weeks.map((w) => Math.max(w.target, w.done.length + w.open.length)))

  const placeOf = ({ week }: TapeJump) => {
    const middle = GUTTER + ((week ?? thisWeek) - first + 0.5) * pitch
    // This week sits right of the middle: what is behind it says more than what is ahead
    return Math.max(
      0,
      Math.min(end, Math.round(middle - window.width * (week === null ? 0.6 : 0.5)))
    )
  }
  const [start] = useState(() => ({ x: placeOf(jump), y: 0 }))
  useLayoutEffect(() => {
    const x = placeOf(jump)
    offset.set(x)
    tapeRef.current?.scrollTo({ x, animated: false })
    // An earlier week or another width moves every column: go back to the place asked for
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jump, first, pitch, end])

  const onScroll = useAnimatedScrollHandler((event) => {
    offset.set(event.contentOffset.x)
  })

  // One fade a phase, not one a week
  const groups = phases.length > 0 ? phases : [{ id: first, from: first, to: weeks.at(-1)!.week }]

  return (
    <Animated.ScrollView
      ref={tapeRef as never}
      horizontal
      onScroll={onScroll}
      scrollEventThrottle={16}
      contentOffset={start}
      scrollEnabled={end > 0}
      showsHorizontalScrollIndicator={false}
      style={{ marginHorizontal: -GUTTER, flexGrow: 0 }}
      contentContainerStyle={{ paddingHorizontal: GUTTER }}
      testID={`${testID}-tape`}
    >
      <View style={{ width }}>
        <View
          style={{ height: 20 * Math.max(1, scale) }}
          aria-hidden
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          {monthLabels(weeks).map(({ week, label }) => (
            <Caption
              key={week}
              numeric
              position="absolute"
              l={(week - first) * pitch}
              numberOfLines={1}
              maxFontSizeMultiplier={1.25}
            >
              {label}
            </Caption>
          ))}
        </View>
        <XStack>
          {groups.map((group) => (
            <Fade
              key={group.id}
              to={inPhase(phase, group.from) ? 1 : DIMMED}
              style={{ flexDirection: 'row' }}
            >
              {weeks.slice(group.from - first, group.to - first + 1).map((week) => (
                <WeekColumn
                  key={week.week}
                  ref={week.week === thisWeek ? nowRef : undefined}
                  week={week}
                  pitch={pitch}
                  rows={rows}
                  now={week.week === thisWeek}
                  chosen={week.week === chosen}
                  label={weekLabel(progress, week)}
                  onPress={onWeek}
                  crossOff={week.week === thisWeek ? crossOff : null}
                  testID={`${testID}-week-${week.week}`}
                />
              ))}
            </Fade>
          ))}
        </XStack>
        <PhaseRuler
          progress={progress}
          phase={phase}
          onPhase={onPhase}
          pitch={pitch}
          testID={testID}
        />
      </View>
    </Animated.ScrollView>
  )
}
