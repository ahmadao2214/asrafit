/**
 * What every assistant tool is built on: the permission check, the athlete's
 * program and rows, and the one path a change takes (see `previewChange` and
 * `commitChange`).
 */
import { v } from 'convex/values'
import type { Doc } from './_generated/dataModel'
import type { MutationCtx, QueryCtx } from './_generated/server'
import { requireAssistantAccess } from './assistantAccess'
import type { AthleteDay } from './athleteClock'
import { slotKey } from './blockCompletion'
import {
  athleteDoseProfile,
  dosedRows,
  loadMaxes,
  loadPlace,
  loadTemplateExercises,
  sessionDosedRows,
} from './doses'
import { suggestLoads, type LoadFields } from './suggestedLoads'
import { isLoggedSet, reviewedLifts } from './gppWorkoutSessions'
import { draftIn } from './draftStore'
import { estimateSessionMinutes } from './intensityScaling'
import type { ProgramCompletion } from './programCompletion'
import type { WorkoutSlotRef } from './scheduleOverrides'
import { planToReach } from './gearFit'
import { fingerprintOf } from './trainingDaysChange'
import { startWeekOf } from './startPlan'
import type { EquipmentChange } from './workoutEquipment'
import { inProgram, parseDate } from './trainingDays'
import { templateWeekAt } from './weekPlan'
import { draftedWorkout, libraryRack, loadLibrary, sourceOf } from './workoutDrafts'
import { normalizeExerciseOrder } from '../lib/executionOrder'
import { warmupExercises } from '../lib/workoutExecution'
import { plannedMinutes } from '../lib/workoutMinutes'
import { normalizeEquipmentSetup, presetOf, type EquipmentSetup } from '../lib/trainingEquipment'

export const phaseValidator = v.union(v.literal('GPP'), v.literal('SPP'), v.literal('SSP'))

export const slotValidator = v.object({
  phase: phaseValidator,
  week: v.number(),
  day: v.number(),
})

/** Set by convex/http.ts from the verified sign-in, never by the assistant. */
export const athlete = { clerkId: v.string() }

/** What every save takes beside the arguments its preview had. */
export const agreed = { version: v.string(), accepted: v.boolean() }

export type Athlete = { user: Doc<'users'>; program: Doc<'user_programs'> }

/** The athlete past intake and their program, or null. Throws when access is off. */
export async function assistantAthlete(ctx: QueryCtx, clerkId: string): Promise<Athlete | null> {
  const user = await requireAssistantAccess(ctx, clerkId)
  if (!user.intakeCompletedAt) return null
  const program = await ctx.db
    .query('user_programs')
    .withIndex('by_user', (q) => q.eq('userId', user._id))
    .first()
  return program ? { user, program } : null
}

/** A slot the athlete's own days plan: the catalog holds seven days for every week. */
export const hasSlot = (
  { program }: Athlete,
  completion: ProgramCompletion,
  slot: WorkoutSlotRef
) =>
  Number.isInteger(slot.week) &&
  Number.isInteger(slot.day) &&
  inProgram(program, completion.intake, slot)

// ─────────────────────────────────────────────────────────────────────────────
// CHANGES
// ─────────────────────────────────────────────────────────────────────────────

/**
 * A change worked out from the data as it is now. `shown` is what the athlete
 * reads before their yes; `state` is anything else it depends on. Both are in
 * the version, so if either differs at the save, nothing is saved.
 */
type Planned<Shown extends object = object> =
  | { ok: false; reason: string; shown?: object }
  | {
      ok: true
      shown: Shown
      state?: unknown
      write: (ctx: MutationCtx) => Promise<unknown>
    }

export type PlanChange<Args, Shown extends object = object> = (
  ctx: QueryCtx,
  athlete: Athlete,
  args: Args
) => Promise<Planned<Shown>>

export const refuse = (reason: string, shown?: object) => ({ ok: false as const, reason, shown })

/** Object keys sorted, so the order a client sends them in doesn't matter. */
const inKeyOrder = (_: string, value: unknown) =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1)))
    : value

function versionOf(
  tool: string,
  { program }: Athlete,
  args: object,
  plan: Extract<Planned, { ok: true }>
): string {
  const covered = [tool, program._id, args, plan.shown, plan.state]
  return fingerprintOf(JSON.stringify(covered, inKeyOrder))
}

