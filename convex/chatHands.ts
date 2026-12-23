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
import { athleteDate, athleteDayArgs, athleteToday, isoDate } from './athleteClock'
import { slotKey } from './blockCompletion'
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
import { estimateSessionMinutes } from './intensityScaling'
import { isPhaseUnlocked, unlockedPhasesFor } from './phaseUnlocks'
import { loadProgramCompletion } from './programCompletion'
import {
  applyWorkoutSwap,
  resolveSlotPair,
  swappedOverrides,
  todayWorkoutFor,
} from './scheduleOverrides'
import type { WorkoutSlotRef } from './scheduleOverrides'
import { trainingSchedule } from './trainingDays'
import { trainingDaysNow } from './trainingDaysChange'
import { pendingCheckIn, sportAndSeason } from './userPrograms'
import { DEFAULT_WEEKS_PER_PHASE } from './weekMapping'
import { slotDates } from './workoutCalendar'
import { mainTemplateIndices, normalizeExerciseOrder } from '../lib/executionOrder'
import { phaseWord } from '../lib/sportScreen'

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
      equipment: setupValidator,
      maxes: v.array(v.object({ name: v.string(), weightLb: v.number(), date: v.string() })),
    })
  ),
  handler: async (ctx, args) => {
    const found = await assistantAthlete(ctx, args.clerkId)
    if (!found) return null
    const { user, program } = found
    const { intake, sportName, seasonStartsAt } = await sportAndSeason(ctx, user, program)
    const dateOf = (at: number) => isoDate(athleteDate(at, args))
    const maxes = await ctx.db
      .query('user_maxes')
      .withIndex('by_user', (q) => q.eq('userId', user._id))
      .collect()
    return {
      phase: program.currentPhase,
      phaseName: phaseWord(program.currentPhase),
      week: program.currentWeek,
      weeksPerPhase: program.weeksPerPhase ?? DEFAULT_WEEKS_PER_PHASE,
      day: program.currentDay,
      skillLevel: program.skillLevel,
      sport: sportName,
      categoryId: program.gppCategoryId,
      unlockedPhases: unlockedPhasesFor(program),
      checkInDue: (await pendingCheckIn(ctx, program)) !== undefined,
      seasonStart: seasonStartsAt === null ? null : dateOf(seasonStartsAt),
      trainingDays: trainingDaysNow(program, intake, isoDate(athleteToday(args))).days.map(
        (day) => WEEKDAYS[day]
      ),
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
    const { user, program } = found
    if (!isPhaseUnlocked(program, slot.phase)) return { ...empty, locked: true }

    const completion = await loadProgramCompletion(ctx, program)
    const template = hasSlot(found, completion, slot) && completion.workoutAt(slot)
    if (!template) return empty

    const done = completion.lastSessionFor(slot)
    // Weeks can repeat a workout: an open one counts only on its own slot
    const open = done ? null : await openSession(ctx, user)
    const openSlot = open?.templateId === template._id && completion.openSlot(open)
    const running = openSlot && slotKey(openSlot) === slotKey(slot) ? open : null
    // One finished before sessions saved their choices shows the plan's rows
    const session = done?.scalingSnapshot?.prescriptions ? done : running
    const rows = await resolvedRows(ctx, found, template, { session, week: slot.week })
    const schedule = trainingSchedule(program, completion.intake)
    return {
      locked: false,
      date: slotDates(program, schedule, completion, args).shown(slot),
      templateId: template._id,
      name: template.name,
      status: done
        ? ('finished' as const)
        : running
          ? ('in_progress' as const)
          : ('not_started' as const),
      minutes: estimateSessionMinutes(rows),
      equipment: setupShown(session ? session.equipmentSetup : program.equipmentSetup),
      ...dayExercises(rows, session?.exerciseOrder),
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
    // Today keeps showing a finished pick, and the last workout while a check-in is due
    const completion = await loadProgramCompletion(ctx, program)
    const done = today.slot
      ? completion.isSlotDone(today.slot)
      : completion.isWorkoutDone(today._id)
    return {
      slot: today.slot,
      templateId: today._id,
      name: today.name,
      status: session
        ? ('in_progress' as const)
        : done
          ? ('finished' as const)
          : ('not_started' as const),
      minutes: today.estimatedDurationMinutes,
      equipment: setupShown(today.equipmentSetup),
      ...dayExercises(today.exercises, session?.exerciseOrder),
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
  const rows = await resolvedRows(ctx, who, template, { session, week: template.week })
  return {
    ok: true as const,
    shown: {
      ...dayExercises(rows, args.exerciseOrder),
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
  who: Athlete,
  { slotA, slotB }: { slotA: WorkoutSlotRef; slotB: WorkoutSlotRef }
) {
  const { user, program } = who
  if (sameSlot(slotA, slotB)) return refuse('same_slot')
  if (slotA.phase !== slotB.phase) return refuse('different_phases')
  if (!isPhaseUnlocked(program, slotA.phase)) return refuse('locked')
  const pair = await resolveSlotPair(ctx, program, slotA, slotB)
  const { completion, existingOverride, templateA, templateB } = pair
  if (!hasSlot(who, completion, slotA) || !hasSlot(who, completion, slotB)) {
    return refuse('out_of_range')
  }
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
