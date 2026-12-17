/**
 * Maps Profile's Convex data (`userPrograms.getCurrentProgramState`,
 * `userPrograms.getIntakeHistory`, `userMaxes.getCoreLiftExercises`) onto the
 * props of `ProfileScreen` and `MaxSheet`. Pure, so the node Jest project can
 * test it.
 */
import { isSavableMax, MAX_POUNDS, type CoreMax } from '../components/screens/record/maxes'
import type { ProfileFacts, ProfileMax } from '../components/screens/record/ProfileScreen'
import { experienceLabel } from './profile'
import { phaseWord } from './sportScreen'
import { estimatedMax } from './workoutScreens'

/** The fields of `getCurrentProgramState` that Profile reads. */
export interface ProfileProgramState {
  phase: string
  week: number
  skillLevel: string
  sportName?: string | null
  categoryName?: string | null
}

/** The fields of a `getIntakeHistory` row that Profile reads. */
export interface ProfileIntake {
  preferredTrainingDaysPerWeek: number
  yearsOfExperience: number
  completedAt: number
}

/** The fields of a `getCoreLiftExercises` row that Profile reads. */
export interface CoreLiftRow {
  slug: string
  currentMax: number | null
  lastUpdated: number | null
}

/** Core lifts in the order of `CORE_LIFT_SLUGS` (convex/userMaxes.ts), named in sentence case. */
export const CORE_LIFT_NAMES: Record<CoreMax['slug'], string> = {
  back_squat: 'Back squat',
  bench_press: 'Bench press',
  trap_bar_deadlift: 'Trap bar deadlift',
}

const CORE_LIFT_ORDER = Object.keys(CORE_LIFT_NAMES) as CoreMax['slug'][]

/**
 * Where the max sheet starts for a lift with no max yet: the empty 45 lb bar,
 * so the ±5 lb steps reach a real number in a few presses.
 */
export const MAX_SHEET_START_LB = 45

/** `Sep 28`, in the athlete's local time. */
export function shortDateLabel(timestamp: number): string {
  return new Date(timestamp).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

export function toProfileFacts({
  name,
  email,
  program,
  intake,
}: {
  name: string | null | undefined
  email: string | null | undefined
  program: ProfileProgramState | null | undefined
  intake: ProfileIntake | null | undefined
}): ProfileFacts {
  return {
    name: name?.trim() || 'Athlete',
    email: email || null,
    sport: program?.sportName || null,
    skillLevel: program?.skillLevel || null,
    phase: program ? phaseWord(program.phase) : null,
    week: program?.week ?? null,
    category: program?.categoryName || null,
    daysPerWeek: intake?.preferredTrainingDaysPerWeek ?? null,
    experience: intake ? experienceLabel(intake.yearsOfExperience) : null,
    lastAssessment: intake ? shortDateLabel(intake.completedAt) : null,
  }
}

export interface ProfileMaxWithDate extends ProfileMax {
  /** When the max was last saved, or null. */
  lastUpdated: number | null
}

/** The three core lifts in their fixed order. A lift the query did not return is left off. */
export function toProfileMaxes(rows: readonly CoreLiftRow[]): ProfileMaxWithDate[] {
  return CORE_LIFT_ORDER.flatMap((slug) => {
    const row = rows.find((r) => r.slug === slug)
    if (!row) return []
    return [
      {
        slug,
        name: CORE_LIFT_NAMES[slug],
        value: row.currentMax && row.currentMax > 0 ? row.currentMax : null,
        lastUpdated: row.lastUpdated,
      },
    ]
  })
}

/** The value the max sheet opens on. */
export function maxSheetStart(max: ProfileMax): number {
  return max.value ?? MAX_SHEET_START_LB
}

/** Keep the max field's one decimal place. Never strip a sign or truncate pasted reps. */
export function estimateProfileMax(weightText: string, repsText: string) {
  const weight = weightText.trim().replace(',', '.')
  const reps = repsText.trim()
  const typingDecimal = /^\d+\.$/.test(weight)
  if (
    weight &&
    !typingDecimal &&
    (!/^\d+(?:\.\d)?$/.test(weight) || !isSavableMax(Number(weight)))
  ) {
    return {
      value: null,
      error: `Enter a weight above 0 and up to ${MAX_POUNDS} lb with at most one decimal place.`,
    }
  }
  if (reps && (!/^\d+$/.test(reps) || Number(reps) < 1 || Number(reps) > 10)) {
    return { value: null, error: 'Enter a whole number of reps from 1 to 10.' }
  }
  if (!weight || typingDecimal || !reps) return { value: null, error: null }

  const value = estimatedMax(Number(weight), Number(reps))
  if (!isSavableMax(value)) {
    return {
      value: null,
      error: `Your estimated max must be above 0 and at most ${MAX_POUNDS} lb.`,
    }
  }
  return { value, error: null }
}
