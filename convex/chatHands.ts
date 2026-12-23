/**
 * The chat hands: what a chat connector may read and change on the athlete's
 * own program (docs/adr/0001-chat-hands-stay-inside-the-program.md).
 *
 * Every function here is internal and takes the Clerk user id that
 * convex/http.ts verified from a Clerk OAuth access token. Nothing here is
 * callable from a client, so the app's own session token cannot reach it.
 *
 * Every read, preview and write checks assistant access before any other
 * query. The athlete's yes to a change (`accepted`) is separate from it.
 */
import { internalMutation, internalQuery } from './_generated/server'
import type { MutationCtx, QueryCtx } from './_generated/server'
import { v } from 'convex/values'
import type { Id } from './_generated/dataModel'
import { athleteDayArgs } from './athleteClock'
import { slotKey } from './blockCompletion'
import {
  agreed,
  assistantAthlete,
  athlete,
  commitChange,
  commitResult,
  dayExercises,
  dayExercisesFields,
  inProgramRange,
  openSession,
  phaseValidator,
  previewChange,
  refuse,
  resolvedRows,
  slotValidator,
  statusValidator,
  type Athlete,
} from './chatHandsCore'
import { writeExerciseOrder } from './gppWorkoutSessions'
import { isPhaseUnlocked, unlockedPhasesFor } from './phaseUnlocks'
import { loadProgramCompletion } from './programCompletion'
import {
  applyWorkoutSwap,
  resolveSlotPair,
  swappedOverrides,
  todayWorkoutFor,
} from './scheduleOverrides'
import type { WorkoutSlotRef } from './scheduleOverrides'
import { mainTemplateIndices, normalizeExerciseOrder } from '../lib/executionOrder'

const emptyDay = () => ({ warmup: [], main: [] })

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
    const found = await assistantAthlete(ctx, args.clerkId)
    if (!found) return null
    const { program } = found
    return {
      phase: program.currentPhase,
      week: program.currentWeek,
      day: program.currentDay,
      skillLevel: program.skillLevel,
      categoryId: program.gppCategoryId,
      unlockedPhases: unlockedPhasesFor(program),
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
    ...dayExercisesFields,
  }),
  handler: async (ctx, args) => {
    const empty = {
      locked: false,
      templateId: null,
      name: null,
      status: 'none' as const,
      ...emptyDay(),
    }
    const found = await assistantAthlete(ctx, args.clerkId)
    if (!found) return empty
    const { user, program } = found

    if (!isPhaseUnlocked(program, args.slot.phase)) {
      return { ...empty, locked: true }
    }
    if (!inProgramRange(program, args.slot)) return empty

    const pair = await resolveSlotPair(ctx, program, args.slot, args.slot)
    const template = pair.templateA
    if (!template) return empty

    const { completion } = pair
    const completed = completion.sessionFor(args.slot)
    // Weeks can repeat a workout: an open one counts only on its own slot
    const open = completed ? null : await openSession(ctx, user)
    const openSlot = open?.templateId === template._id && completion.openSlot(open)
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
      ...dayExercises(await resolvedRows(ctx, found, template, session), undefined),
    }
  },
})

/** Today's workout through the app's own Today logic, in the athlete's saved order. */
export const readToday = internalQuery({
  args: { ...athlete, ...athleteDayArgs },
  returns: v.object({
    templateId: v.union(v.id('program_templates'), v.null()),
    name: v.union(v.string(), v.null()),
    ...dayExercisesFields,
    /** in_progress: the workout already started, even if its calendar slot was swapped since. */
    status: statusValidator,
    sessionId: v.union(v.id('gpp_workout_sessions'), v.null()),
  }),
  handler: async (ctx, args) => {
    const none = {
      templateId: null,
      name: null,
      ...emptyDay(),
      status: 'none' as const,
      sessionId: null,
    }
    const found = await assistantAthlete(ctx, args.clerkId)
    if (!found) return none
    const { user, program } = found
    const today = await todayWorkoutFor(ctx, args.clerkId, args)
    if (!today) return none

    const template = await ctx.db.get(today._id as Id<'program_templates'>)
    if (!template) return none
    // A workout left running in a phase that was locked again stays unread.
    if (!isPhaseUnlocked(program, template.phase)) return none

    const open = await openSession(ctx, user)
    const session = open?.templateId === template._id ? open : null
    // Today keeps showing a finished pick, and the last workout while a check-in is due
    const completion = await loadProgramCompletion(ctx, program)
    const done = today.slot
      ? completion.isSlotDone(today.slot)
      : completion.isWorkoutDone(template._id)
    // Today's rows as the app resolved them; a started workout reads its own saved choices.
    const rows = session ? await resolvedRows(ctx, found, template, session) : today.exercises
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
    }
  },
})

