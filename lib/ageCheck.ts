/**
 * The First Run age check: a birth month and year in, an age group out.
 * Pure, so the screen can't drift from the rule. The month and year live
 * only in the About screen's memory; only the age group is ever saved.
 *
 * Policy (#313): AsraFit opens on the first day of the month after the
 * athlete's 14th birthday month. With no day of birth, the whole birthday
 * month is treated as before the birthday, so an athlete born in May 2012
 * first qualifies on June 1, 2026. Age groups follow the same rule.
 */
import type { AgeGroup } from '../types'

/** The youngest age AsraFit is available for. */
export const MINIMUM_AGE = 14

/** Bumped when the rule changes, so drafts checked under an older rule ask again. */
export const AGE_CHECK_VERSION = 1

/** A birth date more than this many years back is treated as a typo. */
const MAX_AGE = 120

export type AgeCheckResult =
  | { status: 'invalid' }
  | { status: 'underage' }
  | { status: 'eligible'; ageGroup: AgeGroup }

/** Whole months from the birth month to `now`'s month, in local time. */
function monthsSince(month: number, year: number, now: Date): number {
  return now.getFullYear() * 12 + now.getMonth() - (year * 12 + (month - 1))
}

/**
 * Whole years old at `now`, counting the birthday from the first day of the
 * month after the birth month (the conservative reading without a day).
 */
export function ageInYears(month: number, year: number, now: Date): number {
  return Math.floor((monthsSince(month, year, now) - 1) / 12)
}

export function ageGroupForAge(age: number): AgeGroup {
  if (age <= 17) return '14-17'
  if (age <= 35) return '18-35'
  return '36+'
}

/** True for a month (1–12) and year that could be a real birth month at `now`. */
export function isValidBirthMonth(month: number, year: number, now: Date): boolean {
  if (!Number.isInteger(month) || month < 1 || month > 12) return false
  if (!Number.isInteger(year)) return false
  const months = monthsSince(month, year, now)
  return months >= 0 && months <= MAX_AGE * 12
}

export function checkAge(month: number, year: number, now: Date): AgeCheckResult {
  if (!isValidBirthMonth(month, year, now)) return { status: 'invalid' }
  const age = ageInYears(month, year, now)
  if (age < MINIMUM_AGE) return { status: 'underage' }
  return { status: 'eligible', ageGroup: ageGroupForAge(age) }
}

/** A four-digit year typed into the field, or null. */
export function parseBirthYear(text: string): number | null {
  return /^\d{4}$/.test(text.trim()) ? Number(text.trim()) : null
}