/** Shows what a change would do. Saves nothing. */
export async function previewChange<Args extends { clerkId: string }, Shown extends object>(
  ctx: QueryCtx,
  tool: string,
  { clerkId, ...args }: Args,
  plan: PlanChange<Omit<Args, 'clerkId'>, Shown>
): Promise<{ valid: boolean; reason: string; version: string | null } & Partial<Shown>> {
  const found = await assistantAthlete(ctx, clerkId)
  const planned = found ? await plan(ctx, found, args) : refuse('no_program')
  if (!planned.ok) {
    const shown = planned.shown as Partial<Shown> | undefined
    return { valid: false, reason: planned.reason, version: null, ...shown! }
  }
  const version = versionOf(tool, found!, args, planned)
  return { valid: true, reason: 'ok', version, ...planned.shown }
}

/**
 * The only way an assistant saves anything: permission, then the athlete's
 * yes, then the version of the preview they said yes to.
 */
export async function commitChange<
  Args extends { clerkId: string; version: string; accepted: boolean },
>(
  ctx: MutationCtx,
  tool: string,
  { clerkId, version, accepted, ...args }: Args,
  plan: PlanChange<Omit<Args, 'clerkId' | 'version' | 'accepted'>>
) {
  const found = await assistantAthlete(ctx, clerkId)
  const refused = (reason: string) => ({ written: false, reason })
  if (!accepted) return refused('not_accepted')
  const planned = found ? await plan(ctx, found, args) : refuse('no_program')
  if (!planned.ok) return refused(planned.reason)
  if (versionOf(tool, found!, args, planned) !== version) return refused('stale')
  await planned.write(ctx)
  return { written: true, reason: 'ok' }
}

export const commitResult = v.object({ written: v.boolean(), reason: v.string() })

// ─────────────────────────────────────────────────────────────────────────────
// ROWS
// ─────────────────────────────────────────────────────────────────────────────

const REASONS = {
  missing: 'missing gear',
  light: 'their weights are too light',
  heavy: 'their weights are too heavy',
  pair: 'it needs two of a weight',
} as const satisfies Record<EquipmentChange['why'], string>

const rowFields = {
  exerciseId: v.id('exercises'),
  name: v.string(),
  sets: v.number(),
  reps: v.string(),
  /** Any number between these, for a weight that isn't the planned one or for none. */
  repsRange: v.union(v.null(), v.object({ least: v.number(), most: v.number() })),
  targetWeightLb: v.union(v.number(), v.null()),
  /** What the plan wants, where none of their own weights is that. */
  plannedWeightLb: v.union(v.number(), v.null()),
  /** The weight is a guess from another lift's max, not one the athlete has lifted. */
  targetWeightIsEstimate: v.boolean(),
  /** The weight is one dumbbell's, with one in each hand. */
  weightIsEachHand: v.boolean(),
  /** What the athlete lacks for the plan's exercise, and whether this one replaced it. */
  equipmentChange: v.union(
    v.null(),
    v.object({
      original: v.string(),
      missing: v.array(v.string()),
      reason: v.string(),
      replaced: v.boolean(),
    })
  ),
}
export const dayExercisesFields = {
  warmup: v.array(v.object(rowFields)),
  main: v.array(v.object({ index: v.number(), ...rowFields })),
}

/** A template row at the dose the athlete gets, with the exercise the app chose for them. */
type DosedRow = Doc<'program_templates'>['exercises'][number] & {
  exercise?: Doc<'exercises'>
  scaledSets: number
  scaledReps: string
  isBodyweight: boolean
  equipmentChange?: EquipmentChange
} & LoadFields

/**
 * The rows the athlete does, never the template's raw picks: a session's
 * saved choices, or the exercises a start now would choose (a Novice gets Box
 * Jump where the template still says Depth Jump), at the sets of the slot's
 * own week. Rows keep template order, so template indices still address them.
 * `weights: false` leaves out the suggested weights, which read back through
 * the athlete's finished workouts, for a caller that doesn't show them.
 */
