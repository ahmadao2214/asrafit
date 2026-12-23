import { v } from 'convex/values'

/**
 * The athlete's own day, for the server's date math.
 *
 * The calendar's helpers read dates with the runtime's local getters
 * (getDate, setHours). Convex runs in UTC, so on its own the server's
 * "today" is the UTC day, and a US athlete's evening is already tomorrow.
 * The app sends its local date and UTC offset (lib/weeksOnPlan
 * localDayArgs): "today" and the day a workout was done follow the
 * athlete's clock. The program's slot dates don't: they count from the
 * stored anchors as they always have, so a saved schedule never moves when
 * the offset changes (travel, daylight saving time). Both args are
 * optional: builds that don't send them keep the runtime's day, as before.
 */
export const athleteDayArgs = {
  /** The athlete's local date, YYYY-MM-DD. */
  today: v.optional(v.string()),
  /** Date.getTimezoneOffset() on the athlete's device. */
  timezoneOffsetMinutes: v.optional(v.number()),
}

export type AthleteDay = { today?: string; timezoneOffsetMinutes?: number }

const MS_PER_MINUTE = 60_000

/** A timestamp as a Date whose local getters read the athlete's wall clock. */
export function athleteDate(timestamp: number, day: AthleteDay): Date {
  if (day.timezoneOffsetMinutes === undefined) return new Date(timestamp)
  const runtimeOffset = new Date(timestamp).getTimezoneOffset()
  return new Date(timestamp + (runtimeOffset - day.timezoneOffsetMinutes) * MS_PER_MINUTE)
}

/** Midnight of the athlete's today, in the runtime's local getters. */
export function athleteToday(day: AthleteDay, now: number = Date.now()): Date {
  if (day.today && /^\d{4}-\d{2}-\d{2}$/.test(day.today)) {
    const [year, month, date] = day.today.split('-').map(Number)
    return new Date(year, month - 1, date)
  }
  const local = athleteDate(now, day)
  local.setHours(0, 0, 0, 0)
  return local
}

/**
 * The athlete's day by the server's clock: the date there now, at an offset
 * some place has (UTC+14 to UTC-12). The date sent doesn't count, since a
 * request made just before midnight can arrive after it. Without a possible
 * offset the server's day applies.
 */
export function possibleDay(day: AthleteDay, now: number = Date.now()): AthleteDay {
  const { timezoneOffsetMinutes } = day
  if (timezoneOffsetMinutes === undefined) return {}
  if (!(timezoneOffsetMinutes >= -840 && timezoneOffsetMinutes <= 720)) return {}
  const today = new Date(now - timezoneOffsetMinutes * MS_PER_MINUTE).toISOString().slice(0, 10)
  return { today, timezoneOffsetMinutes }
}

/** YYYY-MM-DD of a Date, read with local getters. */
export function isoDate(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const dayOfMonth = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${dayOfMonth}`
}

/** A date that exists, as YYYY-MM-DD: 2026-02-31 doesn't. */
export function isRealDate(date: string): boolean {
  const parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date)
  if (!parts) return false
  const [year, month, day] = parts.slice(1).map(Number)
  return isoDate(new Date(year, month - 1, day)) === date
}
