import type { Id } from '../convex/_generated/dataModel'
import type { Phase, SkillLevel } from '../types'
import type { FeedbackProgramContext } from './feedbackContext'

/** What a workout report carries: opaque ids and the lift's name, never what the athlete typed. */
export interface WorkoutReportContext {
  gppSessionId?: Id<'gpp_workout_sessions'>
  templateId?: Id<'program_templates'>
  exerciseId?: Id<'exercises'>
  exerciseName?: string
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
