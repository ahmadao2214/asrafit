import { getActiveIdentity, getContinuityUser } from './authHelpers'
import { query, mutation } from './_generated/server'
import type { MutationCtx, QueryCtx } from './_generated/server'
import { loadProgramCompletion, type ProgramCompletion } from './programCompletion'
import { SLOT_MOVED_MESSAGE, slotKey, workoutSlotArgs, type LayoutSlot } from './blockCompletion'
import { startDoseProfile } from './startPlan'
import { draftIn, moveDrafts } from './draftStore'
import { draftedWorkout, libraryRack, loadLibrary, sourceOf } from './workoutDrafts'
import { slotDates } from './slotDates'
import { workoutCounts, type WorkoutSlot } from './trainingDays'
import { athleteDate, athleteDayArgs, athleteToday, isoDate, type AthleteDay } from './athleteClock'
import { ConvexError, v } from 'convex/values'
import type { Doc, Id } from './_generated/dataModel'
import { templateWeekAt, weeksOf } from './weekPlan'
import { isPhaseUnlocked, PHASE_LOCKED_MESSAGE } from './phaseUnlocks'
import { ABOVE_LEVEL_MESSAGE, isAboveLevel } from './programShape'
import { suggestLoads } from './suggestedLoads'
import { dosedRows, loadMaxes, loadPlace, loadTemplateExercises, sessionDosedRows } from './doses'
import { ExerciseUnavailable } from './exerciseSelection'
import { estimateSessionMinutes } from './intensityScaling'

/**
 * The athlete's own changes to the schedule: a workout picked for today, and
 * swaps between two slots of the same phase. A pick lasts for the day it was
 * made; swaps are saved.
 */

const phaseValidator = v.union(v.literal('GPP'), v.literal('SPP'), v.literal('SSP'))

// ── QUERIES ──

export const getScheduleOverride = query({
  args: {},
  handler: async (ctx) => {
    const identity = await getActiveIdentity(ctx)
    if (!identity) return null

    const user = await ctx.db
      .query('users')
      .withIndex('by_clerk', (q) => q.eq('clerkId', identity.subject))
      .first()

    if (!user) return null

    const program = await ctx.db
      .query('user_programs')
      .withIndex('by_user', (q) => q.eq('userId', user._id))
      .first()

    if (!program) return null

    return await ctx.db
      .query('user_schedule_overrides')
      .withIndex('by_user_program', (q) => q.eq('userProgramId', program._id))
      .first()
  },
})

/**
 * Get workouts for a specific week with overrides applied
 * Returns the actual schedule the user will see
 */
export const getWeekSchedule = query({
  args: {
    phase: phaseValidator,
    week: v.number(),
  },
  handler: async (ctx, args) => {
    const identity = await getActiveIdentity(ctx)
    if (!identity) return null

    const user = await ctx.db
      .query('users')
      .withIndex('by_clerk', (q) => q.eq('clerkId', identity.subject))
      .first()

    if (!user) return null

    const program = await ctx.db
      .query('user_programs')
      .withIndex('by_user', (q) => q.eq('userId', user._id))
      .first()

    if (!program) return null

    // Map user week to template week (templates only exist for weeks 1-4)
    const templateWeek = templateWeekAt(program, args)
    if (templateWeek === undefined) return []

    const defaultTemplates = await ctx.db
      .query('program_templates')
      .withIndex('by_assignment', (q) =>
        q
          .eq('gppCategoryId', program.gppCategoryId)
          .eq('phase', args.phase)
          .eq('skillLevel', program.skillLevel)
          .eq('week', templateWeek)
      )
      .collect()

    const overrideRecord = await ctx.db
      .query('user_schedule_overrides')
      .withIndex('by_user_program', (q) => q.eq('userProgramId', program._id))
      .first()

    if (!overrideRecord || overrideRecord.slotOverrides.length === 0) {
      return defaultTemplates.sort((a, b) => a.day - b.day)
    }

    const result = await Promise.all(
      defaultTemplates.map(async (template) => {
        const override = overrideRecord.slotOverrides.find(
          (o) => o.phase === args.phase && o.week === args.week && o.day === template.day
        )

        if (override) {
          const overriddenTemplate = await ctx.db.get(override.templateId)
          if (overriddenTemplate && !isAboveLevel(program, overriddenTemplate)) {
            // Return the overridden template but keep the slot's day position for correct sorting
            return {
              ...overriddenTemplate,
              day: template.day, // The slot's day, not the swapped-in workout's own
              _originalDay: template.day,
              _isOverridden: true,
            }
          }
        }

        return {
          ...template,
          _isOverridden: false,
        }
      })
    )

    return result.sort((a, b) => a.day - b.day)
  },
})

