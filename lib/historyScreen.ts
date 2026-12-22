/**
 * Maps the History tab's Convex data (`gppWorkoutSessions.getHistoryRange`
 * and `userPrograms.getProgressSummary`) onto the props of `HistoryScreen`.
 * Pure, so the node tests can cover it.
 */
import { dayLabel, dayOf, dayTitle, monthGrid, monthName, monthOf } from './monthCalendar'
import { phaseWord } from './sportScreen'
import { weekOf, weekStart } from './weeksOnPlan'

/** One session in the calendar and the list under it. */
export interface HistorySession {
  id: string
  /** Descriptive template name, no day numbers (AGENTS.md). */
  name: string
  /** The day it sits on: when it finished, or when it started if it never did. */
  day: number
  /** e.g. `Wed, Nov 25` */
  dateLabel: string
  /** Whole minutes. Null when the session has no duration; the row leaves it off. */
  minutes: number | null
  /** Phase word: Build, Train, or Sharpen. */
  phase: 'Build' | 'Train' | 'Sharpen' | null
  status: 'done' | 'not-finished'
}

/** The fields of a `getHistoryRange` row that History reads. */
export interface HistorySessionRow {
  _id: string
  /** The workout the session is for; a row not finished opens it. */
  templateId?: string
  startedAt: number
  completedAt?: number
  status: 'in_progress' | 'completed' | 'abandoned'
  totalDurationSeconds?: number
  name: string
  phase?: string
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
  return dayLabel(dayOf(timestamp))
}

/** Nearest minute, at least 1. No duration, or a zero one, is left off the row. */
export function sessionMinutes(seconds: number | undefined): number | null {
  if (!seconds || seconds <= 0) return null
  return Math.max(1, Math.round(seconds / 60))
}

/** When a session counts: a finished one when it finished, any other when it started. */
function placedAt(row: HistorySessionRow): number {
  return row.status === 'completed' ? (row.completedAt ?? row.startedAt) : row.startedAt
}

/**
 * One entry per session, newest first. Completed sessions are done; every
 * other started session is not finished: abandoned ones, and any session in
 * progress except the one Today offers to resume (`resumableId`, from
 * `gppWorkoutSessions.getCurrentSession`). That one belongs on Today, not in
 * the log, and no other unfinished session is hidden.
 */
export function toHistorySessions(
  rows: readonly HistorySessionRow[],
  resumableId?: string | null
): HistorySession[] {
  return rows
    .filter((row) => !(row.status === 'in_progress' && row._id === resumableId))
    .sort((a, b) => placedAt(b) - placedAt(a))
    .map((row) => ({
      id: row._id,
      name: row.name,
      day: dayOf(placedAt(row)),
      dateLabel: sessionDateLabel(placedAt(row)),
      minutes: sessionMinutes(row.totalDurationSeconds),
      phase: row.phase ? phaseWord(row.phase) : null,
      status: row.status === 'completed' ? 'done' : 'not-finished',
    }))
}

/** `getProgressSummary().history`, plus the streak beside it. */
export interface HistoryProgress {
  weeksOnPlan: number
  history: {
    workoutsPerWeek: number
    finishedAt: readonly number[]
    unfinished: readonly { id: string; startedAt: number }[]
  }
}

