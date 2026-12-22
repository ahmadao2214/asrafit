import { useCallback, useEffect, useMemo, useState } from 'react'
import { useQueries, useQuery } from 'convex/react'
import { api } from '../convex/_generated/api'
import type { HistoryScreenProps } from '../components/screens/record/HistoryScreen'
import {
  blockRange,
  historyBlocks,
  historyList,
  historyOverview,
  historySessionTarget,
  monthNeedsBlock,
  toHistorySessions,
  type HistorySession,
  type HistorySessionRow,
} from '../lib/historyScreen'
import { dayOf, monthGrid, monthOf } from '../lib/monthCalendar'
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

const NONE: readonly string[] = []

type Block = HistorySessionRow[] | Error | undefined

/**
 * Every session the athlete has, a block at a time (`historyBlocks`). Null
 * until each block has answered. One that failed is listed, not thrown: the
 * rest of History still stands.
 */
function useSessions(firstAt: number | null | undefined, now: Date) {
  const key = firstAt == null ? '' : historyBlocks(firstAt, now.getTime()).join(',')
  const queries = useMemo(
    () =>
      Object.fromEntries(
        (key ? key.split(',') : []).map((block) => [
          block,
          { query: api.gppWorkoutSessions.getHistoryRange, args: blockRange(Number(block)) },
        ])
      ),
    [key]
  )
  const results = useQueries(queries) as Record<string, Block>
  return useMemo(() => {
    const blocks = key ? key.split(',') : []
    if (blocks.some((block) => results[block] === undefined)) return null
    const failed = blocks.filter((block) => results[block] instanceof Error)
    return {
      rows: blocks.flatMap((block) => {
        const rows = results[block]
        return Array.isArray(rows) ? rows : []
      }),
      failed: failed.map(Number),
      error: failed.length > 0 ? (results[failed[failed.length - 1]] as Error) : null,
    }
  }, [key, results])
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

  const outline = useQuery(api.gppWorkoutSessions.getHistoryOutline, user ? {} : 'skip')
  // The one session Today offers to resume; every other unfinished one is listed here
  const resumable = useQuery(api.gppWorkoutSessions.getCurrentSession, user ? {} : 'skip')
  const resumableId = resumable?._id ?? null
  const loaded = useSessions(outline?.firstAt, now)

  // Null while on this month, so a screen left open past midnight on the last
  // day of a month moves on with the calendar
  const [chosenMonth, setChosenMonth] = useState<number | null>(null)
  const month = chosenMonth ?? thisMonth
  const [pickedDay, setPickedDay] = useState<number | null>(null)
  // A day the shown month has no room for isn't picked any more
  const grid = monthGrid(month)
  const selectedDay =
    pickedDay !== null && pickedDay >= grid.top && pickedDay < grid.top + grid.weeks * 7
      ? pickedDay
      : null
  const [choosing, setChoosing] = useState(false)

  // This month is what History is for, so without it there is no screen. As
  // useQuery does: the screen's error boundary takes it.
  if (loaded?.error && monthNeedsBlock(thisMonth, loaded.failed)) throw loaded.error

  // `now` changes when the app comes back to the front, so every workout is
  // put on its day again where the athlete is now
  const history = useMemo(() => {
    if (!outline || !loaded) return null
    const { rows, failed } = loaded
    const overview = historyOverview({
      rows,
      plan: outline,
      now,
      resumableId,
      firstAt: failed.length > 0 ? (outline.firstAt ?? undefined) : undefined,
    })
    if (!overview) return null
    const all = toHistorySessions(rows, resumableId)
    const months = new Map<number, HistorySession[] | undefined>()
    return {
      overview,
      /** A month's grid of sessions, the same array each time. Undefined when it didn't load. */
      sessionsOf: (m: number) => {
        if (!months.has(m)) {
          const { top, weeks } = monthGrid(m)
          months.set(
            m,
            monthNeedsBlock(m, failed)
              ? undefined
              : all.filter(({ day }) => day >= top && day < top + weeks * 7)
          )
        }
        return months.get(m)
      },
      doneIn: (m: number) =>
        monthNeedsBlock(m, failed) ? null : (overview.doneByMonth.get(m) ?? 0),
      finishedToday: all.filter((s) => s.status === 'done' && s.day === today).map((s) => s.id),
    }
  }, [outline, loaded, now, resumableId, today])

  const loading =
    authLoading ||
    sportPending ||
    outline === undefined ||
    resumable === undefined ||
    (outline !== null && !loaded)
  const crossOff = useCrossOff({
    athleteId: user?._id,
    sessionIds: history?.finishedToday ?? NONE,
    visible: focused && !loading && month === thisMonth && !choosing,
  })
  // It is still to come and the athlete left another month, or the list of
  // months, open: turn to it on arrival
  const waiting = crossOff !== null && !crossOff.drawing
  useEffect(() => {
    if (!focused || !waiting) return
    setChosenMonth(null)
    setPickedDay(null)
    setChoosing(false)
  }, [focused, waiting])

  const onChangeMonth = useCallback(
    (next: number) => {
      setChosenMonth(next === thisMonth ? null : next)
      setPickedDay((day) => {
        const { first, last } = monthGrid(next)
        return day !== null && day >= first && day <= last ? day : null
      })
    },
    [thisMonth]
  )
  const onSelectDay = useCallback(
    (day: number) => setPickedDay((was) => (was === day ? null : day)),
    []
  )
  const onReturn = useCallback(() => {
    setChosenMonth(null)
    setPickedDay(null)
  }, [])
  const rows = loaded?.rows
  const onOpenSession = useCallback(
    (session: HistorySession) => {
      const target = historySessionTarget(rows ?? [], session.id)
      if (target?.kind === 'review') navigation.toReview(target.sessionId)
      else if (target?.kind === 'workout') navigation.toWorkout(target.templateId)
    },
    [rows, navigation]
  )

  let state: HistoryScreenState
  if (loading) {
    state = { kind: 'loading' }
  } else if (!history) {
    state = { kind: 'empty' }
  } else {
    const { overview, sessionsOf, doneIn } = history
    state = {
      kind: 'calendar',
      props: {
        heading: overview.heading,
        streak: overview.streak,
        total: overview.total,
        today,
        firstDay: overview.firstDay,
        month,
        onChangeMonth,
        choosing,
        onChoosing: setChoosing,
        selectedDay,
        onSelectDay,
        onReturn,
        sessionsOf,
        doneIn,
        list: historyList({
          month,
          today,
          selectedDay,
          sessions: sessionsOf(month),
          done: doneIn(month),
        }),
        crossOff,
        onOpenSession,
      },
    }
  }

  return { sport, scheme, state }
}
