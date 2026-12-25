/**
 * Today's scoreboard (DESIGN.md, "The Today scoreboard"): one board on the
 * instrument ground that follows the day like a broadcast graphic.
 *
 *   status strip   the streak before a workout; else LIVE · PAUSED · PREVIEW · NO PLAN YET
 *                  (none when the rest of the screen already says it: a workout to
 *                  start with no streak yet, a finished one, a rest day)
 *   title row      the workout's name (Display); a button into the workout detail
 *   readouts       two tabular numbers, each digit in a fixed cell
 *   ticker         one key and one line ("TIP-OFF  Back Squat first")
 *   warm-up row    PRE-GAME only: opens the warm-up sheet over Today
 */
import React, { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  Pressable,
  View,
  useWindowDimensions,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
  type HostInstance,
} from 'react-native'
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated'
import { Check, ChevronRight } from '@tamagui/lucide-icons'
import { Text, XStack, YStack, type ColorTokens } from 'tamagui'
import { formatWorkoutClock, useSessionClock } from '../../../hooks/useSessionClock'
import { useReducedMotion } from '../../../hooks/useReducedMotion'
import { RADIUS_ROLES } from '../../../lib/spaceScale'
import type { SessionClockData, UpNextData } from '../../../lib/trainingScreens'
import type { WorkoutSlot } from '../../../lib/workoutSlot'
import {
  Body,
  Caption,
  DIVIDER_OPACITY,
  Display,
  MAX_FONT_SCALE,
  Overline,
  SectionTitle,
  Supporting,
  hexWithAlpha,
  useSystemRoles,
} from '../../system'
import { MIN_TOUCH, ROW_PRESS } from './TrainingParts'

// ─────────────────────────────────────────────────────────────────────────────
// MOTION: one entrance, under 600 ms, strong ease-out; nothing at rest moves
// except the running clock's digits. Reduce Motion shows the final state.
// ─────────────────────────────────────────────────────────────────────────────

const ENTER_EASE = Easing.bezier(0.23, 1, 0.32, 1)
const RISE_MS = 360
export const SCOREBOARD_STAGGER_MS = 60

/**
 * Whether the screen may move, decided at mount: Reduce Motion, or not knowing
 * yet, shows the final state and never starts an entrance late.
 */
function useMayMove(): boolean {
  const reduced = useReducedMotion()
  const decided = useRef<boolean | null>(null)
  if (decided.current === null) decided.current = reduced === false
  return decided.current && reduced === false
}

/** Arrives with opacity and a short rise; runs again when `cue` changes (a new state). */
export function Rise({
  delay = 0,
  distance = 10,
  cue,
  children,
  style,
}: {
  delay?: number
  distance?: number
  cue?: string
  children: ReactNode
  style?: StyleProp<ViewStyle>
}) {
  const move = useMayMove()
  const shown = useSharedValue(move ? 0 : 1)
  useEffect(() => {
    if (!move) {
      shown.value = 1
      return
    }
    shown.value = 0
    shown.value = withDelay(delay, withTiming(1, { duration: RISE_MS, easing: ENTER_EASE }))
  }, [cue, move, delay, shown])
  const animated = useAnimatedStyle(() => ({
    opacity: shown.value,
    transform: [{ translateY: (1 - shown.value) * distance }],
  }))
  return <Animated.View style={[animated, style]}>{children}</Animated.View>
}

// ─────────────────────────────────────────────────────────────────────────────
// READOUTS
// ─────────────────────────────────────────────────────────────────────────────

const TABULAR = { fontVariant: ['tabular-nums' as const] }
/** The readouts' largest size (DESIGN.md allowance: Today's board only). */
export const READOUT_MAX = 88
/** Never smaller than the system Display. */
const READOUT_MIN = 28

/** Each character's cell as a share of the size: every digit the same width, so nothing jitters. */
function cellShare(ch: string): number {
  if (/\d/.test(ch)) return 0.5
  if (ch === ':') return 0.22
  return 0.34
}

/** The readout size that fits `text` in `width`, between the Display size and READOUT_MAX. */
export function readoutSize(text: string, width: number): number {
  const shares = [...text].reduce((sum, ch) => sum + cellShare(ch), 0)
  return Math.max(READOUT_MIN, Math.min(READOUT_MAX, Math.floor(width / Math.max(1, shares))))
}

