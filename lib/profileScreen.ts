/**
 * Maps Profile's Convex data (`userPrograms.getCurrentProgramState`,
 * `userPrograms.getIntakeHistory`, `userMaxes.getCoreLiftExercises`) onto the
 * props of `ProfileScreen` and `MaxSheet`. Pure, so it is tested without
 * React Native.
 */
import { isSavableMax, MAX_POUNDS, type CoreMax } from '../components/screens/record/maxes'
import type { ProfileFacts, ProfileMax } from '../components/screens/record/ProfileScreen'
import { genderLabel, type Gender } from './gender'
import { positionChoice, positionQuestion } from './positions'
import { experienceLabel } from './profile'
import { currentSportName, knownSportSlug } from './sportTokens'
import { trainingCategory } from './trainingScience'
import { setupLabel, type EquipmentSetup } from './trainingEquipment'
import { estimatedMax } from './workoutScreens'

/** The fields of `getCurrentProgramState` that Profile reads. */
export interface ProfileProgramState {
  skillLevel: string
  sportName?: string | null
  gppCategoryId?: number | null
  /** An id in `lib/positions`. */
  position?: string | null
  /** Whether this athlete has a position to show and change. */
  asksPosition?: boolean
  equipmentSetup?: EquipmentSetup | null
}

/** The fields of a `getIntakeHistory` row that Profile reads. */
export interface ProfileIntake {
  preferredTrainingDaysPerWeek: number
  yearsOfExperience: number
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

/** `Sep 28`, in the athlete's local time. */
export function shortDateLabel(timestamp: number): string {
  return new Date(timestamp).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  })
}

export function toProfileFacts({
  name,
  gender,
  program,
  intakes,
  trainingDays = null,
}: {
  name: string | null | undefined
  gender?: Gender | null
  program: ProfileProgramState | null | undefined
  /** Newest first. */
  intakes: readonly ProfileIntake[]
  trainingDays?: string | null
}): ProfileFacts {
  const [intake] = intakes
  const sport = knownSportSlug(program?.sportName)
  const question = program?.asksPosition ? positionQuestion(sport) : null
  return {
    name: name?.trim() || 'Athlete',
    gender: gender ? genderLabel(gender) : null,
    sport: currentSportName(program?.sportName),
    skillLevel: program?.skillLevel || null,
    category: trainingCategory(program?.gppCategoryId)?.name ?? null,
    position: question
      ? { label: question.label, name: positionChoice(sport, program?.position)?.name ?? null }
      : null,
    daysPerWeek: intake?.preferredTrainingDaysPerWeek ?? null,
    trainingDays,
    equipment: program?.equipmentSetup ? setupLabel(program.equipmentSetup) : null,
    experience: intake ? experienceLabel(intake.yearsOfExperience) : null,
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

/**
 * What the max sheet's set fields open on. A saved lift opens on its max as a
 * one-rep set, so a known number is edited in place; a lift with no max opens
 * blank, ready for a recent set to estimate from.
 */
export function maxSheetDraft(max: ProfileMax): {
  weight: string
  reps: string
} {
  return max.value === null ? { weight: '', reps: '' } : { weight: String(max.value), reps: '1' }
}

/** Every core lift is in and none has a max yet: Profile shows one "Add your maxes" row. */
export function noMaxesSet(maxes: readonly ProfileMax[]): boolean {
  return maxes.length > 0 && maxes.every((max) => max.value === null)
}

/** `Back squat, Bench press and Trap bar deadlift`. */
export function liftList(maxes: readonly Pick<ProfileMax, 'name'>[]): string {
  const names = maxes.map((max) => max.name)
  return names.length < 2
    ? (names[0] ?? '')
    : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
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
  if (!weight || typingDecimal) return { value: null, error: null }
  // A valid weight with no reps would otherwise block Save without saying why.
  if (!reps) return { value: null, error: 'Enter reps (1 for a known max).' }

  const value = estimatedMax(Number(weight), Number(reps))
  if (!isSavableMax(value)) {
    return {
      value: null,
      error: `Your estimated max must be above 0 and at most ${MAX_POUNDS} lb.`,
    }
  }
  return { value, error: null }
}
