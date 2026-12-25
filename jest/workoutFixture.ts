/**
 * Three real workouts, dosed by the app's own rules, as the workout screen
 * works on them: at the gym, and at home with dumbbells and a band.
 */
import type { Doc } from '../convex/_generated/dataModel'
import { dosedRows } from '../convex/doses'
import { HOME_SWAPS } from '../convex/equipmentCatalog'
import { generateTemplate } from '../convex/generateTemplates'
import type { AgeGroup, CategoryId, DoseProfile, Phase } from '../convex/intensityScaling'
import type { SkillLevel } from '../convex/programShape'
import { EXERCISES } from '../convex/seedData'
import { choicesFor, placedRowOf } from '../convex/workoutRows'
import { GYM_SETUP, type EquipmentSetup } from '../lib/trainingEquipment'
import { placeKey, planDraft, type PlacePlan, type Workout } from '../lib/workoutDraft'
import type { ServerWorkout } from '../lib/workoutEditing'
import type { FitAthlete } from '../lib/workoutFit'

export const HOME: EquipmentSetup = { mode: 'home', gear: ['dumbbell', 'band'] }
export const GYM = GYM_SETUP

const LIBRARY = EXERCISES.map(
  (exercise) => ({ ...exercise, _id: exercise.slug }) as unknown as Doc<'exercises'>
)
const BY_SLUG = new Map(LIBRARY.map((exercise) => [exercise.slug as string, exercise]))

interface Sample {
  phase: Phase
  skillLevel: SkillLevel
  week: number
  day: number
  ageGroup: AgeGroup
  yearsOfExperience: number
}

const SAMPLES = {
  lower: {
    phase: 'SPP',
    skillLevel: 'Moderate',
    week: 3,
    day: 1,
    ageGroup: '18-35',
    yearsOfExperience: 2,
  },
  upper: {
    phase: 'SPP',
    skillLevel: 'Moderate',
    week: 3,
    day: 2,
    ageGroup: '18-35',
    yearsOfExperience: 2,
  },
  teen: {
    phase: 'GPP',
    skillLevel: 'Novice',
    week: 3,
    day: 1,
    ageGroup: '14-17',
    yearsOfExperience: 1,
  },
} satisfies Record<string, Sample>

export type SampleName = keyof typeof SAMPLES
export const SAMPLE_NAMES = Object.keys(SAMPLES) as SampleName[]

const CATEGORY: CategoryId = 2

export function workoutFixture(name: SampleName, over: Partial<FitAthlete> = {}): Workout {
  const sample: Sample = SAMPLES[name]
  const { phase, skillLevel, week, day, ageGroup, yearsOfExperience } = sample
  const generated = generateTemplate(CATEGORY, phase, skillLevel, week, day)
  const template = {
    skillLevel,
    exercises: generated.exercises.map((row) => ({ ...row, exerciseId: row.exerciseSlug })),
  } as unknown as Doc<'program_templates'>
  const profile = {
    categoryId: CATEGORY,
    phase,
    skillLevel,
    ageGroup,
    yearsOfExperience,
    templateWeek: week,
    doseVersion: 2,
  } satisfies DoseProfile

  const placePlan = (setup: EquipmentSetup): PlacePlan => {
    const equipment = { setup, swaps: HOME_SWAPS, restored: new Set<number>() }
    const own = dosedRows(template, BY_SLUG, profile)
    const rows = dosedRows(template, BY_SLUG, profile, {}, equipment).map((row, i) =>
      placedRowOf(row, own[i], generated.exercises[i].exerciseSlug)
    )
    return { rows, choices: choicesFor(LIBRARY, profile, setup) }
  }

  return {
    athlete: { ageGroup, yearsOfExperience, phase, week, ...over },
    places: { [placeKey(GYM)]: placePlan(GYM), [placeKey(HOME)]: placePlan(HOME) },
  }
}

/** The same workout as `workoutDrafts.forWorkout` answers: nothing saved, no weights known. */
export function serverWorkout(
  name: SampleName,
  over: Partial<ServerWorkout> = {},
  setups: readonly EquipmentSetup[] = [GYM]
): ServerWorkout {
  const { athlete, places } = workoutFixture(name)
  return {
    athlete,
    planKey: 'plan',
    places: setups.map((place) => {
      const plan = places[placeKey(place)]
      return {
        place,
        plan,
        details: {
          rows: plan.rows.map(() => ({})),
          own: plan.rows.map(() => ({})),
          choices: plan.choices.map(() => ({})),
        },
      }
    }),
    first: planDraft(setups[0]),
    isRepeat: false,
    saved: null,
    ...over,
  }
}