/**
 * The widest form a readout can take at its current length, for sizing: every
 * digit as an 8, and never narrower than "88:88". A session left running for
 * ten hours reads "10:00:00", one digit wider than "8:88:88", and still fits.
 */
export function readoutFootprint(value: string, clock: boolean): string {
  if (!clock) return value
  const widest = value.replace(/\d/g, '8')
  return widest.length < '88:88'.length ? '88:88' : widest
}

function Digits({
  value,
  size,
  color,
  testID,
}: {
  value: string
  size: number
  color: ColorTokens
  testID?: string
}) {
  const line = Math.round(size * 0.95)
  return (
    <XStack testID={testID}>
      {[...value].map((ch, i) => (
        <Text
          key={i}
          width={Math.round(size * cellShare(ch))}
          text="center"
          fontFamily="$display"
          fontWeight="800"
          fontSize={size}
          lineHeight={line}
          color={color}
          maxFontSizeMultiplier={1}
          style={TABULAR}
        >
          {ch}
        </Text>
      ))}
    </XStack>
  )
}

/** A number on the board, one layer of digits. The screen reader hears `label`. */
export function Readout({
  value,
  label,
  size,
  testID,
}: {
  value: string
  label: string
  size: number
  testID?: string
}) {
  const roles = useSystemRoles()
  return (
    <YStack self="flex-start" accessible accessibilityRole="text" accessibilityLabel={label}>
      <Digits value={value} size={size} color={roles.words} testID={testID} />
    </YStack>
  )
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? '' : 's'}`
}

/** What the screen reader hears for the clock. Minutes only while it runs, so it changes once a minute. */
export function clockLabel(seconds: number, running: boolean): string {
  const whole = Math.max(0, Math.floor(seconds))
  const h = Math.floor(whole / 3600)
  const m = Math.floor((whole % 3600) / 60)
  const s = whole % 60
  const parts = [
    h > 0 ? plural(h, 'hour') : null,
    plural(m, 'minute'),
    running ? null : plural(s, 'second'),
  ]
  return `Clock, ${parts.filter(Boolean).join(' ')}`
}

/**
 * The session's active time, the leaf that ticks: only these digits re-render
 * each second (hooks/useSessionClock). It stands still while paused.
 */
export function ClockReadout({
  clock,
  width,
  size,
  testID,
}: {
  clock: SessionClockData
  width: number
  /** The board's shared readout size; the clock steps down past an hour to stay inside its cell. */
  size: number
  testID?: string
}) {
  const seconds = useSessionClock(clock)
  const running = clock.pausedAt === undefined
  const text = formatWorkoutClock(seconds)
  const fit = Math.min(size, readoutSize(readoutFootprint(text, true), width))
  return <Readout value={text} label={clockLabel(seconds, running)} size={fit} testID={testID} />
}

// ─────────────────────────────────────────────────────────────────────────────
// THE BOARD
// ─────────────────────────────────────────────────────────────────────────────

export type BoardStatus = 'pregame' | 'live' | 'paused' | 'final' | 'off' | 'preview' | 'setup'

/** Start Workout, the finished readouts and the title "Rest day" say the other three. */
const STATUS_WORD: Partial<Record<BoardStatus, string>> = {
  live: 'Live',
  paused: 'Paused',
  preview: 'Preview',
  setup: 'No plan yet',
}

/**
 * The status tag. LIVE is the one filled tag (DESIGN.md allowance: marker
 * fill, only while a session runs); every other status is an outline.
 */
function StatusTag({ status, testID }: { status: BoardStatus; testID: string }) {
  const roles = useSystemRoles()
  const live = status === 'live'
  return (
    <XStack
      testID={testID}
      self="flex-start"
      items="center"
      gap="$2"
      px="$2"
      py="$1"
      rounded="$2"
      bg={live ? roles.marker : 'transparent'}
      borderWidth={live ? 0 : 1}
      borderColor={hexWithAlpha(roles.words, DIVIDER_OPACITY)}
      accessible
      accessibilityRole="text"
      accessibilityLabel={STATUS_WORD[status]}
    >
      {live ? <YStack width={6} height={6} rounded={3} bg={roles.buttonLabel} aria-hidden /> : null}
      <Overline color={live ? 'buttonLabel' : 'words'} opacity={1}>
        {STATUS_WORD[status]}
      </Overline>
    </XStack>
  )
}

export interface ReadoutCell {
  title: string
  /** A fixed value, or the session clock (ticks while it runs). */
  value: string | { clock: SessionClockData }
  label: string
  testID?: string
}

export interface ScoreboardProps {
  status: BoardStatus
  /** In place of the status tag: the streak, before a workout. */
  strip?: ReactNode
  title: string
  /** The title row opens the workout detail. */
  onOpenTitle?: () => void
  titleRef?: React.Ref<HostInstance>
  /** The title row stays a button but does nothing (e.g. while the workout is starting). */
  titleDisabled?: boolean
  titleLabel?: string
  /** Beside the title, before the chevron: the word Done on a logged workout. */
  titleAccessory?: ReactNode
  cells: readonly ReadoutCell[]
  /** One key and one line; `sub` is a quiet second line (a lift's load), so a number never wraps away from its unit. */
  ticker?: {
    key: string
    text: string
    sub?: string | null
    testID?: string
    /** Makes the ticker a button (the rest day's next session opens its workout). */
    onPress?: () => void
    ref?: React.Ref<HostInstance>
    accessibilityLabel?: string
  } | null
  /** PRE-GAME's warm-up row: "~10 min · 15 exercises", opening the warm-up sheet. */
  warmup?: { summary: string; onPress?: () => void } | null
  /** Text under the readouts when there are none (no plan yet). */
  note?: string | null
  /** Changes re-run the entrance for the parts that change. */
  cue: string
  testID: string
  /** The prefix for the title, readouts and rows (the screen's testID). */
  idPrefix: string
}

/** Board width before layout: the window less the gutters, as wide as a phone at most. */
function useInitialBoardWidth(): number {
  return Math.min(useWindowDimensions().width, 440) - 32
}

export function Scoreboard({
  status,
  strip,
  title,
  onOpenTitle,
  titleRef,
  titleDisabled,
  titleLabel,
  titleAccessory,
  cells,
  ticker,
  warmup,
  note,
  cue,
  testID,
  idPrefix,
}: ScoreboardProps) {
  const roles = useSystemRoles()
  const hairline = hexWithAlpha(roles.words, DIVIDER_OPACITY)
  const [width, setWidth] = useState(useInitialBoardWidth())
  // Both readouts share one size, set by the wider one, so they sit on one baseline.
  const inner = cells.length > 1 ? Math.floor((width - 1) / 2) - 32 : width - 32
  const size = Math.min(
    ...cells.map((c) =>
      readoutSize(
        typeof c.value === 'string' ? c.value : readoutFootprint(formatWorkoutClock(0), true),
        inner
      )
    ),
    READOUT_MAX
  )

  const titleText = (
    // Capped (MAX_FONT_SCALE.instrument, not Display's 1.25): it is the one thing on the board.
    // Past it "Conditioning" is wider than the title column and would break mid-word
    <Display
      testID={`${idPrefix}-workout-name`}
      flex={1}
      accessibilityRole="text"
      maxFontSizeMultiplier={MAX_FONT_SCALE.instrument}
    >
      {title}
    </Display>
  )

  return (
    <Rise distance={12}>
      <YStack
        testID={testID}
        bg={roles.boardSurface}
        rounded={RADIUS_ROLES.sheet}
        borderWidth={1}
        borderColor={hairline}
        overflow="hidden"
        onLayout={(e: LayoutChangeEvent) => setWidth(Math.round(e.nativeEvent.layout.width))}
      >
        {strip ? (
          <YStack borderBottomWidth={1} borderColor={hairline}>
            {strip}
          </YStack>
        ) : STATUS_WORD[status] ? (
          <XStack
            px="$4"
            minH={MIN_TOUCH}
            items="center"
            borderBottomWidth={1}
            borderColor={hairline}
          >
            <Rise cue={`${cue}-${status}`}>
              <StatusTag status={status} testID={`${idPrefix}-status`} />
            </Rise>
          </XStack>
        ) : null}

        <YStack px="$4" pt="$3" pb={cells.length > 0 ? '$1' : '$3'}>
          <Rise cue={cue} delay={SCOREBOARD_STAGGER_MS}>
            {onOpenTitle ? (
              <Pressable
                ref={titleRef}
                onPress={titleDisabled ? undefined : onOpenTitle}
                disabled={titleDisabled}
                accessibilityState={{ disabled: Boolean(titleDisabled) }}
                testID={`${idPrefix}-open-workout`}
                accessibilityRole="button"
                accessibilityLabel={titleLabel ?? `${title}. Open workout.`}
                style={{ ...ROW_PRESS, minHeight: MIN_TOUCH, justifyContent: 'center' }}
              >
                <XStack items="center" gap="$3" pointerEvents="none">
                  {titleText}
                  {titleAccessory}
                  <YStack aria-hidden>
                    <ChevronRight size={22} color={roles.words} />
                  </YStack>
                </XStack>
              </Pressable>
            ) : (
              <View ref={titleRef} collapsable={false}>
                <XStack minH={MIN_TOUCH} items="center" gap="$3">
                  {titleText}
                  {titleAccessory}
                </XStack>
              </View>
            )}
          </Rise>
          {note ? <Supporting pb="$1">{note}</Supporting> : null}
        </YStack>

        {cells.length > 0 ? (
          <XStack>
            {cells.map((c, i) => (
              <React.Fragment key={c.title}>
                {i > 0 ? <YStack width={1} bg={hairline} /> : null}
                <YStack flex={1} px="$4" pt="$2" pb="$3" gap="$1">
                  <Overline>{c.title}</Overline>
                  <Rise cue={cue} delay={SCOREBOARD_STAGGER_MS * (2 + i)} distance={14}>
                    {typeof c.value === 'string' ? (
                      <Readout value={c.value} label={c.label} size={size} testID={c.testID} />
                    ) : (
                      <ClockReadout
                        clock={c.value.clock}
                        width={inner}
                        size={size}
                        testID={c.testID}
                      />
                    )}
                  </Rise>
                </YStack>
              </React.Fragment>
            ))}
          </XStack>
        ) : null}

        {ticker
          ? (() => {
              const pressable = Boolean(ticker.onPress)
              const row = (
                <XStack
                  px="$4"
                  py="$2.5"
                  minH={48}
                  gap="$3"
                  items="center"
                  borderTopWidth={1}
                  borderColor={hairline}
                  pointerEvents={pressable ? 'none' : 'auto'}
                >
                  <Overline minW={64}>{ticker.key}</Overline>
                  <YStack flex={1}>
                    <Body fontWeight="600" testID={pressable ? undefined : ticker.testID}>
                      {ticker.text}
                    </Body>
                    {ticker.sub ? (
                      <Supporting
                        numeric
                        testID={ticker.testID ? `${ticker.testID}-load` : undefined}
                      >
                        {ticker.sub}
                      </Supporting>
                    ) : null}
                  </YStack>
                  {pressable ? (
                    <YStack aria-hidden>
                      <ChevronRight size={20} color={roles.words} />
                    </YStack>
                  ) : null}
                </XStack>
              )
              return pressable ? (
                <Pressable
                  ref={ticker.ref}
                  onPress={ticker.onPress}
                  testID={ticker.testID}
                  accessibilityRole="button"
                  accessibilityLabel={ticker.accessibilityLabel ?? `${ticker.key}: ${ticker.text}`}
                  style={ROW_PRESS}
                >
                  {row}
                </Pressable>
              ) : (
                row
              )
            })()
          : null}

        {warmup ? (
          <Pressable
            onPress={warmup.onPress}
            testID={`${idPrefix}-warmup`}
            accessibilityRole="button"
            accessibilityLabel={`Warm-up, ${warmup.summary.replace(/ · /g, ', ')}. Open warm-up.`}
            style={{ ...ROW_PRESS, minHeight: 48, justifyContent: 'center' }}
          >
            <XStack
              px="$4"
              py="$2.5"
              gap="$3"
              items="center"
              borderTopWidth={1}
              borderColor={hairline}
              pointerEvents="none"
            >
              <Overline minW={64}>Warm-up</Overline>
              <Body flex={1} numeric>
                {warmup.summary}
              </Body>
              <YStack aria-hidden>
                <ChevronRight size={18} color={roles.words} />
              </YStack>
            </XStack>
          </Pressable>
        ) : null}
      </YStack>
    </Rise>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// THE SCHEDULE UNDER THE BOARD
// ─────────────────────────────────────────────────────────────────────────────

/** "Friday 27", or "Friday, Jan 15" a week or more away. */
export function spokenDay({ dayName, month, date }: UpNextData): string {
  return month ? `${dayName}, ${month} ${date}` : `${dayName} ${date}`
}

/**
 * Today's finished workout, over the next one: a tick, its name, and the way
 * into its detail. The screen reader hears Done; the tick says it to everyone else.
 */
export function DoneRow({
  name,
  onOpen,
  openRef,
  idPrefix,
}: {
  name: string
  onOpen?: () => void
  openRef?: React.Ref<HostInstance>
  idPrefix: string
}) {
  const roles = useSystemRoles()
  return (
    <Pressable
      ref={openRef}
      onPress={onOpen}
      testID={`${idPrefix}-open-workout`}
      accessibilityRole="button"
      accessibilityLabel={`${name}, Done. Open workout.`}
      style={{ ...ROW_PRESS, minHeight: 52, justifyContent: 'center' }}
    >
      <XStack py="$2.5" gap="$4" items="center" pointerEvents="none">
        <YStack items="center" minW={36} aria-hidden>
          <Check size={20} color={roles.words} strokeWidth={2.5} />
        </YStack>
        <Body flex={1} fontWeight="600" testID={`${idPrefix}-workout-name`}>
          {name}
        </Body>
        <YStack aria-hidden>
          <ChevronRight size={20} color={roles.words} />
        </YStack>
      </XStack>
    </Pressable>
  )
}

/** The next sessions to do, at most two: "Up next", then the one after. */
export function ScheduleRows({
  upcoming: all,
  onOpen,
  idPrefix,
  shownOnBoard = 0,
  heading = shownOnBoard > 0 ? 'After that' : 'Up next',
  limit,
  firstRef,
}: {
  upcoming: readonly UpNextData[]
  onOpen?: (templateId?: string, slot?: WorkoutSlot) => void
  idPrefix: string
  /**
   * How many sessions the board above already shows. On a rest day the board
   * carries the next session, so the list starts at the one after it.
   */
  shownOnBoard?: number
  /** Null for none: the row follows today's finished workout. */
  heading?: string | null
  limit?: number
  firstRef?: React.Ref<HostInstance>
}) {
  const roles = useSystemRoles()
  const hairline = hexWithAlpha(roles.words, DIVIDER_OPACITY)
  const upcoming = all.slice(shownOnBoard, limit === undefined ? undefined : shownOnBoard + limit)
  if (upcoming.length === 0) return null
  return (
    <YStack testID={`${idPrefix}-schedule`}>
      {heading ? <Overline pb="$1">{heading}</Overline> : null}
      {upcoming.map((u, at) => {
        const i = at + shownOnBoard
        return (
          <Pressable
            key={`${u.dateISO}-${u.templateId}`}
            ref={at === 0 ? firstRef : undefined}
            onPress={() => onOpen?.(u.templateId, u.slot)}
            testID={i === 0 ? `${idPrefix}-up-next` : `${idPrefix}-up-next-${i + 1}`}
            accessibilityRole="button"
            accessibilityLabel={`${i === 0 ? 'Up next' : 'Then'}: ${spokenDay(u)}, ${u.name}${u.meta ? `, ${u.meta}` : ''}`}
            style={{ ...ROW_PRESS, minHeight: 64, justifyContent: 'center' }}
          >
            <XStack
              py="$2.5"
              gap="$4"
              items="center"
              borderTopWidth={1}
              borderColor={hairline}
              pointerEvents="none"
            >
              <YStack items="center" minW={36}>
                <Caption>{u.dayShort}</Caption>
                <SectionTitle numeric accessibilityRole="text">
                  {String(u.date)}
                </SectionTitle>
                {u.month ? <Caption>{u.month}</Caption> : null}
              </YStack>
              <YStack flex={1} gap="$0.5">
                <Body fontWeight="600">{u.name}</Body>
                {u.meta ? <Supporting numeric>{u.meta}</Supporting> : null}
              </YStack>
              <YStack aria-hidden>
                <ChevronRight size={20} color={roles.words} />
              </YStack>
            </XStack>
          </Pressable>
        )
      })}
    </YStack>
  )
}
