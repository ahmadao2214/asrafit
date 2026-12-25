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
import { athleteDate, athleteDayArgs, athleteToday, isoDate, type AthleteDay } from './athleteClock'
import {
  agreed,
  assistantAthlete,
  athlete,
  commitChange,
  commitResult,
  dayExercises,
  dayExercisesFields,
  hasSlot,
  loggedLifts,
  loggedValidator,
  setupShown,
  setupValidator,
  WEEKDAYS,
  workoutOn,
  openSession,
  phaseValidator,
  previewChange,
  refuse,
  resolvedRows,
  slotRows,
  slotValidator,
  statusValidator,
  type Athlete,
} from './chatHandsCore'
import { putDraft } from './draftStore'
import { openingOrder, writeExerciseOrder } from './gppWorkoutSessions'
import { isPhaseUnlocked, unlockedPhasesFor } from './phaseUnlocks'
import { loadProgramCompletion } from './programCompletion'
import {
  applyWorkoutSwap,
  resolveSlotPair,
  swappedOverrides,
  todayWorkoutFor,
  writeOverride,
} from './scheduleOverrides'
import type { WorkoutSlotRef } from './scheduleOverrides'
import { slotDates } from './slotDates'
import { trainingDaysNow } from './trainingDaysChange'
import { pendingCheckIn, sportAndSeason } from './userPrograms'
import { weeksOf } from './weekPlan'
import type { Draft } from '../lib/workoutDraft'
import { mainTemplateIndices, normalizeExerciseOrder } from '../lib/executionOrder'
import { phaseWord } from '../lib/sportScreen'
import { currentSportName } from '../lib/sportTokens'
import { plannedMinutes } from '../lib/workoutMinutes'

export const readProgram = internalQuery({
  args: { ...athlete, ...athleteDayArgs },
  returns: v.union(
    v.null(),
    v.object({
      phase: phaseValidator,
      phaseName: v.string(),
      week: v.number(),
      weeksPerPhase: v.number(),
      day: v.number(),
      skillLevel: v.union(v.literal('Novice'), v.literal('Moderate'), v.literal('Advanced')),
      sport: v.union(v.string(), v.null()),
      categoryId: v.number(),
      unlockedPhases: v.array(phaseValidator),
      checkInDue: v.boolean(),
      seasonStart: v.union(v.string(), v.null()),
      trainingDays: v.array(v.string()),
      /** Days already chosen for later; null when they start with the next phase. */
      newTrainingDays: v.array(
        v.object({ days: v.array(v.string()), startsOn: v.union(v.string(), v.null()) })
      ),
      equipment: setupValidator,
      maxes: v.array(v.object({ name: v.string(), weightLb: v.number(), date: v.string() })),
    })
  ),
  handler: async (ctx, args) => {
    const found = await assistantAthlete(ctx, args.clerkId)
    if (!found) return null
    const { user, program } = found
    const { intake, sportName, seasonStartsAt } = await sportAndSeason(ctx, user, program)
    const { days, waiting } = trainingDaysNow(program, intake, isoDate(athleteToday(args)))
    const names = (list: number[]) => list.map((day) => WEEKDAYS[day])
    const dateOf = (at: number) => isoDate(athleteDate(at, args))
    const maxes = await ctx.db
      .query('user_maxes')
      .withIndex('by_user', (q) => q.eq('userId', user._id))
      .collect()
    return {
      phase: program.currentPhase,
      phaseName: phaseWord(program.currentPhase),
      week: program.currentWeek,
      weeksPerPhase: weeksOf(program, program.currentPhase).length,
      day: program.currentDay,
      skillLevel: program.skillLevel,
      sport: currentSportName(sportName),
      categoryId: program.gppCategoryId,
      unlockedPhases: unlockedPhasesFor(program),
      checkInDue: (await pendingCheckIn(ctx, program)) !== undefined,
      seasonStart: seasonStartsAt === null ? null : dateOf(seasonStartsAt),
      trainingDays: names(days),
      newTrainingDays: waiting.map((set) => ({ days: names(set.days), startsOn: set.startDate })),
      equipment: setupShown(program.equipmentSetup),
      maxes: await Promise.all(
        maxes.map(async (max) => ({
          name: (await ctx.db.get(max.exerciseId))?.name ?? 'Unknown exercise',
          weightLb: max.oneRepMax,
          date: dateOf(max.recordedAt),
        }))
      ),
    }
  },
})

