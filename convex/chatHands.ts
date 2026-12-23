import { workoutEquipment } from './workoutEquipment'
/**
 * The chat hands: what a chat connector may read and change on the athlete's
 * own program (docs/adr/0001-chat-hands-stay-inside-the-program.md).
 *
 * Every function here is internal and takes the Clerk user id that
 * convex/http.ts verified from a Clerk OAuth access token. Nothing here is
 * callable from a client, so the app's own session token cannot reach it.
 *
 * Every read, preview and write starts with requireAssistantAccess, before any
 * other query. The athlete's yes to a change (`accepted`) is separate from it.
 */
import { internalMutation, internalQuery } from './_generated/server'
import type { QueryCtx } from './_generated/server'
import { v } from 'convex/values'
import type { Doc, Id } from './_generated/dataModel'
import { writeExerciseOrder } from './gppWorkoutSessions'
import {
  applyWorkoutSwap,
  resolveSlotPair,
  swappedOverrides,
  todayWorkoutFor,
} from './scheduleOverrides'
import type { WorkoutSlotRef } from './scheduleOverrides'
import {
  OMITTED_WRITES,
  TOOL_NAMES,
  isOrderOf,
  reorderVersion,
  swapVersion,
} from './chatHandsVersion'
import {
  isWarmupExercise,
  mainTemplateIndices,
  normalizeExerciseOrder,
} from '../lib/executionOrder'
import { requireAssistantAccess } from './assistantAccess'
import { athleteDayArgs } from './athleteClock'
import { athleteDoseProfile, dosedRows, loadTemplateExercises, sessionDosedRows } from './doses'
import { DEFAULT_WEEKS_PER_PHASE } from './weekMapping'
import { slotKey } from './blockCompletion'
import { loadProgramCompletion } from './programCompletion'

const phaseValidator = v.union(v.literal('GPP'), v.literal('SPP'), v.literal('SSP'))

const slotValidator = v.object({
  phase: phaseValidator,
  week: v.number(),
  day: v.number(),
})

const athlete = { clerkId: v.string() }

const writeResult = v.object({
  written: v.boolean(),
  reason: v.union(
    v.literal('ok'),
    v.literal('not_accepted'),
    v.literal('stale'),
    v.literal('no_session'),
    v.literal('bad_order'),
    v.literal('locked'),
    v.literal('different_phases'),
    v.literal('same_slot'),
    v.literal('out_of_range')
  ),
})

function unlockedPhases(program: Doc<'user_programs'>): Array<'GPP' | 'SPP' | 'SSP'> {
  const phases: Array<'GPP' | 'SPP' | 'SSP'> = ['GPP']
  if (program.sppUnlockedAt) phases.push('SPP')
  if (program.sspUnlockedAt) phases.push('SSP')
  return phases
}

/** A slot the program has: week within the phase's weeks, day from 1. */
function inProgramRange(program: Doc<'user_programs'>, slot: WorkoutSlotRef): boolean {
  const weeks = program.weeksPerPhase ?? DEFAULT_WEEKS_PER_PHASE
  return (
    Number.isInteger(slot.week) &&
    Number.isInteger(slot.day) &&
    slot.week >= 1 &&
    slot.week <= weeks &&
    slot.day >= 1
  )
}

async function programFor(ctx: QueryCtx, user: Doc<'users'>) {
  return await ctx.db
    .query('user_programs')
    .withIndex('by_user', (q) => q.eq('userId', user._id))
    .first()
}

/** The athlete past intake and their program, or null. Throws when access is off. */
async function athleteProgram(ctx: QueryCtx, clerkId: string) {
  const user = await requireAssistantAccess(ctx, clerkId)
  if (!user.intakeCompletedAt) return null
  const program = await programFor(ctx, user)
  return program ? { user, program } : null
}

const warmupItem = v.object({ exerciseId: v.id('exercises'), name: v.string() })
const mainItem = v.object({ index: v.number(), exerciseId: v.id('exercises'), name: v.string() })

