/**
 * The training streak: the weeks an athlete kept, counted from their finished
 * workouts. Nothing is stored but the hold dates, so there is no counter that
 * can drift.
 *
 * - A week runs Sunday to Saturday in the athlete's local time, like the
 *   schedule and History's weeks (lib/weeksOnPlan).
 * - A week is kept once the athlete trained on at least half the days it
 *   planned, whichever days those were. Two workouts on one day are one day.
 * - One short week leaves the number alone and the fire low. A second one with
 *   no kept week between them puts it out, and the next kept week is week 1.
 * - Some weeks are never short: the one in progress, the one of the first
 *   workout (a program can start midweek), one that planned nothing, and any
 *   week with a day on hold in it.
 * - A hold only protects. A day trained on hold still counts, so pressing it
 *   right after a workout can't take the week away.
 */
import { dateToDayNumber, toLocalDayNumber, weekOf, weeklyTarget, weekStart } from './weeksOnPlan'

/** Short weeks in a row that put the fire out. */
const SHORT_WEEKS_OUT = 2

/**
 * unlit: no week kept yet. low: the last week was short, and one more ends it.
 * out: it burned before. held: the athlete is hurt or away today.
 */
export type Fire = 'unlit' | 'burning' | 'low' | 'out' | 'held'

export interface Streak {
  /** Weeks kept in a row */
  weeks: number
  fire: Fire
}

/** Local dates, "YYYY-MM-DD". `until` is the day the athlete was back; missing while on hold. */
export interface StreakHold {
  from: string
  until?: string
}

export interface StreakInput {
  /** completedAt timestamps (ms) of the program's finished workouts */
  completedAt: readonly number[]
  /** Workouts the athlete schedules per week (1–7) */
  workoutsPerWeek: number
  /**
   * The workouts planned in one week (its number, see `weekOf`), for an
   * athlete whose training days changed. Used in place of `workoutsPerWeek`,
   * so a past week is judged by the days it had.
   */
  plannedInWeek?: (week: number) => number
  holds?: readonly StreakHold[]
  /** The athlete's local date today, "YYYY-MM-DD" */
  today: string
  /** The athlete's UTC offset, as returned by Date#getTimezoneOffset() */
  timezoneOffsetMinutes: number
}

/** The days that keep a week: half the planned ones, rounded up. */
export function daysToKeep(planned: number): number {
  return Math.ceil(weeklyTarget(planned) / 2)
}

export function streakOf({
  completedAt,
  workoutsPerWeek,
  plannedInWeek,
  holds = [],
  today,
  timezoneOffsetMinutes,
}: StreakInput): Streak {
  const todayNumber = dateToDayNumber(today)
  const currentWeek = weekOf(todayNumber)
  const held = holds.map(({ from, until }) => ({
    from: dateToDayNumber(from),
    until: until === undefined ? Infinity : dateToDayNumber(until),
  }))
  const holdIn = (week: number) =>
    held.find(({ from, until }) => from < weekStart(week + 1) && until > weekStart(week))

  const trainedDays = new Set(completedAt.map((ts) => toLocalDayNumber(ts, timezoneOffsetMinutes)))
  const daysInWeek = new Map<number, number>()
  for (const day of trainedDays) {
    daysInWeek.set(weekOf(day), (daysInWeek.get(weekOf(day)) ?? 0) + 1)
  }

  /**
   * Short weeks among the untrained ones from `start` up to `end`. It stops at
   * the ones that matter and jumps over a hold, so a date far off costs nothing.
   */
  const shortBetween = (start: number, end: number) => {
    const last = Math.min(end, currentWeek)
    let short = 0
    let week = start
    while (week < last && short < SHORT_WEEKS_OUT) {
      const hold = holdIn(week)
      if (hold) {
        week = weekOf(hold.until - 1) + 1
      } else {
        if (plannedInWeek?.(week) !== 0) short++
        week++
      }
    }
    return short
  }

  let weeks = 0
  let short = 0
  let everKept = false
  const miss = (count: number) => {
    short += count
    if (short >= SHORT_WEEKS_OUT) weeks = 0
  }

  // Walk only the weeks with workouts, so the work is bounded by their number.
  // Workouts dated after "today" (clock skew) still count.
  const trainedWeeks = [...daysInWeek.keys()].sort((a, b) => a - b)
  const firstWeek = trainedWeeks[0]
  let next = firstWeek
  for (const week of trainedWeeks) {
    miss(shortBetween(next, week))
    if (daysInWeek.get(week)! >= daysToKeep(plannedInWeek?.(week) ?? workoutsPerWeek)) {
      weeks++
      short = 0
      everKept = true
    } else if (week !== firstWeek && week < currentWeek && !holdIn(week)) {
      miss(1)
    }
    next = week + 1
  }
  if (firstWeek !== undefined) miss(shortBetween(next, currentWeek))

  const fire = (): Fire => {
    if (held.some(({ from, until }) => from <= todayNumber && todayNumber < until)) return 'held'
    if (!everKept) return 'unlit'
    if (weeks === 0) return 'out'
    return short > 0 ? 'low' : 'burning'
  }
  return { weeks, fire: fire() }
}
