import { BugAction } from '../../feedback/BugAction'
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  AccessibilityInfo,
  PanResponder,
  Platform,
  Pressable,
  View as RNView,
  type AccessibilityActionEvent,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  ScrollView,
  type ViewStyle,
} from 'react-native'
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated'
import { ChevronLeft, ChevronRight, GripVertical } from '@tamagui/lucide-icons'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { XStack, YStack } from 'tamagui'
import { useReducedMotion } from '../../../hooks/useReducedMotion'
import { selectionFeedback } from '../../../lib/haptics'
import { RADIUS_ROLES } from '../../../lib/spaceScale'
import { DEFAULT_SPORT, type Scheme, type Sport } from '../../../lib/sportTokens'
import {
  Body,
  Caption,
  DIVIDER_OPACITY,
  Display,
  Divider,
  SectionTitle,
  Supporting,
  SystemThemeProvider,
  TextAction,
  hexWithAlpha,
  useSystemRoles,
  type SystemTabId,
} from '../../system'
import {
  fixedReason,
  moveRefusal,
  scheduleTargets,
  WEEK_SAVING,
  type ScheduleDay,
  type ScheduleTarget,
  type WeekScheduleData,
} from '../../../lib/trainingScreens'
import {
  DoneWord,
  IconControl,
  ListCard,
  MIN_TOUCH,
  ROW_PRESS,
  Segmented,
  TrainingScreen,
} from './TrainingParts'

/** The helper line; the one shown while a workout is picked up with Move; and when it has nowhere to go. */
export const WEEK_HELPER = 'Drag a workout to another day, or tap Move.'
export const WEEK_MOVING_HELPER = 'Drag it, or tap a day to move or swap.'
export const WEEK_NO_TARGET = 'No free day or workout to swap with this week.'

export type ScheduleView = 'week' | 'month'

const VIEW_OPTIONS = [
  { value: 'week', label: 'Week' },
  { value: 'month', label: 'Month' },
] as const

/** A session row's height, and a rest row's: a target keeps the height of the row it replaces. */
const SESSION_ROW_HEIGHT = 64
/** Pick-up: the row grows this much, quickly, from its own centre. */
const LIFT_SCALE = 1.02
const LIFT = { duration: 150, easing: Easing.bezier(0.23, 1, 0.32, 1) }
/** Spring-back and landing: ease-out, under 300ms, and interruptible (a shared value). */
const SETTLE = { duration: 200, easing: Easing.bezier(0.23, 1, 0.32, 1) }
/** How close to the top or bottom of the list the held row starts it scrolling. */
const EDGE = 88
/** The scroll's top speed near an edge, in points a frame. */
const EDGE_SPEED = 14
/** The grip's width; its hit slop makes it 44pt. */
const GRIP_WIDTH = 36
/** A long-press on the row picks it up (the grip picks it up at once). */
const HOLD_MS = 300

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

/** Back to the Program board, and the Week | Month segments. */
export function ScheduleTopBar({
  view,
  onChangeView,
  onBack,
  testID,
}: {
  view: ScheduleView
  onChangeView?: (view: ScheduleView) => void
  onBack?: () => void
  testID: string
}) {
  return (
    <XStack items="center" justify="space-between" gap="$2" flexWrap="wrap">
      {/* Back, not a screen title: the tab bar already says Program. */}
      <TextAction
        label="Back"
        accessibilityLabel="Back to Program board"
        onPress={onBack}
        testID={`${testID}-back`}
      />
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
      <BugAction screen={view === 'week' ? 'program_week' : 'program_month'} />
    </XStack>
  )
}

