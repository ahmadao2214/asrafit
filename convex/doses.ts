/**
 * The doses an athlete sees, read from the database. Preview, session start,
 * Today and the calendar all build them here, from the same profile and the
 * same `prescribeTemplateExercise`, so their numbers cannot disagree.
 */
import type { QueryCtx } from './_generated/server'
import type { Doc, Id } from './_generated/dataModel'
import {
  CURRENT_DOSE_VERSION,
  estimateSessionMinutes,
  normalizeAgeGroup,
  prescribeTemplateExercise,
  type DoseProfile,
} from './intensityScaling'

type TemplateRow = Doc<'program_templates'>['exercises'][number]

/**
 * The athlete's dose profile for a phase, as a session started now records
 * it: their program's category and age group, the latest intake's years of
 * training, and the current dose version.
 */
export async function athleteDoseProfile(
  ctx: QueryCtx,
  userId: Id<'users'>,
  program: Pick<Doc<'user_programs'>, 'gppCategoryId' | 'ageGroup'>,
  phase: string
): Promise<DoseProfile & { doseVersion: number }> {
  const intake = await ctx.db
    .query('intake_responses')
    .withIndex('by_user', (q) => q.eq('userId', userId))
    .order('desc')
    .first()
  return {
    categoryId: program.gppCategoryId,
    phase,
    ageGroup: normalizeAgeGroup(program.ageGroup),
    yearsOfExperience: intake?.yearsOfExperience ?? 0,
    doseVersion: CURRENT_DOSE_VERSION,
  }
}

/** Every exercise the templates name, read once each. */
export async function loadTemplateExercises(
  ctx: QueryCtx,
  templates: readonly Pick<Doc<'program_templates'>, 'exercises'>[]
): Promise<Map<string, Doc<'exercises'>>> {
  const ids = new Map<string, Id<'exercises'>>()
  for (const template of templates) {
    for (const row of template.exercises) ids.set(row.exerciseId.toString(), row.exerciseId)
  }
  const docs = await Promise.all([...ids.values()].map((id) => ctx.db.get(id)))
  const map = new Map<string, Doc<'exercises'>>()
  for (const doc of docs) if (doc) map.set(doc._id.toString(), doc)
  return map
}

/** A template's rows with their exercise and the dose the athlete sees. */
export function dosedRows<Row extends TemplateRow>(
  rows: readonly Row[],
  exercises: ReadonlyMap<string, Doc<'exercises'>>,
  profile: DoseProfile,
  maxes: Readonly<Record<string, number>> = {}
) {
  return rows.map((row) => {
    const exercise = exercises.get(row.exerciseId.toString())
    return {
      ...row,
      exercise,
      ...prescribeTemplateExercise({
        row,
        exercise,
        profile,
        oneRepMax: maxes[row.exerciseId.toString()],
      }),
    }
  })
}

/** Minutes the template takes at the dose the athlete sees. */
export function dosedMinutes(
  template: Pick<Doc<'program_templates'>, 'exercises'>,
  exercises: ReadonlyMap<string, Doc<'exercises'>>,
  profile: DoseProfile
): number {
  return estimateSessionMinutes(dosedRows(template.exercises, exercises, profile))
}

/** The athlete's one-rep maxes by exercise id, for target loads. */
export async function loadMaxes(
  ctx: QueryCtx,
  userId: Id<'users'>
): Promise<Record<string, number>> {
  const maxes = await ctx.db
    .query('user_maxes')
    .withIndex('by_user', (q) => q.eq('userId', userId))
    .collect()
  const byExercise: Record<string, number> = {}
  for (const max of maxes) byExercise[max.exerciseId.toString()] = max.oneRepMax
  return byExercise
}