type DayExercises = {
  warmup: Array<{ exerciseId: Id<'exercises'>; name: string }>
  main: Array<{ index: number; exerciseId: Id<'exercises'>; name: string }>
}

type TemplateRow = Doc<'program_templates'>['exercises'][number]
/** A template row after the app chose the exercise the athlete actually does. */
type ResolvedRow = TemplateRow & { exercise?: Doc<'exercises'> }

/**
 * The rows the athlete does, never the template's raw picks: an open
 * session's saved choices, or the exercises a start now would choose (a
 * Novice gets Box Jump where the template still says Depth Jump). Rows keep
 * template order, so template indices still address them.
 */
async function resolvedRows(
  ctx: QueryCtx,
  user: Doc<'users'>,
  program: Doc<'user_programs'>,
  template: Doc<'program_templates'>,
  session: Doc<'gpp_workout_sessions'> | null
): Promise<ResolvedRow[]> {
  if (session) {
    const exercises = await loadTemplateExercises(ctx, [template], [session])
    return sessionDosedRows(session, template.exercises, exercises)
  }
  const equipment = workoutEquipment(user, program.equipmentSetup)
  const [exercises, profile] = await Promise.all([
    loadTemplateExercises(ctx, [template], [], equipment),
    athleteDoseProfile(ctx, user._id, program, template.phase),
  ])
  return dosedRows(template, exercises, profile, {}, equipment)
}

/**
 * A day as the workout screen runs it: warm-up first, in template order and
 * never moved, then the main exercises in the athlete's saved order. `index`
 * is the template index the app stores in exerciseOrder.
 */
function dayExercises(
  rows: readonly ResolvedRow[],
  savedOrder: number[] | undefined
): DayExercises {
  const nameAt = (index: number) => rows[index].exercise?.name ?? 'Unknown exercise'
  const warmup = rows.flatMap((row, index) =>
    isWarmupExercise(row) ? [{ exerciseId: row.exerciseId, name: nameAt(index) }] : []
  )
  const main = normalizeExerciseOrder(savedOrder, rows).map((index) => ({
    index,
    exerciseId: rows[index].exerciseId,
    name: nameAt(index),
  }))
  return { warmup, main }
}

const emptyDay = (): DayExercises => ({ warmup: [], main: [] })

/** none: no workout there. finished: done for where the athlete is now, so not one to offer again. */
const statusValidator = v.union(
  v.literal('none'),
  v.literal('not_started'),
  v.literal('in_progress'),
  v.literal('finished')
)

async function inProgressSession(
  ctx: QueryCtx,
  user: Doc<'users'>,
  templateId: Id<'program_templates'>
) {
  const sessions = await ctx.db
    .query('gpp_workout_sessions')
    .withIndex('by_user_status', (q) => q.eq('userId', user._id).eq('status', 'in_progress'))
    .collect()
  return sessions.find((row) => row.templateId === templateId) ?? null
}

export const listTools = internalQuery({
  args: {},
  returns: v.object({
    tools: v.array(v.string()),
    omittedWrites: v.array(v.string()),
  }),
  handler: async () => ({
    tools: [...TOOL_NAMES],
    omittedWrites: [...OMITTED_WRITES],
  }),
})

export const readProgram = internalQuery({
  args: athlete,
  returns: v.union(
    v.null(),
    v.object({
      phase: phaseValidator,
      week: v.number(),
      day: v.number(),
      skillLevel: v.union(v.literal('Novice'), v.literal('Moderate'), v.literal('Advanced')),
      categoryId: v.number(),
      unlockedPhases: v.array(phaseValidator),
    })
  ),
  handler: async (ctx, args) => {
    const found = await athleteProgram(ctx, args.clerkId)
    if (!found) return null
    const { program } = found
    return {
      phase: program.currentPhase,
      week: program.currentWeek,
      day: program.currentDay,
      skillLevel: program.skillLevel,
      categoryId: program.gppCategoryId,
      unlockedPhases: unlockedPhases(program),
    }
  },
})

