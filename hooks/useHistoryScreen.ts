import { useCallback, useMemo } from 'react'
import { useQuery } from 'convex/react'
import { api } from '../convex/_generated/api'
import type { HistorySession, HistoryWeek } from '../components/screens/record/HistoryScreen'
import { groupHistoryWeeks, historySessionTarget, historySummary } from '../lib/historyScreen'
import { localDayArgs } from '../lib/weeksOnPlan'
import { useAthleteTheme } from './useAthleteTheme'
import { useAuth } from './useAuth'
import { useCurrentDate } from './useCurrentDate'

export type HistoryScreenState =
  | { kind: 'loading' }
  | { kind: 'empty' }
  | { kind: 'sessions'; weeks: HistoryWeek[]; summary: string }

/** Where History can send the athlete. The route owns the router. */
export interface HistoryNavigation {
  /** A finished session's review, by session id. */
  toReview: (sessionId: string) => void
  /** A workout's detail, to resume or restart a session not finished. */
  toWorkout: (templateId: string) => void
}

/**
 * History's adapter: the sessions grouped by week (all but the one Today
 * resumes), the progress line with weeks on plan, and where a row opens.
 */
export function useHistoryScreen(navigation: HistoryNavigation) {
  const { user, isLoading: authLoading } = useAuth()
  const { sport, scheme, sportPending } = useAthleteTheme()
  // The athlete's local day, so weeks follow their calendar
  const today = useCurrentDate()

  const progressArgs = useMemo(() => (user ? localDayArgs(today) : 'skip'), [user, today])
  const sessions = useQuery(api.gppWorkoutSessions.getHistory, user ? {} : 'skip')
  const progress = useQuery(api.userPrograms.getProgressSummary, progressArgs)
  // The one session Today offers to resume; every other unfinished one is listed here
  const resumable = useQuery(api.gppWorkoutSessions.getCurrentSession, user ? {} : 'skip')

  let state: HistoryScreenState
  if (
    authLoading ||
    sportPending ||
    sessions === undefined ||
    progress === undefined ||
    resumable === undefined
  ) {
    state = { kind: 'loading' }
  } else {
    const weeks = groupHistoryWeeks(sessions, today, resumable?._id ?? null)
    const count = weeks.reduce((sum, week) => sum + week.sessions.length, 0)
    state =
      count === 0
        ? { kind: 'empty' }
        : { kind: 'sessions', weeks, summary: historySummary(progress, count) }
  }

  const onOpenSession = useCallback(
    (session: HistorySession) => {
      const target = historySessionTarget(sessions ?? [], session.id)
      if (target?.kind === 'review') navigation.toReview(target.sessionId)
      else if (target?.kind === 'workout') navigation.toWorkout(target.templateId)
    },
    [sessions, navigation]
  )

  return { sport, scheme, state, onOpenSession }
}
