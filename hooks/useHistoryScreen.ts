import { useCallback, useEffect, useMemo, useState } from 'react'
import { useQueries, useQuery } from 'convex/react'
import { api } from '../convex/_generated/api'
import type { HistoryScreenProps } from '../components/screens/record/HistoryScreen'
import {
  historyList,
  historyOverview,
  historySessionTarget,
  toHistorySessions,
  type HistorySession,
  type HistorySessionRow,
} from '../lib/historyScreen'
import { dayOf, gridRange, monthGrid, monthOf } from '../lib/monthCalendar'
import { localDayArgs } from '../lib/weeksOnPlan'
import { useAthleteTheme } from './useAthleteTheme'
import { useAuth } from './useAuth'
import { useCrossOff } from './useCrossOff'
import { useCurrentDate } from './useCurrentDate'
import { useScreenFocused } from './useScreenFocused'

export type HistoryScreenState =
  | { kind: 'loading' }
  | { kind: 'empty' }
  | {
      kind: 'calendar'
      props: Omit<HistoryScreenProps, 'sport' | 'scheme' | 'hostTabBar' | 'onSelectTab' | 'testID'>
    }

/** Where History can send the athlete. The route owns the router. */
export interface HistoryNavigation {
  /** A finished session's review, by session id. */
  toReview: (sessionId: string) => void
  /** A workout's detail, to resume or restart a session not finished. */
  toWorkout: (templateId: string) => void
}

/**
 * The sessions of the shown month and the ones beside it, so a swipe lands on
 * marks and not on an empty page. Months already seen stay loaded.
 */
function useMonths(signedIn: boolean, month: number, first: number, last: number) {
  const [seen, setSeen] = useState<readonly number[]>([])
  const wanted = useMemo(() => {
    const near = [month - 1, month, month + 1].filter(
      (m) => m === month || (m >= first && m <= last)
    )
    return [...new Set([...seen, ...near])].sort((a, b) => a - b)
  }, [seen, month, first, last])
  useEffect(() => {
    setSeen((was) => (was.length === wanted.length ? was : wanted))
  }, [wanted])

  const key = signedIn ? wanted.join(',') : ''
  const queries = useMemo(
    () =>
      Object.fromEntries(
        (key ? key.split(',') : []).map((m) => [
          m,
          {
            query: api.gppWorkoutSessions.getHistoryRange,
            args: gridRange(Number(m)),
          },
        ])
      ),
    [key]
  )
  const results = useQueries(queries) as Record<string, HistorySessionRow[] | Error | undefined>
  const failed = Object.values(results).find((result) => result instanceof Error)
  // As useQuery does: the screen's error boundary takes it
  if (failed) throw failed
  return results as Record<string, HistorySessionRow[] | undefined>
}

/**
 * History's adapter: the calendar's months, the words above it, the workouts
 * under it, and where a row opens.
 */
export function useHistoryScreen(navigation: HistoryNavigation) {
  const { user, isLoading: authLoading } = useAuth()
  const { sport, scheme, sportPending } = useAthleteTheme()
  const focused = useScreenFocused()
  // The athlete's local day, so weeks follow their calendar
  const now = useCurrentDate()
  const today = dayOf(now.getTime())
  const thisMonth = monthOf(today)

  const progressArgs = useMemo(() => (user ? localDayArgs(now) : 'skip'), [user, now])
  const progress = useQuery(api.userPrograms.getProgressSummary, progressArgs)
  // The one session Today offers to resume; every other unfinished one is listed here
  const resumable = useQuery(api.gppWorkoutSessions.getCurrentSession, user ? {} : 'skip')
  const resumableId = resumable?._id ?? null

  // Null while on this month, so a screen left open past midnight on the last
  // day of a month moves on with the calendar
  const [chosenMonth, setChosenMonth] = useState<number | null>(null)
  const [selectedDay, setSelectedDay] = useState<number | null>(null)
  const month = chosenMonth ?? thisMonth

  const overview = useMemo(
    () => (progress ? historyOverview(progress, now, resumableId) : null),
    [progress, now, resumableId]
  )
  const firstDay = overview?.firstDay ?? today
  const rows = useMonths(!!user, month, monthOf(firstDay), thisMonth)
  const sessions = useMemo(() => {
    const map = new Map<number, HistorySession[]>()
    for (const [m, found] of Object.entries(rows)) {
      if (found) map.set(Number(m), toHistorySessions(found, resumableId))
    }
    return map
  }, [rows, resumableId])

  // The workout the athlete finished today, the latest if there were two
  const finishedToday =
    sessions.get(thisMonth)?.find((s) => s.status === 'done' && s.day === today)?.id ?? null
  const crossOff = useCrossOff({
    athleteId: user?._id,
    sessionId: finishedToday,
    visible: focused && month === thisMonth && !authLoading && !sportPending && !!overview,
  })
  // It is still to come and another month is open: turn to it on arrival
  const waiting = crossOff !== null && !crossOff.drawing
  useEffect(() => {
    if (!focused || !waiting) return
    setChosenMonth(null)
    setSelectedDay(null)
  }, [focused, waiting])

  const onChangeMonth = useCallback(
    (next: number) => {
      setChosenMonth(next === thisMonth ? null : next)
      setSelectedDay((day) => {
        const { first, last } = monthGrid(next)
        return day !== null && day >= first && day <= last ? day : null
      })
    },
    [thisMonth]
  )
  const onSelectDay = useCallback(
    (day: number) => setSelectedDay((was) => (was === day ? null : day)),
    []
  )
  const onReturn = useCallback(() => {
    setChosenMonth(null)
    setSelectedDay(null)
  }, [])
  const onOpenSession = useCallback(
    (session: HistorySession) => {
      const all = Object.values(rows).flatMap((found) => found ?? [])
      const target = historySessionTarget(all, session.id)
      if (target?.kind === 'review') navigation.toReview(target.sessionId)
      else if (target?.kind === 'workout') navigation.toWorkout(target.templateId)
    },
    [rows, navigation]
  )

  let state: HistoryScreenState
  if (authLoading || sportPending || progress === undefined || resumable === undefined) {
    state = { kind: 'loading' }
  } else if (!overview) {
    state = { kind: 'empty' }
  } else if (!sessions.has(thisMonth) && month === thisMonth) {
    // Only on arrival. A month opened later loads inside the calendar.
    state = { kind: 'loading' }
  } else {
    state = {
      kind: 'calendar',
      props: {
        heading: overview.heading,
        streak: overview.streak,
        total: overview.total,
        today,
        firstDay,
        month,
        onChangeMonth,
        selectedDay,
        onSelectDay,
        onReturn,
        sessionsOf: (m) => sessions.get(m),
        doneIn: (m) => overview.doneByMonth.get(m) ?? 0,
        list: historyList({
          month,
          today,
          selectedDay,
          sessions: sessions.get(month),
          done: overview.doneByMonth.get(month) ?? 0,
        }),
        crossOff,
        onOpenSession,
      },
    }
  }

  return { sport, scheme, state }
}