export const readDay = internalQuery({
  args: { ...athlete, slot: slotValidator },
  returns: v.object({
    locked: v.boolean(),
    templateId: v.union(v.id('program_templates'), v.null()),
    name: v.union(v.string(), v.null()),
    status: statusValidator,
    warmup: v.array(warmupItem),
    main: v.array(mainItem),
  }),
  handler: async (ctx, args) => {
    const empty = {
      locked: false,
      templateId: null,
      name: null,
      status: 'none' as const,
      ...emptyDay(),
    }
    const found = await athleteProgram(ctx, args.clerkId)
    if (!found) return empty
    const { user, program } = found

    if (!unlockedPhases(program).includes(args.slot.phase)) {
      return { ...empty, locked: true }
    }
    if (!inProgramRange(program, args.slot)) return empty

    const pair = await resolveSlotPair(ctx, program, args.slot, args.slot)
    const template = pair.templateA
    if (!template) return empty

    const { completion } = pair
    const completed = completion.sessionFor(args.slot)
    // Weeks can repeat a workout: an open one counts only on its own slot
    const open = completed ? null : await inProgressSession(ctx, user, template._id)
    const openSlot = open && completion.openSlot(open)
    const session = completed?.scalingSnapshot?.prescriptions
      ? completed
      : openSlot && slotKey(openSlot) === slotKey(args.slot)
        ? open
        : null
    return {
      locked: false,
      templateId: template._id,
      name: template.name,
      status: completed
        ? ('finished' as const)
        : session
          ? ('in_progress' as const)
          : ('not_started' as const),
      ...dayExercises(await resolvedRows(ctx, user, program, template, session), undefined),
    }
  },
})

/** Today's workout through the app's own Today logic, in the athlete's saved order. */
export const readToday = internalQuery({
  args: { ...athlete, ...athleteDayArgs },
  returns: v.object({
    templateId: v.union(v.id('program_templates'), v.null()),
    name: v.union(v.string(), v.null()),
    warmup: v.array(warmupItem),
    main: v.array(mainItem),
    /** in_progress: the workout already started, even if its calendar slot was swapped since. */
    status: statusValidator,
    sessionId: v.union(v.id('gpp_workout_sessions'), v.null()),
    version: v.union(v.string(), v.null()),
  }),
  handler: async (ctx, args) => {
    const none = {
      templateId: null,
      name: null,
      ...emptyDay(),
      status: 'none' as const,
      sessionId: null,
      version: null,
    }
    const user = await requireAssistantAccess(ctx, args.clerkId)
    const today = await todayWorkoutFor(ctx, args.clerkId, args)
    if (!today) return none

    const template = await ctx.db.get(today._id as Id<'program_templates'>)
    if (!template) return none
    // A workout left running in a phase that was locked again stays unread.
    const program = await programFor(ctx, user)
    if (!program || !unlockedPhases(program).includes(template.phase)) return none

    const session = await inProgressSession(ctx, user, template._id)
    // Today keeps showing a finished pick, and the last workout while a check-in is due
    const completion = await loadProgramCompletion(ctx, program)
    const done = today.slot
      ? completion.isSlotDone(today.slot)
      : completion.isWorkoutDone(template._id)
    // Today's rows as the app resolved them; a started workout reads its own saved choices.
    const rows = session
      ? await resolvedRows(ctx, user, program, template, session)
      : today.exercises
    return {
      templateId: template._id,
      name: template.name,
      ...dayExercises(rows, session?.exerciseOrder),
      status: session
        ? ('in_progress' as const)
        : done
          ? ('finished' as const)
          : ('not_started' as const),
      sessionId: session?._id ?? null,
      version: session
        ? reorderVersion(
            normalizeExerciseOrder(session.exerciseOrder, template.exercises),
            session.startedAt
          )
        : null,
    }
  },
})