/** What `read_today` and `read_day` both say about a workout. */
const workoutFields = {
  templateId: v.union(v.id('program_templates'), v.null()),
  name: v.union(v.string(), v.null()),
  status: statusValidator,
  minutes: v.union(v.number(), v.null()),
  equipment: v.union(setupValidator, v.null()),
  ...dayExercisesFields,
}
const noWorkout = {
  templateId: null,
  name: null,
  status: 'none' as const,
  minutes: null,
  equipment: null,
  warmup: [],
  main: [],
}

export const readDay = internalQuery({
  args: { ...athlete, slot: slotValidator, ...athleteDayArgs },
  returns: v.object({
    locked: v.boolean(),
    date: v.union(v.string(), v.null()),
    ...workoutFields,
    /** A finished workout's own log. */
    logged: v.union(loggedValidator, v.null()),
  }),
  handler: async (ctx, args) => {
    const { slot } = args
    const empty = { ...noWorkout, locked: false, date: null, logged: null }
    const found = await assistantAthlete(ctx, args.clerkId)
    if (!found) return empty
    const { program } = found
    if (!isPhaseUnlocked(program, slot.phase)) return { ...empty, locked: true }

    const completion = await loadProgramCompletion(ctx, program)
    const workout =
      hasSlot(found, completion, slot) &&
      workoutOn(completion, slot, await openSession(ctx, found.user))
    if (!workout) return empty
    const { template, done, status } = workout
    const { rows, minutes, setup, drafted } = await slotRows(
      ctx,
      found,
      completion,
      slot,
      workout,
      { day: args }
    )
    return {
      locked: false,
      date: slotDates(program, completion, args).shown(slot),
      templateId: template._id,
      name: template.name,
      status,
      minutes,
      equipment: setupShown(setup),
      ...dayExercises(
        rows,
        drafted?.order ?? (await openingOrder(ctx, found.user._id, completion, slot, template._id))
      ),
      logged: done ? await loggedLifts(ctx, done) : null,
    }
  },
})

