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