export const previewReorder = internalQuery({
  args: {
    ...athlete,
    sessionId: v.id('gpp_workout_sessions'),
    exerciseOrder: v.array(v.number()),
  },
  returns: v.object({
    version: v.union(v.string(), v.null()),
    warmup: v.array(warmupItem),
    main: v.array(mainItem),
    valid: v.boolean(),
    /** Every main exercise's index, each to be listed once in a valid order. */
    expectedIndexes: v.array(v.number()),
  }),
  handler: async (ctx, args) => {
    const empty = { version: null, ...emptyDay(), valid: false, expectedIndexes: [] as number[] }
    const user = await requireAssistantAccess(ctx, args.clerkId)
    const session = await ctx.db.get(args.sessionId)
    if (!session || session.userId !== user._id || session.status !== 'in_progress') {
      return empty
    }

    const template = await ctx.db.get(session.templateId)
    if (!template) return empty
    const program = await programFor(ctx, user)
    if (!program || !unlockedPhases(program).includes(template.phase)) return empty

    const expectedIndexes = mainTemplateIndices(template.exercises)
    const valid = isOrderOf(args.exerciseOrder, expectedIndexes)
    const rows = await resolvedRows(ctx, user, program, template, session)
    const day = dayExercises(rows, valid ? args.exerciseOrder : undefined)
    return {
      expectedIndexes,
      version: reorderVersion(
        normalizeExerciseOrder(session.exerciseOrder, template.exercises),
        session.startedAt
      ),
      warmup: day.warmup,
      main: valid ? day.main : [],
      valid,
    }
  },
})

export const commitReorder = internalMutation({
  args: {
    ...athlete,
    sessionId: v.id('gpp_workout_sessions'),
    exerciseOrder: v.array(v.number()),
    version: v.string(),
    accepted: v.boolean(),
  },
  returns: writeResult,
  handler: async (ctx, args) => {
    const user = await requireAssistantAccess(ctx, args.clerkId)
    const session = await ctx.db.get(args.sessionId)
    if (!session || session.userId !== user._id || session.status !== 'in_progress') {
      return { written: false, reason: 'no_session' as const }
    }

    const template = await ctx.db.get(session.templateId)
    const program = await programFor(ctx, user)
    if (template && (!program || !unlockedPhases(program).includes(template.phase))) {
      return { written: false, reason: 'locked' as const }
    }
    if (!template || !isOrderOf(args.exerciseOrder, mainTemplateIndices(template.exercises))) {
      return { written: false, reason: 'bad_order' as const }
    }

    if (!args.accepted) {
      return { written: false, reason: 'not_accepted' as const }
    }

    const current = reorderVersion(
      normalizeExerciseOrder(session.exerciseOrder, template.exercises),
      session.startedAt
    )
    if (current !== args.version) {
      return { written: false, reason: 'stale' as const }
    }

    // Same shape the workout screen saves: main exercises' template indices.
    await writeExerciseOrder(ctx, session, args.exerciseOrder)
    return { written: true, reason: 'ok' as const }
  },
})

const swapSide = v.object({
  phase: phaseValidator,
  week: v.number(),
  day: v.number(),
  before: v.union(v.string(), v.null()),
  after: v.union(v.string(), v.null()),
})

const swapReason = v.union(
  v.literal('ok'),
  v.literal('no_program'),
  v.literal('same_slot'),
  v.literal('different_phases'),
  v.literal('locked'),
  v.literal('empty_slot'),
  v.literal('completed'),
  v.literal('out_of_range')
)

const sameSlot = (a: WorkoutSlotRef, b: WorkoutSlotRef) =>
  a.phase === b.phase && a.week === b.week && a.day === b.day

// A completed workout can invalidate a preview without changing the schedule.
async function swapState(
  ctx: QueryCtx,
  program: Doc<'user_programs'>,
  slotA: WorkoutSlotRef,
  slotB: WorkoutSlotRef
) {
  const { completion, existingOverride, templateA, templateB } = await resolveSlotPair(
    ctx,
    program,
    slotA,
    slotB
  )
  if (!templateA || !templateB) return null
  const completed =
    completion.isSlotDone(slotA) ||
    completion.isSlotDone(slotB) ||
    !completion.keepsDone(swappedOverrides(completion, slotA, slotB))
  return {
    templateA,
    templateB,
    version: completed
      ? null
      : swapVersion(existingOverride?.updatedAt ?? null, templateA._id, templateB._id),
  }
}

