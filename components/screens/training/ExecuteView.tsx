import React, { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  Animated,
  Easing,
  PanResponder,
  Platform,
  Pressable,
  View,
  type AccessibilityActionEvent,
  type LayoutChangeEvent,
} from 'react-native'
import { ArrowRight, Check, ChevronLeft, ChevronRight, Circle, Plus } from '@tamagui/lucide-icons'
import { View as TView, XStack, YStack } from 'tamagui'
import { useReducedMotion } from '../../../hooks/useReducedMotion'
import { claimsLiftSwipe, liftSwipeOf } from '../../../lib/liftSwipe'
import { MOTION } from '../../../lib/motion'
import { SETS_NOT_SAVED } from '../../../lib/saveMessages'
import { RADIUS_ROLES } from '../../../lib/spaceScale'
import type { Scheme, Sport } from '../../../lib/sportTokens'
import type { ExecuteData, ExecuteSetRow } from '../../../lib/workoutScreens'
import type { SessionClockFields } from '../../../hooks/useSessionClock'
import { FeedbackFlag, type FeedbackOrigin } from '../../feedback'
import {
  ActionButton,
  Body,
  Caption,
  DIVIDER_OPACITY,
  Display,
  MAX_FONT_SCALE,
  GRAB_OPACITY,
  MUTED_OPACITY,
  Overline,
  StatusNote,
  Supporting,
  TextAction,
  Title,
  hexWithAlpha,
  useSystemRoles,
} from '../../system'
import { ListCard, MIN_TOUCH, TrainingScreen, ROW_PRESS } from './TrainingParts'
import { WorkoutClock } from './WorkoutClock'

export interface ExecuteViewProps {
  sport: Sport | string
  scheme: Scheme
  data: ExecuteData
  /** "Home" or "Bodyweight" while a workout is locked to it; none at the gym. */
  equipmentLabel?: string
  /**
   * The session's clock fields. The header shows active workout time from
   * them, ticking in its own leaf component. No clock when left out.
   * `paused`: the session reads paused, and the clock says so.
   */
  clock?: SessionClockFields & { paused?: boolean }
  onExit?: () => void
  /**
   * The exercise drawer: every lift in this workout, to jump to or reorder.
   * Opened from the right-edge tab, the only way in.
   */
  onOpenQueue?: () => void
  /** Swipe right on Execute: the lift before this one. Left out on the first lift. */
  onPreviousLift?: () => void
  /** Swipe left on Execute: the lift after this one. Left out on the last lift. */
  onNextLift?: () => void
  /**
   * The arrow beside the lift's name: its coaching cues. Left out when the
   * lift has none: no arrow, and the name isn't pressable.
   */
  onOpenLiftInfo?: () => void
  /** What the arrow opens, read aloud after the lift's name. Default "Coaching cues". */
  liftInfoLabel?: string
  /** Drawn under the lift's name: its live form demo, when it has one. */
  figure?: ReactNode
  /**
   * A set row (or its "+ load"): the set edit sheet. On the set in hand it
   * logs; on a later set it plans. Rows are plain text when this is left out.
   */
  onEditSet?: (setNumber: number) => void
  /** "+ Add set" under the sets: one more set like the last. Left out, no row. */
  onAddSet?: () => void
  onSkipRest?: () => void
  /** The filled button: Log Set, then Next Exercise or Finish Workout. */
  onPrimary?: () => void
  /** The Next row: move on without logging the sets that are left. */
  onNext?: () => void
  /** The flag in the header, and the lift and set its feedback names. */
  feedback?: FeedbackOrigin
  /** Saves keep failing: a line over the button says the latest sets are only here so far. */
  saveFailing?: boolean
  /** Drawn over Execute: a scrim with a drawer or dialog. */
  overlay?: ReactNode
  /** Hide Execute from assistive tech while an overlay holds focus. */
  hiddenFromAccessibility?: boolean
  testID: string
}

const SET_STATUS: Record<ExecuteSetRow['state'], string> = {
  done: 'Done',
  current: 'Current',
  upcoming: 'Up next',
  skipped: 'Skipped',
}

/**
 * The hero row's numbers are already Title size. Past this text scale
 * "Bodyweight" no longer fits its line on a 375pt screen and breaks mid-word.
 */
