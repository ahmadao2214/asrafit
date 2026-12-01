import React, { useEffect, useMemo, useRef, type ReactNode } from 'react'
import {
  Animated,
  PanResponder,
  Platform,
  Pressable,
  type AccessibilityActionEvent,
} from 'react-native'
import {
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Circle,
  Pencil,
  Plus,
} from '@tamagui/lucide-icons'
import { View, XStack, YStack } from 'tamagui'
import { useReducedMotion } from '../../../hooks/useReducedMotion'
import { claimsLiftSwipe, liftSwipeOf } from '../../../lib/liftSwipe'
import { RADIUS_ROLES } from '../../../lib/spaceScale'
import type { Scheme, Sport } from '../../../lib/sportTokens'
import type { ExecuteData, ExecuteSetRow } from '../../../lib/workoutScreens'
import type { SessionClockFields } from '../../../hooks/useSessionClock'
import {
  ActionButton,
  Body,
  Caption,
  DIVIDER_OPACITY,
  Display,
  GRAB_OPACITY,
  Overline,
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
  /**
   * The session's clock fields. The header shows active workout time from
   * them, ticking in its own leaf component. No clock when left out.
   */
  clock?: SessionClockFields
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
  /** Tap lift title to open form cues & exercise instructions. */
  onOpenLiftInfo?: () => void
  /** Drawn under the lift's name: its live form demo, when it has one. */
  figure?: ReactNode
  /** The load card: edit the set in hand before it is logged. */
  onEditLoad?: () => void
  /** A set row: edit that set. Rows are plain text when this is left out. */
  onEditSet?: (setNumber: number) => void
  /** "+ Add set" under the sets: one more set like the last. Left out, no row. */
  onAddSet?: () => void
  onSkipRest?: () => void
  /** The filled button: Log Set, then Next Exercise or Finish Workout. */
  onPrimary?: () => void
  /** The Next row: move on without logging the sets that are left. */
  onNext?: () => void
  /** The filled button's request is in flight. */
  busy?: boolean
  /** Drawn over Execute: a scrim with a drawer or dialog. */
  overlay?: ReactNode
  /** Hide Execute from assistive tech while an overlay holds focus. */
  hiddenFromAccessibility?: boolean
  testID: string
}

function MetricCard({
  value,
  unit,
  label,
  add = false,
  accessibilityLabel,
  onPress,
  testID,
}: {
  value: string
  unit?: string | null
  label: string
  /** No value yet: the value line is an add action ("+ Add load") in the marker. */
  add?: boolean
  accessibilityLabel?: string
  onPress?: () => void
  testID: string
}) {
  const roles = useSystemRoles()
  const content = (
    <YStack
      p="$4"
      gap="$1"
      minH={96}
      justify="space-between"
      pointerEvents={onPress ? 'none' : 'auto'}
    >
      {add ? (
        // An empty load is an action, not a status (Profile's "+ Add max").
        // minH matches the Title line so the card lines up with Reps.
        <XStack minH={30} items="center" gap="$0.5">
          <Plus size={16} strokeWidth={2.5} color={roles.marker} testID={`${testID}-add`} />
          <Body fontWeight="600" color={roles.marker} shrink={1} testID={`${testID}-value`}>
            {value}
          </Body>
        </XStack>
      ) : (
        <XStack items="baseline" gap="$1">
          <Title numeric testID={`${testID}-value`}>
            {value}
          </Title>
          {unit ? <Body>{unit}</Body> : null}
        </XStack>
      )}
      <Supporting testID={`${testID}-label`}>{label}</Supporting>
    </YStack>
  )
  return (
    <YStack flex={1}>
      <ListCard testID={testID}>
        {onPress ? (
          <Pressable
            onPress={onPress}
            accessibilityRole="button"
            accessibilityLabel={
              accessibilityLabel ?? `${value} ${unit ?? ''} ${label}`.replace(/\s+/g, ' ').trim()
            }
            style={ROW_PRESS}
          >
            {content}
          </Pressable>
        ) : (
          content
        )}
      </ListCard>
    </YStack>
  )
}