/**
 * Get today's workout (with focus override applied if set)
 * Returns the workout the user should focus on today
 *
 * The first match wins (docs/training-calendar/SPEC.md):
 * 1. The workout in progress
 * 2. The workout picked for today (setTodayFocus)
 * 3. An unfinished workout moved onto today on the calendar
 * 4. The workout finished today, with `done`
 * 5. The current phase's oldest unfinished workout planned for today or earlier
 * Otherwise null, a rest day. Until a new athlete finishes a workout, the first
 * one is offered before its day. A finished phase keeps showing its last
 * workout, done, until the check-in.
 */
export const getTodayWorkout = query({
  args: {
    ...athleteDayArgs,
    // The app names this answer's `slot` at Start. Without it the sets are the
    // ones a start with no slot gives, so an installed build shows what it starts
    namesSlot: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const user = await getContinuityUser(ctx)
    if (!user) return null
    return await todayWorkoutFor(ctx, user.clerkId, args)
  },
})

type TodayOptions = AthleteDay & {
  namesSlot?: boolean
  /** Answer as if this were the workout picked for today, or with null, none. */
  pick?: Id<'program_templates'> | null
}

/**
 * Today's workout for one athlete, by Clerk user id. The app's query and the
 * chat connector both read today through this, so they cannot disagree. The
 * answer's `slot` is the copy it means. With `namesSlot` its sets are the ones
 * a start naming that slot gives, else the ones a start naming none gives.
 * `done`: finished already, so there is nothing to start.
 */