/** Previous / next arrows around the period's Display and its supporting line. */
export function PeriodNavigator({
  title,
  supporting,
  unit,
  onPrevious,
  onNext,
  testID,
}: {
  title: string
  supporting: string
  unit: 'week' | 'month'
  onPrevious?: () => void
  onNext?: () => void
  testID: string
}) {
  const roles = useSystemRoles()
  return (
    <XStack items="center" justify="space-between" testID={`${testID}-navigator`}>
      <IconControl label={`Previous ${unit}`} onPress={onPrevious} testID={`${testID}-previous`}>
        <ChevronLeft size={22} color={roles.words} />
      </IconControl>
      <YStack items="center" flex={1}>
        <Display numeric text="center" testID={`${testID}-title`}>
          {title}
        </Display>
        <Supporting numeric testID={`${testID}-supporting`}>
          {supporting}
        </Supporting>
      </YStack>
      <IconControl label={`Next ${unit}`} onPress={onNext} testID={`${testID}-next`}>
        <ChevronRight size={22} color={roles.words} />
      </IconControl>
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

/** A drag held still, for the workbench: the row lifted `offsetY` from its place, over `overKey`. */
export interface HeldDrag {
  sourceKey: string
  overKey: string | null
  offsetY: number
}

/** What a row needs from the screen's drag. Stable for the screen's life. */
interface DragApi {
  /** A row picked up by its grip (`grip`) or a long-press (`hold`). */
  begin: (key: string) => void
  /** The finger moved `dy` from where the drag started; it is at `fingerY` in the window. */
  move: (dy: number, fingerY: number) => void
  /** Let go: onto a target commits, anywhere else springs back. */
  end: () => void
  /** The system took the touch away: spring back, say nothing. */
  cancel: () => void
  /** A long-press on a workout that stays put says why. */
  refuse: (day: ScheduleDay) => void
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
    ? ({ touchAction: 'none', cursor: 'grab', userSelect: 'none' } as unknown as ViewStyle)
    : null
const WEB_ROW: ViewStyle | null =
  Platform.OS === 'web' ? ({ userSelect: 'none' } as ViewStyle) : null

/** The grip: picks the row up at once. 44pt wide, the row's height; hidden from screen readers (they use the row's actions). */
function useGripResponder(key: string, api: DragApi) {
  return useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: () => api.begin(key),
        onPanResponderMove: (_, g) => api.move(g.dy, g.moveY),
        // Once held, the scroll can't take it back.
        onPanResponderTerminationRequest: () => false,
        onPanResponderRelease: () => api.end(),
        onPanResponderTerminate: () => api.cancel(),
      }),
    [key, api]
  )
}

/**
 * A long-press on the row picks it up; the next move takes the touch from
 * the row's button (capture phase), so the finger carries it on.
 */
function useHoldResponder(key: string, api: DragApi) {
  const armed = useRef(false)
  const granted = useRef(false)
  const responder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponderCapture: () => armed.current,
        onPanResponderGrant: () => {
          granted.current = true
        },
        onPanResponderMove: (_, g) => api.move(g.dy, g.moveY),
        onPanResponderTerminationRequest: () => false,
        onPanResponderRelease: () => {
          armed.current = false
          granted.current = false
          api.end()
        },
        onPanResponderTerminate: () => {
          armed.current = false
          granted.current = false
          api.cancel()
        },
      }),
    [api]
  )
  const onLongPress = () => {
    armed.current = true
    granted.current = false
    api.begin(key)
  }
  // Let go without moving after the long-press: the row's button ends it.
  // When the move handler took the touch instead, it ends the drag itself.
  const onPressOut = () => {
    if (!armed.current) return
    setTimeout(() => {
      if (armed.current && !granted.current) {
        armed.current = false
        api.end()
      }
    }, 0)
  }
  return { responder, onLongPress, onPressOut }
}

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

