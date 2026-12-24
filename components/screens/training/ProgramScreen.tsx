import React, { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  AccessibilityInfo,
  PanResponder,
  Platform,
  Pressable,
  useWindowDimensions,
  type GestureResponderEvent,
} from 'react-native'
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated'
import { Check, ChevronRight } from '@tamagui/lucide-icons'
import { XStack, YStack, type ColorTokens } from 'tamagui'
import { useReducedMotion } from '../../../hooks/useReducedMotion'
import { DEFAULT_SPORT, phaseMarker, type Scheme, type Sport } from '../../../lib/sportTokens'
import {
  seasonWeekCard,
  type ScorebugData,
  type SeasonData,
  type SeasonSession,
  type SeasonWeekCard,
} from '../../../lib/trainingScreens'
import type { WorkoutSlot } from '../../../lib/workoutSlot'
import { useTourTarget } from '../../tour/targets'
import { SeasonSlider } from '../../board/SeasonSlider'
import { FeedbackFlag } from '../../feedback'
import {
  Body,
  Caption,
  Divider,
  MUTED_OPACITY,
  Overline,
  Scorebug,
  Supporting,
  SystemThemeProvider,
  TextAction,
  useSystemRoles,
  type SystemTabId,
} from '../../system'
import { LockTip } from './LockTip'
import { ListCard, ROW_PRESS, TrainingScreen } from './TrainingParts'

export interface ProgramScreenProps {
  sport?: Sport | string
  scheme?: Scheme
  scorebug: ScorebugData
  /** Every week of the plan, for the slider and its card. */
  season: SeasonData
  /** The plan week the slider is on; the athlete's own when absent. */
  week?: number
  /** The slider (or "Back to this week") chose another week. */
  onShowWeek?: (week: number) => void
  /** A one-off line under the scorebug, such as the welcome visit's "Up next". */
  notice?: string | null
  /** "Modify your schedule": opens the shown week's schedule, by plan week. */
  onOpenWeekSchedule?: (week: number) => void
  /** A session row: opens its workout. */
  onOpenSession?: (templateId: string, slot?: WorkoutSlot) => void
  onSelectTab?: (tab: SystemTabId) => void
  testID?: string
}

/** A session row's height: day and date on two lines. */
const SESSION_ROW_MIN = 64
/** Week contents cross-fade: the new one in, the old one out a little faster. */
const FADE_IN_MS = 150
const FADE_OUT_MS = 120
const FADE_EASE = Easing.bezier(0.23, 1, 0.32, 1)
/** The week card's swipe: claimed past this many points sideways. */
const CARD_SWIPE_SLOP = 12
/** A swipe this far from touch-down steps a week… */
const CARD_SWIPE_MIN = 40
/** …and so does a shorter flick, this far at this speed (points per ms). */
const CARD_FLICK_MIN = 24
const CARD_FLICK_SPEED = 0.3

/**
 * The week a sideways swipe on the card lands on: left goes a week later,
 * right a week earlier. `dx` is from touch-down, not from when the card took
 * the touch; `vx` is the release speed.
 */
export function cardSwipeWeek(
  week: number,
  dx: number,
  vx: number,
  firstWeek: number,
  lastWeek: number
): number {
  const far = Math.abs(dx) >= CARD_SWIPE_MIN
  const flick = Math.abs(dx) >= CARD_FLICK_MIN && Math.abs(vx) >= CARD_FLICK_SPEED
  if (!far && !flick) return week
  return Math.min(lastWeek, Math.max(firstWeek, week + (dx < 0 ? 1 : -1)))
}

/**
 * Whether a press came from the keyboard (react-native-web hands Pressable
 * the key event) rather than a touch or a click.
 */
export function pressedByKeyboard(e?: { nativeEvent?: unknown; type?: unknown }): boolean {
  const native = e?.nativeEvent as { type?: unknown; detail?: unknown } | undefined
  const type = native?.type ?? e?.type
  if (typeof type === 'string' && type.startsWith('key')) return true
  // Enter or Space on a <button> fires a click with no clicks counted.
  return type === 'click' && native?.detail === 0
}