const HERO_MAX_FONT_SCALE = MAX_FONT_SCALE.instrument

/** The size change of a set row: brief, strong ease-out. */
const ROW_TWEEN_MS = MOTION.instrumentMs
const ROW_TWEEN_EASE = Easing.bezier(0.23, 1, 0.32, 1)

/**
 * Eases a row's height when its content changes size (the set in hand grows,
 * the set just logged shrinks), so the rows under it slide instead of jumping.
 * One row shrinks as the next grows, on the same curve, so the list keeps its
 * height. No motion under Reduce Motion, and none until it has measured.
 */
function HeightTween({ children }: { children: ReactNode }) {
  const reducedMotion = useReducedMotion()
  const height = useRef<Animated.Value | null>(null)
  const last = useRef(0)
  const [measured, setMeasured] = useState(false)
  // Clipped only while it moves: at rest a clipped row would cut off the
  // keyboard focus ring the browser draws outside the row's button
  const [moving, setMoving] = useState(false)
  const onLayout = (event: LayoutChangeEvent) => {
    const next = Math.ceil(event.nativeEvent.layout.height)
    if (next === last.current) return
    last.current = next
    if (!height.current) {
      height.current = new Animated.Value(next)
      setMeasured(true)
      return
    }
    height.current.stopAnimation()
    if (reducedMotion !== false) {
      height.current.setValue(next)
      return
    }
    setMoving(true)
    Animated.timing(height.current, {
      toValue: next,
      duration: ROW_TWEEN_MS,
      easing: ROW_TWEEN_EASE,
      useNativeDriver: false,
    }).start(({ finished }) => {
      if (finished) setMoving(false)
    })
  }
  return (
    <Animated.View
      style={
        measured && height.current
          ? { height: height.current, overflow: moving ? 'hidden' : 'visible' }
          : undefined
      }
    >
      <View
        onLayout={onLayout}
        style={measured ? { position: 'absolute', top: 0, left: 0, right: 0 } : undefined}
      >
        {children}
      </View>
    </Animated.View>
  )
}

/**
 * The set in hand: large, so its reps and load read at arm's length mid-set
 * ("6 reps · 135 lb", Title, tabular). One trailing disclosure cue on the
 * right opens Set edit (quiet chevron when a load is set, "Add load ›" when
 * no load is set yet — never a second icon doing the same job).
 */
function HeroSetRow({
  set,
  editable,
  testID,
}: {
  set: ExecuteSetRow
  editable: boolean
  testID: string
}) {
  const roles = useSystemRoles()
  const id = `${testID}-set-${set.number}`
  return (
    <XStack px="$3" py="$2.5" gap="$3" items="center">
      <YStack flex={1} minW={0} gap="$1">
        <XStack items="center" gap="$3">
          <YStack aria-hidden width={18} items="center">
            <ArrowRight size={18} color={roles.marker} />
          </YStack>
          <Body numeric flex={1} fontWeight="600">{`Set ${set.number}`}</Body>
        </XStack>
        {/* "6 reps · 135 lb". A long load wraps whole, with its dot, under the reps. */}
        <XStack pl={30} items="flex-start" columnGap="$2" flexWrap="wrap" testID={`${id}-hero`}>
          <Title numeric maxFontSizeMultiplier={HERO_MAX_FONT_SCALE} testID={`${id}-reps`}>
            {set.reps}
          </Title>
          {set.load ? (
            <XStack items="flex-start" gap="$2">
              <Title aria-hidden maxFontSizeMultiplier={HERO_MAX_FONT_SCALE}>
                ·
              </Title>
              <YStack testID={`${id}-load-column`}>
                <Title numeric maxFontSizeMultiplier={HERO_MAX_FONT_SCALE} testID={`${id}-load`}>
                  {set.load}
                </Title>
                {/* Under the load, never the reps. Said once: the other sets are the same dumbbells */}
                {set.eachHand ? (
                  <Supporting
                    maxFontSizeMultiplier={HERO_MAX_FONT_SCALE}
                    testID={`${id}-each-hand`}
                  >
                    each hand
                  </Supporting>
                ) : null}
              </YStack>
            </XStack>
          ) : null}
        </XStack>
      </YStack>
      {editable ? (
        <XStack shrink={0} items="center" gap="$1" testID={`${id}-edit-cue`}>
          {!set.load ? (
            <Supporting maxFontSizeMultiplier={MAX_FONT_SCALE.control} testID={`${id}-add-load`}>
              Add load
            </Supporting>
          ) : null}
          <YStack aria-hidden opacity={MUTED_OPACITY}>
            <ChevronRight size={18} color={roles.words} />
          </YStack>
        </XStack>
      ) : null}
    </XStack>
  )
}

