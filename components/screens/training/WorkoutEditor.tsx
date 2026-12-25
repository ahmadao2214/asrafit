import React, {
  memo,
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import {
  Platform,
  Pressable,
  type GestureResponderEvent,
  type HostInstance,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewInstance,
} from 'react-native'
import { ChevronDown, Plus } from '@tamagui/lucide-icons'
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated'
import { XStack, YStack } from 'tamagui'
import { useReducedMotion } from '../../../hooks/useReducedMotion'
import type { Athlete } from '../../../lib/exerciseFigure/athlete'
import { openChoices, pickEdit } from '../../../lib/exercisePicks'
import type { Scheme, Sport } from '../../../lib/sportTokens'
import { steppedTime } from '../../../lib/timeWheel'
import type { EquipmentSetup } from '../../../lib/trainingEquipment'
import {
  edit,
  isSame,
  mainRows,
  minutesShown,
  rowsOf,
  setByHand,
  type Draft,
  type DraftRow,
  type Edit,
} from '../../../lib/workoutDraft'
import { detailOf, lineOf, missingFor, type Editing } from '../../../lib/workoutEditing'
import { formatClock } from '../../../lib/workoutExecution'
import { isTraining } from '../../../lib/workoutFit'
import { warmupText } from '../../../lib/workoutReading'
import { targetLoadInFull } from '../../../lib/workoutScreens'
import {
  canReset,
  canUndo,
  shownDraft,
  type WorkoutEvent,
  type WorkoutSheet,
} from '../../../lib/workoutScreenState'
import { changeCost, rowDose, rowLine, spokenRow, spokenTime } from '../../../lib/workoutScreenText'
import { Body, MUTED_OPACITY, StatusNote, TextAction, useSystemRoles } from '../../system'
import { ExercisePicker } from './ExercisePicker'
import { MovableRows } from './MovableRows'
import { PlaceSheet, placeText } from './PlaceSheet'
import { MIN_TOUCH, type TrainingScreenProps } from './TrainingParts'
import { useTimeWheel } from './useTimeWheel'
import { RowControls, WarmupRow, WorkoutRow } from './WorkoutRow'
import { CLOCK_HEIGHT, STRIP_HEIGHT, WorkoutTimeClock } from './WorkoutTimeClock'

const CLOCK_OPENS = { duration: 220, easing: Easing.bezier(0.23, 1, 0.32, 1) }
/** A finger that moved further than this was scrolling. */
const TAP_SLOP = 8
/** Space kept under a row that was opened near the end of the screen. */
const ROOM = 12

export interface WorkoutEditorProps {
  sport: Sport | string
  scheme: Scheme
  athlete?: Athlete
  editing: Editing
  act: (event: WorkoutEvent) => void
  /** Where they train. A place that isn't here yet loads first. */
  setPlace: (place: EquipmentSetup, homeGear: string[]) => void
  /** The place being loaded. */
  heading: EquipmentSetup | null
  /** What Home brings back when it is picked again. */
  homeGear?: readonly string[]
  /** The Home gear this workout can use. */
  gear?: readonly string[]
  /** Start is on its way: nothing changes any more. */
  isLocked?: boolean
  /** Try a save that failed again. */
  retry: () => void
  /** Puts the list, the clock and the rest where the screen has them. */
  children: (parts: {
    list: (onOpenWarmup?: () => void) => ReactNode
    /** The line and the clock. `status` takes the line's place. */
    foot: (status: string | null) => ReactNode
    scroll: TrainingScreenProps['scroll']
    /** For a plain `View`: a tap in it closes the full clock, and still does what it does. */
    closesClock: object
  }) => ReactNode
}

/** A workout before Start: its rows, its time, and every way to change either. */
export function WorkoutEditor({
  sport,
  scheme,
  athlete,
  editing,
  act,
  setPlace,
  heading,
  homeGear,
  gear,
  isLocked,
  retry,
  children,
}: WorkoutEditorProps) {
  const { workout, screen } = editing
  const still = useReducedMotion() !== false
  const live = useMemo(() => shownDraft(workout, screen), [workout, screen])
  // The number keeps up with the finger, the rows follow when they can
  const later = useDeferredValue(live)
  // At rest there is nothing to keep up with: a dropped row lands and is let go in one frame
  const draft = screen.turn.is === 'rest' ? live : later
  const rows = useMemo(() => rowsOf(workout, draft), [workout, draft])

  const [openId, setOpenId] = useState<string | null>(null)
  const openRow = rows.find((row) => row.id === openId && !row.removed)
  const onOpenRow = useCallback((id: string) => setOpenId((was) => (was === id ? null : id)), [])

  // ── Scrolling ────────────────────────────────────────────────────────────

  const ref = useRef<ScrollViewInstance | null>(null)
  const offset = useRef(0)
  const [isHeld, setIsHeld] = useState(false)
  const onHold = useCallback((now: boolean) => {
    setIsHeld(now)
    if (now) setOpenId(null)
  }, [])
  const scrollTo = useMemo(() => ({ ref, offset }), [])
  // Exercises a longer time brings join at the end: the list goes there, and back up once they left
  const joined = rows.filter((row) => row.from === 'dial' && isTraining(row)).length
  const wasJoined = useRef(joined)
  const { before } = screen
  const isNewTime =
    screen.turn.is !== 'rest' || (before !== null && !isSame(before.time, screen.draft.time))
  const follows = useRef(false)
  useEffect(() => {
    const before = wasJoined.current
    wasJoined.current = joined
    if (!isNewTime && !follows.current) return
    follows.current = joined > before
    if (joined === 0 && before > 0) ref.current?.scrollTo({ y: 0, animated: !still })
  }, [joined, isNewTime, still])
  const onContentSizeChange = useCallback(() => {
    if (!follows.current) return
    follows.current = false
    ref.current?.scrollToEnd({ animated: !still })
  }, [still])
  const onControls = useCallback(
    (controls: HostInstance | null) => {
      const view = ref.current as unknown as HostInstance | null
      if (!controls || !view) return
      view.measureInWindow((_x, top, _w, height) =>
        controls.measureInWindow((_left, y, _width, tall) => {
          const under = y + tall + ROOM - (top + height)
          if (under > 0) ref.current?.scrollTo({ y: offset.current + under, animated: !still })
        })
      )
    },
    [still]
  )

  // ── The clock ────────────────────────────────────────────────────────────

  const wheel = useTimeWheel({
    turn: screen.turn,
    minutes: useMemo(() => minutesShown(workout, live), [workout, live]),
    step: (by) => steppedTime(workout, live, by),
    send: act,
    isLocked,
  })
  const isFull = screen.clock === 'full'
  const height = useSharedValue(isFull ? CLOCK_HEIGHT : STRIP_HEIGHT)
  useEffect(() => {
    const to = isFull ? CLOCK_HEIGHT : STRIP_HEIGHT
    height.set(still ? to : withTiming(to, CLOCK_OPENS))
  }, [isFull, still, height])
  const clockRoom = useAnimatedStyle(() => ({ height: height.get() }))
  const openClock = () => {
    setOpenId(null)
    act({ type: 'CLOCK', size: 'full' })
  }
  const began = useRef({ x: 0, y: 0 })
  const close = useCallback(() => act({ type: 'CLOCK', size: 'strip' }), [act])
  const touches = {
    onTouchStart: ({ nativeEvent: { pageX, pageY } }: GestureResponderEvent) => {
      began.current = { x: pageX, y: pageY }
    },
    onTouchEnd: ({ nativeEvent: { pageX, pageY } }: GestureResponderEvent) => {
      const { x, y } = began.current
      if (Math.hypot(pageX - x, pageY - y) < TAP_SLOP) close()
    },
  }
  // A browser's row keeps its click to itself, so this hears it on the way in
  const hearsClicks = useCallback(
    (view: HostInstance | null) => {
      const node = view as unknown as HTMLElement | null
      node?.addEventListener('click', close, true)
      return () => node?.removeEventListener('click', close, true)
    },
    [close]
  )
  const closesClock = !isFull ? {} : Platform.OS === 'web' ? { ref: hearsClicks } : touches

  // ── What the athlete taps ────────────────────────────────────────────────

  const open = (sheet: WorkoutSheet) => act({ type: 'OPEN', sheet })
  const onAdd = () => {
    // Nothing fits any more: the line says so, and there is no list to look through for nothing
    const [first] = openChoices(workout, screen.draft)
    const change: Edit | undefined = first && { type: 'ADD', slug: first.slug }
    const result = change && edit(workout, screen.draft, change)
    if (result && 'refused' in result) act(change!)
    else open({ is: 'add' })
  }
  const { sheet } = screen
  const swapping = sheet.is === 'swap' ? rows.find((row) => row.id === sheet.id) : undefined
  const onPick = (slug: string) => {
    act(pickEdit(slug, swapping))
    act({ type: 'CLOSE' })
  }

  const list = (onOpenWarmup?: () => void) => (
    <YStack flex={1}>
      <WarmupRow
        minutes={warmupText(rows)}
        indent
        onPress={onOpenWarmup}
        testID="workout-detail-warmup"
      />
      <YStack>
        <Rows
          editing={editing}
          draft={draft}
          rows={rows}
          openId={openRow?.id ?? null}
          onOpenRow={onOpenRow}
          onControls={onControls}
          onHold={onHold}
          act={act}
          scroll={scrollTo}
          athlete={athlete}
          scheme={scheme}
        />
      </YStack>
      <UnderRows
        place={heading ?? screen.draft.place}
        onAdd={onAdd}
        onPlace={() => open({ is: 'place' })}
      />
    </YStack>
  )

  const line = lineOf(editing, openRow)
  const foot = (status: string | null) => (
    <>
      <NoteLine
        text={status ?? line.text}
        onRetry={!status && line.isRetry ? retry : undefined}
        onReset={canReset(screen) ? () => act({ type: 'RESET' }) : undefined}
        onUndo={canUndo(screen) ? () => act({ type: 'UNDO' }) : undefined}
      />
      <Animated.View style={clockRoom}>
        <WorkoutTimeClock
          wheel={wheel}
          cost={changeCost(workout, screen)}
          size={screen.clock}
          onOpen={openClock}
        />
      </Animated.View>
    </>
  )

  return (
    <>
      {children({
        list,
        foot,
        closesClock,
        scroll: {
          ref,
          scrollEnabled: !isHeld,
          scrollEventThrottle: 16,
          onScroll: ({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) => {
            offset.current = nativeEvent.contentOffset.y
          },
          onContentSizeChange,
        },
      })}
      <ExercisePicker
        sport={sport}
        scheme={scheme}
        athlete={athlete}
        open={sheet.is === 'add' || swapping !== undefined}
        workout={workout}
        draft={screen.draft}
        row={swapping}
        onPick={onPick}
        onClose={() => act({ type: 'CLOSE' })}
      />
      <PlaceSheet
        sport={sport}
        scheme={scheme}
        open={sheet.is === 'place'}
        place={heading ?? screen.draft.place}
        homeGear={homeGear}
        gear={gear}
        onChange={setPlace}
        onClose={() => act({ type: 'CLOSE' })}
      />
    </>
  )
}

interface RowsProps {
  editing: Editing
  draft: Draft
  rows: readonly DraftRow[]
  openId: string | null
  onOpenRow: (id: string) => void
  /** The open row's controls, once they are there: they scroll into view. */
  onControls: (controls: HostInstance | null) => void
  onHold: (isHeld: boolean) => void
  act: (event: WorkoutEvent) => void
  scroll: React.ComponentProps<typeof MovableRows>['scroll']
  athlete?: Athlete
  scheme: Scheme
}

/** Drawn again only when a row changed, not for every tick of the wheel. */
const Rows = memo(
  function Rows({
    editing,
    draft,
    rows,
    openId,
    onOpenRow,
    onControls,
    onHold,
    act,
    scroll,
    athlete,
    scheme,
  }: RowsProps) {
    const { workout } = editing
    const main = useMemo(() => mainRows(rows), [rows])
    return (
      <MovableRows
        rows={main}
        nameOf={(row) => row.name}
        onMove={(id, by) => act({ type: 'MOVE', id, by })}
        onHold={onHold}
        scroll={scroll}
        renderRow={(row, grip, isHeld) => {
          const detail = detailOf(editing, draft, row)
          const load = detail && targetLoadInFull(detail)
          const needs = missingFor(workout, draft, row)
          const mine = setByHand(draft, row)
          const isOpen = openId === row.id && !isHeld
          const isOff = row.sets === 0
          const testID = `workout-lift-${row.slug}`
          return (
            <WorkoutRow
              slug={row.slug}
              name={row.name}
              line={rowLine(row, { load, needs, isOpen })}
              isRestMine={mine.rest && row.sets > 1 && needs.length === 0 && !isOpen}
              dose={isOff ? 'Skipped' : rowDose(row)}
              look={
                mine.sets || row.from === 'hand'
                  ? 'mine'
                  : row.from === 'dial'
                    ? 'extra'
                    : 'planned'
              }
              isOff={isOff}
              spoken={spokenRow(draft, row, { load, needs })}
              athlete={athlete}
              scheme={scheme}
              grip={grip}
              isHeld={isHeld}
              isOpen={isOpen}
              onPress={() => onOpenRow(row.id)}
              testID={testID}
            >
              {isOpen ? (
                <Controls
                  row={row}
                  workout={workout}
                  draft={draft}
                  act={act}
                  onControls={onControls}
                  onRemove={() => {
                    onOpenRow(row.id)
                    act({ type: 'REMOVE', id: row.id })
                  }}
                  testID={testID}
                />
              ) : null}
            </WorkoutRow>
          )
        }}
      />
    )
  },
  (was, now) =>
    was.rows === now.rows &&
    was.openId === now.openId &&
    was.editing.workout === now.editing.workout &&
    was.editing.details === now.editing.details &&
    was.draft === now.draft &&
    was.athlete === now.athlete &&
    was.scheme === now.scheme &&
    was.act === now.act &&
    was.onControls === now.onControls
)

function Controls({
  row,
  workout,
  draft,
  act,
  onControls,
  onRemove,
  testID,
}: {
  row: DraftRow
  workout: Editing['workout']
  draft: Draft
  act: (event: WorkoutEvent) => void
  onControls: (controls: HostInstance | null) => void
  onRemove: () => void
  testID: string
}) {
  const { id, name, sets, restSeconds } = row
  const can = (type: 'SETS' | 'REST', by: 1 | -1) =>
    'draft' in edit(workout, draft, { type, id, by })
  return (
    <YStack ref={onControls as never}>
      <RowControls
        name={name}
        isExtra={row.from === 'dial'}
        sets={{
          value: String(sets),
          spoken: `${sets} ${sets === 1 ? 'set' : 'sets'}`,
          canLess: can('SETS', -1),
          canMore: can('SETS', 1),
        }}
        rest={
          sets > 1
            ? {
                value: formatClock(restSeconds),
                spoken: spokenTime(restSeconds),
                canLess: can('REST', -1),
                canMore: can('REST', 1),
              }
            : null
        }
        onSets={(by) => act({ type: 'SETS', id, by })}
        onRest={(by) => act({ type: 'REST', id, by })}
        onSwap={
          isTraining(row) ? () => act({ type: 'OPEN', sheet: { is: 'swap', id } }) : undefined
        }
        onHowTo={() => act({ type: 'OPEN', sheet: { is: 'howTo', id } })}
        onRemove={onRemove}
        testID={testID}
      />
    </YStack>
  )
}

function UnderRows({
  place,
  onAdd,
  onPlace,
}: {
  place: EquipmentSetup
  onAdd: () => void
  onPlace: () => void
}) {
  const roles = useSystemRoles()
  return (
    <XStack items="center" justify="space-between" columnGap="$3" flexWrap="wrap">
      <TextAction label="Add exercise" icon={Plus} onPress={onAdd} testID="workout-add" />
      <Pressable
        onPress={onPlace}
        accessibilityRole="button"
        accessibilityLabel={`Training: ${placeText(place)}. Change`}
        style={({ pressed }) => ({
          minHeight: MIN_TOUCH,
          justifyContent: 'center',
          opacity: pressed ? MUTED_OPACITY : 1,
        })}
        testID="workout-place-open"
      >
        <XStack items="center" gap="$1.5" pointerEvents="none">
          <Body fontWeight="600">{placeText(place)}</Body>
          <ChevronDown size={16} color={roles.words} />
        </XStack>
      </Pressable>
    </XStack>
  )
}

/** One line about the last change, and the ways back. Its room is always there, so nothing jumps. */
function NoteLine({
  text,
  onRetry,
  onReset,
  onUndo,
}: {
  text: string
  onRetry?: () => void
  onReset?: () => void
  onUndo?: () => void
}) {
  return (
    <XStack minH={MIN_TOUCH} items="center" gap="$3">
      <YStack flex={1} minW={0}>
        {text ? <StatusNote testID="workout-note">{text}</StatusNote> : null}
      </YStack>
      {onRetry ? (
        <TextAction label="Try again" onPress={onRetry} testID="workout-retry" />
      ) : onReset ? (
        <TextAction label="Reset to plan" onPress={onReset} testID="workout-reset" />
      ) : null}
      {onUndo ? <TextAction label="Undo" onPress={onUndo} testID="workout-undo" /> : null}
    </XStack>
  )
}
