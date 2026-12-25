import type { Phase } from '../types'
import type { SportThemeName } from './sportTamaguiTheme'
import type { PhaseName } from './todayScorebug'

// Rules for the screens on a sport theme. Each one wraps itself in
// <Theme name={sportSchemeFor(scheme)}>; the app root stays on light and dark.

/** The app's scheme → sport theme. Dark is the chalkboard, anything else the whiteboard. */
export function sportSchemeFor(colorScheme: string | null | undefined): SportThemeName {
  return colorScheme === 'dark' ? 'chalkboard' : 'whiteboard'
}

/** The phase words the screens show. The GPP/SPP/SSP codes stay in the data. */
export const PHASE_WORDS: Record<Phase, PhaseName> = {
  GPP: 'Build',
  SPP: 'Train',
  SSP: 'Sharpen',
}

/** The phase word for a stored phase code; an unknown phase reads as Build. */
export function phaseWord(phase: Phase | string | null | undefined): PhaseName {
  return phase === 'SPP' || phase === 'SSP' ? PHASE_WORDS[phase] : PHASE_WORDS.GPP
}

const PHASE_ORDER: readonly Phase[] = ['GPP', 'SPP', 'SSP']

/** The phase as a step of three: GPP 1, SPP 2, SSP 3. */
export function phaseStep(phase: Phase | string | null | undefined): number {
  const i = PHASE_ORDER.indexOf(phase as Phase)
  return i < 0 ? 1 : i + 1
}

/** The week of the whole plan: phase week 2 of SPP, after 4 weeks of GPP, is week 6. */
export function programWeek(
  phase: Phase | string | null | undefined,
  week: number,
  phaseWeeks: Readonly<Record<Phase, number>>
): number {
  const index = phaseStep(phase) - 1
  const before = PHASE_ORDER.slice(0, index).reduce((sum, p) => sum + phaseWeeks[p], 0)
  return before + Math.min(Math.max(1, week), phaseWeeks[PHASE_ORDER[index]])
}

const DAY_MS = 24 * 60 * 60 * 1000
const WEEK_MS = 7 * DAY_MS

type SeasonIntake = {
  intakeType: string
  completedAt: number
  _creationTime?: number
  weeksUntilSeason?: number | null
}

/**
 * The initial intake for the current program: the newest one. A check-in is
 * not initial, so it cannot move the date. A redone intake is newer, so it
 * replaces the old answer, including an answer of no season. Ties in the same
 * millisecond resolve by Convex creation time, then by array insertion order.
 */
export function seasonSource<T extends SeasonIntake>(intakes: readonly T[]): T | null {
  const initials = intakes.filter((row) => row.intakeType === 'initial')
  if (initials.length === 0) return null
  return initials.reduce((latest, row) => {
    if (row.completedAt !== latest.completedAt) {
      return row.completedAt > latest.completedAt ? row : latest
    }
    if (
      row._creationTime !== undefined &&
      latest._creationTime !== undefined &&
      row._creationTime !== latest._creationTime
    ) {
      return row._creationTime > latest._creationTime ? row : latest
    }
    return row
  })
}

/**
 * The date the athlete trains for, from the intake: `weeksUntilSeason` weeks after
 * it was answered. Null with no date yet.
 */
export function seasonStartsAt(
  intakeCompletedAt: number,
  weeksUntilSeason: number | null | undefined
): number | null {
  if (weeksUntilSeason === null || weeksUntilSeason === undefined) return null
  return intakeCompletedAt + weeksUntilSeason * WEEK_MS
}