export const previewSwap = internalQuery({
  args: { ...athlete, slotA: slotValidator, slotB: slotValidator },
  returns: v.object({
    valid: v.boolean(),
    reason: swapReason,
    version: v.union(v.string(), v.null()),
    slotA: swapSide,
    slotB: swapSide,
    /** A workout already started keeps running; a swap never changes it. */
    inProgressWorkout: v.union(v.string(), v.null()),
  }),
  handler: async (ctx, args) => {
    const side = (
      slot: WorkoutSlotRef,
      before: string | null = null,
      after: string | null = null
    ) => ({
      ...slot,
      before,
      after,
    })
    const refuse = (
      reason:
        | 'no_program'
        | 'same_slot'
        | 'different_phases'
        | 'locked'
        | 'empty_slot'
        | 'completed'
        | 'out_of_range'
    ) => ({
      valid: false,
      reason,
      version: null,
      slotA: side(args.slotA),
      slotB: side(args.slotB),
      inProgressWorkout: null,
    })

    const found = await athleteProgram(ctx, args.clerkId)
    if (!found) return refuse('no_program')
    const { user, program } = found

    if (sameSlot(args.slotA, args.slotB)) return refuse('same_slot')
    if (args.slotA.phase !== args.slotB.phase) return refuse('different_phases')
    if (!unlockedPhases(program).includes(args.slotA.phase)) return refuse('locked')
    if (!inProgramRange(program, args.slotA) || !inProgramRange(program, args.slotB))
      return refuse('out_of_range')

    const state = await swapState(ctx, program, args.slotA, args.slotB)
    if (!state) return refuse('empty_slot')
    if (state.version === null) return refuse('completed')
    const { templateA, templateB, version } = state

    const running = await ctx.db
      .query('gpp_workout_sessions')
      .withIndex('by_user_status', (q) => q.eq('userId', user._id).eq('status', 'in_progress'))
      .first()
    const runningTemplate = running ? await ctx.db.get(running.templateId) : null

    return {
      valid: true,
      reason: 'ok' as const,
      version,
      slotA: side(args.slotA, templateA.name, templateB.name),
      slotB: side(args.slotB, templateB.name, templateA.name),
      inProgressWorkout: runningTemplate?.name ?? null,
    }
  },
})

export const commitSwap = internalMutation({
  args: {
    ...athlete,
    slotA: slotValidator,
    slotB: slotValidator,
    version: v.string(),
    accepted: v.boolean(),
  },
  returns: writeResult,
  handler: async (ctx, args) => {
    const found = await athleteProgram(ctx, args.clerkId)
    if (!found) {
      return { written: false, reason: 'no_session' as const }
    }
    const { user, program } = found

    if (sameSlot(args.slotA, args.slotB)) {
      return { written: false, reason: 'same_slot' as const }
    }
    if (args.slotA.phase !== args.slotB.phase) {
      return { written: false, reason: 'different_phases' as const }
    }
    if (!unlockedPhases(program).includes(args.slotA.phase)) {
      return { written: false, reason: 'locked' as const }
    }
    if (!inProgramRange(program, args.slotA) || !inProgramRange(program, args.slotB)) {
      return { written: false, reason: 'out_of_range' as const }
    }

    if (!args.accepted) {
      return { written: false, reason: 'not_accepted' as const }
    }

    const state = await swapState(ctx, program, args.slotA, args.slotB)
    if (!state) return { written: false, reason: 'no_session' as const }
    if (state.version !== args.version) {
      return { written: false, reason: 'stale' as const }
    }

    await applyWorkoutSwap(ctx, user, program, args.slotA, args.slotB)
    return { written: true, reason: 'ok' as const }
  },
})
