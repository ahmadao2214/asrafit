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
  isProgramTripOpen,
  onProgramTripEnded,
  openHistoryFromProgram,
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
  phaseStartsFrom,
  programNotice,
  upcomingFrom,
  WEEK_SAVING,
  weekScheduleFrom,
  weekStart,
  type CalendarDataInput,
  type MonthScheduleData,
  type ScheduleMove,
  type ScheduleMoveState,
  type ScheduleSession,
  type ScheduleTarget,
  type WeekScheduleData,
} from '../lib/trainingScreens'

export type ProgramView = 'week' | 'month'

/** Where Program is. The other view's part waits until it is switched to. */
interface ProgramPlace {
  view: ProgramView
  /** Calendar weeks from today's. */
  weekOffset: number
  /** The month shown; null is this one. */
  month: number | null
  /** The day tapped on the month. */
  day: number | null
  /** Counts the visits, so each one can start at the top of the list. */
  visit: number
}

/** Where every visit opens: Week, this week. */
const HOME: ProgramPlace = {
  view: 'week',
  weekOffset: 0,
  month: null,
  day: null,
  visit: 0,
}

/** The next visit's place: home, from the top. */
const nextVisit = ({ visit }: ProgramPlace): ProgramPlace => ({ ...HOME, visit: visit + 1 })

const isHome = ({ view, weekOffset, month, day }: ProgramPlace) =>
  view === HOME.view && weekOffset === 0 && month === null && day === null

