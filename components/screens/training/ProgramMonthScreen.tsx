import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Platform,
  View,
  useWindowDimensions,
  type HostInstance,
  type ViewStyle,
} from 'react-native'
import Animated, { useAnimatedStyle } from 'react-native-reanimated'
import { YStack } from 'tamagui'
import {
  MonthCalendar,
  SCREEN_GUTTER,
  dayAtPoint,
  monthRows,
  pointOfDay,
  useGridSize,
  type CalendarSchedule,
} from '../../calendar/MonthCalendar'
import { dayLabel, dayTitle, isoOf, monthOf } from '../../../lib/monthCalendar'
import { RADIUS_ROLES } from '../../../lib/spaceScale'
import { DEFAULT_SPORT, type Scheme, type Sport } from '../../../lib/sportTokens'
import {
  canMove,
  monthCellLabel,
  moveRefusal,
  type LoggedWorkout,
  type MonthScheduleData,
  type ScheduleDay,
  type ScheduleMoveState,
  type ScheduleSession,
  type ScheduleTarget,
} from '../../../lib/trainingScreens'
import { dateToDayNumber } from '../../../lib/weeksOnPlan'
import {
  Body,
  Caption,
  DIVIDER_OPACITY,
  SectionTitle,
  Supporting,
  SystemThemeProvider,
  TextAction,
  hexWithAlpha,
  useSystemRoles,
  type SystemTabId,
} from '../../system'
import { SessionRow } from '../record/SessionRow'
import {
  NO_MOVE,
  ScheduleTopBar,
  SessionCard,
  type ScheduleView,
} from './ProgramWeekScheduleScreen'
import { focusOn, sayNotice, useScheduleMoveBar } from './ScheduleMoveBar'
import { TrainingScreen } from './TrainingParts'
import { useHoldResponder, useScheduleDrag, type DragSurface } from './useScheduleDrag'

/** Dragging is the one thing here that nothing on the screen shows. */
export const MONTH_HELPER = 'Hold a workout to drag it to another day.'

/** Resting this close to the side of the screen turns the page: once, then steadily. */
const SIDE = 22
const TURN_AFTER_MS = 500
const TURN_AGAIN_MS = 900

const CARD_WIDTH = 224
/** The held card rides above the finger, which would cover it. */
const CARD_LIFT = 24

const NO_SELECT =
  Platform.OS === 'web'
    ? ({
        userSelect: 'none',
        WebkitTouchCallout: 'none',
      } as unknown as ViewStyle)
    : null

/** What a screen reader hears after the name of a workout still to do. */
function stateOf(workout: ScheduleSession): string {
  switch (workout.fixed) {
    case 'locked':
      return ', Locked'
    case 'in-progress':
      return ', In progress'
    default:
      return ''
  }
}

export interface ProgramMonthScreenProps extends MonthScheduleData {
  /** The move under way, shared with the Week view. */
  move?: ScheduleMoveState
  sport?: Sport | string
  scheme?: Scheme
  onChangeView?: (view: ScheduleView) => void
  onChangeMonth?: (month: number) => void
  onSelectDay?: (day: number) => void
  onReturnToToday?: () => void
  /** Move on the day's workout: pick it up, so the days that take it show themselves. */
  onPickUp?: (workout: ScheduleSession) => void
  /** Dropped on a day that takes it, or that day tapped while picked up. */
  onMoveTo?: (source: ScheduleSession, target: ScheduleTarget) => void
  onNotice?: (notice: string | null) => void
  onCancelMove?: () => void
  /** A finished workout opens its review; any other opens the workout. */
  onOpenWorkout?: (workout: ScheduleSession | LoggedWorkout) => void
  /** History, on the week of this day. */
  onSeeInHistory?: (day: number) => void
  onSelectTab?: (tab: SystemTabId) => void
  /** Tests hold a drag still: the workout on one date, over another. */
  heldDrag?: {
    sourceISO: string
    overISO: string | null
    x: number
    y: number
  }
  testID?: string
}

