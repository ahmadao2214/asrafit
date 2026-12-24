import { useCallback, useEffect, useMemo, useState } from 'react'
import { AccessibilityInfo } from 'react-native'
import { useMutation, useQuery } from 'convex/react'
import { useFocusEffect, useRouter } from 'expo-router'
import { sayNotice } from '../components/screens/training/ScheduleMoveBar'
import { api } from '../convex/_generated/api'
import { useAuth } from './useAuth'
import { useRememberAthleteSport } from './useRememberAthleteSport'
import { useCurrentDate } from './useCurrentDate'
import { ATHLETE_TAB_ROUTES, type AthleteTabId } from '../lib/athleteTabs'
import { dayLabel } from '../lib/firstRun'
import {
  consumeProgramReturn,
  isProgramWorkoutOpen,
  onProgramWorkoutLeft,
  openWorkoutFromProgram,
} from '../lib/programReturn'
import { dateOf, dayOf, isoOf, monthGrid, monthOf } from '../lib/monthCalendar'
import { resolveSportSlug, type SportSlug } from '../lib/sportTokens'
import { dateToDayNumber } from '../lib/weeksOnPlan'
import { workoutRoute, type WorkoutSlot } from '../lib/workoutSlot'
import {
  applyScheduleMove,
  athleteDayOf,
  calendarWeekOffset,
  canMove,
  fromISO,
  monthScheduleFrom,
  moveDoneSpoken,
  moveFailureNotice,
  pickedWorkout,
  planWeekSchedule,
  programFrom,
  programNotice,
  upcomingFrom,
  WEEK_SAVING,
  weekScheduleFrom,
  weekStart,
  type CalendarDataInput,
  type MonthScheduleData,
  type ProgramData,
  type ScheduleMove,
  type ScheduleMoveState,
  type ScheduleSession,
  type ScheduleTarget,
  type WeekScheduleData,
} from '../lib/trainingScreens'

export type ProgramView = 'board' | 'week' | 'month'

export interface ProgramActions {
  /** The week card's "Week schedule", by plan week: opens that week's schedule. */
  onOpenWeekSchedule: (planWeek: number) => void
  /** A session row on the week card: opens its workout. */
  onOpenSession: (templateId: string, slot?: WorkoutSlot) => void
  /** The season slider moved to another plan week. */
  onShowWeek: (planWeek: number) => void
  onBack: () => void
  onChangeView: (view: 'week' | 'month') => void
  onPreviousWeek: () => void
  onNextWeek: () => void
  onChangeMonth: (month: number) => void
  onSelectDay: (day: number) => void
  /** Back to today's month. */
  onReturnToToday: () => void
  /** Move on a workout: picks it up, so the days it can go to show themselves, on either view. */
  onPickUp: (workout: ScheduleSession) => void
  onCancelMove: () => void
  /**
   * A workout goes to a day that takes it: dropped there, tapped there while
   * picked up, or a screen reader's Move earlier / later. It lands at once and
   * goes back if it doesn't save, with the reason in the notice.
   */
  onMoveTo: (source: ScheduleSession, target: ScheduleTarget) => void
  /** Why a drop or a tap didn't take, or null to clear it. */
  onNotice: (notice: string | null) => void
  /** Its review when it is a finished workout with a `sessionId`, else its workout. */
  onOpenWorkout: (workout: Pick<ScheduleSession, 'templateId' | 'slot' | 'sessionId'>) => void
  /** History, on the week of this day. Program stays on the month and day it is on. */
  onSeeInHistory: (day: number) => void
  onSelectTab: (tab: AthleteTabId) => void
}

export type ProgramScreenModel =
  | { status: 'loading' }
  | { status: 'signed-out' }
  | { status: 'no-program' }
  | {
      status: 'ready'
      sport: SportSlug
      view: ProgramView
      board: ProgramData
      /** The plan week the slider and its card show: the athlete's own unless scrubbed. */
      shownWeek: number
      week: WeekScheduleData
      month: MonthScheduleData
      /** The move under way: one for both views. */
      move: ScheduleMoveState
      actions: ProgramActions
    }

/** The welcome visit's route params, set once by the First Run's save. */
export interface ProgramWelcome {
  welcome: boolean
  kept: boolean
  next?: string
}

/**
 * Program's props from the program state and the full program calendar the
 * old Program tab loaded. The board, the week schedule, and the month are one
 * route; which one shows is local state.
 */
