import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import {
  AccessibilityInfo,
  Platform,
  Pressable,
  View as RNView,
  type AccessibilityActionEvent,
  type HostInstance,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  ScrollView,
  type ViewStyle,
} from 'react-native'
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated'
import { ChevronLeft, ChevronRight, GripVertical } from '@tamagui/lucide-icons'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { XStack, YStack } from 'tamagui'
import { RADIUS_ROLES } from '../../../lib/spaceScale'
import { DEFAULT_SPORT, type Scheme, type Sport } from '../../../lib/sportTokens'
import { FeedbackFlag } from '../../feedback'
import { TourTarget, useTourTarget } from '../../tour/targets'
import {
  Body,
  Caption,
  DIVIDER_OPACITY,
  Display,
  Divider,
  MUTED_OPACITY,
  SectionTitle,
  Supporting,
  SystemThemeProvider,
  TextAction,
  hexWithAlpha,
  useSystemRoles,
  type SystemTabId,
} from '../../system'
import {
  canMove,
  moveRefusal,
  scheduleTargets,
  WEEK_SAVING,
  type ScheduleDay,
  type ScheduleMoveState,
  type ScheduleSession,
  type ScheduleTarget,
  type WeekScheduleData,
} from '../../../lib/trainingScreens'
import { focusOn, sayNotice, useScheduleMoveBar } from './ScheduleMoveBar'
import {
  DoneWord,
  IconControl,
  ListCard,
  MIN_TOUCH,
  ROW_PRESS,
  Segmented,
  TrainingScreen,
} from './TrainingParts'
import {
  HOLD_MS,
  SETTLE,
  useGripResponder,
  useHoldResponder,
  useScheduleDrag,
  type DragApi,
  type DragSurface,
} from './useScheduleDrag'
import { useWeekSwipe } from './useWeekSwipe'

export type ScheduleView = 'week' | 'month'

const VIEW_OPTIONS = [
  { value: 'week', label: 'Week' },
  { value: 'month', label: 'Month' },
] as const

/** A session row's height, and a rest row's: a target keeps the height of the row it replaces. */
const SESSION_ROW_HEIGHT = 64
/** How close to the top or bottom of the list the held row starts it scrolling. */
const EDGE = 88
/** The scroll's top speed near an edge, in points a frame. */
const EDGE_SPEED = 14
/** The grip's width; its hit slop makes it 44pt. */
const GRIP_WIDTH = 36
/**
 * How hard the list should scroll under a held row: -1 (up, fast) to 1
 * (down, fast), 0 outside the edge zones. `fingerY`, `top` and `bottom` are
 * window coordinates; `top` is the visible top of the list (below the status
 * bar and the Dynamic Island), `bottom` its visible bottom (above the tab bar).
 */
export function edgePull(fingerY: number, top: number, bottom: number, edge = EDGE): number {
  if (bottom - top <= 0) return 0
  // A short list: the zones never meet in the middle.
  const zone = Math.min(edge, (bottom - top) / 3)
  if (fingerY < top + zone) return -Math.min(1, (top + zone - fingerY) / zone)
  if (fingerY > bottom - zone) return Math.min(1, (fingerY - (bottom - zone)) / zone)
  return 0
}

/** The Week | Month segments, and the feedback flag at the end of the row. */
export function ScheduleTopBar({
  view,
  onChangeView,
  testID,
}: {
  view: ScheduleView
  onChangeView?: (view: ScheduleView) => void
  testID: string
}) {
  return (
    <XStack items="center" justify="space-between" gap="$3">
      <YStack minW={168} shrink={0}>
        <Segmented
          options={VIEW_OPTIONS}
          value={view}
          onChange={onChangeView}
          label="Schedule view"
          fitContent
          testID={`${testID}-view`}
        />
      </YStack>
      <FeedbackFlag screen="program" />
    </XStack>
  )
}