/** Today's workout through the app's own Today logic, in the athlete's saved order. */
export const readToday = internalQuery({
  args: { ...athlete, ...athleteDayArgs },
  returns: v.object({
    slot: v.union(slotValidator, v.null()),
    /** in_progress: the workout already started, even if its calendar slot was swapped since. */
    ...workoutFields,
    sessionId: v.union(v.id('gpp_workout_sessions'), v.null()),
  }),
  handler: async (ctx, args) => {
    const none = { ...noWorkout, slot: null, sessionId: null }
    const found = await assistantAthlete(ctx, args.clerkId)
    if (!found) return none
    const { user, program } = found
    const today = await todayWorkoutFor(ctx, args.clerkId, { ...args, namesSlot: true })
    // A workout left running in a phase that was locked again stays unread.
    if (!today || !isPhaseUnlocked(program, today.phase)) return none

    const session = '_isInProgress' in today ? await openSession(ctx, user) : null
    const completion = await loadProgramCompletion(ctx, program)
    const order =
      session || !today.slot
        ? session?.exerciseOrder
        : // The athlete's own changes, with the order they gave them
          'draftMinutes' in today && today.draftMinutes !== undefined
          ? today.plannedOrder
          : await openingOrder(ctx, user._id, completion, today.slot, today._id)
    return {
      slot: today.slot,
      templateId: today._id,
      name: today.name,
      status: session
        ? ('in_progress' as const)
        : today.done
          ? ('finished' as const)
          : ('not_started' as const),
      minutes: plannedMinutes(today),
      equipment: setupShown(today.equipmentSetup),
      ...dayExercises(today.exercises, order),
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

/** One of the two: a workout under way, or a slot not started yet. */
const reorderArgs = {
  sessionId: v.optional(v.id('gpp_workout_sessions')),
  slot: v.optional(slotValidator),
  exerciseOrder: v.array(v.number()),
  ...athleteDayArgs,
}
type ReorderArgs = AthleteDay & {
  sessionId?: Id<'gpp_workout_sessions'>
  slot?: WorkoutSlotRef
  exerciseOrder: number[]
}

async function planReorder(ctx: QueryCtx, who: Athlete, args: ReorderArgs) {
  const { sessionId, slot, exerciseOrder } = args
  if (!sessionId === !slot) return refuse('session_or_slot')
  const found = sessionId
    ? await startedWorkout(ctx, who, sessionId)
    : await unstartedWorkout(ctx, who, slot!, args)
  if (found.reason !== undefined) return refuse(found.reason)
  const { template, rows, order, state, save } = found
  const expectedIndexes = mainTemplateIndices(rows)
  if (!isOrderOf(exerciseOrder, expectedIndexes)) {
    return refuse('bad_order', { expectedIndexes })
  }
  return {
    ok: true as const,
    shown: {
      name: template.name,
      ...dayExercises(rows, exerciseOrder),
      expectedIndexes,
    },
    state: [template._id, state, normalizeExerciseOrder(order, rows)],
    write: (ctx: MutationCtx) => save(ctx, exerciseOrder),
  }
}

async function startedWorkout(
  ctx: QueryCtx,
  { user, program }: Athlete,
  sessionId: Id<'gpp_workout_sessions'>
) {
  const session = await ctx.db.get(sessionId)
  if (!session || session.userId !== user._id || session.status !== 'in_progress') {
    return { reason: 'no_session' }
  }
  const template = await ctx.db.get(session.templateId)
  if (!template) return { reason: 'no_session' }
  if (!isPhaseUnlocked(program, template.phase)) return { reason: 'locked' }
  return {
    template,
    rows: await resolvedRows(ctx, { user, program }, template, {
      session,
      templateWeek: template.week,
    }),
    state: session.startedAt,
    order: session.exerciseOrder,
    // Same shape the workout screen saves: main exercises' template indices.
    save: (ctx: MutationCtx, order: number[]) => writeExerciseOrder(ctx, session, order),
  }
}

/**
 * Its order waits on the slot; the app shows it and sends it at Start. In a
 * workout the athlete changed, it goes with their other changes.
 */
async function unstartedWorkout(
  ctx: QueryCtx,
  who: Athlete,
  slot: WorkoutSlotRef,
  day: AthleteDay
) {
  const { user, program } = who
  if (!isPhaseUnlocked(program, slot.phase)) return { reason: 'locked' }
  const completion = await loadProgramCompletion(ctx, program)
  const workout =
    hasSlot(who, completion, slot) && workoutOn(completion, slot, await openSession(ctx, user))
  if (!workout) return { reason: 'empty_slot' }
  const { template, status } = workout
  if (status === 'finished') return { reason: 'completed' }
  if (status === 'in_progress') return { reason: 'in_progress' }
  const { rows, drafted } = await slotRows(ctx, who, completion, slot, workout, { day })
  if (drafted) {
    const { ids, mainIds, saved } = drafted
    return {
      template,
      rows,
      state: saved.version,
      order: drafted.order,
      save: (ctx: MutationCtx, exerciseOrder: number[]) => {
        // The lifts left out keep their places
        const next = exerciseOrder.map((index) => ids[index])
        const moved = new Set(next)
        const order = mainIds.map((id) => (moved.has(id) ? next.shift()! : id))
        // Only the order: their other changes stay as they saved them
        const draft = { ...saved.draft, order } as Draft
        const change = { draft, planKey: saved.planKey, savedBy: 'assistant' }
        return putDraft(ctx, program, slot, template, change)
      },
    }
  }
  return {
    template,
    rows,
    state: undefined,
    order: await openingOrder(ctx, user._id, completion, slot, template._id),
    save: (ctx: MutationCtx, exerciseOrder: number[]) => {
      const { phase, week, day } = slot
      const { override } = completion
      const others = (override?.plannedOrders ?? []).filter((o) => !sameSlot(o, slot))
      const planned = { phase, week, day, templateId: template._id, exerciseOrder }
      return writeOverride(ctx, program, override, { plannedOrders: [...others, planned] })
    },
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
  who: Athlete,
  { slotA, slotB }: { slotA: WorkoutSlotRef; slotB: WorkoutSlotRef }
) {
  const { user, program } = who
  if (sameSlot(slotA, slotB)) return refuse('same_slot')
  if (slotA.phase !== slotB.phase) return refuse('different_phases')
  if (!isPhaseUnlocked(program, slotA.phase)) return refuse('locked')
  const pair = await resolveSlotPair(ctx, program, slotA, slotB)
  const { completion, existingOverride, templateA, templateB } = pair
  const weeks = weeksOf(program, slotA.phase).length
  if (Math.max(slotA.week, slotB.week) > weeks) return refuse('out_of_range')
  const isPlanned = (slot: WorkoutSlotRef) => hasSlot(who, completion, slot)
  if (!templateA || !templateB || !isPlanned(slotA) || !isPlanned(slotB)) {
    return refuse('empty_slot')
  }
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
      inProgressWorkout:
        runningTemplate && isPhaseUnlocked(program, runningTemplate.phase)
          ? runningTemplate.name
          : null,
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
