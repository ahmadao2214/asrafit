import type { Phase, SkillLevel } from '../types'
import type { FeedbackProgramContext } from './feedbackContext'

/** Displayed catalog names only. No record IDs, logged values or form state. */
export interface WorkoutReportContext {
  workoutName?: string
  exerciseName?: string
  setNumber?: number
}

/** The part of the workout a report may carry. Undefined when it names nothing. */
export function sentWorkout({ workoutName, exerciseName, setNumber }: WorkoutReportContext = {}):
  | WorkoutReportContext
  | undefined {
  if (!workoutName && !exerciseName) return undefined
  return {
    ...(workoutName ? { workoutName: workoutName.slice(0, 120) } : {}),
    ...(exerciseName ? { exerciseName: exerciseName.slice(0, 120) } : {}),
    ...(setNumber && Number.isInteger(setNumber) && setNumber > 0 && setNumber <= 100
      ? { setNumber }
      : {}),
  }
}

/** The one line above Send: what goes with a bug report, then what to leave out of it. */
export function bugReportNote(workout: WorkoutReportContext | undefined, anonymous: boolean) {
  const named = [
    workout?.workoutName,
    workout?.exerciseName,
    workout?.setNumber && `set ${workout.setNumber}`,
  ].filter(Boolean)
  const sent = [
    ...(anonymous ? ['your app version'] : ['your account', 'app version']),
    ...(named.length > 0 ? named : ['the screen you’re on']),
  ]
  return `Sent with ${sent.slice(0, -1).join(', ')} and ${sent.at(-1)}. Leave out ${
    anonymous ? 'sign-in codes, ' : ''
  }health and personal details.`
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