/** A set that isn't in hand: compact. Logged sets carry a check alone; later sets are muted. */
function CompactSetRow({ set, testID }: { set: ExecuteSetRow; testID: string }) {
  const roles = useSystemRoles()
  const id = `${testID}-set-${set.number}`
  const isDone = set.state === 'done'
  const Glyph = isDone ? Check : Circle
  return (
    <XStack
      testID={`${id}-row`}
      minH={MIN_TOUCH - 4}
      px="$3"
      gap="$3"
      items="center"
      opacity={isDone ? 1 : MUTED_OPACITY}
    >
      {/* The check is the whole "done" mark; the row's label says it to VoiceOver
          (the row or its button groups its children, so the glyph is never read
          alone). Not aria-hidden: the flows find a logged set by this testID,
          spelled out because scripts/verify/flows.test.mjs reads it from the source */}
      <YStack
        width={18}
        items="center"
        testID={isDone ? `${testID}-set-${set.number}-done` : undefined}
      >
        <Glyph size={14} color={roles.words} />
      </YStack>
      <Body numeric width={56} shrink={0}>{`Set ${set.number}`}</Body>
      {/* Reps and load wrap as two words, so a long load ("Bodyweight") drops under the reps instead of breaking mid-word. */}
      <XStack flex={1} minW={0} flexWrap="wrap" columnGap="$3" items="center">
        <Body numeric minW={72} testID={`${id}-reps`}>
          {set.reps}
        </Body>
        {set.load ? (
          <Body numeric testID={`${id}-load`}>
            {set.load}
          </Body>
        ) : null}
      </XStack>
      {set.state === 'skipped' ? <Body shrink={0}>Skipped</Body> : null}
    </XStack>
  )
}

/**
 * The sets: the one place Execute shows reps and load. The set in hand is the
 * large row, and it moves down the list set by set without a jump.
 */
function SetTracker({
  sets,
  onEditSet,
  testID,
}: {
  sets: readonly ExecuteSetRow[]
  onEditSet?: (setNumber: number) => void
  testID: string
}) {
  const roles = useSystemRoles()
  return (
    <YStack gap="$1" testID={`${testID}-sets`}>
      {sets.map((set) => {
        const isCurrent = set.state === 'current'
        const unlogged = isCurrent || set.state === 'upcoming'
        const label = `Set ${set.number}, ${set.reps}, ${set.load ?? 'no load'}${set.eachHand ? ' each hand' : ''}, ${SET_STATUS[set.state]}`
        const row = (
          <YStack
            testID={`${testID}-set-${set.number}`}
            rounded={RADIUS_ROLES.container}
            // The set in hand is the chosen item: a marker stroke, no fill. The
            // others keep the stroke's room, so a row's size is its content's.
            borderWidth={2}
            borderColor={isCurrent ? roles.marker : 'transparent'}
            accessible={!onEditSet}
            accessibilityLabel={onEditSet ? undefined : label}
            pointerEvents={onEditSet ? 'none' : 'auto'}
          >
            {isCurrent ? (
              <HeroSetRow set={set} editable={Boolean(onEditSet)} testID={testID} />
            ) : (
              <CompactSetRow set={set} testID={testID} />
            )}
          </YStack>
        )
        return (
          <HeightTween key={set.number}>
            {onEditSet ? (
              <Pressable
                testID={`${testID}-set-${set.number}-edit`}
                onPress={() => onEditSet(set.number)}
                accessible
                accessibilityRole="button"
                accessibilityLabel={`${label}. Edit set.`}
                accessibilityHint={
                  unlogged && !set.load
                    ? 'Double tap to add a load or change the reps'
                    : 'Double tap to edit reps and load'
                }
                style={ROW_PRESS}
              >
                {row}
              </Pressable>
            ) : (
              row
            )}
          </HeightTween>
        )
      })}
    </YStack>
  )
}