const SET_STATUS: Record<ExecuteSetRow['state'], string> = {
  done: 'Done',
  current: 'Current',
  upcoming: 'Up next',
  skipped: 'Skipped',
}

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
        const isDone = set.state === 'done'
        const isCurrent = set.state === 'current'
        const Glyph = isDone ? Check : isCurrent ? ArrowRight : Circle
        const weight = isCurrent ? '700' : '400'
        const label = `Set ${set.number}, ${set.reps}, ${set.load}, ${SET_STATUS[set.state]}`
        const row = (
          <XStack
            testID={`${testID}-set-${set.number}`}
            minH={MIN_TOUCH}
            px="$3"
            gap="$3"
            items="center"
            rounded={RADIUS_ROLES.container}
            borderWidth={isCurrent ? 2 : 0}
            borderColor={isCurrent ? roles.marker : 'transparent'}
            accessible={!onEditSet}
            accessibilityLabel={onEditSet ? undefined : label}
            pointerEvents={onEditSet ? 'none' : 'auto'}
          >
            <YStack aria-hidden width={18} items="center">
              <Glyph size={isCurrent ? 18 : 14} color={isCurrent ? roles.marker : roles.words} />
            </YStack>
            <Body numeric width={56} shrink={0} fontWeight={weight}>{`Set ${set.number}`}</Body>
            {/* Reps and load wrap as two words, so a long load ("Bodyweight") drops under the reps instead of breaking mid-word. */}
            <XStack flex={1} minW={0} flexWrap="wrap" columnGap="$3" items="baseline">
              <Body numeric minW={72} fontWeight={weight}>
                {set.reps}
              </Body>
              <Body numeric fontWeight={weight} testID={`${testID}-set-${set.number}-load`}>
                {set.load}
              </Body>
            </XStack>
            {isDone ? (
              <Body shrink={0} testID={`${testID}-set-${set.number}-done`}>
                Done
              </Body>
            ) : null}
            {set.state === 'skipped' ? <Body shrink={0}>Skipped</Body> : null}
            {isCurrent && onEditSet ? (
              // The quiet cue that a set opens Set edit (reps, load, RPE)
              <YStack
                aria-hidden
                shrink={0}
                opacity={0.72}
                testID={`${testID}-set-${set.number}-edit-cue`}
              >
                <Pencil size={14} color={roles.words} />
              </YStack>
            ) : null}
          </XStack>
        )
        return onEditSet ? (
          <Pressable
            key={set.number}
            testID={`${testID}-set-${set.number}-edit`}
            onPress={() => onEditSet(set.number)}
            accessibilityRole="button"
            accessibilityLabel={`${label}. Edit set.`}
            accessibilityHint="Double tap to edit reps and load"
            style={ROW_PRESS}
          >
            {row}
          </Pressable>
        ) : (
          <React.Fragment key={set.number}>{row}</React.Fragment>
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
        <View
          aria-hidden
          height={4}
          rounded={2}
          bg={hexWithAlpha(roles.words, GRAB_OPACITY / 2)}
          overflow="hidden"
        >
          <View height={4} width={`${percent}%`} bg={roles.words} />
        </View>
      </YStack>
    </ListCard>
  )
}

/**
 * Room kept clear on the right of Execute's content for the exercise tab, so
 * its 44pt hit area never lands on a set row or a card (16pt gutter + 28pt).
 */
const QUEUE_TAB_RESERVE = MIN_TOUCH - 16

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
  clock,
  onExit,
  onOpenQueue,
  onPreviousLift,
  onNextLift,
  onOpenLiftInfo,
  figure,
  onEditLoad,
  onEditSet,
  onAddSet,
  onSkipRest,
  onPrimary,
  onNext,
  busy = false,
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
          <ActionButton
            label={data.primaryLabel}
            onPress={onPrimary}
            loading={busy}
            sport={sport}
            scheme={scheme}
            testID={`${testID}-primary`}
          />
        }
      >
        <Animated.View
          style={{
            gap: 16,
            // Kept while the tab hides under a drawer or sheet, so nothing reflows beneath the scrim
            paddingRight: onOpenQueue ? QUEUE_TAB_RESERVE : 0,
            transform: [{ translateX: offset }],
          }}
        >
          <YStack gap="$1">
            <XStack items="center" justify="space-between" gap="$3">
              <TextAction
                label="Exit"
                accessibilityLabel="Exit workout"
                onPress={onExit}
                testID={`${testID}-exit`}
              />
              {clock ? (
                <WorkoutClock
                  startedAt={clock.startedAt}
                  pausedAt={clock.pausedAt}
                  pausedSeconds={clock.pausedSeconds}
                  testID={`${testID}-clock`}
                />
              ) : null}
            </XStack>
            {onOpenLiftInfo ? (
              <Pressable
                testID={`${testID}-title-button`}
                onPress={onOpenLiftInfo}
                accessibilityRole="button"
                accessibilityLabel={`${data.liftName}. View instructions and form cues.`}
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

          {figure}

          <XStack gap="$3">
            <MetricCard value={data.reps.value} label={data.reps.label} testID={`${testID}-reps`} />
            <MetricCard
              value={data.load.value}
              unit={data.load.unit}
              label={data.load.label}
              add={data.load.add}
              accessibilityLabel={data.load.accessibilityLabel}
              onPress={onEditLoad}
              testID={`${testID}-load`}
            />
          </XStack>

          <SetTracker sets={data.sets} onEditSet={onEditSet} testID={testID} />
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