export interface HistoryOverview {
  /** `2 of 3 this week` */
  heading: string
  /** `3 weeks on plan`, from two weeks up. Null otherwise: never a zero, never "lost". */
  streak: string | null
  /** `43 workouts, 2.5 a week over the last 4 full weeks` */
  total: string
  /** The day of the athlete's first session, where the calendar begins. */
  firstDay: number
  /** Finished workouts per month (`monthOf`). */
  doneByMonth: ReadonlyMap<number, number>
}

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`

/**
 * The words above the calendar and what its month list counts. Null when the
 * athlete has nothing to show yet (the one session Today resumes aside).
 */
export function historyOverview(
  { weeksOnPlan, history }: HistoryProgress,
  now: Date,
  resumableId?: string | null
): HistoryOverview | null {
  const finished = history.finishedAt.map(dayOf)
  const unfinished = history.unfinished
    .filter((session) => session.id !== resumableId)
    .map((session) => dayOf(session.startedAt))
  if (finished.length + unfinished.length === 0) return null

  const today = dayOf(now.getTime())
  const target = history.workoutsPerWeek
  const thisWeek = finished.filter((day) => weekOf(day) === weekOf(today)).length
  const heading =
    thisWeek > target
      ? `${thisWeek} this week, target ${target}`
      : thisWeek > 0
        ? `${thisWeek} of ${target} this week`
        : `${target} to go this week`

  const doneByMonth = new Map<number, number>()
  for (const day of finished) {
    doneByMonth.set(monthOf(day), (doneByMonth.get(monthOf(day)) ?? 0) + 1)
  }

  return {
    heading,
    streak: weeksOnPlan >= 2 ? `${weeksOnPlan} weeks on plan` : null,
    total: totalLine(finished, unfinished.length, today),
    firstDay: Math.min(...finished.slice(0, 1), ...unfinished),
    doneByMonth,
  }
}

function totalLine(finished: readonly number[], unfinished: number, today: number): string {
  if (finished.length === 0) return `${plural(unfinished, 'workout')} logged`
  if (finished.length === 1) return 'Your first workout is on the calendar.'
  const average = weeklyAverage(finished, today)
  const count = plural(finished.length, 'workout')
  // An average of nothing is only bad news for someone coming back
  if (!average || average.perWeek === 0) return count
  const span = average.weeks === 1 ? 'last full week' : `last ${average.weeks} full weeks`
  return `${count}, ${average.perWeek} a week over the ${span}`
}

/**
 * Finished workouts a week over the last four full weeks. This week isn't
 * over and the first one can start midweek, so neither counts.
 */
export function weeklyAverage(
  finished: readonly number[],
  today: number
): { perWeek: number; weeks: number } | null {
  if (finished.length === 0) return null
  const current = weekOf(today)
  const weeks = Math.min(4, current - weekOf(Math.min(...finished)) - 1)
  if (weeks < 1) return null
  const from = weekStart(current - weeks)
  const count = finished.filter((day) => day >= from && day < weekStart(current)).length
  return { perWeek: Math.round((count / weeks) * 10) / 10, weeks }
}

export interface HistoryList {
  title: string
  /** Undefined while the month is still loading. */
  sessions: readonly HistorySession[] | undefined
  /** What the list says when it has none. */
  empty: string
  /** The rows carry their date. Off for one day, whose title already says it. */
  dated: boolean
}

/**
 * The workouts under the calendar: the tapped day's, this week's while the
 * calendar shows this month, or the whole of an earlier month's.
 */
export function historyList({
  month,
  today,
  selectedDay,
  sessions,
  done,
}: {
  month: number
  today: number
  selectedDay: number | null
  /** Every session in the shown month's grid, newest first. Undefined while it loads. */
  sessions: readonly HistorySession[] | undefined
  /** How many the shown month finished, from the summary. */
  done: number
}): HistoryList {
  if (selectedDay !== null) {
    return {
      title: dayTitle(selectedDay),
      sessions: sessions?.filter((session) => session.day === selectedDay),
      empty: 'No workouts this day.',
      dated: false,
    }
  }
  if (month === monthOf(today)) {
    return {
      title: 'This week',
      sessions: sessions?.filter((session) => weekOf(session.day) === weekOf(today)),
      empty: 'Your next workout goes here.',
      dated: true,
    }
  }
  const { first, last } = monthGrid(month)
  return {
    title: done > 0 ? `${plural(done, 'workout')} in ${monthName(month)}` : monthName(month),
    sessions: sessions?.filter((session) => session.day >= first && session.day <= last),
    empty: 'No workouts this month.',
    dated: true,
  }
}

/** What a screen reader hears for a day: `Thursday, December 17, today. 1 workout done.` */
export function historyDayLabel(
  day: number,
  today: number,
  sessions: readonly Pick<HistorySession, 'status'>[]
): string {
  const done = sessions.filter((session) => session.status === 'done').length
  const open = sessions.length - done
  const said = [
    done > 0 ? `${plural(done, 'workout')} done` : null,
    open > 0 ? `${open} not finished` : null,
  ].filter(Boolean)
  return `${dayTitle(day)}${day === today ? ', today' : ''}. ${said.join(', ') || 'No workouts'}.`
}
