import type { Doc } from './_generated/dataModel'

export type ProgramPhase = 'GPP' | 'SPP' | 'SSP'

/** What startSession and setTodayFocus say when a workout's phase isn't open yet. */
export const PHASE_LOCKED_MESSAGE = 'This phase is locked.'

/**
 * The phases the athlete can train in: GPP always, SPP and SSP once their
 * check-in unlocked them. The same fields the calendar's move and
 * `userPrograms.getUnlockedPhases` read.
 */
export function unlockedPhasesFor(
  program: Pick<Doc<'user_programs'>, 'sppUnlockedAt' | 'sspUnlockedAt'>
): ProgramPhase[] {
  const phases: ProgramPhase[] = ['GPP']
  if (program.sppUnlockedAt) phases.push('SPP')
  if (program.sspUnlockedAt) phases.push('SSP')
  return phases
}

export function isPhaseUnlocked(
  program: Pick<Doc<'user_programs'>, 'sppUnlockedAt' | 'sspUnlockedAt'>,
  phase: string
): boolean {
  return (unlockedPhasesFor(program) as string[]).includes(phase)
}

/**
 * The phase the athlete was in at `at`. Each unlock is the moment its phase
 * first began, and Sharpen's check-in either repeats Sharpen or starts a new cycle
 * and clears the unlocks. Undefined where those can't tell: a time before the
 * cycle began, or, in a plan that doesn't save that, before Sharpen's latest
 * check-in.
 */
export function phaseAt(
  program: Pick<
    Doc<'user_programs'>,
    | 'currentPhase'
    | 'phaseStartDate'
    | 'sppUnlockedAt'
    | 'sspUnlockedAt'
    | 'cycleStartedAt'
    | 'sspReassessmentCompletedAt'
  >,
  at: number
): ProgramPhase | undefined {
  if (at >= program.phaseStartDate) return program.currentPhase
  if (program.sspUnlockedAt && at >= program.sspUnlockedAt) return 'SSP'
  if (program.sppUnlockedAt && at >= program.sppUnlockedAt) return 'SPP'
  const began = program.cycleStartedAt ?? program.sspReassessmentCompletedAt ?? 0
  return at >= began ? 'GPP' : undefined
}