function ProgramMonthInner({
  sport,
  scheme,
  today,
  firstDay,
  lastDay,
  month,
  selectedDay,
  days,
  log,
  move = NO_MOVE,
  phaseStarts,
  onChangeView,
  onChangeMonth,
  onSelectDay,
  onReturnToToday,
  onPickUp,
  onMoveTo,
  onNotice,
  onCancelMove,
  onOpenWorkout,
  onSeeInHistory,
  onSelectTab,
  heldDrag,
  testID,
}: Required<Pick<ProgramMonthScreenProps, 'sport' | 'scheme' | 'testID'>> &
  Omit<ProgramMonthScreenProps, 'sport' | 'scheme' | 'testID'>) {
  const roles = useSystemRoles()
  const { picked, notice, saving } = move
  const { width } = useWindowDimensions()
  const size = useGridSize()
  const [choosing, setChoosing] = useState(false)
  const gridRef = useRef<HostInstance>(null)

  const byDay = useMemo(() => {
    const map = new Map<number, ScheduleSession[]>()
    for (const row of days) {
      if (row.kind !== 'session') continue
      const day = dateToDayNumber(row.dateISO)
      map.set(day, [...(map.get(day) ?? []), row])
    }
    return map
  }, [days])
  /** The workouts still to do on a day. One already started there is drawn and listed as its start. */
  const aheadOn = useMemo(() => {
    const started = new Set(log.map(({ plan }) => plan?.key))
    return (day: number) =>
      byDay.get(day)?.filter((w) => w.fixed !== 'done' && !started.has(w.key)) ?? []
  }, [byDay, log])
  /** The workout Move or a hold picks up on a day: the one its tile names, before one already started. */
  const movableOn = useCallback(
    (day: number) => aheadOn(day).find(canMove) ?? byDay.get(day)?.find(canMove),
    [aheadOn, byDay]
  )

  /** Where the pages are, and what the finger rests on, read between renders. */
  const grid = useRef({
    month,
    width,
    rows: monthRows(month, size, phaseStarts),
    first: monthOf(firstDay),
    last: monthOf(lastDay),
    onChangeMonth,
    onSelectDay,
    at: null as { x: number; y: number } | null,
    source: null as number | null,
    /** The month the held card was last placed over. */
    seen: month,
    side: 0 as -1 | 0 | 1,
    turnAt: 0,
  })
  Object.assign(grid.current, {
    month,
    rows: monthRows(month, size, phaseStarts),
    first: monthOf(firstDay),
    last: monthOf(lastDay),
    onChangeMonth,
    onSelectDay,
  })
  const measure = useCallback(() => {
    gridRef.current?.measureInWindow((x, y, w) => {
      if (w <= 0) return
      grid.current.at = { x, y }
      grid.current.width = w
    })
  }, [])

  const surface = useMemo((): DragSurface => {
    const G = grid.current
    const cardAt = (x: number, y: number) => ({
      x: Math.max(8, Math.min(G.width - CARD_WIDTH - 8, x - CARD_WIDTH / 2)),
      y: y - CARD_LIFT,
    })
    return {
      begin: (workout) => {
        measure()
        G.source = dateToDayNumber(workout.dateISO)
        G.seen = G.month
        G.side = 0
      },
      place: ({ x, y }) => cardAt(x - (G.at?.x ?? 0), y - (G.at?.y ?? 0)),
      home: () => {
        const point = G.source === null ? null : pointOfDay(G.rows, G.width, G.source)
        return point && cardAt(point.x, point.y)
      },
      dateAt: ({ x, y }) => {
        if (!G.at) return undefined
        const day = dayAtPoint(G.rows, G.width, x - G.at.x, y - G.at.y)
        return day === null ? null : isoOf(day)
      },
      frame: ({ x }) => {
        const now = Date.now()
        const left = G.at?.x ?? 0
        const side = x < left + SIDE ? -1 : x > left + G.width - SIDE ? 1 : 0
        if (side !== G.side) {
          G.side = side
          G.turnAt = now + TURN_AFTER_MS
        } else if (side !== 0 && now >= G.turnAt) {
          const to = G.month + side
          G.turnAt = now + TURN_AGAIN_MS
          if (to >= G.first && to <= G.last) G.onChangeMonth?.(to)
        }
        const turned = G.seen !== G.month
        G.seen = G.month
        return turned
      },
    }
  }, [measure])

  const heldSource = heldDrag && byDay.get(dateToDayNumber(heldDrag.sourceISO))?.find(canMove)
  const { api, held, lifted, note, source, targets, x, y, scale } = useScheduleDrag({
    days,
    picked,
    saving,
    surface,
    onDrop: (from, target) => onMoveTo?.(from, target),
    onNotice,
    onCancelMove,
    initial:
      heldDrag && heldSource
        ? {
            source: heldSource,
            over: heldDrag.overISO,
            x: heldDrag.x,
            y: heldDrag.y,
          }
        : undefined,
  })
  const hold = useHoldResponder(api, measure)

  const selectDay = (day: number) => {
    if (!picked) {
      onSelectDay?.(day)
      return
    }
    const iso = isoOf(day)
    const target = targets[iso]
    if (target) onMoveTo?.(picked, target)
    else if (iso === picked.dateISO) onCancelMove?.()
    else sayNotice(moveRefusal(days, picked, iso) ?? 'That day has passed.', onNotice)
  }
  const labelOf = (day: number) => {
    const iso = isoOf(day)
    const target = targets[iso]
    if (target) return target.spoken
    const what =
      [
        ...log
          .filter((w) => w.day === day)
          .map((w) => `${w.name}, ${w.status === 'done' ? 'Done' : 'Not finished'}`),
        ...aheadOn(day).map((w) => `${w.name}${stateOf(w)}`),
      ].join(', ') || 'Rest'
    const start = phaseStarts.find((phase) => phase.day === day)
    // The workouts of a locked phase already say so
    const lock = start?.locked && !what.endsWith(', Locked') ? ', locked' : ''
    const starts = start ? `, ${start.word} starts${lock}` : ''
    return `${day === today ? 'Today, ' : ''}${dayTitle(day)}, ${what}${starts}`
  }

  const lift = useAnimatedStyle(() => ({
    transform: [{ translateX: x.value }, { translateY: y.value }, { scale: scale.value }],
  }))
  const { panHandlers, onLongPress, onPressOut } = hold
  const schedule = useMemo((): CalendarSchedule => {
    return {
      lastDay,
      wordOf: (day) => {
        const [workout] = aheadOn(day)
        if (!workout) return null
        const phase = phaseStarts.find((start) => start.phase === workout.slot?.phase)
        return {
          word: monthCellLabel(workout.name),
          faded: !canMove(workout),
          current: phase?.current ?? false,
        }
      },
      plannedIn: (of) =>
        [...byDay].reduce(
          (n, [day, workouts]) =>
            n + (monthOf(day) === of ? workouts.filter((w) => w.fixed !== 'done').length : 0),
          0
        ),
      phaseStarts,
      source: source ? dateToDayNumber(source.dateISO) : null,
      takes: (day) => isoOf(day) in targets,
      over: held?.over && targets[held.over] ? dateToDayNumber(held.over) : null,
      held: held !== null,
      // With a workout picked up, every press on a day answers it, slow ones too
      onHold: picked
        ? undefined
        : (day, event) => {
            const workout = movableOn(day)
            const fixed = byDay.get(day)?.[0]
            if (workout) onLongPress(workout, event)
            // Nothing to pick up on a crossed-off day: a slow tap lists it, like a quick one
            else if (log.some((w) => w.day === day)) grid.current.onSelectDay?.(day)
            else if (fixed) onLongPress(fixed, event)
          },
      onLetGo: onPressOut,
      frame: (pages) => (
        <View
          ref={gridRef}
          {...panHandlers}
          testID={`${testID}-grid`}
          style={[NO_SELECT, lifted ? { zIndex: 10 } : null]}
        >
          {pages}
          {lifted ? (
            <Animated.View
              pointerEvents="none"
              aria-hidden
              // No height of its own: the card grows up from the finger
              style={[{ position: 'absolute', top: 0, left: 0, width: CARD_WIDTH }, lift]}
              testID={`${testID}-held`}
            >
              <YStack
                position="absolute"
                b={0}
                l={0}
                r={0}
                px="$3"
                py="$2"
                rounded={RADIUS_ROLES.container}
                bg={roles.instrumentBackground}
                borderWidth={note?.takes ? 2 : 1}
                borderColor={
                  note?.takes ? roles.marker : hexWithAlpha(roles.words, DIVIDER_OPACITY)
                }
              >
                <Body fontWeight="600" numberOfLines={1}>
                  {lifted.name}
                </Body>
                <Supporting
                  numberOfLines={2}
                  color={note?.takes ? 'marker' : undefined}
                  opacity={note?.takes ? 1 : undefined}
                  fontWeight={note?.takes ? '700' : '400'}
                  testID={`${testID}-held-note`}
                >
                  {note?.text ?? lifted.dateLabel}
                </Supporting>
              </YStack>
            </Animated.View>
          ) : null}
        </View>
      ),
    }
  }, [
    byDay,
    log,
    aheadOn,
    movableOn,
    lastDay,
    phaseStarts,
    picked,
    source,
    targets,
    held,
    lifted,
    note,
    lift,
    roles,
    panHandlers,
    onLongPress,
    onPressOut,
    testID,
  ])

  // Cancel leaves the screen when it is pressed: focus goes to the listed workout
  const listedRef = useRef<unknown>(null)
  const cancelled = useRef(false)
  useEffect(() => {
    if (cancelled.current && !picked) focusOn(listedRef.current)
    cancelled.current = false
  }, [picked])
  const footer = useScheduleMoveBar({
    picked,
    notice,
    onCancelMove: () => {
      cancelled.current = true
      onCancelMove?.()
    },
    testID,
  })
  const logged = log.filter((w) => w.day === selectedDay)
  const ahead = selectedDay === null ? [] : aheadOn(selectedDay)
  // Move puts one of these down again, so focus goes back to it
  const listedKey = (selectedDay === null ? undefined : (movableOn(selectedDay) ?? ahead[0]))?.key
  const setListed = (node: unknown) => void (listedRef.current = node)
  // Before the first finished workout History is empty. The calendar only knows this
  // program's, so a day left unfinished at the start of a new one has no link yet
  const inHistory = logged.length > 0 && log.some((w) => w.status === 'done')
  const canDrag = days.some(
    (d) => canMove(d) && monthOf(dateToDayNumber(d.dateISO)) === month && !picked
  )

  return (
    <TrainingScreen
      sport={sport}
      scheme={scheme}
      ground="instrument"
      activeTab="program"
      onSelectTab={onSelectTab}
      footer={footer}
      scroll={{ scrollEnabled: !held }}
      testID={testID}
    >
      <ScheduleTopBar view="month" onChangeView={onChangeView} testID={testID} />
      <YStack gap="$2">
        <MonthCalendar
          today={today}
          firstDay={firstDay}
          month={month}
          onChangeMonth={(to) => onChangeMonth?.(to)}
          choosing={choosing}
          onChoosing={setChoosing}
          selectedDay={selectedDay}
          onSelectDay={selectDay}
          onReturn={() => onReturnToToday?.()}
          marks={log}
          doneIn={(of) => log.filter((w) => w.status === 'done' && monthOf(w.day) === of).length}
          labelOf={labelOf}
          schedule={schedule}
          testID={`${testID}-calendar`}
        />
        {canDrag && !choosing ? (
          <Caption testID={`${testID}-helper`}>{MONTH_HELPER}</Caption>
        ) : null}
      </YStack>

      {selectedDay !== null && !picked && !choosing ? (
        <YStack gap="$2" testID={`${testID}-selected-day`}>
          <SectionTitle numeric accessibilityLiveRegion="polite">
            {dayLabel(selectedDay)}
          </SectionTitle>
          {logged.length + ahead.length === 0 ? <Supporting>Rest</Supporting> : null}
          {logged.length > 0 ? (
            <YStack>
              {logged.map((workout) => {
                const { plan } = workout
                const rowID = `${testID}-session-${workout.id}`
                return (
                  <SessionRow
                    key={workout.id}
                    session={workout}
                    dated={false}
                    targetRef={plan && plan.key === listedKey ? setListed : undefined}
                    onOpen={(opened) => onOpenWorkout?.(opened)}
                    action={
                      plan && onPickUp ? (
                        <TextAction
                          label="Move"
                          accessibilityLabel={`Move ${plan.name}`}
                          onPress={() => onPickUp(plan)}
                          testID={`${rowID}-move`}
                        />
                      ) : undefined
                    }
                    testID={rowID}
                  />
                )
              })}
              {inHistory ? (
                <TextAction
                  label="See in History"
                  color={roles.marker}
                  onPress={() => onSeeInHistory?.(selectedDay)}
                  testID={`${testID}-see-in-history`}
                />
              ) : null}
            </YStack>
          ) : null}
          {ahead.map((workout, index) => (
            <SessionCard
              key={workout.key}
              entry={workout}
              rowID={`${testID}-workout-${index}`}
              openRef={workout.key === listedKey ? setListed : undefined}
              showMove={canMove(workout)}
              onMove={onPickUp ? () => onPickUp(workout) : undefined}
              onOpen={onOpenWorkout ? () => onOpenWorkout(workout) : undefined}
            />
          ))}
        </YStack>
      ) : null}
    </TrainingScreen>
  )
}

/**
 * Program's month (Instrument). No play. The app's one calendar: what the
 * athlete did, crossed off, and the workouts ahead on their tiles. Tap a day
 * for its workouts, and See in History for the week of one done. Hold one ahead
 * to drag it to another day, or tap Move and then a day. Any day of any month
 * from today on.
 */
export function ProgramMonthScreen({
  sport = DEFAULT_SPORT,
  scheme = 'chalkboard',
  testID = 'program-month',
  ...rest
}: ProgramMonthScreenProps) {
  return (
    <SystemThemeProvider sport={sport} scheme={scheme}>
      <ProgramMonthInner sport={sport} scheme={scheme} testID={testID} {...rest} />
    </SystemThemeProvider>
  )
}