export async function todayWorkoutFor(ctx: QueryCtx, clerkId: string, day: TodayOptions = {}) {
  const user = await ctx.db
    .query('users')
    .withIndex('by_clerk', (q) => q.eq('clerkId', clerkId))
    .first()

  if (!user || !user.intakeCompletedAt) return null

  const program = await ctx.db
    .query('user_programs')
    .withIndex('by_user', (q) => q.eq('userId', user._id))
    .first()

  if (!program) return null

  const completion = await loadProgramCompletion(ctx, program)

  // PRIORITY 1: Check for in-progress session first
  // If user is in the middle of a workout, that IS today's focus
  const inProgressSession = await ctx.db
    .query('gpp_workout_sessions')
    .withIndex('by_user', (q) => q.eq('userId', user._id))
    .filter((q) => q.eq(q.field('status'), 'in_progress'))
    .first()

  if (inProgressSession) {
    const inProgressTemplate = await ctx.db.get(inProgressSession.templateId)
    if (inProgressTemplate) {
      const exerciseMap = await loadTemplateExercises(
        ctx,
        [inProgressTemplate],
        [inProgressSession]
      )
      // The doses the session started with, as Execute shows them
      const exercises = sessionDosedRows(
        inProgressSession,
        inProgressTemplate.exercises,
        exerciseMap,
        inProgressSession.scalingSnapshot?.prescriptions ? {} : await loadMaxes(ctx, user._id)
      )
      return {
        ...inProgressTemplate,
        slot: completion.slotForClient(completion.openSlot(inProgressSession)),
        done: false,
        equipmentSetup: inProgressSession.equipmentSetup,
        exercises,
        // Its session has its own
        plannedOrder: undefined,
        edited: undefined,
        estimatedDurationMinutes: estimateSessionMinutes(exercises),
        _isInProgress: true,
        _isFocusOverride: false,
        _isSlotOverride: false,
      }
    }
  }

  const overrideRecord = completion.override

  const getTemplateWithExercises = async (
    template: Doc<'program_templates'>,
    held: LayoutSlot | undefined,
    flags: { isFocusOverride?: boolean; isSlotOverride?: boolean }
  ) => {
    const slot = completion.slotForClient(held)
    const last = held && completion.isSlotDone(held) ? completion.lastSessionFor(held) : undefined
    const finished = last?.rows && last
    const maxes = finished ? {} : await loadMaxes(ctx, user._id)
    const { equipment, exercises: exerciseMap } = await loadPlace(ctx, {
      user,
      homeWeights: finished ? undefined : program.homeWeights,
      templates: [template],
      sessions: finished ? [finished] : [],
      setup: program.equipmentSetup,
      maxes,
    })
    // The week of the slot the workout fills, as startSession will save it
    const { plan, profile } = await startDoseProfile(ctx, user._id, program, template, day, {
      completion,
      slot: day.namesSlot && slot ? held : undefined,
    })
    let exercises
    let drafted: ReturnType<typeof draftedWorkout> = null
    try {
      // What the athlete changed on the workout screen, if they did
      const draft = held && !finished ? await draftIn(ctx, program, held, template) : null
      if (draft) {
        const library = await loadLibrary(ctx)
        const rack = await libraryRack(ctx, { user, program, library, maxes })
        drafted = draftedWorkout(
          sourceOf({ user, template, profile, library, program, maxes, rack }),
          draft
        )
      }
      // One already done counts the lifts it had, whatever the plan lists now
      exercises = finished
        ? sessionDosedRows(finished, template.exercises, exerciseMap)
        : await suggestLoads(
            ctx,
            user._id,
            drafted?.rows ?? dosedRows(template, exerciseMap, profile, maxes, equipment),
            profile,
            maxes,
            drafted ?? equipment
          )
    } catch (error) {
      if (error instanceof ExerciseUnavailable) return null
      throw error
    }
    return {
      ...template,
      slot,
      done: slot ? completion.isSlotDone(slot) : completion.isWorkoutDone(template._id),
      exercises,
      plannedOrder: drafted?.order ?? plan.plannedOrder,
      // What Start sends for a workout the athlete changed
      edited: drafted?.edited,
      equipmentSetup: finished ? finished.equipmentSetup : (drafted?.setup ?? equipment.setup),
      // The workout screen's clock, for a workout the athlete changed: a typed 57 stays 57
      draftMinutes: drafted?.minutes,
      // The length of the dose the athlete will see
      estimatedDurationMinutes: estimateSessionMinutes(exercises),
      _isFocusOverride: flags.isFocusOverride ?? false,
      _isSlotOverride: flags.isSlotOverride ?? false,
    }
  }

  // The athlete's day (see athleteClock). Builds that don't send it get the
  // server's day.
  const todayISO = isoDate(athleteToday(day))

  // PRIORITY 2: If there's an explicit focus override, return it
  // This is a workout the user explicitly selected as "today's workout".
  // It lasts for the day it was picked on; the next day Today goes back to
  // the program. We return it even if completed, so the UI can show it with
  // a "Completed" badge
  const focusSetAt = overrideRecord?.todayFocusSetAt
  const focusIsToday =
    focusSetAt !== undefined && isoDate(athleteDate(focusSetAt, day)) === todayISO
  const saved = focusIsToday ? overrideRecord?.todayFocusTemplateId : undefined
  const focusId = day.pick === undefined ? saved : day.pick
  if (focusId) {
    const focusTemplate = await ctx.db.get(focusId)
    // A focus saved before its phase was checked (or a stale one) is skipped
    // while the phase is locked: Today falls back to the program
    if (
      focusTemplate &&
      !isAboveLevel(program, focusTemplate) &&
      isPhaseUnlocked(program, focusTemplate.phase)
    ) {
      const slot = focusSlot(completion, focusTemplate._id)
      const focus = await getTemplateWithExercises(focusTemplate, slot, { isFocusOverride: true })
      // Finished since it was picked, the pick can come to mean a later week's
      // copy, still open. That one wasn't picked: the finished one shows below.
      // A Redo finishes no copy, so it leaves the pick alone.
      const spent =
        day.pick === undefined &&
        completion.sessions.some((s) => s.templateId === focusId && s.completedAt! >= focusSetAt!)
      if (focus && (focus.done || !spent)) return focus
    }
  }

  const dates = slotDates(program, completion, day)
  const { slots } = dates.schedule
  const offer = async (slot: WorkoutSlot, flags: { isSlotOverride?: boolean } = {}) => {
    const template = completion.workoutAt(slot)
    if (!template) return null
    return getTemplateWithExercises(template, completion.slotHolding(slot, template._id), {
      isSlotOverride: completion.slotOverrides.some((o) => slotKey(o) === slotKey(slot)),
      ...flags,
    })
  }

  // PRIORITY 3: A workout moved onto today. One left open in the phase before
  // counts too: the calendar shows it on today
  const movedHere = slots.find(
    (slot) =>
      dates.isMoved(slot) &&
      dates.planned(slot) === todayISO &&
      isPhaseUnlocked(program, slot.phase) &&
      !completion.isSlotDone(slot)
  )
  const moved = movedHere && (await offer(movedHere, { isSlotOverride: true }))
  if (moved) return moved

  // PRIORITY 4: The workout finished today, the last one if there are more
  const doneAt = (slot: WorkoutSlot) => completion.sessionFor(slot)!.completedAt!
  const doneToday = slots
    .filter((slot) => isPhaseUnlocked(program, slot.phase) && dates.doneOn(slot) === todayISO)
    .sort((a, b) => doneAt(b) - doneAt(a))[0]
  const finished = doneToday && (await offer(doneToday))
  if (finished) return finished

  // PRIORITY 5: The oldest unfinished workout of the phase that is due by now
  const inPhase = slots.filter((slot) => slot.phase === program.currentPhase)
  const open = inPhase
    .filter((slot) => !completion.isSlotDone(slot))
    .sort((a, b) => (dates.planned(a) < dates.planned(b) ? -1 : 1))
  const isNew = completion.logged.length === 0 && !program.gppReassessmentCompletedAt
  const isDue = (slot: WorkoutSlot) =>
    dates.planned(slot) <= todayISO || (isNew && slot === inPhase[0] && !dates.isMoved(slot))
  for (const slot of open.filter(isDue)) {
    const workout = await offer(slot)
    if (workout) return workout
  }
  if (open.length) return null

  // The phase is finished, and the check-in is next
  return offer({
    phase: program.currentPhase,
    week: program.currentWeek,
    day: program.currentDay,
  })
}