/**
 * Whether a screen reader is on (iOS and Android): its activations move with
 * no motion, like the keyboard's. Not on the web: react-native-web always
 * answers yes, which would still every mouse click. There the press event
 * tells a keyboard press from a click.
 */
function useScreenReader(): boolean {
  const [on, setOn] = useState(false)
  useEffect(() => {
    if (Platform.OS === 'web') return
    let live = true
    AccessibilityInfo.isScreenReaderEnabled?.()
      .then((value) => {
        if (live && value) setOn(true)
      })
      .catch(() => {})
    const sub = AccessibilityInfo.addEventListener?.('screenReaderChanged', (value: boolean) =>
      setOn(value)
    )
    return () => {
      live = false
      sub?.remove()
    }
  }, [])
  return on
}

/**
 * Two layers: the shown content in the flow, and for one fade the content it
 * replaced over it, fading out. Under Reduce Motion the content just swaps.
 * The leaving layer is hidden from touch and the screen reader. The frame is
 * as tall as the shown content and clips the leaving layer to it, so a
 * longer week fading out never spills past the shorter one coming in.
 */
function CrossFade({
  fadeKey,
  instant = false,
  children,
}: {
  fadeKey: string | number
  /** Swap with no fade: the change came from the keyboard or the screen reader. */
  instant?: boolean
  children: ReactNode
}) {
  const reduced = useReducedMotion()
  const [leaving, setLeaving] = useState<{
    key: string | number
    node: ReactNode
  } | null>(null)
  const shown = useRef({ key: fadeKey, node: children })
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const inOpacity = useSharedValue(1)
  const outOpacity = useSharedValue(0)
  const inStyle = useAnimatedStyle(() => ({ opacity: inOpacity.get() }))
  const outStyle = useAnimatedStyle(() => ({ opacity: outOpacity.get() }))

  // Before paint: a new key starts the fade with the content it replaces.
  useLayoutEffect(() => {
    const previous = shown.current
    shown.current = { key: fadeKey, node: children }
    if (previous.key === fadeKey) return
    if (instant || reduced !== false) {
      if (timer.current) clearTimeout(timer.current)
      setLeaving(null)
      inOpacity.set(1)
      return
    }
    setLeaving(previous)
    inOpacity.set(0)
    inOpacity.set(withTiming(1, { duration: FADE_IN_MS, easing: FADE_EASE }))
    outOpacity.set(1)
    outOpacity.set(withTiming(0, { duration: FADE_OUT_MS, easing: FADE_EASE }))
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => setLeaving(null), FADE_IN_MS + 10)
  })
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current)
    },
    []
  )

  return (
    <YStack position="relative" overflow={leaving ? 'hidden' : 'visible'} testID="cross-fade">
      <Animated.View style={inStyle}>{children}</Animated.View>
      {leaving ? (
        <Animated.View
          pointerEvents="none"
          aria-hidden
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          testID="cross-fade-leaving"
          style={[{ position: 'absolute', top: 0, left: 0, right: 0 }, outStyle]}
        >
          {leaving.node}
        </Animated.View>
      ) : null}
    </YStack>
  )
}

