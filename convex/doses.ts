/**
 * The doses an athlete sees, read from the database. Preview, session start,
 * Today and the calendar all build them here, from the same profile and the
 * same `prescribeTemplateExercise`, so their numbers cannot disagree.
 *
 * A dose follows the week of the slot the workout fills (`templateWeek`):
 * preview, start and Today read it through `startDoseProfile` (startPlan.ts);
 * the calendar, which lists every slot, sets it slot by slot.
 */
import type { QueryCtx } from './_generated/server'
import type { Doc, Id } from './_generated/dataModel'
import {
  BODYWEIGHT_INTENSITY_CONFIG,
  CURRENT_DOSE_VERSION,
  INTENSITY_CONFIG,
  estimateSessionMinutes,
  isBodyweightExercise,
  normalizeAgeGroup,
  isWarmupRow,
  prescribeTemplateExercise,
  scaleRepsOrDuration,
  type DoseProfile,
  type Intensity,
} from './intensityScaling'
import { candidateSlugs, selectExercises } from './exerciseSelection'
import { userTrainingYears } from './userPrograms'

type TemplateRow = Doc<'program_templates'>['exercises'][number]

/**
 * The athlete's dose profile for a phase, as a session started now records
 * it: their program's category and age group, their years of training today
 * (their answer plus the years since), and the current dose version.
 */
export async function athleteDoseProfile(
  ctx: QueryCtx,
  userId: Id<'users'>,
  program: Pick<Doc<'user_programs'>, 'gppCategoryId' | 'ageGroup' | 'intakeResponseId'>,
  phase: string
): Promise<DoseProfile & { doseVersion: number }> {
  const intake = program.ageGroup ? null : await ctx.db.get(program.intakeResponseId)
  const ageGroup = program.ageGroup ?? (intake?.userId === userId ? intake.ageGroup : undefined)
  return {
    categoryId: program.gppCategoryId,
    phase,
    ageGroup: normalizeAgeGroup(ageGroup),
    yearsOfExperience: await userTrainingYears(ctx, userId),
    doseVersion: CURRENT_DOSE_VERSION,
  }
}

type Snapshot = NonNullable<Doc<'gpp_workout_sessions'>['scalingSnapshot']>
type Template = Pick<Doc<'program_templates'>, 'exercises' | 'skillLevel'>

/** Batch the template, one-hop alternatives and any previously saved choices. */
export async function loadTemplateExercises(
  ctx: QueryCtx,
  templates: readonly Template[],
  sessions: readonly Pick<Doc<'gpp_workout_sessions'>, 'scalingSnapshot'>[] = []
): Promise<Map<string, Doc<'exercises'>>> {
  const ids = new Set(
    templates.flatMap((template) => template.exercises.map((row) => row.exerciseId))
  )
  for (const session of sessions) {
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
  const missing = new Set<string>()
  for (const doc of docs) {
    if (!doc) continue
    for (const slug of candidateSlugs(doc)) if (slug && !map.has(slug)) missing.add(slug)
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

function prescribedRow(
  row: TemplateRow,
  exercise: Doc<'exercises'> | undefined,
  profile: DoseProfile,
  oneRepMax?: number
) {
  const exerciseId = exercise?._id ?? row.exerciseId
  const isSubstituted = exerciseId !== row.exerciseId
  return {
    ...row,
    exerciseId,
    exercise,
    ...prescribeTemplateExercise({ row, exercise, profile, oneRepMax }),
    // The selected exercise may have progressions of its own. Stop at one hop.
    isSubstituted,
    substitutedExerciseSlug: isSubstituted ? exercise?.slug : undefined,
  }
}

/** Choose once before dosing so IDs, coaching cues, units and set counts agree. */
export function dosedRows(
  template: Template,
  exercises: ReadonlyMap<string, Doc<'exercises'>>,
  profile: DoseProfile,
  maxes: Readonly<Record<string, number>> = {}
) {
  const selected = selectExercises(template.exercises, exercises, profile, template.skillLevel)
  return template.exercises.map((row, i) =>
    prescribedRow(row, selected[i], profile, maxes[selected[i]._id])
  )
}

export function savedPrescription(snapshot: Snapshot, row: TemplateRow) {
  if (isWarmupRow(row)) return
  return snapshot.prescriptions?.find((p) => p.sourceId === row.exerciseId)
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
  const snapshot = session.scalingSnapshot
  if (!snapshot) return legacyIntensityRows(rows, exercises, sessionIntensity(session), maxes)
  return rows.map((row) => {
    const saved = savedPrescription(snapshot, row)
    const exercise = exercises.get(saved?.exerciseId ?? row.exerciseId)
    const max = snapshot.prescriptions ? saved?.oneRepMax : maxes[row.exerciseId]
    return prescribedRow(row, exercise, snapshot, max)
  })
}

/** The old intensity a session without a snapshot was scaled by. */
export function sessionIntensity(
  session: Pick<Doc<'gpp_workout_sessions'>, 'targetIntensity'>
): Intensity {
  return (session.targetIntensity || 'Moderate') as Intensity
}

/** Minutes the template takes at the dose the athlete sees (the profile carries the week). */
export function dosedMinutes(
  template: Template,
  exercises: ReadonlyMap<string, Doc<'exercises'>>,
  profile: DoseProfile
): number {
  return estimateSessionMinutes(dosedRows(template, exercises, profile))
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
