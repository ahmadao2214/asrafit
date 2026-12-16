import { ConvexError } from 'convex/values'
import type { Doc } from './_generated/dataModel'
import {
  getBodyweightVariant,
  getExerciseFocus,
  getExperienceBucket,
  isWarmupRow,
  type DoseProfile,
  type Phase,
} from './intensityScaling'
import { ADVANCED_MIN_TRAINING_YEARS, type SkillLevel } from './programShape'
import { EXERCISES } from './seedData'

type Exercise = Doc<'exercises'>
type Row = Doc<'program_templates'>['exercises'][number]
const advanced = new Set<string>(
  EXERCISES.filter((e) => e.difficulty === 'advanced').map((e) => e.slug)
)

// Older catalog rows can lack difficulty or progressions. Use the same alternatives
// as the current Novice/Moderate pools, allowing for another slot already using one.
const alternatives: Record<string, string[]> = {
  front_squat: ['back_squat', 'bulgarian_split_squat', 'lateral_step_up'],
  weighted_pull_up: ['pull_up', 'assisted_pull_up'],
  depth_jump: ['box_jump', 'standing_long_jump'],
  drop_jump: ['box_jump', 'drop_landing'],
  lateral_single_leg_bounds: ['deceleration_skater_jump', 'skater_jump'],
  single_leg_deadlift: ['single_leg_rdl'],
  sa_rotational_bench_press: ['sa_db_bench_press'],
  assisted_pistol_squat: ['bulgarian_split_squat'],
  nordic_curl: ['single_leg_hip_thrust'],
  alternating_lunge_jump: ['split_squat_jump'],
  zercher_carry: ['trap_bar_carry'],
  toes_to_bar: ['hanging_leg_raise', 'lying_leg_raise'],
}

function restricted(exercise: Exercise) {
  return exercise.difficulty === 'advanced' || advanced.has(exercise.slug)
}

export function candidateSlugs(exercise: Exercise) {
  const { easier, harder } = exercise.progressions ?? {}
  return [...(alternatives[exercise.slug] ?? []), easier, harder]
}

export function selectExercises(
  rows: readonly Row[],
  exercises: ReadonlyMap<string, Exercise>,
  profile: DoseProfile,
  level: SkillLevel
) {
  const allowAdvanced =
    level === 'Advanced' && profile.yearsOfExperience >= ADVANCED_MIN_TRAINING_YEARS
  const used = new Set(rows.filter((row) => !isWarmupRow(row)).map((row) => row.exerciseId))
  return rows.map((row) => {
    const original = exercises.get(row.exerciseId)
    if (!original)
      throw new ConvexError('This workout is missing an exercise. Please contact support.')
    const unsafe = !allowAdvanced && restricted(original)
    if (isWarmupRow(row)) {
      if (unsafe) throw new ConvexError('This warm-up needs updating. Please contact support.')
      return original
    }

    let candidates: (string | undefined)[] = []
    if (unsafe) {
      const replacements = alternatives[original.slug] ?? []
      if (level === 'Novice' && original.slug === 'toes_to_bar') candidates = ['lying_leg_raise']
      else if (level === 'Novice' && original.slug === 'weighted_pull_up')
        candidates = ['assisted_pull_up']
      else candidates = [...replacements, original.progressions?.easier]
    } else if (getExerciseFocus(original.tags, original.equipment) === 'bodyweight') {
      const variant = getBodyweightVariant(
        original.slug,
        profile.phase as Phase,
        getExperienceBucket(profile.yearsOfExperience),
        original.progressions
      )
      if (variant.isSubstituted) candidates = [variant.slug]
    }
    for (const slug of candidates) {
      const candidate = slug && exercises.get(slug)
      if (!candidate || used.has(candidate._id) || (!allowAdvanced && restricted(candidate)))
        continue
      used.add(candidate._id)
      return candidate
    }
    if (unsafe)
      throw new ConvexError(
        'A suitable alternative is missing from this workout. Please contact support.'
      )
    return original
  })
}
