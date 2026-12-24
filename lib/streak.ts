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
  /** Days trained this week, and the days that keep it */
  thisWeek: { trained: number; toKeep: number }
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

/**
 * How a fire that is out went out: its first short week, as the Sunday that began
 * it, and the Sunday after its last. A hold from the first to today gives the
 * number back.
 */
export interface WentOut {
  from: string
  on: string
}

export function streakOf(input: StreakInput): Streak {
  return readStreak(input).streak
}

/** The streak, and how its fire went out when it is out now. */
export function readStreak(input: StreakInput): { streak: Streak; wentOut: WentOut | null } {
  const { streak, out } = countStreak(input)
  return { streak, wentOut: streak.fire === 'out' ? out : null }
}

const dateOfDay = (dayNumber: number) => new Date(dayNumber * 86_400_000).toISOString().slice(0, 10)

function countStreak({
  completedAt,
  workoutsPerWeek,
  plannedInWeek,
  holds = [],
  today,
  timezoneOffsetMinutes,
}: StreakInput): { streak: Streak; out: WentOut | null } {
  const todayNumber = dateToDayNumber(today)
  const currentWeek = weekOf(todayNumber)
  const held = holds.map(({ from, until }) => ({
    from: dateToDayNumber(from),
    until: until === undefined ? Infinity : dateToDayNumber(until),
  }))
  const holdIn = (week: number) =>
    held.some(({ from, until }) => from < weekStart(week + 1) && until > weekStart(week))

  const daysInWeek = new Map<number, number>()
  for (const day of new Set(completedAt.map((ts) => toLocalDayNumber(ts, timezoneOffsetMinutes)))) {
    daysInWeek.set(weekOf(day), (daysInWeek.get(weekOf(day)) ?? 0) + 1)
  }

  // From the first week trained. Nothing before the first kept one can cost
  // anything, so a short first week needs no rule of its own. Workouts dated
  // after "today" (clock skew) still count.
  const trained = [...daysInWeek.keys()]
  const last = Math.max(currentWeek, ...trained)
  let weeks = 0
  let short = 0
  let everKept = false
  let firstShort = 0
  let out: WentOut | null = null
  for (let week = Math.min(...trained); week <= last; week++) {
    const days = daysInWeek.get(week) ?? 0
    const planned = () => plannedInWeek?.(week) ?? workoutsPerWeek
    if (days > 0 && days >= daysToKeep(planned())) {
      weeks++
      short = 0
      everKept = true
    } else if (
      week < currentWeek &&
      // Once it is out, planned days no longer matter: a date far off stays cheap
      short < SHORT_WEEKS_OUT &&
      !holdIn(week) &&
      planned() !== 0
    ) {
      short++
      if (short === 1) firstShort = week
      if (short === SHORT_WEEKS_OUT) {
        // Only weeks that were kept can be given back
        out =
          weeks > 0
            ? { from: dateOfDay(weekStart(firstShort)), on: dateOfDay(weekStart(week + 1)) }
            : null
        weeks = 0
      }
    }
  }

  const fire = (): Fire => {
    // Only what the athlete said decides, not the date: after flying west, the
    // day back can still be tomorrow
    if (held.some(({ until }) => until === Infinity)) return 'held'
    if (!everKept) return 'unlit'
    if (weeks === 0) return 'out'
    return short > 0 ? 'low' : 'burning'
  }
  const streak: Streak = {
    weeks,
    fire: fire(),
    thisWeek: {
      trained: daysInWeek.get(currentWeek) ?? 0,
      toKeep: daysToKeep(plannedInWeek?.(currentWeek) ?? workoutsPerWeek),
    },
  }
  return { streak, out }
}