export async function resolvedRows(
  ctx: QueryCtx,
  { user, program }: Athlete,
  template: Doc<'program_templates'>,
  {
    session,
    templateWeek,
    weights = true,
  }: {
    session?: Doc<'gpp_workout_sessions'> | null
    templateWeek: number | undefined
    weights?: boolean
  }
): Promise<DosedRow[]> {
  if (session) {
    const [exercises, maxes] = await Promise.all([
      loadTemplateExercises(ctx, [template], [session]),
      session.scalingSnapshot?.prescriptions ? {} : loadMaxes(ctx, user._id),
    ])
    return sessionDosedRows(session, template.exercises, exercises, maxes)
  }
  const [profile, maxes] = await Promise.all([
    athleteDoseProfile(ctx, user._id, program, template.phase),
    loadMaxes(ctx, user._id),
  ])
  const { equipment, exercises } = await loadPlace(ctx, {
    user,
    homeWeights: program.homeWeights,
    templates: [template],
    setup: program.equipmentSetup,
    maxes,
  })
  const rows = dosedRows(template, exercises, { ...profile, templateWeek }, maxes, equipment)
  return weights ? suggestLoads(ctx, user._id, rows, profile, maxes, equipment) : rows
}

/**
 * A slot's workout as the app shows it. One not started yet has the sets a
 * start now would give, and the changes the athlete made to it (`drafted`).
 */
export async function slotRows(
  ctx: QueryCtx,
  who: Athlete,
  completion: ProgramCompletion,
  slot: WorkoutSlotRef,
  { template, session, status }: Omit<NonNullable<ReturnType<typeof workoutOn>>, 'done'>,
  {
    day,
    weights = true,
    library = () => loadLibrary(ctx),
  }: {
    day: AthleteDay
    weights?: boolean
    /** For a caller with many slots: loads it once. */
    library?: () => ReturnType<typeof loadLibrary>
  }
) {
  const { user, program } = who
  const held = completion.slotHolding(slot, template._id)
  const starts = status === 'not_started' && held
  const templateWeek = starts
    ? startWeekOf(program, completion, day, held)
    : templateWeekAt(program, { phase: template.phase, week: slot.week })
  const saved = starts ? await draftIn(ctx, program, held, template) : null
  if (saved) {
    const [profile, exercises, maxes] = await Promise.all([
      athleteDoseProfile(ctx, user._id, program, template.phase),
      library(),
      loadMaxes(ctx, user._id),
    ])
    const source = sourceOf({
      user,
      template,
      profile: { ...profile, templateWeek },
      library: exercises,
      program,
      maxes,
      rack: await libraryRack(ctx, { user, program, library: exercises, maxes }),
    })
    const drafted = draftedWorkout(source, saved)
    if (drafted) {
      const { rows, minutes, setup } = drafted
      return {
        rows: weights
          ? await suggestLoads(ctx, user._id, rows, source.profile, maxes, drafted)
          : rows,
        minutes,
        setup,
        drafted: { ...drafted, saved },
      }
    }
  }
  const rows = await resolvedRows(ctx, who, template, { session, templateWeek, weights })
  return {
    rows,
    minutes: plannedMinutes({ estimatedDurationMinutes: estimateSessionMinutes(rows) }),
    setup: session ? session.equipmentSetup : program.equipmentSetup,
    drafted: null,
  }
}

function repsRangeOf({ scaledReps, repsTo, repsFrom }: DosedRow) {
  const reps = parseInt(scaledReps, 10)
  return repsTo || repsFrom ? { least: repsFrom ?? reps, most: repsTo ?? reps } : null
}
/** What the row works up to, as the screen says it. */
const plannedWeightOf = ({ ownedFit, targetWeight, isBodyweight }: DosedRow) => {
  const plan = ownedFit && !isBodyweight ? planToReach(ownedFit) : undefined
  return plan === targetWeight ? null : (plan ?? null)
}

/**
 * A day as the workout screen runs it: warm-up first, in template order and
 * never moved, then the main exercises in the athlete's saved order. `index`
 * is the template index the app stores in exerciseOrder.
 */
