/**
 * What History reads (`gppWorkoutSessions.getHistoryRange`) and the sessions
 * it lists. What the screen makes of them is in lib/historyProgress.ts.
 */
import type { DoseUnit } from '../convex/doseUnits'
import { dayLabel, dayOf, daysRange, pastYear } from './monthCalendar'
import { phaseWord } from './sportScreen'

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

/** One session: a mark in its week, and a row in the list. */
export interface HistorySession {
  id: string
  /** Descriptive template name, no day numbers (AGENTS.md). */
  name: string
  /** When it finished, or when it started if it never did, and the day that was. */
  at: number
  day: number
  /** `Wed, Nov 25`, or `Wed, Nov 26, 2025` for an earlier year */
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
  /** The heaviest logged set of each main exercise. None unless finished. */
  lifts: readonly {
    exerciseId: string
    slug: string
    name: string
    weight: number
    /** 0 when the set saved none. */
    reps: number
    /** Only when the count isn't reps. */
    unit?: Exclude<DoseUnit, 'reps'>
  }[]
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

/** `Wed, Nov 25`, in the athlete's local time. With `today`, an earlier year is said. */
export function sessionDateLabel(timestamp: number, today?: number): string {
  const day = dayOf(timestamp)
  return `${dayLabel(day)}${today === undefined ? '' : pastYear(day, today)}`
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
  resumableId?: string | null,
  today?: number
): HistorySession[] {
  return rows
    .filter((row) => !(row.status === 'in_progress' && row._id === resumableId))
    .sort((a, b) => placedAt(b) - placedAt(a))
    .map((row) => ({
      id: row._id,
      name: row.name,
      at: placedAt(row),
      day: dayOf(placedAt(row)),
      dateLabel: sessionDateLabel(placedAt(row), today),
      minutes: sessionMinutes(row.totalDurationSeconds),
      phase: row.phase ? phaseWord(row.phase) : null,
      status: row.status === 'completed' ? 'done' : 'not-finished',
    }))
}
