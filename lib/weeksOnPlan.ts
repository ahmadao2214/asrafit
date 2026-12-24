/**
 * The athlete's weeks: Sunday to Saturday in their local time, like the
 * schedule. A day is its number (days since 1970-01-01), and so is a week.
 * The streak counts them (lib/streak), and History draws them.
 *
 * The server only has the athlete's current UTC offset
 * (`Date#getTimezoneOffset()`, minutes, positive west of UTC), so a session
 * done within an hour of midnight on the far side of a DST change can land on
 * the neighbouring day.
 */

const MS_PER_DAY = 24 * 60 * 60 * 1000
const MS_PER_MINUTE = 60 * 1000
/** 1970-01-01 was a Thursday; day 3 (Jan 4) was the first Sunday */
const FIRST_SUNDAY = 3

/** Days since 1970-01-01 of the local calendar day a timestamp falls on */
export function toLocalDayNumber(timestamp: number, timezoneOffsetMinutes: number): number {
  return Math.floor((timestamp - timezoneOffsetMinutes * MS_PER_MINUTE) / MS_PER_DAY)
}

/** Days since 1970-01-01 of a "YYYY-MM-DD" date */
export function dateToDayNumber(date: string): number {
  const [year, month, day] = date.split('-').map(Number)
  return Math.floor(Date.UTC(year, month - 1, day) / MS_PER_DAY)
}

/** Sunday-to-Saturday week number of a day number (days since 1970-01-01) */
export function weekOf(dayNumber: number): number {
  return Math.floor((dayNumber - FIRST_SUNDAY) / 7)
}

/** The day number of the Sunday a week number starts on */
export function weekStart(week: number): number {
  return week * 7 + FIRST_SUNDAY
}

/** The workouts a week plans: 1 to 7, and 1 when the plan doesn't say */
export function weeklyTarget(workoutsPerWeek: number): number {
  return Math.min(7, Math.max(1, Math.round(workoutsPerWeek) || 1))
}

/** The "YYYY-MM-DD" dates of a week number, Sunday to Saturday */
export function datesInWeek(week: number): string[] {
  return Array.from({ length: 7 }, (_, i) =>
    new Date((weekStart(week) + i) * MS_PER_DAY).toISOString().slice(0, 10)
  )
}

/**
 * The workouts planned in each week for an athlete whose training days
 * changed, as a list the server can send. It runs from `from`, the last week
 * before the first change, to the first week after the last one: every week
 * outside it plans what the nearest end does.
 */
export interface PlannedWeeks {
  from: number
  workouts: readonly number[]
}

export function plannedIn({ from, workouts }: PlannedWeeks, week: number): number {
  return workouts[Math.max(0, Math.min(workouts.length - 1, week - from))]
}

/**
 * The athlete's local date and UTC offset, as `getProgressSummary` takes them.
 * Passing the date also makes the query re-run when the day changes.
 */
export function localDayArgs(now: Date = new Date()): {
  today: string
  timezoneOffsetMinutes: number
} {
  const timezoneOffsetMinutes = now.getTimezoneOffset()
  const day = toLocalDayNumber(now.getTime(), timezoneOffsetMinutes)
  return {
    today: new Date(day * MS_PER_DAY).toISOString().slice(0, 10),
    timezoneOffsetMinutes,
  }
}
