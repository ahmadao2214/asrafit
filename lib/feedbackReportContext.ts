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

interface ReportSessionExercise {
  exerciseId: Id<'exercises'>
  exercise?: { name?: string } | null
}

/**
 * Execute's report context: the session, its workout, and the lift in hand.
 * Execute names the lift in hand; its id is attached only when exactly one
 * lift in the workout has that name, so a report never points at the wrong one.
 */
export function executeReportContext(input: {
  session:
    | {
        _id: Id<'gpp_workout_sessions'>
        templateId: Id<'program_templates'>
        template?: { exercises?: readonly ReportSessionExercise[] } | null
      }
    | null
    | undefined
  liftName: string | undefined
}): WorkoutReportContext {
  const { session, liftName } = input
  const context: WorkoutReportContext = {}
  if (session) {
    context.gppSessionId = session._id
    context.templateId = session.templateId
  }
  if (liftName) {
    context.exerciseName = liftName
    const matches = (session?.template?.exercises ?? []).filter(
      (exercise) => exercise.exercise?.name === liftName
    )
    if (matches.length === 1) context.exerciseId = matches[0].exerciseId
  }
  return context
}
