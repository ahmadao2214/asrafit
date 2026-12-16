/**
 * The doses an athlete sees, read from the database. Preview, session start,
 * Today and the calendar all build them here, from the same profile and the
 * same `prescribeTemplateExercise`, so their numbers cannot disagree.
 *
 * A dose follows the week of the slot the workout fills (`templateWeek`):
 * preview, start and Today read it through `scheduledDoseProfile`; the
 * calendar, which lists every slot, sets it slot by slot.
 */
import type { QueryCtx } from './_generated/server'
import type { Doc, Id } from './_generated/dataModel'
import { loadProgramCompletion, type ProgramCompletion } from './programCompletion'
import {
  BODYWEIGHT_INTENSITY_CONFIG,
  CURRENT_DOSE_VERSION,
  INTENSITY_CONFIG,
  estimateSessionMinutes,
  isBodyweightExercise,
  normalizeAgeGroup,
  prescribeTemplateExercise,
  scaleRepsOrDuration,
  type DoseProfile,
  type Intensity,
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

/**
 * The profile for the next session of this workout, as `startSession` saves
 * it: the athlete's dose profile plus the template week of the slot the
 * session fills (see `doseWeekOf`). Pass the completion if it is loaded.
 */
export async function scheduledDoseProfile(
  ctx: QueryCtx,
  userId: Id<'users'>,
  program: Doc<'user_programs'>,
  template: Pick<Doc<'program_templates'>, '_id' | 'phase' | 'week'>,
  completion?: ProgramCompletion
): Promise<DoseProfile & { doseVersion: number; templateWeek: number }> {
  const [profile, loaded] = await Promise.all([
    athleteDoseProfile(ctx, userId, program, template.phase),
    completion ?? loadProgramCompletion(ctx, program),
  ])
  return { ...profile, templateWeek: loaded.doseWeekOf(template) }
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

/**
 * A session saved before the scaling snapshot: its rows scaled by the old
 * Low/Moderate/High intensity, exactly as it was always shown.
 */
export function legacyIntensityRows<Row extends TemplateRow>(
  rows: readonly Row[],
  exercises: ReadonlyMap<string, Doc<'exercises'>>,
  intensity: Intensity,
  maxes: Readonly<Record<string, number>> = {}
) {
  const config = INTENSITY_CONFIG[intensity]
  const bwConfig = BODYWEIGHT_INTENSITY_CONFIG[intensity]
  const avgPercent = (config.oneRepMaxPercent.min + config.oneRepMaxPercent.max) / 2

  return rows.map((prescription) => {
    const exercise = exercises.get(prescription.exerciseId.toString())
    const oneRepMax = maxes[prescription.exerciseId.toString()]
    const isBW = isBodyweightExercise(exercise?.equipment)

    // Parse original reps to number for weighted exercises
    const repsMatch = prescription.reps.match(/^(\d+)/)
    const baseReps = repsMatch ? parseInt(repsMatch[1]) : 8

    if (isBW) {
      // Bodyweight exercise scaling
      const scaledReps = scaleRepsOrDuration(prescription.reps, bwConfig.repsMultiplier)

      // Determine variant based on intensity
      let exerciseSlug = exercise?.slug || ''
      let isSubstituted = false

      if (exercise?.progressions) {
        if (intensity === 'Low' && exercise.progressions.easier) {
          exerciseSlug = exercise.progressions.easier
          isSubstituted = true
        } else if (intensity === 'High' && exercise.progressions.harder) {
          exerciseSlug = exercise.progressions.harder
          isSubstituted = true
        }
      }

      return {
        ...prescription,
        exercise,
        // Scaled values
        scaledSets: prescription.sets,
        scaledReps: scaledReps,
        scaledRestSeconds: Math.max(
          15,
          Math.round(prescription.restSeconds * config.restMultiplier)
        ),
        // Intensity metadata
        isBodyweight: true,
        isSubstituted,
        substitutedExerciseSlug: isSubstituted ? exerciseSlug : undefined,
        rpeTarget: config.rpeTarget,
      }
    } else {
      // Weighted exercise scaling
      const scaledSets = Math.max(1, Math.round(prescription.sets * config.setsMultiplier))
      const scaledReps = Math.max(1, Math.round(baseReps * config.repsMultiplier))
      const scaledRest = Math.max(15, Math.round(prescription.restSeconds * config.restMultiplier))

      return {
        ...prescription,
        exercise,
        // Scaled values
        scaledSets,
        scaledReps: String(scaledReps),
        scaledRestSeconds: scaledRest,
        // Weight calculation (if 1RM known)
        targetWeight: oneRepMax ? Math.round(oneRepMax * avgPercent) : undefined,
        percentOf1RM: Math.round(avgPercent * 100),
        // Intensity metadata
        isBodyweight: false,
        isSubstituted: false,
        rpeTarget: config.rpeTarget,
        hasOneRepMax: !!oneRepMax,
      }
    }
  })
}

/** The legacy intensity's numbers a session without a snapshot reports beside its rows. */
export function legacyIntensityConfig(intensity: Intensity) {
  const config = INTENSITY_CONFIG[intensity]
  const avgPercent = (config.oneRepMaxPercent.min + config.oneRepMaxPercent.max) / 2
  return { percentOf1RM: Math.round(avgPercent * 100), rpeTarget: config.rpeTarget }
}

/**
 * A session's rows at the dose it started with: its scaling snapshot's dose
 * version, or the old intensity scaling for a session from before snapshots.
 * Execute, Today's paused card and the review of a finished session all read
 * this, never the dose a fresh start would get today.
 */
export function sessionDosedRows<Row extends TemplateRow>(
  session: Pick<Doc<'gpp_workout_sessions'>, 'scalingSnapshot' | 'targetIntensity'>,
  rows: readonly Row[],
  exercises: ReadonlyMap<string, Doc<'exercises'>>,
  maxes: Readonly<Record<string, number>> = {}
) {
  return session.scalingSnapshot
    ? dosedRows(rows, exercises, session.scalingSnapshot, maxes)
    : legacyIntensityRows(rows, exercises, sessionIntensity(session), maxes)
}

/** The old intensity a session without a snapshot was scaled by. */
export function sessionIntensity(
  session: Pick<Doc<'gpp_workout_sessions'>, 'targetIntensity'>
): Intensity {
  return (session.targetIntensity || 'Moderate') as Intensity
}

/** Minutes the template takes at the dose the athlete sees (the profile carries the week). */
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