/**
 * The copy a picked workout stands for. The pick is saved by workout, not by
 * slot, so it is the earliest open copy, or the latest one due once done.
 */
function focusSlot(completion: ProgramCompletion, templateId: Id<'program_templates'>) {
  return completion.slotFor(templateId, { redo: completion.isWorkoutDone(templateId) })
}

/**
 * Get phase overview with user's schedule overrides applied
 *
 * This returns the workouts for a phase, but with the user's
 * custom slot assignments (from drag-and-drop reordering) applied.
 *
 * For dynamic weeks: This returns data organized by USER weeks (1 to the phase's length),
 * not template weeks (1-4). Each user week maps to a template week for content.
 */
export const getPhaseOverviewWithOverrides = query({
  args: {
    phase: phaseValidator,
  },
  handler: async (ctx, args) => {
    const identity = await getActiveIdentity(ctx)
    if (!identity) return null

    const user = await ctx.db
      .query('users')
      .withIndex('by_clerk', (q) => q.eq('clerkId', identity.subject))
      .first()

    if (!user) return null

    const program = await ctx.db
      .query('user_programs')
      .withIndex('by_user', (q) => q.eq('userId', user._id))
      .first()

    if (!program) return null

    // Get all templates for this phase and skill level (these are template weeks 1-4)
    const allTemplates = await ctx.db
      .query('program_templates')
      .withIndex('by_assignment', (q) =>
        q
          .eq('gppCategoryId', program.gppCategoryId)
          .eq('phase', args.phase)
          .eq('skillLevel', program.skillLevel)
      )
      .collect()

    const templatesByWeek = new Map<number, typeof allTemplates>()
    allTemplates.forEach((t) => {
      const week = templatesByWeek.get(t.week) || []
      week.push(t)
      templatesByWeek.set(t.week, week)
    })

    const overrideRecord = await ctx.db
      .query('user_schedule_overrides')
      .withIndex('by_user_program', (q) => q.eq('userProgramId', program._id))
      .first()

    // Get phase-specific slot overrides (keyed by USER week, not template week)
    const phaseOverrides = overrideRecord?.slotOverrides.filter((o) => o.phase === args.phase) || []

    // Create a map of slot -> overridden templateId (using user week)
    const slotOverrideMap = new Map<string, Id<'program_templates'>>()
    phaseOverrides.forEach((o) => {
      slotOverrideMap.set(`${o.week}-${o.day}`, o.templateId)
    })

    const templateById = new Map(allTemplates.map((t) => [t._id, t]))

    // Build result for each USER week, from the template week (1-4) it trains
    const result: { week: number; workouts: typeof allTemplates }[] = []

    for (const [index, templateWeek] of weeksOf(program, args.phase).entries()) {
      const userWeek = index + 1
      const weekTemplates = templatesByWeek.get(templateWeek) || []

      const workouts = weekTemplates.map((t) => {
        const slotKey = `${userWeek}-${t.day}`
        const overriddenTemplateId = slotOverrideMap.get(slotKey)

        if (overriddenTemplateId) {
          const overriddenTemplate = templateById.get(overriddenTemplateId)
          if (overriddenTemplate) {
            return {
              ...overriddenTemplate,
              // Display in this user week's position
              week: userWeek,
              day: t.day,
              _isOverridden: true,
            } as typeof t
          }
          console.warn(
            `Slot override references missing template: ${overriddenTemplateId} for slot week=${userWeek} day=${t.day}. Falling back to original.`
          )
        }

        // Return template with user week (not template week) for display
        return {
          ...t,
          week: userWeek,
        }
      })

      result.push({
        week: userWeek,
        workouts: workouts.sort((a, b) => a.day - b.day),
      })
    }

    return result
  },
})