function SessionCard({
  entry,
  rowID,
  draggable,
  showMove,
  selected,
  api,
  onMove,
  onOpen,
  actions,
  onAction,
  liftNote,
  openRef,
}: {
  entry: Extract<ScheduleDay, { kind: 'session' }>
  rowID: string
  /** A grip, and a long-press that picks it up. */
  draggable: boolean
  showMove: boolean
  selected: boolean
  api: DragApi
  onMove?: () => void
  onOpen?: () => void
  actions: { name: string; label: string }[]
  onAction: (name: string) => void
  /**
   * While held: what letting go here does ("Swap with …", in the marker), or
   * why it won't take. On the card itself, because the card covers the target.
   */
  liftNote?: { text: string; takes: boolean } | null
  /** The row's button, so focus can follow a moved workout. */
  openRef?: (node: unknown) => void
}) {
  const roles = useSystemRoles()
  const isToday = entry.status === 'today'
  const inProgress = entry.fixed === 'in-progress'
  const grip = useGripResponder(entry.key, api)
  const hold = useHoldResponder(entry.key, api)
  const canMove = entry.canMove !== false && !entry.fixed

  return (
    <RNView {...(draggable ? hold.responder.panHandlers : null)} style={WEB_ROW}>
      <ListCard selected={selected || isToday}>
        {/* Names line up on one column; the grip sits at the trailing edge, as iOS reorder handles do. */}
        <XStack
          minH={SESSION_ROW_HEIGHT}
          pl="$3"
          pr={draggable ? 0 : canMove ? '$2' : '$3'}
          gap="$2"
          items="center"
        >
          <Pressable
            ref={openRef as never}
            onPress={onOpen}
            disabled={!onOpen}
            onLongPress={draggable ? hold.onLongPress : () => api.refuse(entry)}
            onPressOut={draggable ? hold.onPressOut : undefined}
            delayLongPress={HOLD_MS}
            accessibilityRole="button"
            accessibilityLabel={`${entry.day} ${entry.date}, ${entry.name}, ${entry.meta}${
              entry.status === 'done' ? ', Done' : isToday ? ', Today' : ''
            }${inProgress ? ', In progress' : ''}`}
            accessibilityHint={
              draggable ? 'Opens the workout. Hold and drag to move it.' : undefined
            }
            accessibilityActions={actions}
            onAccessibilityAction={(e: AccessibilityActionEvent) =>
              onAction(e.nativeEvent.actionName)
            }
            testID={`${rowID}-open`}
            style={{ ...ROW_PRESS, flex: 1, minHeight: MIN_TOUCH, justifyContent: 'center' }}
          >
            <YStack gap="$0.5" py="$2" pointerEvents="none">
              <Body fontWeight="600">{entry.name}</Body>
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
          ) : canMove ? null : (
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
          {draggable ? (
            <RNView
              {...grip.panHandlers}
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

export interface ProgramWeekScheduleScreenProps extends WeekScheduleData {
  sport?: Sport | string
  scheme?: Scheme
  onBack?: () => void
  onChangeView?: (view: ScheduleView) => void
  onPreviousWeek?: () => void
  onNextWeek?: () => void
  /** Move on a workout row: pick it up, so its targets show and take a tap. */
  onMoveWorkout?: (day: ScheduleDay) => void
  /**
   * The workout `source` goes to `target`: a free day takes it, a workout
   * trades places with it. Called on a drop, a tap on a target while picked
   * up, and a screen reader's Move earlier / Move later.
   */
  onMoveTo?: (source: ScheduleDay, target: ScheduleDay) => void
  /** Why a drop didn't take (or null to clear it), for the notice line. */
  onNotice?: (notice: string | null) => void
  onCancelMove?: () => void
  onOpenWorkout?: (day: ScheduleDay) => void
  onSelectTab?: (tab: SystemTabId) => void
  /** The workbench holds a drag still. */
  heldDrag?: HeldDrag
  testID?: string
}

function ProgramWeekScheduleInner({
  sport,
  scheme,
  title,
  supporting,
  days,
  moving = false,
  movingKey = null,
  noTarget = false,
  notice = null,
  saving: savingProp,
  onBack,
  onChangeView,
  onPreviousWeek,
  onNextWeek,
  onMoveWorkout,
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
  const reduced = useReducedMotion()
  // Unknown (native, first tick) counts as reduced: never start moving before we know.
  const still = reduced !== false
  // The route says when a move is saving; the workbench doesn't, and has nothing to wait for.
  const tracksSaving = savingProp !== undefined
  const saving = savingProp === true

  // The drag in progress: which row is held, and which row is under it.
  const [drag, setDrag] = useState<{ sourceKey: string; overKey: string | null } | null>(
    heldDrag ? { sourceKey: heldDrag.sourceKey, overKey: heldDrag.overKey } : null
  )
  // The row still drawn above the others while it springs back.
  const [liftedKey, setLiftedKey] = useState<string | null>(heldDrag?.sourceKey ?? null)
  const [settles, setSettles] = useState<Record<string, Settle>>({})
  const dragY = useSharedValue(heldDrag?.offsetY ?? 0)
  const lift = useSharedValue(heldDrag ? LIFT_SCALE : 1)
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null)
  const insets = useSafeAreaInsets()
  // Each workout's button, so focus can follow a move made with a tap or a screen reader.
  const openRefs = useRef<Record<string, unknown>>({})
  // The row focus goes to next, taken once by the effect below; the tick re-runs it.
  const focusNext = useRef<string | null>(null)
  const [focusTick, setFocusTick] = useState(0)

  // Picked up with Move, or held: where it can go.
  const sourceKey = drag?.sourceKey ?? (moving ? movingKey : null)
  const targets = useMemo(
    () => (sourceKey ? scheduleTargets(days, sourceKey) : {}),
    [days, sourceKey]
  )
  // Everything the drag reads between renders: row layouts, the scroll, the gesture.
  const live = useRef({
    days,
    targets,
    still,
    moving,
    layouts: {} as Record<string, { y: number; h: number }>,
    // The list's visible band in the window (measured at pick-up), and the finger.
    band: null as { top: number; bottom: number } | null,
    fingerY: 0,
    insetTop: insets.top,
    saving,
    tracksSaving,
    scrollY: 0,
    viewportH: 0,
    contentH: 0,
    startScrollY: 0,
    dy: 0,
    sourceKey: null as string | null,
    overKey: null as string | null,
    raf: 0,
    returnTimer: null as ReturnType<typeof setTimeout> | null,
    // The move being saved, so a refusal can spring it back from where it landed.
    sent: null as { sourceKey: string; targetKey: string; swap: boolean; seen?: boolean } | null,
    onMoveTo,
    onNotice,
    onCancelMove,
  })
  live.current = {
    ...live.current,
    days,
    targets: drag ? live.current.targets : targets,
    still,
    moving,
    saving,
    tracksSaving,
    insetTop: insets.top,
    onMoveTo,
    onNotice,
    onCancelMove,
  }

  // Each row's height when it was picked up: a target box keeps it, so
  // nothing under the held card moves (today's card is taller than 64).
  const heights = useMemo(
    () =>
      sourceKey
        ? Object.fromEntries(Object.entries(live.current.layouts).map(([k, r]) => [k, r.h]))
        : {},
    // Measured once per pick-up.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sourceKey]
  )

  /** A landing: each row's card starts `from` points off its place and settles. */
  const land = (offsets: Record<string, number>) => {
    if (live.current.still) return
    const token = Date.now()
    setSettles((now) => {
      const next = { ...now }
      for (const [key, from] of Object.entries(offsets)) next[key] = { from, token }
      return next
    })
  }

  /** A notice the athlete also hears: live regions don't speak on iOS. */
  const say = (text: string) => {
    live.current.onNotice?.(text)
    AccessibilityInfo.announceForAccessibility(text)
  }

  /**
   * Sends a move, and lands the cards from where they were. One move at a
   * time: while the last one saves, a new one waits and says so. With a tap
   * or a screen reader, focus follows the workout to its new day.
   */
  const commit = (
    source: ScheduleDay,
    target: ScheduleDay,
    goes: ScheduleTarget,
    options: { fromTop?: number; focus?: boolean } = {}
  ) => {
    const L = live.current
    if (L.saving || L.sent) {
      say(WEEK_SAVING)
      return
    }
    const { fromTop, focus } = options
    const s = L.layouts[source.key]
    const t = L.layouts[target.key]
    if (s && t) {
      land({
        // The workout comes in from where it was let go (or from its old row)
        [target.key]: (fromTop ?? s.y) - t.y,
        // On a swap, the other one comes in from the target's row
        ...(goes.kind === 'swap' ? { [source.key]: t.y - s.y } : {}),
      })
    }
    // Once per save: cleared when it saves or is refused (below).
    L.sent = { sourceKey: source.key, targetKey: target.key, swap: goes.kind === 'swap' }
    if (focus) {
      focusNext.current = target.key
      setFocusTick((n) => n + 1)
    }
    L.onMoveTo?.(source, target)
    if (!L.tracksSaving) L.sent = null
  }

  // The move sent is followed render by render. The render after it is sent
  // shows whether the parent took it (saving) or not (then nothing waits on
  // it). When the save finishes refused (a notice came with it), the cards
  // spring back from where they landed, before the frame paints.
  useLayoutEffect(() => {
    const sent = live.current.sent
    if (!sent) return
    if (saving) {
      sent.seen = true
      return
    }
    live.current.sent = null
    if (!sent.seen || !notice) return
    const s = live.current.layouts[sent.sourceKey]
    const t = live.current.layouts[sent.targetKey]
    if (s && t) {
      land({
        [sent.sourceKey]: t.y - s.y,
        ...(sent.swap ? { [sent.targetKey]: s.y - t.y } : {}),
      })
    }
  })

  // Focus follows a workout moved with a tap or a screen reader action.
  useEffect(() => {
    const key = focusNext.current
    if (!key) return
    focusNext.current = null
    const node = openRefs.current[key] as { focus?: () => void } | null | undefined
    if (!node) return
    if (Platform.OS === 'web') {
      node.focus?.()
      return
    }
    // The host view itself: no findNodeHandle, which the New Architecture drops.
    AccessibilityInfo.sendAccessibilityEvent(node as never, 'focus')
  }, [focusTick, days])

  const api: DragApi = useMemo(() => {
    const rowAt = (y: number): string | null => {
      for (const [key, r] of Object.entries(live.current.layouts)) {
        if (y >= r.y && y <= r.y + r.h) return key
      }
      return null
    }
    const offset = () => {
      const L = live.current
      return L.dy + (L.scrollY - L.startScrollY)
    }
    const update = () => {
      const L = live.current
      if (!L.sourceKey) return
      const s = L.layouts[L.sourceKey]
      if (!s) return
      const off = offset()
      dragY.value = off
      // The gaps between rows keep the row last under it, so the highlight doesn't flicker.
      const over = rowAt(s.y + s.h / 2 + off) ?? L.overKey
      if (over !== L.overKey) {
        L.overKey = over
        setDrag({ sourceKey: L.sourceKey, overKey: over })
        if (over && L.targets[over]) selectionFeedback()
      }
    }
    // Near the top or bottom of the list, the list scrolls under the held row.
    const tick = () => {
      const L = live.current
      if (!L.sourceKey) return
      if (L.band && L.viewportH > 0) {
        // The finger against the visible list, in window coordinates: under
        // the Dynamic Island doesn't count as the top, the tab bar isn't in it.
        const pull = edgePull(L.fingerY, L.band.top, L.band.bottom)
        if (pull !== 0) {
          const max = Math.max(0, L.contentH - L.viewportH)
          // Faster the deeper it goes, eased in so the edge isn't a cliff.
          const speed = Math.sign(pull) * Math.abs(pull) ** 2 * EDGE_SPEED
          const next = Math.max(0, Math.min(max, L.scrollY + speed))
          if (next !== L.scrollY) {
            L.scrollY = next
            scrollRef.current?.scrollTo({ y: next, animated: false })
            update()
          }
        }
      }
      L.raf = requestAnimationFrame(tick)
    }
    const stop = () => {
      const L = live.current
      if (L.raf) cancelAnimationFrame(L.raf)
      L.raf = 0
      L.sourceKey = null
      L.overKey = null
      setDrag(null)
    }
    const springBack = () => {
      const L = live.current
      if (L.still) {
        dragY.value = 0
        lift.value = 1
        setLiftedKey(null)
        return
      }
      dragY.value = withTiming(0, SETTLE)
      lift.value = withTiming(1, SETTLE)
      if (L.returnTimer) clearTimeout(L.returnTimer)
      L.returnTimer = setTimeout(() => setLiftedKey(null), SETTLE.duration)
    }
    return {
      begin: (key) => {
        const L = live.current
        if (L.sourceKey || !L.layouts[key]) return
        const day = L.days.find((d) => d.key === key)
        if (!day || day.kind !== 'session' || day.fixed || day.canMove === false) return
        if (L.saving || L.sent) {
          say(WEEK_SAVING)
          return
        }
        if (L.returnTimer) clearTimeout(L.returnTimer)
        if (L.moving) L.onCancelMove?.()
        // A new drag: an earlier move's notice is no longer news.
        L.sent = null
        L.onNotice?.(null)
        L.sourceKey = key
        L.overKey = key
        L.dy = 0
        L.startScrollY = L.scrollY
        L.targets = scheduleTargets(L.days, key)
        L.band = null
        const list = scrollRef.current as unknown as {
          measureInWindow?: (cb: (x: number, y: number, w: number, h: number) => void) => void
        } | null
        list?.measureInWindow?.((_x, y, _w, h) => {
          if (live.current.sourceKey !== key || h <= 0) return
          live.current.band = { top: Math.max(y, live.current.insetTop), bottom: y + h }
        })
        dragY.value = 0
        lift.value = L.still
          ? LIFT_SCALE
          : withSequence(withTiming(1, { duration: 0 }), withTiming(LIFT_SCALE, LIFT))
        setLiftedKey(key)
        setDrag({ sourceKey: key, overKey: key })
        selectionFeedback()
        L.raf = requestAnimationFrame(tick)
      },
      move: (dy, fingerY) => {
        live.current.dy = dy
        live.current.fingerY = fingerY
        update()
      },
      end: () => {
        const L = live.current
        const key = L.sourceKey
        if (!key) return
        const over = L.overKey
        const off = offset()
        const source = L.days.find((d) => d.key === key)
        const target = over ? L.days.find((d) => d.key === over) : undefined
        const goes = over ? L.targets[over] : undefined
        stop()
        if (source && target && goes) {
          // It lands where it was let go; the cards settle from there. The
          // held card stops reading the drag when it re-renders unlifted, so
          // nothing snaps back to its old row first.
          setLiftedKey(null)
          selectionFeedback()
          const s = L.layouts[key]
          commit(source, target, goes, { fromTop: s ? s.y + off : undefined })
          return
        }
        springBack()
        const why = over ? moveRefusal(L.days, key, over) : null
        if (why) say(why)
      },
      cancel: () => {
        if (!live.current.sourceKey) return
        stop()
        springBack()
      },
      refuse: (day) => {
        const why = fixedReason(day)
        if (why) say(why)
      },
    }
    // Reads everything through `live`; built once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // The held workout stopped being one that can move (a refusal rolled the
  // week back, the server's week changed): let go of it, so the list scrolls again.
  useEffect(() => {
    const key = live.current.sourceKey
    if (!key) return
    const day = days.find((d) => d.key === key)
    if (!day || day.kind !== 'session' || day.fixed || day.canMove === false) api.cancel()
  }, [days, api])

  useEffect(
    () => () => {
      const L = live.current
      if (L.raf) cancelAnimationFrame(L.raf)
      if (L.returnTimer) clearTimeout(L.returnTimer)
    },
    []
  )

  /** A screen reader's Move earlier / Move later: the nearest target before or after the row. */
  const nearestTargets = (key: string) => {
    const all = scheduleTargets(days, key)
    const index = days.findIndex((d) => d.key === key)
    const before = days
      .slice(0, index)
      .reverse()
      .find((d) => all[d.key])
    const after = days.slice(index + 1).find((d) => all[d.key])
    return { all, before, after }
  }

  /** What letting go over `overKey` would do, for the held card. Nothing over its own row. */
  const liftNoteFor = (key: string, overKey: string | null) => {
    if (!overKey || overKey === key) return null
    const goes = targets[overKey]
    if (goes) return { text: goes.label, takes: true }
    const why = moveRefusal(days, key, overKey)
    return why ? { text: why, takes: false } : null
  }

  const holding = drag !== null
  const showTargets = holding || moving

  return (
    <TrainingScreen
      sport={sport}
      scheme={scheme}
      ground="instrument"
      activeTab="program"
      onSelectTab={onSelectTab}
      scroll={{
        ref: scrollRef,
        scrollEnabled: !holding,
        scrollEventThrottle: 16,
        onScroll: (e: NativeSyntheticEvent<NativeScrollEvent>) => {
          if (!live.current.sourceKey) live.current.scrollY = e.nativeEvent.contentOffset.y
        },
        onLayout: (e: LayoutChangeEvent) => {
          live.current.viewportH = e.nativeEvent.layout.height
        },
        onContentSizeChange: (_w: number, h: number) => {
          live.current.contentH = h
        },
      }}
      testID={testID}
    >
      <YStack gap="$3">
        <ScheduleTopBar view="week" onChangeView={onChangeView} onBack={onBack} testID={testID} />
        <PeriodNavigator
          title={title}
          supporting={supporting}
          unit="week"
          onPrevious={onPreviousWeek}
          onNext={onNextWeek}
          testID={testID}
        />
        <YStack gap="$1">
          <XStack items="center" justify="space-between" gap="$3" minH={MIN_TOUCH}>
            <Caption flex={1} testID={`${testID}-helper`}>
              {moving ? (noTarget ? WEEK_NO_TARGET : WEEK_MOVING_HELPER) : WEEK_HELPER}
            </Caption>
            {moving ? (
              <TextAction label="Cancel" onPress={onCancelMove} testID={`${testID}-cancel-move`} />
            ) : null}
          </XStack>
          {notice ? (
            <Supporting
              testID={`${testID}-notice`}
              accessibilityLiveRegion="polite"
              aria-live="polite"
            >
              {notice}
            </Supporting>
          ) : null}
        </YStack>
      </YStack>

      <YStack gap="$2" testID={`${testID}-days`}>
        {days.map((entry) => {
          const rowID = `${testID}-day-${entry.date}`
          const target = showTargets ? targets[entry.key] : undefined
          const isSource = sourceKey === entry.key
          const lifted = liftedKey === entry.key
          const over = drag?.overKey === entry.key
          const isToday = entry.kind === 'session' && entry.status === 'today'
          const canMove = entry.kind === 'session' && entry.canMove !== false && !entry.fixed

          let body: ReactNode
          if (target) {
            body = (
              <TargetBox
                target={target}
                over={over}
                meta={entry.kind === 'session' ? entry.meta : undefined}
                height={
                  heights[entry.key] ?? (entry.kind === 'session' ? SESSION_ROW_HEIGHT : MIN_TOUCH)
                }
                onPress={
                  moving && !holding && movingKey && onMoveTo
                    ? () => {
                        const source = days.find((d) => d.key === movingKey)
                        if (source) commit(source, entry, target, { focus: true })
                      }
                    : undefined
                }
                testID={rowID}
              />
            )
          } else if (entry.kind === 'rest') {
            body = <RestRow entry={entry} rowID={rowID} />
          } else {
            const near = canMove && onMoveTo ? nearestTargets(entry.key) : null
            const actions: { name: string; label: string }[] = []
            if (near?.before) {
              actions.push({
                name: 'moveEarlier',
                label: `Move earlier: ${near.all[near.before.key].label}`,
              })
            }
            if (near?.after) {
              actions.push({
                name: 'moveLater',
                label: `Move later: ${near.all[near.after.key].label}`,
              })
            }
            body = (
              <SessionCard
                entry={entry}
                rowID={rowID}
                draggable={canMove && !!onMoveTo}
                showMove={canMove && !moving && !lifted}
                selected={isSource}
                liftNote={lifted && drag ? liftNoteFor(entry.key, drag.overKey) : null}
                openRef={(node) => {
                  openRefs.current[entry.key] = node
                }}
                api={api}
                onMove={onMoveWorkout ? () => onMoveWorkout(entry) : undefined}
                onOpen={onOpenWorkout ? () => onOpenWorkout(entry) : undefined}
                actions={actions}
                onAction={(name) => {
                  const to =
                    name === 'moveEarlier'
                      ? near?.before
                      : name === 'moveLater'
                        ? near?.after
                        : undefined
                  if (to && near) commit(entry, to, near.all[to.key], { focus: true })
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
                live.current.layouts[entry.key] = { y, h: height }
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
                  dragY={dragY}
                  lift={lift}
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
    </TrainingScreen>
  )
}

/**
 * Program week schedule (Instrument). No play. The calendar week, Sunday to
 * Saturday. A workout that can move is dragged by its grip (or held, then
 * dragged) onto a free day to move it, or onto another workout to swap the
 * two; Move does the same with taps. A done, locked, past or in-progress
 * workout stays on its day.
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
