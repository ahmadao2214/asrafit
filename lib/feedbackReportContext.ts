import type { Phase, SkillLevel } from '../types'
import type { FeedbackProgramContext } from './feedbackContext'

/** Displayed catalog names only. No record IDs, logged values or form state. */
export interface WorkoutReportContext {
  workoutName?: string
  exerciseName?: string
  setNumber?: number
}

/**
 * The program position a manual report is filed against (phase, week, day,
 * skill level), from `userPrograms.getCurrentProgramState`. None without a
 * program.
 */
export function programFeedbackContext(
  program: { phase: string; week: number; day: number; skillLevel: string } | null | undefined
): FeedbackProgramContext | undefined {
  if (!program) return undefined
  return {
    phase: program.phase as Phase,
    week: program.week,
    day: program.day,
    skillLevel: program.skillLevel as SkillLevel,
  }
}
