/**
 * Maps the History tab's Convex data (`gppWorkoutSessions.getHistory` and
 * `userPrograms.getProgressSummary`) onto the props of `HistoryScreen`.
 * Pure, so the node Jest project can test it.
 */
import type { HistorySession, HistoryWeek } from '../components/screens/record/HistoryScreen'
import { phaseWord } from './sportScreen'
import { progressCaption } from './today'
import { toLocalDayNumber } from './weeksOnPlan'

/** The fields of a `getHistory` row that History reads. */
export interface HistorySessionRow {
  _id: string
  /** The workout the session is for; a row not finished opens it. */
  templateId?: string
  startedAt: number
  status: 'in_progress' | 'completed' | 'abandoned'
  totalDurationSeconds?: number
  templateName?: string
  /** The template's phase code, added by `loadHistory`. */
  phase?: string
  templateSnapshot?: { name?: string; phase?: string } | null
}

export interface ProgressSummary {
  daysCompleted: number
  weeksOnPlan: number
}

/**
 * Where a History row goes. A finished session opens its own review, by
 * session id (`/(athlete)/workout/review/[id]`). A session not finished opens
 * its workout's detail from History, where Resume Workout or Start Workout
 * picks it back up: an abandoned session can't be resumed in place (the
 * server refuses a session that is not in progress), and the one session in
 * progress the server resumes belongs to Today, not to this list.
 */
export type HistorySessionTarget =
  | { kind: 'review'; sessionId: string }
  | { kind: 'workout'; templateId: string }

export function historySessionTarget(
  rows: readonly HistorySessionRow[],
  sessionId: string
): HistorySessionTarget | null {
  const row = rows.find((candidate) => candidate._id === sessionId)
  if (!row) return null
  if (row.status === 'completed') return { kind: 'review', sessionId: row._id }
  return row.templateId ? { kind: 'workout', templateId: row.templateId } : null
}

/** `Wed, Nov 25`, in the athlete's local time. */
export function sessionDateLabel(timestamp: number): string {
  return new Date(timestamp).toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  })
}

/** Nearest minute, at least 1. No duration, or a zero one, is left off the row. */
export function sessionMinutes(seconds: number | undefined): number | null {
  if (!seconds || seconds <= 0) return null
  return Math.max(1, Math.round(seconds / 60))
}

/**
 * One row per session, newest first. Completed sessions read Done; every
 * other started session reads Not finished: abandoned ones, and any session
 * in progress except the one Today offers to resume (`resumableId`, from
 * `gppWorkoutSessions.getCurrentSession`). That one belongs on Today, not in
 * the log, and no other unfinished session is hidden.
 */
export function toHistorySessions(
  rows: readonly HistorySessionRow[],
  resumableId?: string | null
): HistorySession[] {
  return loggedNewestFirst(rows, resumableId).map((row) => {
    const phaseCode = row.templateSnapshot?.phase ?? row.phase
    return {
      id: row._id,
      name: row.templateSnapshot?.name || row.templateName || 'Workout',
      dateLabel: sessionDateLabel(row.startedAt),
      minutes: sessionMinutes(row.totalDurationSeconds),
      phase: phaseCode ? phaseWord(phaseCode) : null,
      status: row.status === 'completed' ? 'done' : 'not-finished',
    }
  })
}

/** Every session except the one Today resumes, newest first. */
function loggedNewestFirst(
  rows: readonly HistorySessionRow[],
  resumableId: string | null | undefined
): HistorySessionRow[] {
  return rows
    .filter((row) => !(row.status === 'in_progress' && row._id === resumableId))
    .sort((a, b) => b.startedAt - a.startedAt)
}

/** 1970-01-01 was a Thursday; day 3 (Jan 4) was the first Sunday. */
const FIRST_SUNDAY = 3

/** Sunday-to-Saturday week number of a day number (days since 1970-01-01). */
export function sundayWeekOf(dayNumber: number): number {
  return Math.floor((dayNumber - FIRST_SUNDAY) / 7)
}

/** `Week of Nov 8`: the Sunday that starts an older week. */
function weekOfLabel(weekNumber: number): string {
  const sundayDay = weekNumber * 7 + FIRST_SUNDAY
  const sunday = new Date(sundayDay * 24 * 60 * 60 * 1000)
  const label = sunday.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  })
  return `Week of ${label}`
}

/**
 * Groups the sessions `toHistorySessions` lists into Sunday-to-Saturday
 * weeks in the athlete's local time, the weeks Program's schedule and the
 * month show. (Weeks on plan, `lib/weeksOnPlan.ts`, still counts its streak
 * in Monday-to-Sunday weeks on the server.)
 * Labels: `This week`, `Last week`, then `Week of Nov 8`.
 */
export function groupHistoryWeeks(
  rows: readonly HistorySessionRow[],
  now: Date,
  resumableId?: string | null
): HistoryWeek[] {
  const offset = now.getTimezoneOffset()
  const thisWeek = sundayWeekOf(toLocalDayNumber(now.getTime(), offset))
  const weeks: { week: number; sessions: HistorySession[] }[] = []

  for (const row of loggedNewestFirst(rows, resumableId)) {
    const [session] = toHistorySessions([row], resumableId)
    const week = sundayWeekOf(
      toLocalDayNumber(row.startedAt, new Date(row.startedAt).getTimezoneOffset())
    )
    const last = weeks[weeks.length - 1]
    if (last && last.week === week) last.sessions.push(session)
    else weeks.push({ week, sessions: [session] })
  }

  return weeks.map(({ week, sessions }) => ({
    label: week >= thisWeek ? 'This week' : week === thisWeek - 1 ? 'Last week' : weekOfLabel(week),
    sessions,
  }))
}

/**
 * The line under the History title. Progress and weeks on plan live here
 * and nowhere else (design audit F06). Before the first finished workout it
 * counts the rows instead.
 */
export function historySummary(
  progress: ProgressSummary | null | undefined,
  sessionCount: number
): string {
  const line = progress
    ? progressCaption({
        workoutsCompleted: progress.daysCompleted,
        weeksOnPlan: progress.weeksOnPlan,
      })
    : null
  return line ?? `${sessionCount} ${sessionCount === 1 ? 'workout' : 'workouts'} logged`
}
