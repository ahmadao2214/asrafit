import { query, mutation } from './_generated/server'
import type { MutationCtx, QueryCtx } from './_generated/server'
import { loadProgramCompletion } from './programCompletion'
import { athleteDate, athleteDayArgs, athleteToday, isoDate, type AthleteDay } from './athleteClock'
import { ConvexError, v } from 'convex/values'
import type { Doc, Id } from './_generated/dataModel'
import { mapUserWeekToTemplateWeek, DEFAULT_WEEKS_PER_PHASE } from './weekMapping'
import { isPhaseUnlocked, PHASE_LOCKED_MESSAGE } from './phaseUnlocks'
import { ABOVE_LEVEL_MESSAGE, isAboveLevel } from './programShape'

/**
 * Schedule Overrides - User Schedule Customization
 *
 * Enables athletes to:
 * 1. Set a different workout as "today's focus"
 * 2. Swap/reorder workouts within the same phase
 * 3. Reset to default schedule
 *
 * DESIGN PRINCIPLES:
 * - Swaps are same-phase only (no cross-phase swapping)
 * - Today's focus is a temporary override (can be cleared)
 * - Slot overrides are persistent until reset
 */

// Shared validators
const phaseValidator = v.union(v.literal('GPP'), v.literal('SPP'), v.literal('SSP'))

// ─────────────────────────────────────────────────────────────────────────────
// QUERIES
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Get current user's schedule override record
 */
