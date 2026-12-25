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
import { swapsForTemplate, unloadedAtHome } from './equipmentCatalog'
import { equipmentChoices, type WorkoutEquipment } from './workoutEquipment'
import { selectExercises, ExerciseUnavailable } from './exerciseSelection'
import { isAboveLevel } from './programShape'
import { userTrainingYears } from './userPrograms'
import type { LoadFields } from './suggestedLoads'
import { shownRows } from './sessionRows'
export { loadTemplateExercises } from './exerciseSelection'

type TemplateRow = Doc<'program_templates'>['exercises'][number]

/**
 * The athlete's dose profile for a phase, as a session started now records
 * it: their program's category and age group, their years of training today
 * (their answer plus the years since), and the current dose version.
 */
export async function athleteDoseProfile(
  ctx: QueryCtx,
  userId: Id<'users'>,
  program: Pick<
    Doc<'user_programs'>,
    'gppCategoryId' | 'ageGroup' | 'intakeResponseId' | 'skillLevel'
  >,
  phase: string
): Promise<DoseProfile & { doseVersion: number }> {
  // Older reassessments updated the linked answer but left the program age stale.
  const intake = await ctx.db.get(program.intakeResponseId)
  const ageGroup = (intake?.userId === userId ? intake.ageGroup : undefined) ?? program.ageGroup
  return {
    categoryId: program.gppCategoryId,
    skillLevel: program.skillLevel,
    phase,
    ageGroup: normalizeAgeGroup(ageGroup),
    yearsOfExperience: await userTrainingYears(ctx, userId),
    doseVersion: CURRENT_DOSE_VERSION,
  }
}

type Snapshot = NonNullable<Doc<'gpp_workout_sessions'>['scalingSnapshot']>
type Template = Pick<Doc<'program_templates'>, 'exercises' | 'skillLevel'>

function prescribedRow(
  row: TemplateRow,
  exercise: Doc<'exercises'> | undefined,
  profile: DoseProfile,
  oneRepMax?: number,
  exerciseId = exercise?._id ?? row.exerciseId
) {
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
  maxes: Readonly<Record<string, number>> = {},
  equipment?: WorkoutEquipment
) {
  const level =
    profile.skillLevel && isAboveLevel({ skillLevel: profile.skillLevel }, template)
      ? profile.skillLevel
      : template.skillLevel
  const selected = selectExercises(template.exercises, exercises, profile, level)
  const warmup = template.exercises.map(isWarmupRow)
  const plan = equipment && {
    ...equipment,
    swaps: swapsForTemplate(template.exercises, equipment.swaps),
  }
  return equipmentChoices(selected, exercises, plan, warmup).map(
    ({ exercise, equipmentChange }, i) => ({
      ...prescribedRow(template.exercises[i], exercise, profile, maxes[exercise._id]),
      ...(equipmentChange && { equipmentChange }),
      // No dumbbells at Home: the lunge is done unloaded, so there is no load to pick
      ...(equipment && unloadedAtHome(exercise.slug, equipment.setup) && { isBodyweight: true }),
    })
  )
}

/** Match repeated main lifts in occurrence order. A warm-up never consumes a main lift. */
export function savedPrescriptions(snapshot: Snapshot | undefined, rows: readonly TemplateRow[]) {
  const main = [...(snapshot?.prescriptions ?? [])]
  const warmups: typeof main = [...(snapshot?.warmupPrescriptions ?? [])]
  return rows.map((row) => {
    const remaining = isWarmupRow(row) ? warmups : main
    const index = remaining.findIndex((p) => p.sourceId === row.exerciseId)
    if (index !== -1) return remaining.splice(index, 1)[0]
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

/** The suggested weight a session started with, as `suggestLoads` gave it. */
function savedLoad(saved: NonNullable<Snapshot['prescriptions']>[number] | undefined): LoadFields {
  return {
    ...(saved?.suggested && {
      targetWeight: saved.suggested.weight,
      loadSource: saved.suggested.source,
      ...(saved.suggested.from && { estimatedFrom: saved.suggested.from }),
    }),
    ...(saved?.eachHand && { eachHand: true as const }),
  }
}

/**
 * A session's rows at the dose it started with: the ones it saved. For a
 * session from before rows were saved, the template's (`rows`) at its scaling
 * snapshot's dose version, or at the old intensity scaling without a snapshot.
 * Execute, Today's paused card and the review of a finished session all read
 * this, never the dose a fresh start would get today.
 */
export function sessionDosedRows<Row extends TemplateRow>(
  session: Pick<Doc<'gpp_workout_sessions'>, 'scalingSnapshot' | 'targetIntensity' | 'rows'> &
    Partial<Pick<Doc<'gpp_workout_sessions'>, 'equipmentSetup'>>,
  rows: readonly Row[],
  exercises: ReadonlyMap<string, Doc<'exercises'>>,
  maxes: Readonly<Record<string, number>> = {}
) {
  if (session.rows) return shownRows(session.rows, exercises)
  const snapshot = session.scalingSnapshot
  if (!snapshot) return legacyIntensityRows(rows, exercises, sessionIntensity(session), maxes)
  const prescriptions = savedPrescriptions(snapshot, rows)
  return rows.map((row, index) => {
    const saved = prescriptions[index]
    const exercise = exercises.get(saved?.exerciseId ?? row.exerciseId)
    const max = snapshot.prescriptions ? saved?.oneRepMax : maxes[row.exerciseId]
    return {
      ...prescribedRow(row, exercise, snapshot, max, saved?.exerciseId),
      ...savedLoad(saved),
      ...(saved?.equipmentSkipped && { equipmentSkipped: true }),
      // The label the preview showed stays through Start, pause and review
      ...(exercise &&
        session.equipmentSetup &&
        unloadedAtHome(exercise.slug, session.equipmentSetup) && { isBodyweight: true }),
    }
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
  template: Template & Pick<Doc<'program_templates'>, 'estimatedDurationMinutes'>,
  exercises: ReadonlyMap<string, Doc<'exercises'>>,
  profile: DoseProfile,
  equipment?: WorkoutEquipment
): number {
  try {
    return estimateSessionMinutes(dosedRows(template, exercises, profile, {}, equipment))
  } catch (error) {
    // One unavailable workout must not hide the rest of the calendar. Only
    // the card's estimate falls back. Starting the workout still refuses it.
    if (error instanceof ExerciseUnavailable) return template.estimatedDurationMinutes
    throw error
  }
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
