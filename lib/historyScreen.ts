/**
 * Maps the History tab's Convex data (`gppWorkoutSessions.getHistoryOutline`
 * and `getHistoryRange`) onto the props of `HistoryScreen`. Pure, so the node
 * tests can cover it.
 */
import {
  dayLabel,
  dayOf,
  dayTitle,
  daysRange,
  monthGrid,
  monthName,
  monthOf,
} from './monthCalendar'
import { phaseWord } from './sportScreen'
import { plannedIn, weekOf, weekStart, weeksOnPlanByDay, type PlannedWeeks } from './weeksOnPlan'

const MS_PER_DAY = 24 * 60 * 60 * 1000

/**
 * History loads every workout in blocks of twelve weeks, counted from
 * 1970-01-01 UTC. A block never moves, so an old one is read once and stays
 * cached however the athlete travels, and one block is always a small read.
 */
export const HISTORY_BLOCK_MS = 84 * MS_PER_DAY

/** The blocks from the first workout to now, and tomorrow in case the phone's clock runs behind. */
export function historyBlocks(firstAt: number, now: number): number[] {
  const first = Math.floor(Math.min(firstAt, now) / HISTORY_BLOCK_MS)
  const last = Math.floor((now + MS_PER_DAY) / HISTORY_BLOCK_MS)
  return Array.from({ length: last - first + 1 }, (_, i) => first + i)
}

export function blockRange(block: number): { from: number; to: number } {
  return { from: block * HISTORY_BLOCK_MS, to: (block + 1) * HISTORY_BLOCK_MS }
}

/** Whether one of these blocks holds part of these days, `first` and `last` included. */
export function daysNeedBlock(first: number, last: number, blocks: readonly number[]): boolean {
  const days = daysRange(first, last)
  return blocks.some((block) => {
    const { from, to } = blockRange(block)
    return from < days.to && to > days.from
  })
}

/**
 * The same for a month's own dates up to today, without the days beside them
 * in its grid. No workout is missing from a day still to come.
 */
export function monthNeedsBlock(month: number, today: number, blocks: readonly number[]): boolean {
  const { first, last } = monthGrid(month)
  return daysNeedBlock(first, Math.min(last, today), blocks)
}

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
  userProgramId?: string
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

/**
 * When a session counts: when it finished, or when it started if it never
 * did. The status decides, in case one not finished carries a finish time.
 */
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

/** The fields of `getHistoryOutline` the words above the calendar count against. */
export interface HistoryPlan {
  userProgramId: string
  workoutsPerWeek: number
  /** Given once the athlete's training days have changed, in place of `workoutsPerWeek`. */
  plannedWeeks?: PlannedWeeks
  pausedAt?: number
}

export interface HistoryOverview {
  /** `2 of 3 this week` */
  heading: string
  /** `3 weeks on plan`, from two weeks up. Null otherwise: never a zero, never "lost". */
  streak: string | null
  /** `43 workouts, 2.5 a week over the last 4 full weeks`. Null when some didn't load. */
  total: string | null
  /** The day of the athlete's first session, where the calendar begins. */
  firstDay: number
  /** Finished workouts per month (`monthOf`). */
  doneByMonth: ReadonlyMap<number, number>
}

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`

/**
 * The words above the calendar and what its month list counts, from every
 * session the athlete has. Null when there is nothing to show yet (the one
 * session Today resumes aside).
 *
 * Workouts from before the athlete started over stay on the calendar and in
 * the total. The streak is about the current program only.
 */
export function historyOverview({
  rows,
  plan,
  now,
  resumableId,
  firstAt,
}: {
  rows: readonly HistorySessionRow[]
  plan: HistoryPlan
  now: Date
  resumableId?: string | null
  /**
   * Given only when some workouts didn't load: where the calendar begins
   * then. The total and the streak would be wrong, so they are left out.
   */
  firstAt?: number
}): HistoryOverview | null {
  const placed = rows
    .filter((row) => !(row.status === 'in_progress' && row._id === resumableId))
    .map((row) => ({ row, day: dayOf(placedAt(row)) }))
  const missing = firstAt !== undefined
  if (placed.length === 0 && !missing) return null

  const done = placed.filter(({ row }) => row.status === 'completed')
  const finished = done.map(({ day }) => day)
  const today = dayOf(now.getTime())
  const { plannedWeeks } = plan
  const planned = (week: number) =>
    plannedWeeks ? plannedIn(plannedWeeks, week) : plan.workoutsPerWeek
  const target = planned(weekOf(today))
  const thisWeek = finished.filter((day) => weekOf(day) === weekOf(today)).length
  const heading =
    // A change of days can leave a week with nothing planned
    target === 0
      ? thisWeek > 0
        ? `${thisWeek} this week`
        : 'Nothing planned this week'
      : thisWeek > target
        ? `${thisWeek} this week, target ${target}`
        : thisWeek > 0
          ? `${thisWeek} of ${target} this week`
          : `${target} to go this week`

  const doneByMonth = new Map<number, number>()
  for (const day of finished) {
    doneByMonth.set(monthOf(day), (doneByMonth.get(monthOf(day)) ?? 0) + 1)
  }
  const streak = weeksOnPlanByDay({
    days: done.filter(({ row }) => row.userProgramId === plan.userProgramId).map(({ day }) => day),
    workoutsPerWeek: plan.workoutsPerWeek,
    plannedInWeek: planned,
    today,
    pausedDay: plan.pausedAt === undefined ? undefined : dayOf(plan.pausedAt),
  })

  return {
    heading,
    streak: !missing && streak >= 2 ? `${streak} weeks on plan` : null,
    total: missing ? null : totalLine(finished, placed.length - finished.length, today),
    firstDay: Math.min(...placed.map(({ day }) => day), ...(missing ? [dayOf(firstAt)] : [])),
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
  /** Undefined when the month didn't load. */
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
  /** Every session in the shown month's grid, newest first. Undefined when it didn't load. */
  sessions: readonly HistorySession[] | undefined
  /** How many the shown month finished, or null when it didn't load. */
  done: number | null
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
    title: done ? `${plural(done, 'workout')} in ${monthName(month)}` : monthName(month),
    sessions: sessions?.filter((session) => session.day >= first && session.day <= last),
    empty: 'No workouts this month.',
    dated: true,
  }
}

/** In place of a month's workouts when they didn't load. */
export const NOT_LOADED = "These workouts didn't load."

/** What a screen reader hears for a day: `Thursday, December 17, today. 1 workout done.` */
export function historyDayLabel(
  day: number,
  today: number,
  sessions: readonly Pick<HistorySession, 'status'>[] | undefined
): string {
  const title = `${dayTitle(day)}${day === today ? ', today' : ''}`
  if (!sessions) return `${title}. ${NOT_LOADED}`
  const done = sessions.filter((session) => session.status === 'done').length
  const open = sessions.length - done
  const said = [
    done > 0 ? `${plural(done, 'workout')} done` : null,
    open > 0 ? `${open} not finished` : null,
  ].filter(Boolean)
  return `${title}. ${said.join(', ') || 'No workouts'}.`
}