/** True when `order` lists every value of `allowed` exactly once, in any order. */
function isOrderOf(order: readonly number[], allowed: readonly number[]): boolean {
  const listed = new Set(order)
  return (
    order.length === allowed.length &&
    listed.size === allowed.length &&
    allowed.every((index) => listed.has(index))
  )
}

const reorderArgs = {
  sessionId: v.id('gpp_workout_sessions'),
  exerciseOrder: v.array(v.number()),
}

async function planReorder(
  ctx: QueryCtx,
  who: Athlete,
  args: { sessionId: Id<'gpp_workout_sessions'>; exerciseOrder: number[] }
) {
  const session = await ctx.db.get(args.sessionId)
  if (!session || session.userId !== who.user._id || session.status !== 'in_progress') {
    return refuse('no_session')
  }
  const template = await ctx.db.get(session.templateId)
  if (!template) return refuse('no_session')
  if (!isPhaseUnlocked(who.program, template.phase)) return refuse('locked')

  const expectedIndexes = mainTemplateIndices(template.exercises)
  if (!isOrderOf(args.exerciseOrder, expectedIndexes)) {
    return refuse('bad_order', { expectedIndexes })
  }
  return {
    ok: true as const,
    shown: {
      ...dayExercises(await resolvedRows(ctx, who, template, session), args.exerciseOrder),
      expectedIndexes,
    },
    state: [session.startedAt, normalizeExerciseOrder(session.exerciseOrder, template.exercises)],
    // Same shape the workout screen saves: main exercises' template indices.
    write: (ctx: MutationCtx) => writeExerciseOrder(ctx, session, args.exerciseOrder),
  }
}

export const previewReorder = internalQuery({
  args: { ...athlete, ...reorderArgs },
  handler: (ctx, args) => previewChange(ctx, 'reorder', args, planReorder),
})

export const commitReorder = internalMutation({
  args: { ...athlete, ...reorderArgs, ...agreed },
  returns: commitResult,
  handler: (ctx, args) => commitChange(ctx, 'reorder', args, planReorder),
})

const sameSlot = (a: WorkoutSlotRef, b: WorkoutSlotRef) =>
  a.phase === b.phase && a.week === b.week && a.day === b.day

const swapArgs = { slotA: slotValidator, slotB: slotValidator }

async function planSwap(
  ctx: QueryCtx,
  { user, program }: Athlete,
  { slotA, slotB }: { slotA: WorkoutSlotRef; slotB: WorkoutSlotRef }
) {
  if (sameSlot(slotA, slotB)) return refuse('same_slot')
  if (slotA.phase !== slotB.phase) return refuse('different_phases')
  if (!isPhaseUnlocked(program, slotA.phase)) return refuse('locked')
  if (!inProgramRange(program, slotA) || !inProgramRange(program, slotB)) {
    return refuse('out_of_range')
  }
  const pair = await resolveSlotPair(ctx, program, slotA, slotB)
  const { completion, existingOverride, templateA, templateB } = pair
  if (!templateA || !templateB) return refuse('empty_slot')
  if (
    completion.isSlotDone(slotA) ||
    completion.isSlotDone(slotB) ||
    !completion.keepsDone(swappedOverrides(completion, slotA, slotB))
  ) {
    return refuse('completed')
  }

  const running = await openSession(ctx, user)
  const runningTemplate = running && (await ctx.db.get(running.templateId))
  return {
    ok: true as const,
    shown: {
      slotA: { ...slotA, before: templateA.name, after: templateB.name },
      slotB: { ...slotB, before: templateB.name, after: templateA.name },
      /** A workout already started keeps running; a swap never changes it. */
      inProgressWorkout: runningTemplate?.name ?? null,
    },
    state: [existingOverride?.updatedAt, templateA._id, templateB._id],
    write: (ctx: MutationCtx) => applyWorkoutSwap(ctx, user, program, slotA, slotB),
  }
}

export const previewSwap = internalQuery({
  args: { ...athlete, ...swapArgs },
  handler: (ctx, args) => previewChange(ctx, 'swap', args, planSwap),
})

export const commitSwap = internalMutation({
  args: { ...athlete, ...swapArgs, ...agreed },
  returns: commitResult,
  handler: (ctx, args) => commitChange(ctx, 'swap', args, planSwap),
})