function RestTimer({
  rest,
  onSkip,
  testID,
}: {
  rest: NonNullable<ExecuteData['rest']>
  onSkip?: () => void
  testID: string
}) {
  const roles = useSystemRoles()
  const percent = Math.round(Math.max(0, Math.min(1, rest.fraction)) * 100)
  return (
    <ListCard testID={`${testID}-rest`}>
      <YStack px="$4" pt="$2" pb="$3" gap="$1">
        <XStack items="center" justify="space-between">
          <XStack items="baseline" gap="$2">
            <Supporting>Rest</Supporting>
            <Title numeric testID={`${testID}-rest-elapsed`}>
              {rest.elapsed}
            </Title>
            <Supporting numeric>{`of ${rest.total}`}</Supporting>
          </XStack>
          <TextAction
            label="Skip"
            accessibilityLabel="Skip rest"
            onPress={onSkip}
            testID={`${testID}-skip-rest`}
          />
        </XStack>
        <TView
          aria-hidden
          height={4}
          rounded={2}
          bg={hexWithAlpha(roles.words, GRAB_OPACITY / 2)}
          overflow="hidden"
        >
          <TView height={4} width={`${percent}%`} bg={roles.words} />
        </TView>
      </YStack>
    </ListCard>
  )
}

/**
 * Room kept clear on the right of Execute's content for the exercise tab, so
 * its 44pt hit area never lands on a set row or a card (16pt gutter + 28pt).
 */
const QUEUE_TAB_RESERVE = MIN_TOUCH - 16

/** The gap between Execute's blocks, points. */
const CONTENT_GAP = 16
/** The room kept open under the lift's name, points: where its demo is drawn. */
const DEMO_ROOM = 48

/**
 * The exercise tab: a narrow handle on the right edge, vertically centred,
 * with the lift's place in the workout ("2/5"). A tap opens the exercise
 * drawer, where the lifts can be reordered. Tap only: a swipe from the edge
 * would fight the lift swipe.
 */
function QueueTab({
  value,
  accessibilityLabel,
  onPress,
  testID,
}: {
  value: string
  accessibilityLabel: string
  onPress: () => void
  testID: string
}) {
  const roles = useSystemRoles()
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={({ pressed }) => ({
        position: 'absolute',
        right: 0,
        top: '50%',
        marginTop: -36,
        width: MIN_TOUCH,
        height: 72,
        alignItems: 'flex-end',
        justifyContent: 'center',
        opacity: pressed ? 0.72 : 1,
      })}
    >
      <YStack
        pointerEvents="none"
        minW={32}
        py="$2.5"
        px="$1.5"
        gap="$1"
        items="center"
        bg={roles.instrumentBackground}
        borderWidth={1}
        borderRightWidth={0}
        borderColor={hexWithAlpha(roles.words, DIVIDER_OPACITY)}
        borderTopLeftRadius={RADIUS_ROLES.control}
        borderBottomLeftRadius={RADIUS_ROLES.control}
      >
        <YStack aria-hidden>
          <ChevronLeft size={14} strokeWidth={2.5} color={roles.words} />
        </YStack>
        <Supporting numeric fontWeight="600" testID={`${testID}-value`}>
          {value}
        </Supporting>
      </YStack>
    </Pressable>
  )
}

const LIFT_ACTIONS = [
  { name: 'previous-lift', label: 'Previous lift' },
  { name: 'next-lift', label: 'Next lift' },
] as const

/**
 * The horizontal finger drag between lifts. The content follows the finger a
 * little and springs back; a long enough drag (or a flick) moves one lift.
 * Off while a drawer, dialog, or sheet is over Execute.
 */
