/**
 * How long a workout takes. One formula for the plan, Today, the calendar, the
 * assistant and the workout screen, so they all give the same number.
 *
 * Per exercise: sets × work, the rest between sets (none after the last), and
 * the time to get to it and set it up. The setup times are estimates; nobody
 * has measured them.
 */
import { workSecondsPerSet } from '../convex/doseUnits'

export type RowKind = 'warmup' | 'lift' | 'core' | 'conditioning' | 'cooldown'

/** What the minutes need to know about one row. */
export interface TimedRow {
  kind: RowKind
  sets: number
  reps: string
  restSeconds: number
  /** A lift given as a share of a max gets lighter sets first. */
  buildUp: boolean
}

export const SETUP_SECONDS = {
  exercise: 75,
  buildUpSet: 60,
  warmupDrill: 10,
  cooldown: 20,
} as const
const BUILD_UP_SETS = 2

function setupSeconds(row: TimedRow): number {
  if (row.kind === 'warmup') return SETUP_SECONDS.warmupDrill
  if (row.kind === 'cooldown') return SETUP_SECONDS.cooldown
  const buildUp = row.buildUp ? SETUP_SECONDS.buildUpSet * Math.min(BUILD_UP_SETS, row.sets) : 0
  return SETUP_SECONDS.exercise + buildUp
}

function rowSeconds(row: TimedRow): number {
  if (row.sets < 1) return 0
  return (
    workSecondsPerSet(row.reps) * row.sets + row.restSeconds * (row.sets - 1) + setupSeconds(row)
  )
}

/** The workout's minutes, not rounded. */
export function workoutMinutes(rows: readonly TimedRow[]): number {
  return rows.reduce((sum, row) => sum + rowSeconds(row), 0) / 60
}

/**
 * Minutes as the athlete reads them: the nearest 5, and never "0 min". Only
 * for showing an estimate. A finished workout's measured time isn't rounded,
 * and rounding never adds or takes away a set.
 */
export function shownMinutes(minutes: number): number {
  return Math.max(5, Math.round(minutes / 5) * 5)
}

/**
 * The minutes a screen shows for a workout: the workout screen's own clock when
 * the athlete changed it, which can be a typed 57, else its estimate. Null for none.
 */
export function plannedMinutes(workout: {
  estimatedDurationMinutes?: number
  draftMinutes?: number
}): number | null {
  const { estimatedDurationMinutes: estimate, draftMinutes } = workout
  return draftMinutes ?? (estimate && estimate > 0 ? shownMinutes(estimate) : null)
}