// ── MUTATIONS ──

/** Changes the athlete's override record, or makes the first one. */
export async function writeOverride(
  ctx: MutationCtx,
  program: Doc<'user_programs'>,
  override: Doc<'user_schedule_overrides'> | null,
  change: Partial<
    Pick<
      Doc<'user_schedule_overrides'>,
      | 'todayFocusTemplateId'
      | 'todayFocusSetAt'
      | 'slotOverrides'
      | 'dateOverrides'
      | 'plannedOrders'
    >
  >
) {
  const now = Date.now()
  if (override) {
    await ctx.db.patch(override._id, { ...change, updatedAt: now })
  } else {
    await ctx.db.insert('user_schedule_overrides', {
      userId: program.userId,
      userProgramId: program._id,
      slotOverrides: [],
      ...change,
      createdAt: now,
      updatedAt: now,
    })
  }
}

/** What the app says when a workout can't be picked for today. */
const FOCUS_REFUSALS = {
  other_category: 'Template does not belong to your program category',
  locked: PHASE_LOCKED_MESSAGE,
  above_level: ABOVE_LEVEL_MESSAGE,
  moved: SLOT_MOVED_MESSAGE,
  completed: "Cannot set completed workout as today's focus",
}

/**
 * Why a workout can't become today's focus, or undefined when it can: the
 * rules the app and the assistant share. `other_copy`: Today would read the
 * pick as another week's copy than `slot` (see focusSlot).
 */