function useLiftSwipe({
  enabled,
  onPreviousLift,
  onNextLift,
}: {
  enabled: boolean
  onPreviousLift?: () => void
  onNextLift?: () => void
}) {
  const reducedMotion = useReducedMotion()
  const offset = useRef(new Animated.Value(0)).current
  const latest = useRef({ enabled, onPreviousLift, onNextLift, reducedMotion })
  useEffect(() => {
    latest.current = { enabled, onPreviousLift, onNextLift, reducedMotion }
  })

  const responder = useMemo(() => {
    const settle = () => {
      Animated.spring(offset, {
        toValue: 0,
        useNativeDriver: Platform.OS !== 'web',
        tension: 220,
        friction: 18,
      }).start()
    }
    const claims = (dx: number, dy: number) => latest.current.enabled && claimsLiftSwipe(dx, dy)
    return PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => claims(g.dx, g.dy),
      onMoveShouldSetPanResponderCapture: (_, g) => claims(g.dx, g.dy),
      onPanResponderMove: (_, g) => {
        const { onPreviousLift: previous, onNextLift: next, reducedMotion: still } = latest.current
        if (still) return
        // Resistance at the first and last lift: the drag goes nowhere
        const open = g.dx > 0 ? Boolean(previous) : Boolean(next)
        offset.setValue(g.dx * (open ? 0.35 : 0.1))
      },
      onPanResponderRelease: (_, g) => {
        const swipe = liftSwipeOf(g.dx, g.dy, g.vx)
        const { onPreviousLift: previous, onNextLift: next } = latest.current
        settle()
        if (swipe === 'previous') previous?.()
        if (swipe === 'next') next?.()
      },
      onPanResponderTerminate: settle,
      onPanResponderTerminationRequest: () => true,
    })
  }, [offset])

  return { panHandlers: responder.panHandlers, offset }
}

/**
 * The Execute layout, without its theme provider, so the queue drawer, the
 * pause dialog, and the set edit sheet can draw over it.
 */