/** The week's dates between the arrows, and under them its phase and week. */
function WeekNavigator({
  title,
  supporting,
  lockNote,
  pointAhead,
  onPrevious,
  onNext,
  testID,
}: {
  title: string
  /** Null leaves the line empty, at its own height. */
  supporting: string | null
  /** When a locked week opens: read out with its dates. */
  lockNote: string | null
  /** The app tour's stop, on a week with no workout to stop at. */
  pointAhead: boolean
  onPrevious?: () => void
  onNext?: () => void
  testID: string
}) {
  const roles = useSystemRoles()
  const spoken = useRef(title)
  useEffect(() => {
    if (spoken.current === title) return
    spoken.current = title
    // Android and the web read the title's live region
    if (Platform.OS === 'ios') {
      AccessibilityInfo.announceForAccessibility(
        [title, supporting, lockNote].filter(Boolean).join('. ')
      )
    }
  }, [title, supporting, lockNote])
  return (
    <XStack items="center" justify="space-between" testID={`${testID}-navigator`}>
      <IconControl label="Previous week" onPress={onPrevious} testID={`${testID}-previous`}>
        <ChevronLeft size={22} color={roles.words} />
      </IconControl>
      <YStack items="center" flex={1} accessibilityLiveRegion="polite" aria-live="polite">
        <Display numeric text="center" testID={`${testID}-title`}>
          {title}
        </Display>
        <Supporting numeric text="center" testID={`${testID}-supporting`}>
          {supporting ?? ' '}
        </Supporting>
      </YStack>
      <TourTarget id={pointAhead ? 'week' : undefined} hint="Go to next week to see your workouts.">
        <IconControl label="Next week" onPress={onNext} testID={`${testID}-next`}>
          <ChevronRight size={22} color={roles.words} />
        </IconControl>
      </TourTarget>
    </XStack>
  )
}