export function useProgramScreen({ welcome, kept, next }: ProgramWelcome): ProgramScreenModel {
  const { user, isLoading: authLoading } = useAuth()
  const router = useRouter()
  const now = useCurrentDate()
  const [view, setView] = useState<ProgramView>('board')
  const [weekOffset, setWeekOffset] = useState(0)
  // The week of its phase the Week view was opened for from the week card,
  // which labels it; null once the athlete steps to another week.
  const [openedPhaseWeek, setOpenedPhaseWeek] = useState<number | null>(null)
  const thisMonth = now.getFullYear() * 12 + now.getMonth()
  const [shownMonth, setShownMonth] = useState(thisMonth)
  const [selectedDay, setSelectedDay] = useState<number | null>(null)
  // The workout picked up with Move. Held by its slot, so it stays picked up
  // through other weeks, other months and the other view.
  const [pickedSlot, setPickedSlot] = useState<WorkoutSlot | null>(null)
  // A move on its way to the server: the calendar is drawn as it will be.
  const [pending, setPending] = useState<ScheduleMove | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const pickUp = (slot: WorkoutSlot | null) => {
    setPickedSlot(slot)
    setNotice(null)
  }
  // The plan week the season slider is on; null is the athlete's own. Kept
  // here so Back from a week's schedule returns to the week it was opened
  // from. It holds only while the athlete's own week is the one it was
  // scrubbed from: when their week moves on, the slider comes home.
  const [scrubbed, setScrubbed] = useState<{ week: number; from: number } | null>(null)
  // Tabs stay mounted: leaving Program brings the slider home, so the next
  // visit (the tab, Today's scorebug) opens on the athlete's week. The one
  // exception is a workout opened from Program: Back from its detail finds
  // the same week, and nothing else does (see lib/programReturn.ts).
  useFocusEffect(
    useCallback(() => {
      if (!consumeProgramReturn()) setScrubbed(null)
      return () => {
        if (isProgramWorkoutOpen()) return
        setScrubbed(null)
      }
    }, [])
  )
  // Starting the workout ends the trip while Program is out of sight
  useEffect(() => onProgramWorkoutLeft(() => setScrubbed(null)), [])
  const signedIn = user ? {} : 'skip'
  const programState = useQuery(api.userPrograms.getCurrentProgramState, signedIn)
  useRememberAthleteSport(Boolean(user), programState)
  // The athlete's day, so the calendar's today and the move's "past" are theirs, not the server's.
  const athleteDay = athleteDayOf(now)
  const calendar = useQuery(api.workoutCalendar.getFullProgramCalendar, user ? athleteDay : 'skip')
  // Only the welcome visit names the next workout.
  const todayWorkout = useQuery(
    api.scheduleOverrides.getTodayWorkout,
    user && welcome && !kept ? athleteDay : 'skip'
  )
  const moveWorkoutToDate = useMutation(api.workoutCalendar.moveWorkoutToDate)

  const saved = calendar?.calendarData as CalendarDataInput | undefined
  const calendarData = useMemo(
    () => (saved && pending ? applyScheduleMove(saved, pending) : saved),
    [saved, pending]
  )
  const unfinished = calendar?.unfinished
  // Every day of the plan: read again only when one of these changes.
  const month = useMemo(
    () =>
      calendarData
        ? monthScheduleFrom({
            calendar: calendarData,
            unfinished,
            today: now,
            month: shownMonth,
            selectedDay,
          })
        : null,
    [calendarData, unfinished, now, shownMonth, selectedDay]
  )

  if (authLoading) return { status: 'loading' }
  if (!user) return { status: 'signed-out' }
  if (programState === undefined || calendar === undefined) return { status: 'loading' }
  if (!programState || !calendar || !calendarData || !month) return { status: 'no-program' }

  // One count for the slider, its card and the Week schedule.
  const weeksPerPhase = calendar.weeksPerPhase ?? programState.weeksPerPhase ?? 4
  const weekAnchor = new Date(now.getFullYear(), now.getMonth(), now.getDate() + weekOffset * 7)
  // Today's workout, or on a rest day or once it is done, the calendar's next one
  // on its own day: the plan's first day, which `next` names, is not it
  const following =
    todayWorkout === null || todayWorkout?.done
      ? upcomingFrom(calendarData, now, programState.phase, todayWorkout?.slot, 1)[0]
      : undefined
  const upNext = following
    ? { next: dayLabel(fromISO(following.dateISO), now), upNextName: following.name }
    : { next, upNextName: todayWorkout?.done ? null : todayWorkout?.name }

  const board = programFrom({
    now,
    state: programState,
    calendar: calendarData,
    notice: programNotice({ welcome, kept, ...upNext }),
    unlockedPhases: calendar.unlockedPhases,
    weeksPerPhase,
    weekStarts: calendar.weekStarts,
  })
  const currentWeek = board.season.currentWeek
  const scrubbedWeek = scrubbed && scrubbed.from === currentWeek ? scrubbed.week : null
  const week = weekScheduleFrom({
    calendar: calendarData,
    anchor: weekAnchor,
    today: now,
    weeksPerPhase,
    phaseWeek: openedPhaseWeek,
  })
  const move: ScheduleMoveState = {
    picked: pickedSlot && pickedWorkout(calendarData, pickedSlot, now),
    notice,
    saving: pending !== null,
  }

  const openPlanWeek = (planWeek: number) => {
    const { offset, phaseWeek } = planWeekSchedule({
      season: board.season,
      planWeek,
      weeksPerPhase,
      today: now,
    })
    pickUp(null)
    setWeekOffset(offset)
    setOpenedPhaseWeek(phaseWeek)
    setView('week')
  }
  const stepWeek = (by: number) => {
    setNotice(null)
    setOpenedPhaseWeek(null)
    setWeekOffset((w) => w + by)
  }
  const showMonth = (to: number) => {
    setNotice(null)
    setSelectedDay(null)
    setShownMonth(to)
  }
  /** Week and Month open on the same days: the other view's week, or its month. */
  const changeView = (to: 'week' | 'month') => {
    if (to === view) return
    setNotice(null)
    if (to === 'month') {
      // A week across two months opens the one that has most of it
      const middle = weekStart(weekAnchor)
      middle.setDate(middle.getDate() + 3)
      setShownMonth(weekOffset === 0 ? thisMonth : monthOf(dayOf(middle.getTime())))
      setSelectedDay(null)
    } else {
      const day =
        month.selectedDay ?? (shownMonth === thisMonth ? month.today : monthGrid(shownMonth).first)
      const { year, month: monthIndex, date } = dateOf(day)
      setWeekOffset(calendarWeekOffset(now, new Date(year, monthIndex, date)))
      setOpenedPhaseWeek(null)
    }
    setView(to)
  }
  /** Saves a move. It shows at once; the server's calendar replaces it when it saves. */
  const moveTo = async (source: ScheduleSession, target: ScheduleTarget) => {
    if (!source.slot) return
    // One move at a time: the next waits for the last to save, and says so.
    if (pending) {
      sayNotice(WEEK_SAVING, setNotice)
      return
    }
    pickUp(null)
    const [from, to] = [source.dateISO, target.dateISO].map(dateToDayNumber)
    setSelectedDay(to)
    setPending({ slot: source.slot, toISO: target.dateISO, swap: target.swap?.slot })
    let refused: string | null = null
    try {
      await moveWorkoutToDate({
        ...athleteDayOf(new Date()),
        sourcePhase: source.slot.phase,
        sourceWeek: source.slot.week,
        sourceDay: source.slot.day,
        targetDateISO: target.dateISO,
      })
    } catch (error) {
      refused = moveFailureNotice(error)
    } finally {
      setPending(null)
    }
    if (refused) {
      sayNotice(refused, setNotice)
      // The month lists the day it went back to
      setSelectedDay((day) => (day !== to ? day : monthOf(from) === monthOf(to) ? from : null))
    } else {
      // A "Saving…" from a move tried meanwhile is no longer true.
      setNotice((now) => (now === WEEK_SAVING ? null : now))
      AccessibilityInfo.announceForAccessibility(moveDoneSpoken(source.name, target))
    }
  }
  const openTemplate = (
    templateId: string | undefined,
    slot?: WorkoutSlot,
    /** A finished workout opens its own session's review. */
    sessionId?: string
  ) => {
    // Back from the workout returns here (see workoutOriginTab), on the same week
    if (!templateId) return
    openWorkoutFromProgram()
    const route = sessionId
      ? `/(athlete)/workout/review/${sessionId}?from=program`
      : workoutRoute(templateId, { from: 'program', slot })
    router.push(route as never)
  }

  return {
    status: 'ready',
    sport: resolveSportSlug(programState.sportName),
    view,
    board,
    shownWeek: scrubbedWeek ?? currentWeek,
    week,
    month,
    move,
    actions: {
      onOpenWeekSchedule: openPlanWeek,
      onOpenSession: (templateId, slot) => openTemplate(templateId, slot),
      onShowWeek: (planWeek) =>
        setScrubbed(planWeek === currentWeek ? null : { week: planWeek, from: currentWeek }),
      onBack: () => {
        pickUp(null)
        setView('board')
      },
      onChangeView: changeView,
      onPreviousWeek: () => stepWeek(-1),
      onNextWeek: () => stepWeek(1),
      onChangeMonth: showMonth,
      onSelectDay: (day) => {
        setNotice(null)
        setSelectedDay(day)
      },
      onReturnToToday: () => showMonth(thisMonth),
      onPickUp: (workout) => {
        if (canMove(workout)) pickUp(workout.slot ?? null)
      },
      onCancelMove: () => pickUp(null),
      onMoveTo: (source, target) => {
        void moveTo(source, target)
      },
      onNotice: setNotice,
      onOpenWorkout: (workout) => openTemplate(workout.templateId, workout.slot, workout.sessionId),
      onSeeInHistory: (day) =>
        router.navigate({
          pathname: ATHLETE_TAB_ROUTES.history,
          params: { week: isoOf(day) },
        }),
      onSelectTab: (tab) => {
        if (tab === 'program') {
          pickUp(null)
          setScrubbed(null)
          setView('board')
          return
        }
        router.navigate(ATHLETE_TAB_ROUTES[tab] as never)
      },
    },
  }
}
