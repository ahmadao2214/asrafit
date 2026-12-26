import { swapsForTemplate } from './equipmentCatalog'
import { HARDER } from './gearFit'
import type { WorkoutEquipment } from './workoutEquipment'
import { ConvexError } from 'convex/values'
import type { QueryCtx } from './_generated/server'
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
export const alternatives: Readonly<Record<string, readonly string[]>> = {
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

export function restricted(exercise: Pick<Exercise, 'slug' | 'difficulty'>) {
  return exercise.difficulty === 'advanced' || advanced.has(exercise.slug)
}

/** What the app picks or puts first for them. A first plan is given beginner exercises only. */
export const isRecommended = (
  exercise: Pick<Exercise, 'difficulty'>,
  level: SkillLevel | undefined
) => level !== 'Novice' || exercise.difficulty === 'beginner'

function candidateSlugs(exercise: Exercise) {
  const { easier, harder } = exercise.progressions ?? {}
  return [...(alternatives[exercise.slug] ?? []), easier, harder]
}

/** Batch the template, one-hop alternatives and any previously saved choices. */
export async function loadTemplateExercises(
  ctx: QueryCtx,
  templates: readonly Pick<Doc<'program_templates'>, 'exercises'>[],
  sessions: readonly Pick<Doc<'gpp_workout_sessions'>, 'scalingSnapshot' | 'rows'>[] = [],
  equipment?: WorkoutEquipment,
  /** Their own weights can change an exercise once more, also one that already replaced another. */
  hasOwnWeights = false
): Promise<Map<string, Doc<'exercises'>>> {
  const ids = new Set(
    templates.flatMap((template) => template.exercises.map((row) => row.exerciseId))
  )
  for (const session of sessions) {
    for (const row of session.rows ?? []) ids.add(row.exerciseId)
    for (const row of session.scalingSnapshot?.warmupPrescriptions ?? []) ids.add(row.exerciseId)
    for (const row of session.scalingSnapshot?.prescriptions ?? []) ids.add(row.exerciseId)
  }
  const map = new Map<string, Doc<'exercises'>>()
  function add(doc: Doc<'exercises'> | null) {
    if (!doc) return
    map.set(doc._id, doc)
    map.set(doc.slug, doc)
  }
  const docs = await Promise.all([...ids].map((id) => ctx.db.get(id)))
  docs.forEach(add)
  // A calendar read can batch power and strength days with different Home swaps.
  const swapTables = new Set(
    equipment?.setup.mode === 'home'
      ? templates.map((template) => swapsForTemplate(template.exercises, equipment.swaps))
      : []
  )
  const missing = new Set<string>()
  for (const doc of docs) {
    if (!doc) continue
    const swapsOf = (slug: string) => [...swapTables].flatMap((swaps) => swaps[slug] ?? [])
    for (const slug of [doc.slug, ...candidateSlugs(doc)]) {
      if (!slug) continue
      const here = [slug, ...swapsOf(slug)]
      const more = hasOwnWeights
        ? here.flatMap((one) => ['db_row', ...(HARDER[one] ?? []), ...swapsOf(one)])
        : []
      for (const target of [...here, ...more]) if (!map.has(target)) missing.add(target)
    }
  }
  const variants = await Promise.all(
    [...missing].map((slug) =>
      ctx.db
        .query('exercises')
        .withIndex('by_slug', (q) => q.eq('slug', slug))
        .first()
    )
  )
  variants.forEach(add)
  return map
}

export class ExerciseUnavailable extends ConvexError<string> {}

/** Whether this athlete may be given an advanced exercise. */
export const allowsAdvanced = (
  { yearsOfExperience }: Pick<DoseProfile, 'yearsOfExperience'>,
  level: SkillLevel
) => level === 'Advanced' && yearsOfExperience >= ADVANCED_MIN_TRAINING_YEARS

export function selectExercises(
  rows: readonly Row[],
  exercises: ReadonlyMap<string, Exercise>,
  profile: Pick<DoseProfile, 'phase' | 'yearsOfExperience'>,
  level: SkillLevel
) {
  const allowAdvanced = allowsAdvanced(profile, level)
  const used = new Set(rows.filter((row) => !isWarmupRow(row)).map((row) => row.exerciseId))
  const replacementsBySource = new Map<string, Exercise>()
  return rows.map((row) => {
    const original = exercises.get(row.exerciseId)
    if (!original)
      throw new ExerciseUnavailable('This workout is missing an exercise. Please contact support.')
    const unsafe = !allowAdvanced && restricted(original)
    if (isWarmupRow(row)) {
      if (unsafe)
        throw new ExerciseUnavailable('This warm-up needs updating. Please contact support.')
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
      if (unsafe) replacementsBySource.set(row.exerciseId, candidate)
      used.add(candidate._id)
      return candidate
    }
    // Only a repeated restricted source can reuse its own safe alternative.
    const repeat = replacementsBySource.get(row.exerciseId)
    if (repeat) return repeat
    if (unsafe)
      throw new ExerciseUnavailable(
        'A suitable alternative is missing from this workout. Please contact support.'
      )
    return original
  })
}