export interface ProgramActions {
  /** Week, on this week, with nothing picked up. */
  onHome: () => void
  onChangeView: (view: 'week' | 'month') => void
  onPreviousWeek: () => void
  onNextWeek: () => void
  /** Back to the week with today in it. */
  onReturnToThisWeek: () => void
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
  /** History, on the week of this day. Coming back finds the same day. */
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
      /** On Week, this week, with nothing picked up. */
      home: boolean
      /** Changes with each fresh visit, not on the way back from a workout. */
      visit: number
      /** The welcome visit's line, such as "Up next · Wed, Nov 25 · Lower Body Foundation". */
      welcome: string | null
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
 * Program's props from the program state and the full program calendar. Week
 * and Month are one route; which one shows, and where, is local state.
 */
export function useProgramScreen({ welcome, kept, next }: ProgramWelcome): ProgramScreenModel {
  const { user, isLoading: authLoading } = useAuth()
  const router = useRouter()
  const now = useCurrentDate()
  const [place, setPlace] = useState(HOME)
  const { view, weekOffset, day: selectedDay } = place
  const thisMonth = now.getFullYear() * 12 + now.getMonth()
  const shownMonth = place.month ?? thisMonth
  const go = (to: Partial<ProgramPlace>) => setPlace((from) => ({ ...from, ...to }))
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
  // Tabs stay mounted, so leaving is what sends Program home for the next
  // visit. A trip out that comes straight back keeps its place (see
  // lib/programReturn.ts).
  useFocusEffect(
    useCallback(() => {
      if (!consumeProgramReturn()) setPlace((at) => (isHome(at) ? at : nextVisit(at)))
      return () => {
        setPickedSlot(null)
        setNotice(null)
        if (!isProgramTripOpen()) setPlace(nextVisit)
      }
    }, [])
  )
  // Starting the workout or showing another tab ends the trip while Program is out of sight
  useEffect(() => onProgramTripEnded(() => setPlace(nextVisit)), [])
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
  const phases = calendar?.phases
  const weekStarts = calendar?.weekStarts
  const unlockedPhases = calendar?.unlockedPhases
  const currentPhase = calendar?.currentPhase
  const weeksPerPhase = calendar?.weeksPerPhase ?? programState?.weeksPerPhase ?? 4
  const phaseStarts = useMemo(
    () =>
      phaseStartsFrom({
        phases,
        weekStarts: weekStarts ?? [],
        weeksPerPhase,
        unlockedPhases: unlockedPhases ?? [],
        currentPhase,
      }),
    [phases, weekStarts, weeksPerPhase, unlockedPhases, currentPhase]
  )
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
            phaseStarts,
          })
        : null,
    [calendarData, unfinished, now, shownMonth, selectedDay, phaseStarts]
  )

  if (authLoading) return { status: 'loading' }
  if (!user) return { status: 'signed-out' }
  if (programState === undefined || calendar === undefined) return { status: 'loading' }
  if (!programState || !calendar || !calendarData || !month) return { status: 'no-program' }

  const weekAnchor = new Date(now.getFullYear(), now.getMonth(), now.getDate() + weekOffset * 7)
  // Today's workout, or on a rest day or once it is done, the calendar's next one
  // on its own day: the plan's first day, which `next` names, is not it
  const following =
    todayWorkout === null || todayWorkout?.done
      ? upcomingFrom(calendarData, now, programState.phase, todayWorkout?.slot, 1)[0]
      : undefined
  const upNext = following
    ? {
        next: dayLabel(fromISO(following.dateISO), now),
        upNextName: following.name,
      }
    : { next, upNextName: todayWorkout?.done ? null : todayWorkout?.name }

  const week = weekScheduleFrom({
    calendar: calendarData,
    anchor: weekAnchor,
    today: now,
    phases,
    weeksPerPhase,
  })
  const move: ScheduleMoveState = {
    picked: pickedSlot && pickedWorkout(calendarData, pickedSlot, now),
    notice,
    saving: pending !== null,
  }

  const goHome = () => {
    pickUp(null)
    setPlace(nextVisit)
  }
  const showWeek = (offset: number) => {
    setNotice(null)
    go({ weekOffset: offset })
  }
  const showMonth = (to: number | null) => {
    setNotice(null)
    go({ month: to, day: null })
  }
  /** Week and Month open on the same days: the other view's week, or its month. */
  const changeView = (to: ProgramView) => {
    if (to === view) return
    setNotice(null)
    if (to === 'month') {
      // A week across two months opens the one that has most of it
      const middle = weekStart(weekAnchor)
      middle.setDate(middle.getDate() + 3)
      go({
        view: to,
        month: weekOffset === 0 ? null : monthOf(dayOf(middle.getTime())),
        day: null,
      })
      return
    }
    // The day tapped, else today, else the month's next workout
    const day =
      selectedDay ??
      (shownMonth === thisMonth ? month.today : (month.selectedDay ?? monthGrid(shownMonth).first))
    const { year, month: monthIndex, date } = dateOf(day)
    go({
      view: to,
      weekOffset: calendarWeekOffset(now, new Date(year, monthIndex, date)),
    })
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
    go({ day: to })
    setPending({
      slot: source.slot,
      toISO: target.dateISO,
      swap: target.swap?.slot,
    })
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
      setPlace((at) =>
        at.day !== to ? at : { ...at, day: monthOf(from) === monthOf(to) ? from : null }
      )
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
    // Back from the workout returns here (see workoutOriginTab), on the same week or day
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
    home: view === 'week' && weekOffset === 0 && pickedSlot === null,
    visit: place.visit,
    welcome: programNotice({ welcome, kept, ...upNext }),
    week,
    month,
    move,
    actions: {
      onHome: goHome,
      onChangeView: changeView,
      onPreviousWeek: () => showWeek(weekOffset - 1),
      onNextWeek: () => showWeek(weekOffset + 1),
      onReturnToThisWeek: () => showWeek(0),
      onChangeMonth: showMonth,
      onSelectDay: (day) => {
        setNotice(null)
        go({ day })
      },
      onReturnToToday: () => showMonth(null),
      onPickUp: (workout) => {
        if (canMove(workout)) pickUp(workout.slot ?? null)
      },
      onCancelMove: () => pickUp(null),
      onMoveTo: (source, target) => {
        void moveTo(source, target)
      },
      onNotice: setNotice,
      onOpenWorkout: (workout) => openTemplate(workout.templateId, workout.slot, workout.sessionId),
      onSeeInHistory: (day) => {
        openHistoryFromProgram()
        router.navigate({
          pathname: ATHLETE_TAB_ROUTES.history,
          params: { week: isoOf(day) },
        })
      },
      onSelectTab: (tab) => {
        if (tab === 'program') {
          // The same visit: Week scrolls itself to the top, and the tab keeps focus
          pickUp(null)
          setPlace(({ visit }) => ({ ...HOME, visit }))
          return
        }
        router.navigate(ATHLETE_TAB_ROUTES[tab] as never)
      },
    },
  }
}