export function focusRefusal(
  program: Doc<'user_programs'>,
  completion: ProgramCompletion,
  template: Doc<'program_templates'>,
  slot?: WorkoutSlotRef
): keyof typeof FOCUS_REFUSALS | 'other_copy' | undefined {
  if (template.gppCategoryId !== program.gppCategoryId) return 'other_category'
  if (!isPhaseUnlocked(program, slot?.phase ?? template.phase)) return 'locked'
  if (!isPhaseUnlocked(program, template.phase)) return 'locked'
  if (isAboveLevel(program, template)) return 'above_level'
  const held = slot && completion.slotHolding(slot, template._id)
  if (slot && !held) return 'moved'
  // Done in this block
  if (held ? completion.isSlotDone(held) : completion.isWorkoutDone(template._id)) {
    return 'completed'
  }
  const picked = focusSlot(completion, template._id)
  if (held && (!picked || slotKey(picked) !== slotKey(held))) return 'other_copy'
}

/** Picks a workout for today, or with no workout, clears the pick. */
export const saveTodayFocus = (
  ctx: MutationCtx,
  program: Doc<'user_programs'>,
  override: Doc<'user_schedule_overrides'> | null,
  templateId: Id<'program_templates'> | undefined
) =>
  writeOverride(ctx, program, override, {
    todayFocusTemplateId: templateId,
    todayFocusSetAt: templateId && Date.now(),
  })

/**
 * Set today's workout focus
 * Temporarily overrides what workout to show/do today
 *
 * With a slot, the same checks as Start. The pick is saved by workout, so when
 * Today would read it as another copy (see focusSlot), nothing is saved: Today
 * shows the workout anyway while it is in progress.
 */
export const setTodayFocus = mutation({
  args: {
    templateId: v.id('program_templates'),
    ...workoutSlotArgs,
  },
  handler: async (ctx, args) => {
    const identity = await getActiveIdentity(ctx)
    if (!identity) {
      throw new Error('Not authenticated')
    }

    const user = await ctx.db
      .query('users')
      .withIndex('by_clerk', (q) => q.eq('clerkId', identity.subject))
      .first()

    if (!user) {
      throw new Error('User not found')
    }

    const program = await ctx.db
      .query('user_programs')
      .withIndex('by_user', (q) => q.eq('userId', user._id))
      .first()

    if (!program) {
      throw new Error('No active program found')
    }

    // Verify template exists and belongs to user's category
    const template = await ctx.db.get(args.templateId)
    if (!template) {
      throw new Error('Template not found')
    }

    const completion = await loadProgramCompletion(ctx, program)
    const refusal = focusRefusal(program, completion, template, args.slot)
    if (refusal === 'other_copy') return { success: true, templateId: args.templateId }
    if (refusal) throw new ConvexError(FOCUS_REFUSALS[refusal])

    await saveTodayFocus(ctx, program, completion.override, args.templateId)
    return { success: true, templateId: args.templateId }
  },
})

/**
 * Clear today's focus (revert to default/scheduled workout)
 */
export const clearTodayFocus = mutation({
  args: {},
  handler: async (ctx) => {
    const identity = await getActiveIdentity(ctx)
    if (!identity) {
      throw new Error('Not authenticated')
    }

    const user = await ctx.db
      .query('users')
      .withIndex('by_clerk', (q) => q.eq('clerkId', identity.subject))
      .first()

    if (!user) {
      throw new Error('User not found')
    }

    const program = await ctx.db
      .query('user_programs')
      .withIndex('by_user', (q) => q.eq('userId', user._id))
      .first()

    if (!program) {
      throw new Error('No active program found')
    }

    const existingOverride = await ctx.db
      .query('user_schedule_overrides')
      .withIndex('by_user_program', (q) => q.eq('userProgramId', program._id))
      .first()

    if (existingOverride) {
      await saveTodayFocus(ctx, program, existingOverride, undefined)
    }

    return { success: true }
  },
})