export const getScheduleOverride = query({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity()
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
    const identity = await ctx.auth.getUserIdentity()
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
    const weeksPerPhase = program.weeksPerPhase ?? DEFAULT_WEEKS_PER_PHASE
    const templateWeek = mapUserWeekToTemplateWeek(args.week, weeksPerPhase)

    // Get default templates for this week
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

    // Get user's override record
    const overrideRecord = await ctx.db
      .query('user_schedule_overrides')
      .withIndex('by_user_program', (q) => q.eq('userProgramId', program._id))
      .first()

    if (!overrideRecord || overrideRecord.slotOverrides.length === 0) {
      // No overrides, return default sorted by day
      return defaultTemplates.sort((a, b) => a.day - b.day)
    }

    // Apply overrides
    const result = await Promise.all(
      defaultTemplates.map(async (template) => {
        // Check if there's an override for this slot
        const override = overrideRecord.slotOverrides.find(
          (o) => o.phase === args.phase && o.week === args.week && o.day === template.day
        )

        if (override) {
          // Fetch the overridden template
          const overriddenTemplate = await ctx.db.get(override.templateId)
          if (overriddenTemplate?.skillLevel === program.skillLevel) {
            // Return the overridden template but keep the slot's day position for correct sorting
            return {
              ...overriddenTemplate,
              day: template.day, // Use slot position for sorting, not original template's day
              _originalDay: template.day, // Track original slot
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
 * PRIORITY ORDER:
 * 1. In-progress session (if user has an active workout, that IS today's focus)
 * 2. Explicit focus override (via setTodayFocus)
 * 3. First incomplete workout in current week
 * 4. Scheduled workout for current day
 */
export const getTodayWorkout = query({
  args: athleteDayArgs,
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity()
    if (!identity) return null
    return await todayWorkoutFor(ctx, identity.subject, args)
  },
})

/**
 * Today's workout for one athlete, by Clerk user id. The app's query and the
 * chat connector both read today through this, so they cannot disagree.
 */
export async function todayWorkoutFor(ctx: QueryCtx, clerkId: string, day: AthleteDay = {}) {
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
      const exerciseIds = inProgressTemplate.exercises.map((e: any) => e.exerciseId)
      const exercises = await Promise.all(exerciseIds.map((id: any) => ctx.db.get(id)))
      const exerciseMap = new Map(exercises.filter(Boolean).map((ex) => [ex!._id, ex!]))
      return {
        ...inProgressTemplate,
        exercises: inProgressTemplate.exercises.map((prescription: any) => ({
          ...prescription,
          exercise: exerciseMap.get(prescription.exerciseId),
        })),
        _isInProgress: true,
        _isFocusOverride: false,
        _isSlotOverride: false,
        _isFirstIncomplete: false,
      }
    }
  }

  // Check for today's focus override
  const overrideRecord = await ctx.db
    .query('user_schedule_overrides')
    .withIndex('by_user_program', (q) => q.eq('userProgramId', program._id))
    .first()

  // Which of this week's slots are done
  const completion = await loadProgramCompletion(ctx, program)

  // Helper to get template with exercise details
  const getTemplateWithExercises = async (
    template: any,
    flags: { isFocusOverride?: boolean; isSlotOverride?: boolean; isFirstIncomplete?: boolean }
  ) => {
    const exerciseIds = template.exercises.map((e: any) => e.exerciseId)
    const exercises = await Promise.all(exerciseIds.map((id: any) => ctx.db.get(id)))
    const exerciseMap = new Map(exercises.filter(Boolean).map((ex) => [ex!._id, ex!]))
    return {
      ...template,
      exercises: template.exercises.map((prescription: any) => ({
        ...prescription,
        exercise: exerciseMap.get(prescription.exerciseId),
      })),
      _isFocusOverride: flags.isFocusOverride ?? false,
      _isSlotOverride: flags.isSlotOverride ?? false,
      _isFirstIncomplete: flags.isFirstIncomplete ?? false,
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
  if (overrideRecord?.todayFocusTemplateId && focusIsToday) {
    const focusTemplate = await ctx.db.get(overrideRecord.todayFocusTemplateId)
    // A focus saved before its phase was checked (or a stale one) is skipped
    // while the phase is locked: Today falls back to the program. So is one
    // above the athlete's level, which startSession would refuse
    if (
      focusTemplate &&
      isPhaseUnlocked(program, focusTemplate.phase) &&
      !isAboveLevel(program, focusTemplate)
    ) {
      return getTemplateWithExercises(focusTemplate, { isFocusOverride: true })
    }
  }

  // PRIORITY 2b: A workout of this phase moved onto today on the calendar,
  // if it isn't done. The calendar shows it on today, so Today offers it too.
  const movedToToday = overrideRecord?.dateOverrides?.find(
    (o) => o.dateISO === todayISO && o.phase === program.currentPhase && !completion.isSlotDone(o)
  )
  const movedTemplateId = movedToToday ? completion.templateAt(movedToToday) : undefined
  const movedTemplate = movedTemplateId ? await ctx.db.get(movedTemplateId) : null
  if (movedTemplate) {
    return getTemplateWithExercises(movedTemplate, { isSlotOverride: true })
  }

  // Map user week to template week (templates only exist for weeks 1-4)
  const weeksPerPhase = program.weeksPerPhase ?? DEFAULT_WEEKS_PER_PHASE
  const templateWeek = mapUserWeekToTemplateWeek(program.currentWeek, weeksPerPhase)

  // Get all workouts for current week (considering slot overrides)
  const weekWorkouts = await ctx.db
    .query('program_templates')
    .withIndex('by_assignment', (q) =>
      q
        .eq('gppCategoryId', program.gppCategoryId)
        .eq('phase', program.currentPhase)
        .eq('skillLevel', program.skillLevel)
        .eq('week', templateWeek)
    )
    .collect()

  // The override the program uses for a slot. Completion leaves out one whose
  // workout was deleted or is from another skill level
  const slotOverrideFor = (day: number) => {
    const slot = { phase: program.currentPhase, week: program.currentWeek, day }
    const saved = overrideRecord?.slotOverrides.find(
      (o) => o.phase === slot.phase && o.week === slot.week && o.day === day
    )
    const used = saved && String(completion.templateAt(slot)) === String(saved.templateId)
    return { saved, used }
  }

  // Apply slot overrides to get effective workout order
  const getEffectiveTemplateForSlot = async (day: number) => {
    const { saved: slotOverride, used } = slotOverrideFor(day)

    if (slotOverride) {
      const overriddenTemplate = used ? await ctx.db.get(slotOverride.templateId) : null
      if (!overriddenTemplate) {
        // Stale override: fall back to original
        // TODO: Consider adding a scheduled job to clean up stale overrides periodically
        // or expose a user-facing "schedule health" indicator in settings
        console.warn(
          `[STALE_OVERRIDE] user=${user._id} template=${slotOverride.templateId} day=${day}. Falling back to original.`
        )
        return weekWorkouts.find((w) => w.day === day) ?? null
      }
      return overriddenTemplate
    }

    return weekWorkouts.find((w) => w.day === day) ?? null
  }

  // PRIORITY 3: Find first incomplete workout in current week
  // We iterate through days in order and return the first workout that hasn't been completed.
  // This ensures users always see their next actionable workout as "today's workout".
  const sortedDays = [...new Set(weekWorkouts.map((w) => w.day))].sort((a, b) => a - b)

  for (const day of sortedDays) {
    const template = await getEffectiveTemplateForSlot(day)
    const slot = { phase: program.currentPhase, week: program.currentWeek, day }
    if (template && !completion.isSlotDone(slot)) {
      const hasSlotOverride = !!slotOverrideFor(day).used
      // isFirstIncomplete semantics:
      // - TRUE when the first incomplete workout is NOT on the user's originally scheduled day
      //   (e.g., user completed Day 1, so Day 2 becomes "first incomplete" but their schedule says Day 1)
      // - FALSE when the first incomplete workout IS on the scheduled day
      //   (e.g., Day 1 is incomplete and schedule says Day 1 - normal case)
      // This helps UI distinguish: show "first available" badge vs "scheduled today" badge
      const isFirstIncomplete = day !== program.currentDay
      return getTemplateWithExercises(template, {
        isSlotOverride: hasSlotOverride,
        isFirstIncomplete,
      })
    }
  }

  // All workouts in current week are completed, return the scheduled slot
  const scheduledTemplate = await getEffectiveTemplateForSlot(program.currentDay)
  if (scheduledTemplate) {
    return getTemplateWithExercises(scheduledTemplate, { isSlotOverride: false })
  }

  return null
}

/**
 * Get phase overview with user's schedule overrides applied
 *
 * This returns the workouts for a phase, but with the user's
 * custom slot assignments (from drag-and-drop reordering) applied.
 *
 * The key insight: slot overrides store which template is assigned to each slot.
 * When displaying, we need to show the overridden template in each slot's position.
 *
 * For dynamic weeks: This returns data organized by USER weeks (1 to weeksPerPhase),
 * not template weeks (1-4). Each user week maps to a template week for content.
 */
export const getPhaseOverviewWithOverrides = query({
  args: {
    phase: phaseValidator,
  },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity()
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

    // Get dynamic weeks per phase (fallback to 4 for existing users)
    const weeksPerPhase = program.weeksPerPhase ?? DEFAULT_WEEKS_PER_PHASE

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

    // Create a map by template week
    const templatesByWeek = new Map<number, typeof allTemplates>()
    allTemplates.forEach((t) => {
      const week = templatesByWeek.get(t.week) || []
      week.push(t)
      templatesByWeek.set(t.week, week)
    })

    // Get user's override record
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

    // Create a map of all templates by ID for override lookup
    const templateById = new Map(allTemplates.map((t) => [t._id, t]))

    // Build result for each USER week (1 to weeksPerPhase)
    const result: { week: number; workouts: typeof allTemplates }[] = []

    for (let userWeek = 1; userWeek <= weeksPerPhase; userWeek++) {
      // Map user week to template week (1-4)
      const templateWeek = mapUserWeekToTemplateWeek(userWeek, weeksPerPhase)

      // Get templates for this template week
      const weekTemplates = templatesByWeek.get(templateWeek) || []

      // Apply overrides for this user week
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

// ─────────────────────────────────────────────────────────────────────────────
// MUTATIONS
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Set today's workout focus
 * Temporarily overrides what workout to show/do today
 */
export const setTodayFocus = mutation({
  args: {
    templateId: v.id('program_templates'),
  },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity()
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

    if (template.gppCategoryId !== program.gppCategoryId) {
      throw new Error('Template does not belong to your program category')
    }

    // A locked phase's workout can't become today's focus
    if (!isPhaseUnlocked(program, template.phase)) {
      throw new Error(PHASE_LOCKED_MESSAGE)
    }

    // Nor can one from a harder plan
    if (isAboveLevel(program, template)) {
      throw new ConvexError(ABOVE_LEVEL_MESSAGE)
    }

    // Prevent setting completed workout as today's focus (done in this block)
    const completion = await loadProgramCompletion(ctx, program)
    if (completion.isWorkoutDone(args.templateId)) {
      throw new Error("Cannot set completed workout as today's focus")
    }

    const now = Date.now()

    // Get or create override record
    const existingOverride = await ctx.db
      .query('user_schedule_overrides')
      .withIndex('by_user_program', (q) => q.eq('userProgramId', program._id))
      .first()

    if (existingOverride) {
      await ctx.db.patch(existingOverride._id, {
        todayFocusTemplateId: args.templateId,
        todayFocusSetAt: now,
        updatedAt: now,
      })
    } else {
      await ctx.db.insert('user_schedule_overrides', {
        userId: user._id,
        userProgramId: program._id,
        todayFocusTemplateId: args.templateId,
        todayFocusSetAt: now,
        slotOverrides: [],
        createdAt: now,
        updatedAt: now,
      })
    }

    return { success: true, templateId: args.templateId }
  },
})

/**
 * Clear today's focus (revert to default/scheduled workout)
 */
export const clearTodayFocus = mutation({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity()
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
      await ctx.db.patch(existingOverride._id, {
        todayFocusTemplateId: undefined,
        todayFocusSetAt: undefined,
        updatedAt: Date.now(),
      })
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
  const existingOverride = await ctx.db
    .query('user_schedule_overrides')
    .withIndex('by_user_program', (q) => q.eq('userProgramId', program._id))
    .first()

  const weeksPerPhase = program.weeksPerPhase ?? DEFAULT_WEEKS_PER_PHASE

  const getTemplateForSlot = async (slot: WorkoutSlotRef) => {
    if (existingOverride) {
      const existingSlotOverride = existingOverride.slotOverrides.find(
        (o) => o.phase === slot.phase && o.week === slot.week && o.day === slot.day
      )
      if (existingSlotOverride) {
        const saved = await ctx.db.get(existingSlotOverride.templateId)
        // One that was deleted, or saved at another skill level, isn't used:
        // the slot holds its own workout (see loadProgramCompletion)
        if (saved?.skillLevel === program.skillLevel) return saved
      }
    }

    const templateWeek = mapUserWeekToTemplateWeek(slot.week, weeksPerPhase)

    return await ctx.db
      .query('program_templates')
      .withIndex('by_assignment', (q) =>
        q
          .eq('gppCategoryId', program.gppCategoryId)
          .eq('phase', slot.phase)
          .eq('skillLevel', program.skillLevel)
          .eq('week', templateWeek)
          .eq('day', slot.day)
      )
      .first()
  }

  return {
    existingOverride,
    templateA: await getTemplateForSlot(slotA),
    templateB: await getTemplateForSlot(slotB),
  }
}

/**
 * The slot overrides after swapping the workouts on two slots.
 */
export function swappedOverrides(
  existingOverride: Doc<'user_schedule_overrides'> | null,
  slotA: WorkoutSlotRef,
  slotB: WorkoutSlotRef,
  templateA: Id<'program_templates'>,
  templateB: Id<'program_templates'>
) {
  const at = (o: WorkoutSlotRef, slot: WorkoutSlotRef) =>
    o.phase === slot.phase && o.week === slot.week && o.day === slot.day
  return [
    ...(existingOverride?.slotOverrides ?? []).filter((o) => !at(o, slotA) && !at(o, slotB)),
    { phase: slotA.phase, week: slotA.week, day: slotA.day, templateId: templateB },
    { phase: slotB.phase, week: slotB.week, day: slotB.day, templateId: templateA },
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

  const { existingOverride, templateA, templateB } = await resolveSlotPair(
    ctx,
    program,
    slotA,
    slotB
  )

  if (!templateA || !templateB) {
    throw new Error('One or both workout slots are empty (rest days)')
  }

  const completion = await loadProgramCompletion(ctx, program)
  if (completion.isSlotDone(slotA) || completion.isSlotDone(slotB)) {
    throw new Error('Cannot swap: one or both workouts are already completed')
  }

  if (templateA.phase !== slotA.phase || templateB.phase !== slotB.phase) {
    throw new Error('Template phase mismatch: override references template from different phase')
  }

  const now = Date.now()
  const newSlotOverrides = swappedOverrides(
    existingOverride,
    slotA,
    slotB,
    templateA._id,
    templateB._id
  )
  if (!completion.keepsDone(newSlotOverrides)) {
    throw new Error("Cannot swap: it would move a workout that's already done")
  }

  if (existingOverride) {
    await ctx.db.patch(existingOverride._id, {
      slotOverrides: newSlotOverrides,
      updatedAt: now,
    })
  } else {
    await ctx.db.insert('user_schedule_overrides', {
      userId: user._id,
      userProgramId: program._id,
      slotOverrides: newSlotOverrides,
      createdAt: now,
      updatedAt: now,
    })
  }

  return { success: true as const }
}
