import { isRealDate } from './athleteClock'
import { dateToDayNumber } from '../lib/weeksOnPlan'

/** The furthest date an athlete can train for: 52 weeks. */
export const MAX_DAYS_TO_DATE = 364

/** Whole days from one local date to another, both YYYY-MM-DD. */
export function daysToDate(from: string, date: string): number {
  return dateToDayNumber(date) - dateToDayNumber(from)
}

/**
 * A date the athlete can train for from `today`, their local day: it exists,
 * and it is 1 to 364 days away. The intake asks again when this is false, and
 * the server saves the plan without the date.
 */
export function isOpenDate(date: string, today: string): boolean {
  if (!isRealDate(date)) return false
  const days = daysToDate(today, date)
  return days >= 1 && days <= MAX_DAYS_TO_DATE
}