/** One session: day and date, the name, minutes and exercises, Done or Today. Opens its workout. */
function SessionRow({
  session,
  muted,
  targetRef,
  onOpen,
  testID,
}: {
  session: SeasonSession
  muted: boolean
  targetRef?: React.Ref<React.ComponentRef<typeof Pressable>>
  onOpen?: (templateId: string, slot?: WorkoutSlot) => void
  testID: string
}) {
  const roles = useSystemRoles()
  const word = session.status === 'done' ? 'Done' : session.status === 'today' ? 'Today' : null
  const textOpacity = muted ? MUTED_OPACITY : 1
  const spoken = [session.dateLabel, session.name, session.meta, word, muted ? 'locked' : null]
    .filter(Boolean)
    .join(', ')
  return (
    <Pressable
      ref={targetRef}
      testID={testID}
      onPress={onOpen ? () => onOpen(session.templateId, session.slot) : undefined}
      disabled={!onOpen}
      accessibilityRole="button"
      accessibilityLabel={`${spoken}. Open workout.`}
      style={({ pressed }) => ({
        ...ROW_PRESS,
        minHeight: SESSION_ROW_MIN,
        justifyContent: 'center',
        opacity: pressed ? MUTED_OPACITY : 1,
      })}
    >
      <XStack px="$4" py="$3" gap="$3" items="center" pointerEvents="none">
        <YStack width={36} items="flex-start" aria-hidden opacity={textOpacity}>
          <Overline opacity={1}>{session.day}</Overline>
          <Body numeric fontWeight="700">
            {String(session.date)}
          </Body>
          {/* Moved outside the card's dates: the month says which 4th */}
          {session.month ? <Caption opacity={1}>{session.month}</Caption> : null}
        </YStack>
        <YStack flex={1} gap="$0.5">
          <Body
            fontWeight={session.status === 'today' ? '700' : '500'}
            numberOfLines={2}
            opacity={textOpacity}
          >
            {session.name}
          </Body>
          <Supporting numeric>{word ? `${session.meta} · ${word}` : session.meta}</Supporting>
        </YStack>
        <YStack aria-hidden width={18} items="center" opacity={textOpacity}>
          {session.status === 'done' ? (
            <Check size={16} color={roles.words} />
          ) : (
            <ChevronRight size={18} color={roles.words} />
          )}
        </YStack>
      </XStack>
    </Pressable>
  )
}

/**
 * The card's title: "THIS WEEK · NOV 29 – DEC 5" on the athlete's own week,
 * just "DEC 6 – DEC 12" on another (the scorebug shows its number; the
 * screen reader still hears "Week 7 · …"), and on a locked week the lock
 * glyph after it, a button that opens a tip saying when and why.
 */
function WeekTitle({ card, testID }: { card: SeasonWeekCard; testID: string }) {
  return (
    <XStack items="center" minH={44}>
      <YStack
        shrink={1}
        accessible
        accessibilityRole="header"
        accessibilityLabel={card.locked ? `${card.label}, locked` : card.label}
        testID={`${testID}-week-title`}
      >
        <Overline numeric>{card.title}</Overline>
      </YStack>
      {card.locked && card.lockNote && card.lockWhy ? (
        <LockTip why={card.lockWhy} testID={`${testID}-week-lock`} />
      ) : null}
    </XStack>
  )
}

/**
 * "Back to this week", at the end of the card's title row: right under the
 * slider, where the athlete scrubbed away. The row is 44pt tall either way,
 * so it fades in without moving anything. Under Reduce Motion, or after a
 * keyboard or screen-reader step, it just shows. Its label is in the live
 * phase's marker, so the way home stands out.
 */
