/**
 * The few words on the Training days sheet and on Profile's Training days row
 * (docs/profile-progression/TRAINING_DAYS.md). The server works out what a
 * choice of days does (convex/trainingDaysChange.ts); this says when it starts.
 */
import type {
  ConflictAnswer,
  TrainingDaysPreview,
  trainingDaysNow,
} from '../convex/trainingDaysChange'
import { shortDateLabel } from './trainingScreens'

export type { TrainingDaysPreview }
export type TrainingDaysNow = ReturnType<typeof trainingDaysNow>

export const NOT_SAVED = 'Not saved. Check your connection.'
export const CANNOT_CHANGE = 'Your training days can’t be changed right now.'
export const STILL_SAVING = 'Still saving. Check your connection.'

/** "Dec 28" */
const shortDay = (iso: string) => {
  const [year, month, day] = iso.split('-').map(Number)
  return shortDateLabel(new Date(year, month - 1, day)).split(', ')[1]
}

/** The plan changed while the sheet was open, so the days start on another date. */
export const startMoved = (startDate: string | null) =>
  startDate
    ? `Not saved. New days now start ${shortDay(startDate)}.`
    : 'Not saved. New days now start after your check-in.'

export const sameDays = (a: readonly number[], b: readonly number[]) =>
  a.length === b.length && a.every((day) => b.includes(day))

/** The choice after a tap. The last day stays on. */
export function toggleDay(days: readonly number[], day: number): number[] {
  if (!days.includes(day)) return [...days, day].sort((a, b) => a - b)
  return days.length === 1 ? [...days] : days.filter((d) => d !== day)
}

/** The days a new choice starts from: the last ones chosen, even if they haven't begun. */
export const chosenDays = (now: TrainingDaysNow) => now.waiting.at(-1)?.days ?? now.days

/**
 * "4 a week from Dec 28", or "4 a week after check-in" when the check-in sets
 * the date (null). Without a start, only the number.
 */
export function daysLine(count: number, startDate?: string | null): string {
  const from =
    startDate === undefined ? '' : startDate ? ` from ${shortDay(startDate)}` : ' after check-in'
  return `${count} a week${from}`
}

/** Profile's row: the days now, or the ones that are about to start. */
export function trainingDaysValue({ days, waiting }: TrainingDaysNow): string {
  const [next] = waiting
  return next ? daysLine(next.days.length, next.startDate) : daysLine(days.length)
}

/**
 * A workout the athlete moved or swapped keeps its place when the new days
 * have none for it. It was their choice, and Program can move it again, so the
 * sheet doesn't ask.
 */
export const keepMoves = ({ conflicts }: TrainingDaysPreview) =>
  conflicts.map(({ id }): ConflictAnswer => ({ id, answer: 'keep' }))
