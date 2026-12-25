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
  getDoseKind,
  isBodyweightExercise,
  normalizeAgeGroup,
  isWarmupRow,
  prescribeTemplateExercise,
  scaleRepsOrDuration,
  type DoseProfile,
  type Intensity,
} from './intensityScaling'
import { swapsForTemplate, unloadedAtHome } from './equipmentCatalog'
import {
  equipmentChoices,
  workoutEquipment,
  type EquipmentChange,
  type WorkoutEquipment,
} from './workoutEquipment'
import {
  allowsAdvanced,
  ExerciseUnavailable,
  loadTemplateExercises,
  selectExercises,
} from './exerciseSelection'
import { changeExercises } from './fitRows'
import { bodyweightRange, type RepsRange } from './gearFit'
import { hasWeightsAt, type HomeWeights } from './homeWeights'
import { movementPatternOf } from './movementPatterns'
import { isAboveLevel } from './programShape'
import { userTrainingYears } from './userPrograms'
import { loadRack, rackAt, type LoadFields } from './suggestedLoads'
import { shownRows } from './sessionRows'
import type { EquipmentSetup } from '../lib/trainingEquipment'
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

const WEIGHTS = ['barbell', 'trap_bar', 'dumbbell', 'kettlebell', 'cable_machine']
const PUSHES: readonly (string | undefined)[] = ['horizontal_push', 'vertical_push']
const STRENGTH = [...PUSHES, 'knee', 'hip', 'horizontal_pull', 'vertical_pull']
const isStrength = (exercise: Doc<'exercises'>) =>
  STRENGTH.includes(movementPatternOf(exercise.slug)) && getDoseKind(exercise) !== 'explosive'

/** Something to put hands or feet on. */
const SUPPORTS = ['bodyweight', 'bench', 'wall']
/** A push-up with its feet on a bench is dosed as a press, and has no weight to pick. */
const hasNoWeight = (exercise: Doc<'exercises'>) =>
  PUSHES.includes(movementPatternOf(exercise.slug)) &&
  getDoseKind(exercise) !== 'explosive' &&
  !!exercise.equipment?.includes('bodyweight') &&
  exercise.equipment.every((item) => SUPPORTS.includes(item))

type DoseInput = Parameters<typeof prescribeTemplateExercise>[0]

/** An exercise's dose for one athlete, in one row. */
export function exerciseDose(input: DoseInput & { exercise: Doc<'exercises'> | undefined }) {
  const dose = prescribeTemplateExercise(input)
  const { exercise, row } = input
  return exercise && !isWarmupRow(row) && hasNoWeight(exercise)
    ? { ...dose, isBodyweight: true }
    : dose
}

/** A lunge with no dumbbells here is done unloaded: there is no load to pick, and more reps. */
export const unloadedHere = <
  R extends { exercise?: Doc<'exercises'>; scaledReps: string; section?: string; notes?: string },
>(
  row: R,
  setup: EquipmentSetup
): R & RepsRange =>
  row.exercise && !isWarmupRow(row) && unloadedAtHome(row.exercise.slug, setup)
    ? { ...row, isBodyweight: true, ...bodyweightRange(row.scaledReps) }
    : row

/** More reps for a bodyweight exercise done in place of a weighted one. */
function standInRange(
  row: { exercise?: Doc<'exercises'>; isBodyweight: boolean; scaledReps: string },
  source: Doc<'exercises'>
) {
  const { exercise, isBodyweight, scaledReps } = row
  const isStandIn =
    isBodyweight &&
    !!exercise &&
    isStrength(exercise) &&
    isStrength(source) &&
    !!source.equipment?.some((item) => WEIGHTS.includes(item))
  return isStandIn ? bodyweightRange(scaledReps) : {}
}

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
    ...exerciseDose({ row, exercise, profile, oneRepMax }),
    // The selected exercise may have progressions of its own. Stop at one hop.
    isSubstituted,
    substitutedExerciseSlug: isSubstituted ? exercise?.slug : undefined,
  }
}

/** A row as dosed for one athlete in one place, before it has a weight. */
export type DosedRow = ReturnType<typeof prescribedRow> &
  RepsRange & { equipmentChange?: EquipmentChange }

/**
 * Choose once before dosing so IDs, coaching cues, units and set counts agree.
 * `was`: by row, what stood there before the athlete's own weights changed it.
 */
export function fittedRows(
  template: Template,
  exercises: ReadonlyMap<string, Doc<'exercises'>>,
  profile: DoseProfile,
  maxes: Readonly<Record<string, number>> = {},
  equipment?: WorkoutEquipment
): { rows: DosedRow[]; was: readonly (DosedRow | undefined)[] } {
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
  const doseOf = (i: number, exercise: Doc<'exercises'>): DosedRow => {
    const row = prescribedRow(template.exercises[i], exercise, profile, maxes[exercise._id])
    return equipment ? unloadedHere(row, equipment.setup) : row
  }
  const rows = equipmentChoices(selected, exercises, plan, warmup).map(
    ({ exercise, equipmentChange }, i): DosedRow => {
      const row = doseOf(i, exercise)
      return {
        ...row,
        ...(plan?.setup.mode === 'home' && !warmup[i] && standInRange(row, selected[i])),
        ...(equipmentChange && { equipmentChange }),
      }
    }
  )
  const rack = plan && rackAt(plan)
  if (!rack) return { rows, was: [] }
  return changeExercises(rows, {
    rack,
    equipment: plan,
    exercises,
    profile,
    allowAdvanced: allowsAdvanced(profile, level),
    doseOf,
  })
}

export const dosedRows = (...from: Parameters<typeof fittedRows>) => fittedRows(...from).rows

/**
 * Where these workouts are done, and the catalogue entries their rows can need
 * there. Every caller that builds rows from a template loads both here, so none
 * can leave out the athlete's own weights.
 */
export async function loadPlace(
  ctx: QueryCtx,
  {
    user,
    homeWeights,
    templates,
    sessions,
    setup,
    restoreIndices,
    maxes,
  }: {
    user: Doc<'users'>
    homeWeights: HomeWeights | undefined
    templates: readonly Pick<Doc<'program_templates'>, 'exercises'>[]
    /** Sessions whose saved exercises are needed too. */
    sessions?: Parameters<typeof loadTemplateExercises>[2]
    setup: EquipmentSetup | undefined
    restoreIndices?: readonly number[]
    maxes: Readonly<Record<string, number>>
  }
) {
  const place = workoutEquipment(user, setup, restoreIndices)
  const owned = hasWeightsAt(place.setup, homeWeights) ? homeWeights : undefined
  const exercises = await loadTemplateExercises(ctx, templates, sessions, place, !!owned)
  const rack = await loadRack(ctx, user._id, owned, new Set(exercises.values()), maxes)
  return { equipment: { ...place, rack }, exercises }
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