export function dayExercises(rows: readonly DosedRow[], savedOrder: number[] | undefined) {
  const shown = (row: DosedRow) => ({
    exerciseId: row.exerciseId,
    name: row.exercise?.name ?? 'Unknown exercise',
    sets: row.scaledSets,
    reps: row.scaledReps,
    repsRange: repsRangeOf(row),
    plannedWeightLb: plannedWeightOf(row),
    targetWeightLb: (!row.isBodyweight && row.targetWeight) || null,
    // A weight they own is a real one to pick up, not a guess
    targetWeightIsEstimate: !row.isBodyweight && row.loadSource === 'estimate' && !row.ownedFit,
    weightIsEachHand: !row.isBodyweight && row.eachHand === true,
    equipmentChange: row.equipmentChange
      ? {
          original: row.equipmentChange.sourceName,
          missing: row.equipmentChange.missing,
          reason: REASONS[row.equipmentChange.why],
          replaced: !row.equipmentChange.restored && !!row.equipmentChange.replacementName,
        }
      : null,
  })
  return {
    warmup: warmupExercises(rows).map(shown),
    main: normalizeExerciseOrder(savedOrder, rows).map((index) => ({
      index,
      ...shown(rows[index]),
    })),
  }
}

export const setupValidator = v.object({
  setup: v.union(v.literal('gym'), v.literal('home'), v.literal('bodyweight')),
  gear: v.array(v.string()),
})

/** The equipment choice in the app's own three words. */
export function setupShown(raw: EquipmentSetup | undefined) {
  const setup = normalizeEquipmentSetup(raw)
  return { setup: presetOf(setup), gear: setup.gear }
}

/** Training days by name: an assistant miscounts them as numbers. */
export const WEEKDAYS = [
  'sunday',
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
] as const

export const weekdayOf = (date: string) => WEEKDAYS[parseDate(date).getDay()]

const loggedSet = v.object({
  reps: v.optional(v.number()),
  seconds: v.optional(v.number()),
  weightLb: v.optional(v.number()),
  rpe: v.optional(v.number()),
})
export const loggedValidator = v.array(
  v.object({
    exerciseId: v.id('exercises'),
    name: v.string(),
    prescribedSets: v.number(),
    prescribedReps: v.string(),
    sets: v.array(loggedSet),
  })
)

/** What the athlete logged, as the app's review lists it. Their typed notes stay out. */
export async function loggedLifts(ctx: QueryCtx, session: Doc<'gpp_workout_sessions'>) {
  const lifts = await reviewedLifts(ctx, session, await ctx.db.get(session.templateId))
  return lifts.map((lift) => ({
    exerciseId: lift.exerciseId,
    name: lift.exerciseName,
    prescribedSets: lift.prescribedSets,
    prescribedReps: lift.prescribedReps,
    sets: lift.sets.filter(isLoggedSet).map((set) => ({
      // Older holds saved their seconds as reps
      reps: lift.loggedInSeconds ? undefined : set.repsCompleted,
      seconds: set.durationSeconds ?? (lift.loggedInSeconds && set.repsCompleted),
      weightLb: set.weight,
      rpe: set.rpe,
    })),
  }))
}

/** none: no workout there. finished: done for where the athlete is now, so not one to offer again. */
export const statusValidator = v.union(
  v.literal('none'),
  v.literal('not_started'),
  v.literal('in_progress'),
  v.literal('finished')
)

/**
 * The workout on a slot, its status, and the session whose own choices it
 * shows. Weeks can repeat a workout: an open one counts only on its own slot.
 */
export function workoutOn(
  completion: ProgramCompletion,
  slot: WorkoutSlotRef,
  open: Doc<'gpp_workout_sessions'> | null
) {
  const template = completion.workoutAt(slot)
  if (!template) return null
  const done = completion.lastSessionFor(slot)
  const openSlot = open?.templateId === template._id && completion.openSlot(open)
  const running = !done && openSlot && slotKey(openSlot) === slotKey(slot) ? open : null
  return {
    template,
    done,
    // One finished before sessions saved their choices shows the plan's rows
    session: done?.scalingSnapshot?.prescriptions ? done : running,
    status: done
      ? ('finished' as const)
      : running
        ? ('in_progress' as const)
        : ('not_started' as const),
  }
}

/** The athlete's open workout, paused ones included. */
export const openSession = (ctx: QueryCtx, user: Doc<'users'>) =>
  ctx.db
    .query('gpp_workout_sessions')
    .withIndex('by_user_status', (q) => q.eq('userId', user._id).eq('status', 'in_progress'))
    .first()
