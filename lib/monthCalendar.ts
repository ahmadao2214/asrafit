/**
 * Month arithmetic for the calendar on Program, and the days History counts in.
 *
 * A day is a day number: days since 1970-01-01, read off the athlete's own
 * calendar date, so a day is a day whatever the clocks do. A month is
 * `year * 12 + month`, so the next month is always `+ 1`. Weeks start on
 * Sunday (lib/weeksOnPlan).
 */
import { weekOf, weekStart } from './weeksOnPlan'

const MS_PER_DAY = 24 * 60 * 60 * 1000

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const
const WEEKDAYS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const

/** The day a timestamp falls on, by the clock where the athlete is. */
export function dayOf(timestamp: number): number {
  const date = new Date(timestamp)
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / MS_PER_DAY
}

/** The calendar date of a day number. */
export function dateOf(day: number): {
  year: number
  month: number
  date: number
} {
  const utc = new Date(day * MS_PER_DAY)
  return {
    year: utc.getUTCFullYear(),
    month: utc.getUTCMonth(),
    date: utc.getUTCDate(),
  }
}

/** `2026-12-17` */
export function isoOf(day: number): string {
  return new Date(day * MS_PER_DAY).toISOString().slice(0, 10)
}

/** The instant a day begins where the athlete is. */
function startOf(day: number): number {
  const { year, month, date } = dateOf(day)
  return new Date(year, month, date).getTime()
}

export function monthOf(day: number): number {
  const { year, month } = dateOf(day)
  return year * 12 + month
}

export interface MonthGrid {
  month: number
  /** The month's own first and last day. */
  first: number
  last: number
  /** The Sunday the grid starts on, and how many weeks it shows. */
  top: number
  weeks: number
}

export function monthGrid(month: number): MonthGrid {
  const year = Math.floor(month / 12)
  const first = Date.UTC(year, month % 12, 1) / MS_PER_DAY
  const last = Date.UTC(year, (month % 12) + 1, 0) / MS_PER_DAY
  return {
    month,
    first,
    last,
    top: weekStart(weekOf(first)),
    weeks: weekOf(last) - weekOf(first) + 1,
  }
}

/** The instants from the start of one local day to the end of another. */
export function daysRange(first: number, last: number): { from: number; to: number } {
  return { from: startOf(first), to: startOf(last + 1) }
}

/** How many marks there is room for on one day. */
export const MARKS_A_DAY = 3

/** `December 2026`, or `Dec 2026` where there is little room. */
export function monthTitle(month: number, short = false): string {
  return `${monthName(month, short)} ${Math.floor(month / 12)}`
}

export function monthName(month: number, short = false): string {
  const name = MONTHS[month % 12]
  return short ? name.slice(0, 3) : name
}

/** `Thursday, December 17` */
export function dayTitle(day: number): string {
  const { month, date } = dateOf(day)
  return `${WEEKDAYS[day - weekStart(weekOf(day))]}, ${MONTHS[month]} ${date}`
}

/** `, 2025` after a day in a year before this week's. Nothing for one in it. */
export function pastYear(day: number, today: number): string {
  const { year } = dateOf(day)
  return year < dateOf(weekStart(weekOf(today))).year ? `, ${year}` : ''
}

/** `Thu, Dec 17` */
export function dayLabel(day: number): string {
  const { month, date } = dateOf(day)
  return `${WEEKDAYS[day - weekStart(weekOf(day))].slice(0, 3)}, ${MONTHS[month].slice(0, 3)} ${date}`
}