export function ExecuteView({
  sport,
  scheme,
  data,
  equipmentLabel,
  clock,
  onExit,
  onOpenQueue,
  onPreviousLift,
  onNextLift,
  onOpenLiftInfo,
  liftInfoLabel = 'Coaching cues',
  figure,
  onEditSet,
  onAddSet,
  onSkipRest,
  onPrimary,
  onNext,
  feedback,
  saveFailing = false,
  overlay,
  hiddenFromAccessibility,
  testID,
}: ExecuteViewProps) {
  const roles = useSystemRoles()
  const { next } = data
  const swipeEnabled = !overlay && !hiddenFromAccessibility && Boolean(onPreviousLift || onNextLift)
  // Hidden while a drawer, dialog or sheet is over Execute
  const showQueueTab = Boolean(onOpenQueue) && !overlay && !hiddenFromAccessibility
  const { panHandlers, offset } = useLiftSwipe({
    enabled: swipeEnabled,
    onPreviousLift,
    onNextLift,
  })
  // The same moves for assistive tech, on the lift's name
  const liftActions = [
    ...(onPreviousLift ? [LIFT_ACTIONS[0]] : []),
    ...(onNextLift ? [LIFT_ACTIONS[1]] : []),
  ]
  const onLiftAction = (event: AccessibilityActionEvent) => {
    if (event.nativeEvent.actionName === 'previous-lift') onPreviousLift?.()
    if (event.nativeEvent.actionName === 'next-lift') onNextLift?.()
  }
  const titleActions =
    liftActions.length > 0
      ? { accessibilityActions: liftActions, onAccessibilityAction: onLiftAction }
      : {}
  const nextRow = next ? (
    <XStack
      items="center"
      gap="$2"
      minH={onNext ? MIN_TOUCH : undefined}
      pointerEvents={onNext ? 'none' : 'auto'}
    >
      <Overline>Next</Overline>
      <Body flex={1} fontWeight="600">
        {next.name}
      </Body>
      {next.prescription ? (
        <Caption numeric shrink={0}>
          {next.prescription}
        </Caption>
      ) : null}
    </XStack>
  ) : null

  return (
    <YStack flex={1} testID={`${testID}-swipe`} {...panHandlers}>
      <TrainingScreen
        sport={sport}
        scheme={scheme}
        ground="instrument"
        overlay={overlay}
        hiddenFromAccessibility={hiddenFromAccessibility}
        testID={testID}
        footer={
          <YStack gap="$2">
            {saveFailing ? (
              <StatusNote testID={`${testID}-not-saved`}>{SETS_NOT_SAVED}</StatusNote>
            ) : null}
            <ActionButton
              label={data.primaryLabel}
              onPress={onPrimary}
              sport={sport}
              scheme={scheme}
              testID={`${testID}-primary`}
            />
          </YStack>
        }
      >
        <Animated.View
          style={{
            gap: CONTENT_GAP,
            // Kept while the tab hides under a drawer or sheet, so nothing reflows beneath the scrim
            paddingRight: onOpenQueue ? QUEUE_TAB_RESERVE : 0,
            transform: [{ translateX: offset }],
          }}
        >
          {/* With no demo to draw, the room under the name stays open */}
          <YStack gap="$1" pb={figure ? 0 : DEMO_ROOM}>
            <XStack items="center" justify="space-between" gap="$3">
              <TextAction
                label="Exit"
                accessibilityLabel="Exit workout"
                onPress={onExit}
                testID={`${testID}-exit`}
              />
              {equipmentLabel ? (
                <Supporting
                  testID="workout-equipment-locked"
                  accessibilityLabel={`${equipmentLabel} equipment locked for this workout`}
                >
                  {equipmentLabel}
                </Supporting>
              ) : null}
              <XStack items="center" gap="$1">
                {clock ? (
                  <WorkoutClock
                    startedAt={clock.startedAt}
                    pausedAt={clock.pausedAt}
                    pausedSeconds={clock.pausedSeconds}
                    paused={clock.paused}
                    testID={`${testID}-clock`}
                  />
                ) : null}
                {feedback ? <FeedbackFlag {...feedback} /> : null}
              </XStack>
            </XStack>
            {onOpenLiftInfo ? (
              <Pressable
                testID={`${testID}-title-button`}
                onPress={onOpenLiftInfo}
                accessibilityRole="button"
                accessibilityLabel={`${data.liftName}. ${liftInfoLabel}.`}
                {...titleActions}
                style={ROW_PRESS}
              >
                <XStack items="center" gap="$2" pointerEvents="none">
                  <YStack flex={1}>
                    <Display testID={`${testID}-title`}>{data.liftName}</Display>
                  </YStack>
                  <YStack aria-hidden>
                    <ChevronRight size={20} color={roles.words} />
                  </YStack>
                </XStack>
              </Pressable>
            ) : (
              <Display testID={`${testID}-title`} {...titleActions}>
                {data.liftName}
              </Display>
            )}
          </YStack>

          {/* The demo takes the room over. Without one to draw, the room is as it was. */}
          {figure ? (
            <YStack minH={DEMO_ROOM - CONTENT_GAP} testID={`${testID}-figure-room`}>
              {figure}
            </YStack>
          ) : null}

          {/* Keyed by the lift, so moving to another lift doesn't animate its rows */}
          <SetTracker
            key={`${data.queueTab.value}:${data.liftName}`}
            sets={data.sets}
            onEditSet={onEditSet}
            testID={testID}
          />
          {onAddSet && data.canAddSet ? (
            // Quiet, in the words colour: an extra set is opt-in, not the plan
            <XStack px="$3" mt={-8}>
              <TextAction
                label="Add set"
                icon={Plus}
                accessibilityLabel={`Add set ${data.sets.length + 1}`}
                onPress={onAddSet}
                testID={`${testID}-add-set`}
              />
            </XStack>
          ) : null}

          {data.rest ? <RestTimer rest={data.rest} onSkip={onSkipRest} testID={testID} /> : null}

          {nextRow ? (
            onNext ? (
              <Pressable
                testID={`${testID}-next`}
                onPress={onNext}
                accessibilityRole="button"
                accessibilityLabel={`Next: ${next?.name}`}
                style={ROW_PRESS}
              >
                {nextRow}
              </Pressable>
            ) : (
              <YStack testID={`${testID}-next`}>{nextRow}</YStack>
            )
          ) : null}
        </Animated.View>
      </TrainingScreen>
      {showQueueTab && onOpenQueue ? (
        <QueueTab
          value={data.queueTab.value}
          accessibilityLabel={data.queueTab.accessibilityLabel}
          onPress={onOpenQueue}
          testID={`${testID}-queue-tab`}
        />
      ) : null}
    </YStack>
  )
}
