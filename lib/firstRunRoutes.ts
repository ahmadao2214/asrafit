/**
 * Where the app opens, and which screen each First Run step lives on.
 * Pure, so the routing rules are tested without rendering.
 */
import type { FirstRunStep } from './firstRunDraft'

export const STEP_ROUTES = {
  promise: '/(first-run)',
  sport: '/(first-run)/sport',
  position: '/(first-run)/position',
  season: '/(first-run)/season',
  days: '/(first-run)/days',
  equipment: '/(first-run)/equipment',
  about: '/(first-run)/about',
  reveal: '/(first-run)/reveal',
} as const satisfies Record<FirstRunStep, string>

export type FirstRunRoute = (typeof STEP_ROUTES)[FirstRunStep]
export const ATHLETE_HOME = '/(athlete)'

export interface RootState {
  isLoading: boolean
  isAuthenticated: boolean
  /** True once the account has a saved program (an intake). */
  hasProgram: boolean
  /** The draft's last step, or null while the draft is still loading. */
  lastStep: FirstRunStep | null
}

/**
 * - Signed in with a program: the athlete tabs. The First Run never shows again.
 * - Otherwise: the First Run, at the step the athlete last reached. An account
 *   without a program (sign-up finished but the save didn't) resumes there
 *   too, and the reveal saves the program to the signed-in account.
 * - Null while auth or the draft is still loading.
 */
export function rootRoute(state: RootState): FirstRunRoute | typeof ATHLETE_HOME | null {
  if (state.isLoading) return null
  if (state.isAuthenticated && state.hasProgram) return ATHLETE_HOME
  if (state.lastStep === null) return null
  return STEP_ROUTES[state.lastStep]
}

export interface FirstRunEntryState {
  isLoading: boolean
  isAuthenticated: boolean
  hasProgram: boolean
}

/**
 * Decided once each time a First Run screen is entered (a new path, or the
 * browser's Back/Forward restoring one):
 * - `leave`: already signed in with a program on arrival, so the athlete
 *   tabs. A stale history entry never shows the First Run to an athlete who
 *   has a plan.
 * - `stay`: anyone else, kept for the rest of the visit. A save that finishes
 *   on this screen (the account gets its program while the reveal is up) does
 *   not bounce the athlete, so the save still lands on the Program tab.
 * - `wait`: auth is still loading; decide once it settles.
 */
export function firstRunEntry(state: FirstRunEntryState): 'leave' | 'stay' | 'wait' {
  if (state.isLoading) return 'wait'
  return state.isAuthenticated && state.hasProgram ? 'leave' : 'stay'
}

/** The part of `userPrograms.getCurrentProgramState` the guard reads. */
export interface ProgramStateLink {
  /** False when the program's intake is missing or not the athlete's. Older servers leave it out. */
  hasLinkedIntake?: boolean
}

/**
 * Whether a signed-in account has a program the tabs can show, for
 * `firstRunEntry`'s `hasProgram`. `intakeCompletedAt` alone is not enough: a
 * program whose intake is missing (or no program at all) shows "No program
 * yet", and the First Run is how the athlete rebuilds it. `loading` while the
 * program state is still on its way. An older server without
 * `hasLinkedIntake` counts as healthy.
 */
export function hasUsableProgram(
  intakeCompleted: boolean,
  programState: ProgramStateLink | null | undefined
): boolean | 'loading' {
  if (!intakeCompleted) return false
  if (programState === undefined) return 'loading'
  if (programState === null) return false
  return programState.hasLinkedIntake !== false
}