function BackToThisWeek({
  onPress,
  sport,
  scheme,
  color,
  instant,
  testID,
}: {
  onPress: (e: GestureResponderEvent) => void
  sport: Sport | string
  scheme: Scheme
  color: ColorTokens
  instant: boolean
  testID: string
}) {
  const reduced = useReducedMotion()
  const still = instant || reduced !== false
  const opacity = useSharedValue(still ? 1 : 0)
  const style = useAnimatedStyle(() => ({ opacity: opacity.get() }))
  useEffect(() => {
    if (still) {
      opacity.set(1)
      return
    }
    opacity.set(withTiming(1, { duration: FADE_IN_MS, easing: FADE_EASE }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return (
    <Animated.View style={[{ flexShrink: 1 }, style]} testID={`${testID}-fade`}>
      <TextAction
        label="Back to this week"
        onPress={onPress}
        sport={sport}
        scheme={scheme}
        color={color}
        testID={testID}
      />
    </Animated.View>
  )
}

/** The week's sessions, then when it unlocks, if it is locked. */
function WeekBody({
  card,
  sport,
  scheme,
  onOpenSession,
  testID,
}: {
  card: SeasonWeekCard
  sport: Sport | string
  scheme: Scheme
  onOpenSession?: (templateId: string, slot?: WorkoutSlot) => void
  testID: string
}) {
  const weekRef = useTourTarget(card.thisWeek && !card.locked && onOpenSession ? 'week' : undefined)
  const firstWorkout = card.sessions.find((session) => !!session.templateId)
  return (
    <YStack gap="$2">
      {card.sessions.length > 0 ? (
        <ListCard surface="board" testID={`${testID}-sessions`}>
          {card.sessions.map((session, index) => (
            <YStack key={session.key}>
              {index > 0 ? <Divider sport={sport} scheme={scheme} inset={16} /> : null}
              <SessionRow
                session={session}
                muted={card.locked}
                targetRef={session === firstWorkout ? weekRef : undefined}
                onOpen={onOpenSession}
                testID={`${testID}-session-${session.key}`}
              />
            </YStack>
          ))}
        </ListCard>
      ) : (
        <Supporting testID={`${testID}-week-empty`}>Nothing planned this week yet.</Supporting>
      )}
      {/* Below the card, so changing weeks never moves the rows. */}
      {card.lockNote ? (
        <Supporting testID={`${testID}-week-locked`}>{card.lockNote}</Supporting>
      ) : null}
    </YStack>
  )
}

function ProgramInner({
  sport,
  scheme,
  scorebug,
  season,
  week: controlledWeek,
  onShowWeek,
  notice,
  onOpenWeekSchedule,
  onOpenSession,
  onSelectTab,
  testID,
}: Required<Pick<ProgramScreenProps, 'sport' | 'scheme' | 'testID'>> &
  Omit<ProgramScreenProps, 'sport' | 'scheme' | 'testID'>) {
  // Uncontrolled when the route doesn't keep the week (tests).
  const [ownWeek, setOwnWeek] = useState(season.currentWeek)
  // Keyboard and screen-reader steps swap the card with no fade.
  const [stepped, setStepped] = useState(false)
  // Opening Program already on another week (back from a schedule): nothing enters, it is there.
  const [opened, setOpened] = useState(false)
  useEffect(() => setOpened(true), [])
  // Past this text size the week title and "Back to this week" don't fit on one row
  const stackTitle = useWindowDimensions().fontScale > 1.15
  const week = controlledWeek ?? ownWeek
  const screenReader = useScreenReader()
  const showWeek = (next: number, via: 'gesture' | 'step' = 'gesture') => {
    setStepped(via === 'step')
    if (controlledWeek === undefined) setOwnWeek(next)
    onShowWeek?.(next)
  }
  /** Home to the athlete's week: with no motion from the keyboard or a screen reader. */
  const goHome = (e?: GestureResponderEvent) =>
    showWeek(season.currentWeek, screenReader || pressedByKeyboard(e) ? 'step' : 'gesture')
  const card = seasonWeekCard(season, week)
  const phaseOfWeek = season.phases.find((p) => card.week >= p.from && card.week <= p.to)?.phase
  const lastWeek = season.phases[season.phases.length - 1]?.to ?? season.currentWeek
  const firstWeek = season.phases[0]?.from ?? 1
  const currentPhase =
    season.phases.find((p) => season.currentWeek >= p.from && season.currentWeek <= p.to)?.phase ??
    'GPP'
  const homeInk = phaseMarker(sport, scheme, currentPhase).hex as ColorTokens

  // A sideways swipe on the week card steps a week; the ruler follows it. The
  // distance counts from touch-down: the responder resets dx when it takes
  // the touch, which would lose the first 12pt of a short flick.
  const swipe = useRef({ week, showWeek, startX: Number.NaN, startT: 0 })
  swipe.current.week = week
  swipe.current.showWeek = showWeek
  const cardSwipe = useMemo(() => {
    const fromStart = (e: GestureResponderEvent, fallback: number) => {
      const dx = e.nativeEvent.pageX - swipe.current.startX
      return Number.isFinite(dx) ? dx : fallback
    }
    return PanResponder.create({
      // Only notes where the finger went down; the rows keep their taps.
      onStartShouldSetPanResponderCapture: (e) => {
        swipe.current.startX = e.nativeEvent.pageX
        swipe.current.startT = Date.now()
        return false
      },
      onMoveShouldSetPanResponder: (e, g) => {
        const dx = fromStart(e, g.dx)
        return Math.abs(dx) > CARD_SWIPE_SLOP && Math.abs(dx) > Math.abs(g.dy) * 1.5
      },
      onPanResponderRelease: (e, g) => {
        const { week: at, showWeek: show } = swipe.current
        const dx = fromStart(e, g.dx)
        // With one move event the responder's vx understates a quick flick:
        // the average speed since touch-down backs it up.
        const average = Math.abs(dx) / Math.max(1, Date.now() - swipe.current.startT)
        const speed = Math.max(Math.abs(g.vx), average)
        const next = cardSwipeWeek(at, dx, speed, firstWeek, lastWeek)
        if (next !== at) show(next)
      },
    })
  }, [firstWeek, lastWeek])

  return (
    <TrainingScreen
      sport={sport}
      scheme={scheme}
      ground="board"
      activeTab="program"
      onSelectTab={(tab) => {
        // The Program tab brings the slider home.
        if (tab === 'program') showWeek(season.currentWeek)
        onSelectTab?.(tab)
      }}
      testID={testID}
    >
      {/* No screen title: the tab bar already says Program. The phase lives on the slider. */}
      <YStack gap="$3">
        {/*
          Alive on Program: the week the ruler is on, its numeral in that
          phase's marker (the words at 0.72 when locked). Away from this
          week, a tap brings the ruler home.
        */}
        <XStack items="center" justify="space-between" gap="$3">
          <Scorebug
            sport={sport}
            scheme={scheme}
            week={card.week}
            phase={phaseOfWeek}
            locked={card.locked}
            instant={stepped}
            onPress={card.thisWeek ? undefined : goHome}
            actionLabel="Back to this week."
            chevron={false}
            testID={`${testID}-scorebug`}
          />
          <FeedbackFlag screen="program" />
        </XStack>
        {notice ? <Supporting testID={`${testID}-notice`}>{notice}</Supporting> : null}
      </YStack>

      <SeasonSlider
        sport={sport}
        scheme={scheme}
        phases={season.phases}
        currentWeek={season.currentWeek}
        week={card.week}
        onWeek={showWeek}
        instant={stepped}
        spokenValue={card.spoken}
        testID={`${testID}-season`}
      />

      <YStack gap="$1" testID={`${testID}-week`}>
        {/*
          One row at ordinary text sizes. At larger ones the title and the way
          back don't fit side by side, so the way back goes under the title.
        */}
        <XStack
          items={stackTitle ? 'flex-start' : 'center'}
          justify="space-between"
          gap={stackTitle ? '$1' : '$3'}
          flexDirection={stackTitle ? 'column' : 'row'}
          testID={`${testID}-week-head`}
        >
          <YStack flex={stackTitle ? undefined : 1} self="stretch" justify="center">
            <CrossFade fadeKey={card.week} instant={stepped}>
              <WeekTitle card={card} testID={testID} />
            </CrossFade>
          </YStack>
          {card.thisWeek ? null : (
            <BackToThisWeek
              onPress={goHome}
              sport={sport}
              scheme={scheme}
              color={homeInk}
              instant={stepped || !opened}
              testID={`${testID}-this-week`}
            />
          )}
        </XStack>
        <YStack {...cardSwipe.panHandlers} testID={`${testID}-week-swipe`}>
          <CrossFade fadeKey={card.week} instant={stepped}>
            <WeekBody
              card={card}
              sport={sport}
              scheme={scheme}
              onOpenSession={onOpenSession}
              testID={testID}
            />
          </CrossFade>
        </YStack>
        {/* Under the card: the title row keeps its end for the way back. A plain text action, no chevron. */}
        <TextAction
          label="Modify your schedule"
          onPress={onOpenWeekSchedule ? () => onOpenWeekSchedule(card.week) : undefined}
          sport={sport}
          scheme={scheme}
          testID={`${testID}-view-week`}
        />
      </YStack>
    </TrainingScreen>
  )
}

/**
 * Program. The scorebug, the season as a slider that steps week by week, and
 * one week card that follows it: the athlete's own week to start, any other
 * week once scrubbed (its sessions, muted and locked until its check-in).
 */
export function ProgramScreen({
  sport = DEFAULT_SPORT,
  scheme = 'chalkboard',
  testID = 'program',
  ...rest
}: ProgramScreenProps) {
  return (
    <SystemThemeProvider sport={sport} scheme={scheme}>
      <ProgramInner sport={sport} scheme={scheme} testID={testID} {...rest} />
    </SystemThemeProvider>
  )
}