export type WorkoutSlotRef = {
  phase: 'GPP' | 'SPP' | 'SSP'
  week: number
  day: number
}

/**
 * The templates currently sitting on two slots, including any swap already saved.
 */
export async function resolveSlotPair(
  ctx: QueryCtx,
  program: Doc<'user_programs'>,
  slotA: WorkoutSlotRef,
  slotB: WorkoutSlotRef
) {
  const completion = await loadProgramCompletion(ctx, program)
  return {
    completion,
    existingOverride: completion.override,
    templateA: completion.workoutAt(slotA),
    templateB: completion.workoutAt(slotB),
  }
}

/**
 * The slot overrides after swapping two slots. Each holds a workout (see
 * resolveSlotPair).
 */
export function swappedOverrides(
  completion: ProgramCompletion,
  slotA: WorkoutSlotRef,
  slotB: WorkoutSlotRef
) {
  const at = (o: WorkoutSlotRef, slot: WorkoutSlotRef) =>
    o.phase === slot.phase && o.week === slot.week && o.day === slot.day
  return [
    ...(completion.override?.slotOverrides ?? []).filter((o) => !at(o, slotA) && !at(o, slotB)),
    {
      phase: slotA.phase,
      week: slotA.week,
      day: slotA.day,
      templateId: completion.pickToSave(slotB)!,
    },
    {
      phase: slotB.phase,
      week: slotB.week,
      day: slotB.day,
      templateId: completion.pickToSave(slotA)!,
    },
  ]
}

/**
 * Swap two workout slots (same phase only).
 * Caller has already loaded the signed-in athlete and their program.
 */
export async function applyWorkoutSwap(
  ctx: MutationCtx,
  user: Doc<'users'>,
  program: Doc<'user_programs'>,
  slotA: WorkoutSlotRef,
  slotB: WorkoutSlotRef
) {
  if (slotA.phase !== slotB.phase) {
    throw new Error('Swaps must be within the same phase')
  }

  const { completion, existingOverride, templateA, templateB } = await resolveSlotPair(
    ctx,
    program,
    slotA,
    slotB
  )

  if (!templateA || !templateB) {
    throw new Error('One or both workout slots are empty (rest days)')
  }

  if (completion.isSlotDone(slotA) || completion.isSlotDone(slotB)) {
    throw new Error('Cannot swap: one or both workouts are already completed')
  }

  if (templateA.phase !== slotA.phase || templateB.phase !== slotB.phase) {
    throw new Error('Template phase mismatch: override references template from different phase')
  }

  const newSlotOverrides = swappedOverrides(completion, slotA, slotB)
  if (!completion.keepsDone(newSlotOverrides)) {
    throw new Error("Cannot swap: it would move a workout that's already done")
  }

  // Move the open occurrence with its calendar slot, keeping the starting
  // dose. A different repeat of the same template must not move this session.
  const open = await ctx.db
    .query('gpp_workout_sessions')
    .withIndex('by_user_status', (q) => q.eq('userId', user._id).eq('status', 'in_progress'))
    .first()
  const snapshot = open?.scalingSnapshot
  if (open?.userProgramId === program._id && snapshot?.slotKey) {
    const destination =
      snapshot.slotKey === slotKey(slotA) && open.templateId === templateA._id
        ? slotB
        : snapshot.slotKey === slotKey(slotB) && open.templateId === templateB._id
          ? slotA
          : null
    if (destination) {
      await ctx.db.patch(open._id, {
        scalingSnapshot: {
          ...snapshot,
          slotKey: slotKey(destination),
          workoutsInWeek: workoutCounts(program, completion.intake).workoutsInWeek(destination),
          fallbackFor: undefined,
        },
      })
    }
  }

  await writeOverride(ctx, program, existingOverride, { slotOverrides: newSlotOverrides })
  await moveDrafts(ctx, program._id, [
    { from: slotA, to: slotB },
    { from: slotB, to: slotA },
  ])

  return { success: true as const }
}