function DayLabel({ day, date, isToday }: { day: string; date: number; isToday: boolean }) {
  const color = isToday ? 'marker' : 'words'
  return (
    <YStack width={40} items="center" pt="$2" aria-hidden>
      <Caption color={color} opacity={isToday ? 1 : undefined} fontWeight={isToday ? '700' : '400'}>
        {day}
      </Caption>
      <SectionTitle numeric color={color} accessibilityRole="text" fontWeight="700">
        {String(date)}
      </SectionTitle>
    </YStack>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// DRAG
// ─────────────────────────────────────────────────────────────────────────────

/** A drag held still, for tests: the row lifted `offsetY` from its place, over the day `overISO`. */
export interface HeldDrag {
  sourceKey: string
  overISO: string | null
  offsetY: number
}

/** Where the card shows a move landing or springing back: from `from` points off its place, to 0. */
interface Settle {
  from: number
  token: number
}

/**
 * The card part of a row: it lifts and follows the finger while held, and
 * lands from where it was let go. Transform only; no motion under Reduce
 * Motion, just the state change.
 */
function LiftFrame({
  lifted,
  dragY,
  lift,
  settle,
  still,
  children,
}: {
  lifted: boolean
  dragY: SharedValue<number>
  lift: SharedValue<number>
  settle?: Settle
  still: boolean
  children: ReactNode
}) {
  const offset = useSharedValue(0)
  useLayoutEffect(() => {
    if (!settle || still || settle.from === 0) return
    // Jump to where it was, then settle: one animation, so the start can't be lost.
    offset.value = withSequence(withTiming(settle.from, { duration: 0 }), withTiming(0, SETTLE))
    // A new token is a new landing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settle?.token])
  const style = useAnimatedStyle(() => ({
    transform: [
      { translateY: (lifted ? dragY.value : 0) + offset.value },
      { scale: lifted ? lift.value : 1 },
    ],
  }))
  return <Animated.View style={[{ flex: 1 }, style]}>{children}</Animated.View>
}

/** The web keeps the page from scrolling or selecting text under a held row. */
const WEB_GRIP: ViewStyle | null =
  Platform.OS === 'web'
    ? ({
        touchAction: 'none',
        cursor: 'grab',
        userSelect: 'none',
      } as unknown as ViewStyle)
    : null
const WEB_ROW: ViewStyle | null =
  Platform.OS === 'web' ? ({ userSelect: 'none' } as ViewStyle) : null

// ─────────────────────────────────────────────────────────────────────────────
// ROWS
// ─────────────────────────────────────────────────────────────────────────────

/**
 * A place a workout can go, drawn where the day's row was, at the same
 * height: a dashed box in the words with what will happen ("Move to Thu,
 * Nov 26" / "Swap with Upper Push/Pull"). The one under the finger is
 * stroked in the marker. While picked up with Move it is a button.
 */
function TargetBox({
  target,
  over,
  meta,
  height,
  onPress,
  testID,
}: {
  target: ScheduleTarget
  over: boolean
  meta?: string
  height: number
  onPress?: () => void
  testID: string
}) {
  const roles = useSystemRoles()
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole="button"
      accessibilityLabel={target.spoken}
      testID={`${testID}-target`}
      style={{ ...ROW_PRESS, flex: 1 }}
    >
      <YStack
        flex={1}
        minH={height}
        px="$3"
        rounded={RADIUS_ROLES.container}
        borderWidth={over ? 2 : 1}
        borderStyle={over ? 'solid' : 'dashed'}
        borderColor={over ? roles.marker : hexWithAlpha(roles.words, DIVIDER_OPACITY)}
        items="center"
        justify="center"
        gap="$0.5"
        pointerEvents="none"
        testID={`${testID}-target-box`}
      >
        <Supporting
          text="center"
          opacity={over ? 1 : undefined}
          fontWeight={over ? '600' : '400'}
          testID={`${testID}-target-label`}
        >
          {target.label}
        </Supporting>
        {meta ? (
          <Caption numeric text="center">
            {meta}
          </Caption>
        ) : null}
      </YStack>
    </Pressable>
  )
}

function RestRow({
  entry,
  rowID,
}: {
  entry: Extract<ScheduleDay, { kind: 'rest' }>
  rowID: string
}) {
  const roles = useSystemRoles()
  return (
    <YStack flex={1} minH={MIN_TOUCH} justify="center" gap="$2" testID={`${rowID}-rest`}>
      <Supporting>Rest</Supporting>
      <Divider sport={roles.sport} scheme={roles.scheme} />
    </YStack>
  )
}

/** A workout's row: on its day in the Week view, and under the calendar in the Month view. */
export function SessionCard({
  entry,
  rowID,
  hold,
  gripHandlers,
  showMove,
  selected = false,
  onMove,
  onOpen,
  actions,
  onAction,
  liftNote,
  openRef,
  tourStop = false,
}: {
  entry: ScheduleSession
  rowID: string
  /** A long-press picks it up, or says why it stays put. */
  hold?: ReturnType<typeof useHoldResponder>
  /** Shows the grip, which picks it up at once. */
  gripHandlers?: ReturnType<typeof useGripResponder>
  showMove: boolean
  selected?: boolean
  onMove?: () => void
  onOpen?: () => void
  actions?: { name: string; label: string }[]
  onAction?: (name: string) => void
  /**
   * While held: what letting go here does ("Swap with …", in the marker), or
   * why it won't take. On the card itself, because the card covers the target.
   */
  liftNote?: { text: string; takes: boolean } | null
  /** The row's button, so focus can follow a moved workout. Keep it stable. */
  openRef?: (node: unknown) => void
  /** The app tour stops here. */
  tourStop?: boolean
}) {
  const roles = useSystemRoles()
  const isToday = entry.status === 'today'
  const inProgress = entry.fixed === 'in-progress'
  const locked = entry.fixed === 'locked'
  const movable: boolean = canMove(entry)
  const tourRef = useTourTarget(tourStop ? 'week' : undefined)
  const buttonRef = useCallback(
    (node: HostInstance | null) => {
      openRef?.(node)
      tourRef?.(node)
    },
    [openRef, tourRef]
  )

  return (
    <RNView {...hold?.panHandlers} style={hold ? WEB_ROW : null}>
      <ListCard selected={selected || isToday}>
        {/* Names line up on one column; the grip sits at the trailing edge, as iOS reorder handles do. */}
        <XStack minH={SESSION_ROW_HEIGHT} pr={gripHandlers ? 0 : '$3'} gap="$2" items="center">
          <Pressable
            ref={buttonRef as never}
            onPress={onOpen}
            disabled={!onOpen}
            onLongPress={hold ? (event) => hold.onLongPress(entry, event) : undefined}
            onPressOut={hold?.onPressOut}
            delayLongPress={HOLD_MS}
            accessibilityRole="button"
            accessibilityLabel={`${entry.day} ${entry.date}, ${entry.name}, ${entry.meta}${
              entry.status === 'done' ? ', Done' : isToday ? ', Today' : ''
            }${inProgress ? ', In progress' : ''}${locked ? ', Locked' : ''}`}
            accessibilityHint={
              gripHandlers ? 'Opens the workout. Hold and drag to move it.' : undefined
            }
            accessibilityActions={actions}
            onAccessibilityAction={(e: AccessibilityActionEvent) =>
              onAction?.(e.nativeEvent.actionName)
            }
            testID={`${rowID}-open`}
            style={{
              ...ROW_PRESS,
              flex: 1,
              alignSelf: 'stretch',
              justifyContent: 'center',
            }}
          >
            {/* The button reaches the card's edge, so a tap there opens it too */}
            <YStack gap="$0.5" py="$2" pl="$3" pointerEvents="none">
              <Body fontWeight="600" opacity={locked ? MUTED_OPACITY : 1}>
                {entry.name}
              </Body>
              {/*
                While held, the minutes line says what letting go does, at the
                same size on one line: the card never changes height mid-drag.
              */}
              {liftNote ? (
                <Supporting
                  numberOfLines={1}
                  color={liftNote.takes ? 'marker' : undefined}
                  opacity={liftNote.takes ? 1 : undefined}
                  fontWeight={liftNote.takes ? '700' : '400'}
                  testID={`${rowID}-lift-note`}
                >
                  {liftNote.text}
                </Supporting>
              ) : (
                <Supporting numeric>{entry.meta}</Supporting>
              )}
              {isToday ? (
                <Caption color="marker" opacity={1} fontWeight="700" testID={`${rowID}-today`}>
                  Today
                </Caption>
              ) : null}
              {inProgress ? <Caption testID={`${rowID}-in-progress`}>In progress</Caption> : null}
            </YStack>
          </Pressable>
          {entry.status === 'done' ? (
            <DoneWord testID={`${rowID}-done`} />
          ) : showMove ? (
            <TextAction
              label="Move"
              accessibilityLabel={`Move ${entry.name}`}
              onPress={onMove}
              testID={`${rowID}-move`}
            />
          ) : movable ? null : (
            <Pressable
              onPress={onOpen}
              accessibilityRole="button"
              accessibilityLabel={`Open ${entry.name}`}
              style={{
                minWidth: MIN_TOUCH,
                minHeight: MIN_TOUCH,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <YStack aria-hidden pointerEvents="none">
                <ChevronRight size={18} color={roles.words} />
              </YStack>
            </Pressable>
          )}
          {gripHandlers ? (
            <RNView
              {...gripHandlers}
              testID={`${rowID}-grip`}
              aria-hidden
              accessible={false}
              importantForAccessibility="no-hide-descendants"
              // 36 wide plus 4 each side: a 44pt target that keeps the row narrow
              hitSlop={{ left: 4, right: 4 }}
              style={[
                {
                  width: GRIP_WIDTH,
                  alignSelf: 'stretch',
                  alignItems: 'center',
                  justifyContent: 'center',
                },
                WEB_GRIP,
              ]}
            >
              <GripVertical size={16} color={roles.words} />
            </RNView>
          ) : null}
        </XStack>
      </ListCard>
    </RNView>
  )
}

/** A Week row's card, wired to the drag. */
function DraggableCard({
  api,
  draggable,
  ...card
}: Omit<React.ComponentProps<typeof SessionCard>, 'hold' | 'gripHandlers'> & {
  api: DragApi
  draggable: boolean
}) {
  const hold = useHoldResponder(api)
  const grip = useGripResponder(card.entry, api)
  return <SessionCard {...card} hold={hold} gripHandlers={draggable ? grip : undefined} />
}

export interface ProgramWeekScheduleScreenProps extends WeekScheduleData {
  /** The move under way, shared with the Month view. */
  move?: ScheduleMoveState
  sport?: Sport | string
  scheme?: Scheme
  /** The welcome visit's line, such as "Up next · Wed, Nov 25 · Lower Body Foundation". */
  welcome?: string | null
  onChangeView?: (view: ScheduleView) => void
  onPreviousWeek?: () => void
  onNextWeek?: () => void
  onReturnToThisWeek?: () => void
  /** Move on a workout row: pick it up, so its targets show and take a tap, on any week. */
  onPickUp?: (workout: ScheduleSession) => void
  /**
   * The workout `source` goes to `target`: a free day takes it, a workout
   * trades places with it. Called on a drop, a tap on a target while picked
   * up, and a screen reader's Move earlier / Move later.
   */
  onMoveTo?: (source: ScheduleSession, target: ScheduleTarget) => void
  /** Why a drop didn't take (or null to clear it), for the docked line. */
  onNotice?: (notice: string | null) => void
  onCancelMove?: () => void
  onOpenWorkout?: (workout: ScheduleSession) => void
  onSelectTab?: (tab: SystemTabId) => void
  /** Tests hold a drag still. */
  heldDrag?: HeldDrag
  testID?: string
}

/** Nothing picked up, nothing to say. */
export const NO_MOVE: ScheduleMoveState = {
  picked: null,
  notice: null,
  saving: false,
}

function ProgramWeekScheduleInner({
  sport,
  scheme,
  title,
  supporting,
  lockNote,
  thisWeek,
  days,
  move = NO_MOVE,
  welcome,
  onChangeView,
  onPreviousWeek,
  onNextWeek,
  onReturnToThisWeek,
  onPickUp,
  onMoveTo,
  onNotice,
  onCancelMove,
  onOpenWorkout,
  onSelectTab,
  heldDrag,
  testID,
}: Required<Pick<ProgramWeekScheduleScreenProps, 'sport' | 'scheme' | 'testID'>> &
  Omit<ProgramWeekScheduleScreenProps, 'sport' | 'scheme' | 'testID'>) {
  const roles = useSystemRoles()
  const { picked, notice, saving } = move
  const insets = useSafeAreaInsets()
  const [settles, setSettles] = useState<Record<string, Settle>>({})
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null)
  // Each workout's button, so focus can follow a move made with a tap or a screen reader.
  const openRefs = useRef<Record<string, unknown>>({})
  const openSetters = useRef<Record<string, (node: unknown) => void>>({})
  const openRef = (key: string) =>
    (openSetters.current[key] ??= (node) => {
      openRefs.current[key] = node
    })
  // The row focus goes to next, taken once by the effect below; the tick re-runs it.
  const focusNext = useRef<string | null>(null)
  const [focusTick, setFocusTick] = useState(0)
  const focusRow = (key: string) => {
    focusNext.current = key
    setFocusTick((n) => n + 1)
  }

  /** Where the rows are and how the list is scrolled, read between renders. */
  const list = useRef({
    days,
    insetTop: insets.top,
    rows: {} as Record<string, { y: number; h: number }>,
    // The list's visible band in the window (measured at pick-up).
    band: null as { top: number; bottom: number } | null,
    scrollY: 0,
    viewportH: 0,
    contentH: 0,
    // The row picked up, and the scroll it was picked up at.
    source: null as { y: number; h: number } | null,
    startScrollY: 0,
    // The move being saved, so a refusal can spring it back from where it landed.
    sent: null as {
      source: string
      target: string
      swap: boolean
      seen?: boolean
    } | null,
  })
  list.current.days = days
  list.current.insetTop = insets.top

  const surface = useMemo((): DragSurface => {
    const L = list.current
    const offset = (dy: number) => dy + (L.scrollY - L.startScrollY)
    return {
      begin: (workout) => {
        L.source = L.rows[workout.key] ?? null
        L.startScrollY = L.scrollY
        L.sent = null
        L.band = null
        const view = scrollRef.current as unknown as {
          measureInWindow?: (cb: (x: number, y: number, w: number, h: number) => void) => void
        } | null
        view?.measureInWindow?.((_x, y, _w, h) => {
          if (h > 0) L.band = { top: Math.max(y, L.insetTop), bottom: y + h }
        })
      },
      place: ({ dy }) => ({ x: 0, y: offset(dy) }),
      home: () => ({ x: 0, y: 0 }),
      dateAt: ({ dy }) => {
        if (!L.source) return undefined
        const middle = L.source.y + L.source.h / 2 + offset(dy)
        // The gaps between rows keep the day last under it, so the highlight doesn't flicker.
        return L.days.find(({ key }) => {
          const row = L.rows[key]
          return row && middle >= row.y && middle <= row.y + row.h
        })?.dateISO
      },
      // Near the top or bottom, the list scrolls under the held row.
      frame: ({ y }) => {
        if (!L.band || L.viewportH <= 0 || y === 0) return false
        // The finger against the visible list, in window coordinates: under
        // the Dynamic Island doesn't count as the top, the tab bar isn't in it.
        const pull = edgePull(y, L.band.top, L.band.bottom)
        if (pull === 0) return false
        const max = Math.max(0, L.contentH - L.viewportH)
        // Faster the deeper it goes, eased in so the edge isn't a cliff.
        const speed = Math.sign(pull) * Math.abs(pull) ** 2 * EDGE_SPEED
        const next = Math.max(0, Math.min(max, L.scrollY + speed))
        if (next === L.scrollY) return false
        L.scrollY = next
        scrollRef.current?.scrollTo({ y: next, animated: false })
        return true
      },
    }
  }, [])

  const drag = useScheduleDrag({
    days,
    picked,
    saving,
    surface,
    // It lands where it was let go; the cards settle from there.
    onDrop: (source, target, at) =>
      commit(source, target, { fromTop: (list.current.source?.y ?? 0) + at.y }),
    onNotice,
    onCancelMove,
    initial: heldDrag ? initialDrag(days, heldDrag) : undefined,
  })
  const { api, held, source, targets, still } = drag
  const swipe = useWeekSwipe({
    onPrevious: onPreviousWeek,
    onNext: onNextWeek,
    enabled: !held,
  })
  // The app tour shows this week: its first workout, or the way to one
  const tourStop = thisWeek ? days.find((day) => day.kind === 'session') : undefined

  // Each row's height when a workout was picked up: a target box keeps it, so
  // nothing under the held card moves (today's card is taller than 64).
  const heights = useMemo(
    () =>
      source ? Object.fromEntries(Object.entries(list.current.rows).map(([k, r]) => [k, r.h])) : {},
    // Measured once per pick-up.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [source?.key]
  )

  /** A landing: each row's card starts `from` points off its place and settles. */
  const land = (offsets: Record<string, number>) => {
    if (still) return
    const token = Date.now()
    setSettles((now) => ({
      ...now,
      ...Object.fromEntries(Object.entries(offsets).map(([key, from]) => [key, { from, token }])),
    }))
  }

  /**
   * Sends a move, and lands the cards from where they were. One move at a
   * time: while the last one saves, a new one waits and says so. With a tap
   * or a screen reader, focus follows the workout to its new day.
   */
  const commit = (
    from: ScheduleSession,
    target: ScheduleTarget,
    options: { fromTop?: number; focus?: boolean } = {}
  ) => {
    if (saving) {
      sayNotice(WEEK_SAVING, onNotice)
      return
    }
    const L = list.current
    const onShow = days.some((day) => day.key === from.key)
    const s = onShow ? L.rows[from.key] : undefined
    const t = L.rows[target.key]
    const swap = target.kind === 'swap'
    if (s && t) {
      land({
        // The workout comes in from where it was let go (or from its old row)
        [target.key]: (options.fromTop ?? s.y) - t.y,
        // On a swap, the other one comes in from the target's row
        ...(swap ? { [from.key]: t.y - s.y } : {}),
      })
      L.sent = { source: from.key, target: target.key, swap }
    }
    if (options.focus) focusRow(target.key)
    onMoveTo?.(from, target)
  }

  // The move sent is followed render by render. The render after it is sent
  // shows whether the parent took it (saving) or not (then nothing waits on
  // it). When the save finishes refused (a notice came with it), the cards
  // spring back from where they landed, before the frame paints.
  useLayoutEffect(() => {
    const { sent, rows } = list.current
    if (!sent) return
    if (saving) {
      sent.seen = true
      return
    }
    list.current.sent = null
    const s = rows[sent.source]
    const t = rows[sent.target]
    if (!sent.seen || !notice || !s || !t) return
    land({
      [sent.source]: t.y - s.y,
      ...(sent.swap ? { [sent.target]: s.y - t.y } : {}),
    })
  })

  // Focus follows a workout moved with a tap or a screen reader action, and
  // goes back to one put down with Cancel.
  useEffect(() => {
    const key = focusNext.current
    if (!key) return
    focusNext.current = null
    focusOn(openRefs.current[key])
  }, [focusTick, days])

  /** A screen reader's Move earlier / Move later: the nearest day before or after that takes it. */
  const nearestTargets = (workout: ScheduleSession) => {
    const all = Object.values(scheduleTargets(days, workout))
    return {
      before: all.filter((t) => t.dateISO < workout.dateISO).at(-1),
      after: all.find((t) => t.dateISO > workout.dateISO),
    }
  }

  const footer = useScheduleMoveBar({
    picked,
    notice,
    onCancelMove: () => {
      if (picked) focusRow(picked.key)
      onCancelMove?.()
    },
    testID,
  })

  return (
    <TrainingScreen
      sport={sport}
      scheme={scheme}
      ground="instrument"
      activeTab="program"
      onSelectTab={
        onSelectTab &&
        ((tab) => {
          // Program again, from Program: this week, from the top
          if (tab === 'program') scrollRef.current?.scrollTo({ y: 0, animated: !still })
          onSelectTab(tab)
        })
      }
      footer={footer}
      scroll={{
        ref: scrollRef,
        scrollEnabled: !held,
        scrollEventThrottle: 16,
        onScroll: (e: NativeSyntheticEvent<NativeScrollEvent>) => {
          if (!held) list.current.scrollY = e.nativeEvent.contentOffset.y
        },
        onLayout: (e: LayoutChangeEvent) => {
          list.current.viewportH = e.nativeEvent.layout.height
        },
        onContentSizeChange: (_w: number, h: number) => {
          list.current.contentH = h
        },
      }}
      testID={testID}
    >
      <YStack>
        <YStack pb="$3">
          <ScheduleTopBar view="week" onChangeView={onChangeView} testID={testID} />
        </YStack>
        <WeekNavigator
          title={title}
          supporting={supporting}
          lockNote={lockNote}
          pointAhead={thisWeek && !tourStop}
          onPrevious={onPreviousWeek}
          onNext={onNextWeek}
          testID={testID}
        />
        {/* Always this tall, so the way back comes and goes without moving the days. */}
        <YStack minH={MIN_TOUCH} items="center" justify="center" testID={`${testID}-under-dates`}>
          {!thisWeek ? (
            <YStack>
              <TextAction
                label="Back to this week"
                color={roles.marker}
                onPress={onReturnToThisWeek}
                testID={`${testID}-return`}
              />
            </YStack>
          ) : welcome ? (
            <Supporting
              numeric
              text="center"
              accessibilityLiveRegion="polite"
              testID={`${testID}-welcome`}
            >
              {welcome}
            </Supporting>
          ) : null}
        </YStack>
        {lockNote ? (
          <Supporting text="center" pb="$3" testID={`${testID}-locked`}>
            {lockNote}
          </Supporting>
        ) : null}

        <YStack gap="$2" {...swipe} testID={`${testID}-days`}>
          {days.map((entry) => {
            const rowID = `${testID}-day-${entry.date}`
            const dayTarget = targets[entry.dateISO]
            const target = dayTarget?.key === entry.key ? dayTarget : undefined
            const lifted = drag.lifted?.key === entry.key
            const isToday = entry.kind === 'session' && entry.status === 'today'

            let body: ReactNode
            if (target && source) {
              body = (
                <TargetBox
                  target={target}
                  over={held?.over === entry.dateISO}
                  meta={target.kind === 'swap' && entry.kind === 'session' ? entry.meta : undefined}
                  height={
                    heights[entry.key] ??
                    (entry.kind === 'session' ? SESSION_ROW_HEIGHT : MIN_TOUCH)
                  }
                  onPress={
                    !held && onMoveTo ? () => commit(source, target, { focus: true }) : undefined
                  }
                  testID={rowID}
                />
              )
            } else if (entry.kind === 'rest') {
              body = <RestRow entry={entry} rowID={rowID} />
            } else {
              const movable = canMove(entry)
              const near = movable && onMoveTo ? nearestTargets(entry) : null
              const actions: { name: string; label: string }[] = []
              if (near?.before) {
                actions.push({
                  name: 'moveEarlier',
                  label: `Move earlier: ${near.before.label}`,
                })
              }
              if (near?.after) {
                actions.push({
                  name: 'moveLater',
                  label: `Move later: ${near.after.label}`,
                })
              }
              const why = picked && moveRefusal(days, picked, entry.dateISO)
              body = (
                <DraggableCard
                  entry={entry}
                  rowID={rowID}
                  draggable={movable && !!onMoveTo}
                  showMove={movable && !picked && !lifted}
                  selected={source?.key === entry.key}
                  liftNote={lifted && held ? drag.note : null}
                  openRef={openRef(entry.key)}
                  tourStop={entry === tourStop}
                  api={api}
                  onMove={onPickUp ? () => onPickUp(entry) : undefined}
                  // With a workout picked up, a tap on a day that won't take it says why
                  onOpen={
                    why
                      ? () => sayNotice(why, onNotice)
                      : onOpenWorkout
                        ? () => onOpenWorkout(entry)
                        : undefined
                  }
                  actions={actions}
                  onAction={(name) => {
                    const to = name === 'moveEarlier' ? near?.before : near?.after
                    if (to) commit(entry, to, { focus: true })
                  }}
                />
              )
            }

            return (
              <XStack
                key={entry.key}
                gap="$2"
                testID={rowID}
                z={lifted ? 10 : 0}
                accessible={entry.kind === 'rest' && !target ? true : undefined}
                accessibilityLabel={
                  entry.kind === 'rest' && !target ? `${entry.day} ${entry.date}, Rest` : undefined
                }
                onLayout={(e: LayoutChangeEvent) => {
                  const { y, height } = e.nativeEvent.layout
                  list.current.rows[entry.key] = { y, h: height }
                }}
              >
                <DayLabel day={entry.day} date={entry.date} isToday={isToday} />
                <YStack flex={1} position="relative">
                  {lifted ? (
                    // Where it was picked up from, under the held card.
                    <YStack
                      position="absolute"
                      t={0}
                      r={0}
                      b={0}
                      l={0}
                      rounded={RADIUS_ROLES.container}
                      borderWidth={1}
                      borderStyle="dashed"
                      borderColor={hexWithAlpha(roles.words, DIVIDER_OPACITY)}
                      aria-hidden
                      pointerEvents="none"
                      testID={`${rowID}-origin`}
                    />
                  ) : null}
                  <LiftFrame
                    lifted={lifted}
                    dragY={drag.y}
                    lift={drag.scale}
                    settle={settles[entry.key]}
                    still={still}
                  >
                    {body}
                  </LiftFrame>
                </YStack>
              </XStack>
            )
          })}
        </YStack>
      </YStack>
    </TrainingScreen>
  )
}

function initialDrag(days: readonly ScheduleDay[], { sourceKey, overISO, offsetY }: HeldDrag) {
  const source = days.filter(canMove).find((day) => day.key === sourceKey)
  return source ? { source, over: overISO, x: 0, y: offsetY } : undefined
}

/**
 * Program, on the calendar week, Sunday to Saturday (Instrument). No play. A
 * workout that can move is dragged by its grip (or held, then dragged) onto a
 * free day to move it, or onto another workout to swap the two. Move does the
 * same with taps, and reaches any other week. A done, locked or in-progress
 * workout stays on its day. The arrows, or a sideways swipe on the days, step
 * a week.
 */
export function ProgramWeekScheduleScreen({
  sport = DEFAULT_SPORT,
  scheme = 'chalkboard',
  testID = 'program-week',
  ...rest
}: ProgramWeekScheduleScreenProps) {
  return (
    <SystemThemeProvider sport={sport} scheme={scheme}>
      <ProgramWeekScheduleInner sport={sport} scheme={scheme} testID={testID} {...rest} />
    </SystemThemeProvider>
  )
}
