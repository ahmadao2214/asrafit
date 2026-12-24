import { getActiveIdentity, getContinuityUser } from './authHelpers'
import { workoutEquipmentArgs } from './equipmentValidators'
import { relevantHomeGear, swapsForTemplate } from './equipmentCatalog'
import { equipmentNeeds, workoutEquipment } from './workoutEquipment'
import { query, internalMutation } from './_generated/server'
import { v } from 'convex/values'
import {
  INTENSITY_CONFIG,
  BODYWEIGHT_INTENSITY_CONFIG,
  scaleRepsOrDuration,
  isBodyweightExercise,
  type Intensity,
  // Category-specific intensity imports
  type CategoryId,
  type AgeGroup,
  type Phase,
  getExperienceBucket,
  normalizeAgeGroup,
  estimateSessionMinutes,
} from './intensityScaling'
import { suggestLoads } from './suggestedLoads'
import { dosedRows, loadMaxes, loadTemplateExercises, sessionDosedRows } from './doses'
import { startDoseProfile } from './startPlan'
import { athleteDayArgs } from './athleteClock'
import { slotKey, workoutSlotArgs } from './blockCompletion'
import { loadProgramCompletion } from './programCompletion'
import { isAboveLevel } from './programShape'

/**
 * Program Templates - The Logic Engine
 *
 * Templates define the exact workout prescription for each combination of:
 * - GPP Category (1-4)
 * - Phase (GPP, SPP, SSP)
 * - Skill Level (Novice, Moderate, Advanced)
 * - Week (1-4)
 * - Day (1-7, though rest days have no template)
 *
 * HYBRID MODEL: Athletes can VIEW all templates in unlocked phases,
 * but can only INPUT data on their scheduled workout of the day.
 *
 * Max possible: 4 × 3 × 3 × 4 × 7 = 1008 (but rest days reduce this)
 * Practical estimate: ~432 templates (assuming 3 workout days per week)
 */

// Shared validators
const phaseValidator = v.union(v.literal('GPP'), v.literal('SPP'), v.literal('SSP'))

const skillLevelValidator = v.union(
  v.literal('Novice'),
  v.literal('Moderate'),
  v.literal('Advanced')
)

// Exercise prescription validator
const exercisePrescriptionValidator = v.object({
  exerciseId: v.id('exercises'),
  sets: v.number(),
  reps: v.string(), // "10-12", "5", "AMRAP", "30s"
  tempo: v.optional(v.string()), // "3010", "X010"
  restSeconds: v.number(), // Seconds between sets
  notes: v.optional(v.string()),
  orderIndex: v.number(),
  superset: v.optional(v.string()), // "A", "B"
})

// ─────────────────────────────────────────────────────────────────────────────
// QUERIES
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Get a workout template by coordinates
 * Returns template with exercise details populated
 */
export const getWorkout = query({
  args: {
    gppCategoryId: v.number(),
    phase: phaseValidator,
    skillLevel: skillLevelValidator,
    week: v.number(),
    day: v.number(),
  },
  handler: async (ctx, args) => {
    const template = await ctx.db
      .query('program_templates')
      .withIndex('by_assignment', (q) =>
        q
          .eq('gppCategoryId', args.gppCategoryId)
          .eq('phase', args.phase)
          .eq('skillLevel', args.skillLevel)
          .eq('week', args.week)
          .eq('day', args.day)
      )
      .first()

    if (!template) {
      return null
    }

    // Fetch exercise details for each prescription
    const exerciseIds = template.exercises.map((e) => e.exerciseId)
    const exercises = await Promise.all(exerciseIds.map((id) => ctx.db.get(id)))

    const exerciseMap = new Map(exercises.filter(Boolean).map((ex) => [ex!._id, ex!]))

    // Return template with exercise details inline
    return {
      ...template,
      exercises: template.exercises.map((prescription) => ({
        ...prescription,
        exercise: exerciseMap.get(prescription.exerciseId),
      })),
    }
  },
})

/**
 * Get template by ID
 */
export const getById = query({
  args: { templateId: v.id('program_templates') },
  handler: async (ctx, args) => {
    return await ctx.db.get(args.templateId)
  },
})

/**
 * Get template by ID with exercise details
 */
export const getByIdWithExercises = query({
  args: { templateId: v.id('program_templates') },
  handler: async (ctx, args) => {
    const template = await ctx.db.get(args.templateId)
    if (!template) return null

    const exerciseIds = template.exercises.map((e) => e.exerciseId)
    const exercises = await Promise.all(exerciseIds.map((id) => ctx.db.get(id)))

    const exerciseMap = new Map(exercises.filter(Boolean).map((ex) => [ex!._id, ex!]))

    return {
      ...template,
      exercises: template.exercises.map((prescription) => ({
        ...prescription,
        exercise: exerciseMap.get(prescription.exerciseId),
      })),
    }
  },
})

/**
 * Get all templates for a week (week overview)
 *
 * HYBRID MODEL: Athletes can browse this to see upcoming workouts
 * in their training block, but can only input on scheduled day.
 */
export const getWeekOverview = query({
  args: {
    gppCategoryId: v.number(),
    phase: phaseValidator,
    skillLevel: skillLevelValidator,
    week: v.number(),
  },
  handler: async (ctx, args) => {
    const templates = await ctx.db
      .query('program_templates')
      .withIndex('by_assignment', (q) =>
        q
          .eq('gppCategoryId', args.gppCategoryId)
          .eq('phase', args.phase)
          .eq('skillLevel', args.skillLevel)
          .eq('week', args.week)
      )
      .collect()

    return templates.sort((a, b) => a.day - b.day)
  },
})

/**
 * Get all templates for a phase (phase overview)
 *
 * HYBRID MODEL: Athletes can browse entire phase to plan ahead.
 * Only unlocked phases are accessible (GPP always, then SPP, then SSP).
 */
export const getPhaseOverview = query({
  args: {
    gppCategoryId: v.number(),
    phase: phaseValidator,
    skillLevel: skillLevelValidator,
  },
  handler: async (ctx, args) => {
    const filtered = await ctx.db
      .query('program_templates')
      .withIndex('by_assignment', (q) =>
        q
          .eq('gppCategoryId', args.gppCategoryId)
          .eq('phase', args.phase)
          .eq('skillLevel', args.skillLevel)
      )
      .collect()

    const byWeek = new Map<number, typeof filtered>()
    filtered.forEach((t) => {
      const week = byWeek.get(t.week) || []
      week.push(t)
      byWeek.set(t.week, week)
    })

    return Array.from(byWeek.entries())
      .sort(([a], [b]) => a - b)
      .map(([week, workouts]) => ({
        week,
        workouts: workouts.sort((a, b) => a.day - b.day),
      }))
  },
})

/**
 * Check if a template exists for given coordinates
 * Used to determine if a day is a workout day or rest day
 */
export const exists = query({
  args: {
    gppCategoryId: v.number(),
    phase: phaseValidator,
    skillLevel: skillLevelValidator,
    week: v.number(),
    day: v.number(),
  },
  handler: async (ctx, args) => {
    const template = await ctx.db
      .query('program_templates')
      .withIndex('by_assignment', (q) =>
        q
          .eq('gppCategoryId', args.gppCategoryId)
          .eq('phase', args.phase)
          .eq('skillLevel', args.skillLevel)
          .eq('week', args.week)
          .eq('day', args.day)
      )
      .first()

    return template !== null
  },
})

/**
 * Check whether program templates are seeded across all 4 GPP categories,
 * reading at most one document per category (4 reads instead of scanning all
 * 1,008 templates). Used by verify doctor and deploy.
 */
export const seedStatus = query({
  args: {},
  handler: async (ctx) => {
    for (const categoryId of [1, 2, 3, 4]) {
      const template = await ctx.db
        .query('program_templates')
        .withIndex('by_category_phase', (q) => q.eq('gppCategoryId', categoryId))
        .first()
      if (!template) {
        return { hasTemplates: false }
      }
    }
    return { hasTemplates: true }
  },
})

/**
 * Get template count
 */
export const getCount = query({
  args: {},
  handler: async (ctx) => {
    const templates = await ctx.db.query('program_templates').collect()
    return templates.length
  },
})

// ─────────────────────────────────────────────────────────────────────────────
// MUTATIONS (For seeding templates)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Create a program template
 */
export const create = internalMutation({
  args: {
    gppCategoryId: v.number(),
    phase: phaseValidator,
    skillLevel: skillLevelValidator,
    week: v.number(),
    day: v.number(),
    name: v.string(),
    description: v.optional(v.string()),
    estimatedDurationMinutes: v.number(), // Duration in minutes
    exercises: v.array(exercisePrescriptionValidator),
  },
  handler: async (ctx, args) => {
    // Check if template already exists for this coordinate
    const existing = await ctx.db
      .query('program_templates')
      .withIndex('by_assignment', (q) =>
        q
          .eq('gppCategoryId', args.gppCategoryId)
          .eq('phase', args.phase)
          .eq('skillLevel', args.skillLevel)
          .eq('week', args.week)
          .eq('day', args.day)
      )
      .first()

    if (existing) {
      throw new Error(
        `Template already exists for Category ${args.gppCategoryId}, ${args.phase}, ${args.skillLevel}, Week ${args.week}, Day ${args.day}`
      )
    }

    return await ctx.db.insert('program_templates', args)
  },
})

/**
 * Upsert a program template (for seeding - creates or updates)
 */
export const upsert = internalMutation({
  args: {
    gppCategoryId: v.number(),
    phase: phaseValidator,
    skillLevel: skillLevelValidator,
    week: v.number(),
    day: v.number(),
    name: v.string(),
    description: v.optional(v.string()),
    estimatedDurationMinutes: v.number(), // Duration in minutes
    exercises: v.array(exercisePrescriptionValidator),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query('program_templates')
      .withIndex('by_assignment', (q) =>
        q
          .eq('gppCategoryId', args.gppCategoryId)
          .eq('phase', args.phase)
          .eq('skillLevel', args.skillLevel)
          .eq('week', args.week)
          .eq('day', args.day)
      )
      .first()

    if (existing) {
      await ctx.db.patch(existing._id, args)
      return { id: existing._id, action: 'updated' as const }
    }

    const id = await ctx.db.insert('program_templates', args)
    return { id, action: 'created' as const }
  },
})

/**
 * Delete a template (for cleanup during development)
 */
export const remove = internalMutation({
  args: { templateId: v.id('program_templates') },
  handler: async (ctx, args) => {
    await ctx.db.delete(args.templateId)
    return { success: true }
  },
})

// ─────────────────────────────────────────────────────────────────────────────
// INTENSITY SCALING QUERIES
// ─────────────────────────────────────────────────────────────────────────────

// Intensity validator for queries
const intensityValidator = v.union(v.literal('Low'), v.literal('Moderate'), v.literal('High'))

/**
 * Get workout template with intensity scaling applied
 *
 * This query fetches a template and applies intensity scaling to all exercises.
 * For weighted exercises, it uses the athlete's 1RM (if known) to calculate target weight.
 * For bodyweight exercises, it scales reps/duration and may substitute with easier/harder variants.
 */
export const getWorkoutWithIntensity = query({
  args: {
    templateId: v.id('program_templates'),
    intensity: intensityValidator,
  },
  handler: async (ctx, args) => {
    const identity = await getActiveIdentity(ctx)

    // Get the template
    const template = await ctx.db.get(args.templateId)
    if (!template) {
      return null
    }

    // Fetch exercise details
    const exerciseIds = template.exercises.map((e) => e.exerciseId)
    const exercises = await Promise.all(exerciseIds.map((id) => ctx.db.get(id)))

    const exerciseMap = new Map(exercises.filter(Boolean).map((ex) => [ex!._id.toString(), ex!]))

    // Get user's 1RM records if authenticated
    let userMaxMap: Record<string, number> = {}
    if (identity) {
      const user = await ctx.db
        .query('users')
        .withIndex('by_clerk', (q) => q.eq('clerkId', identity.subject))
        .first()

      if (user) {
        const userMaxes = await ctx.db
          .query('user_maxes')
          .withIndex('by_user', (q) => q.eq('userId', user._id))
          .collect()

        for (const max of userMaxes) {
          userMaxMap[max.exerciseId.toString()] = max.oneRepMax
        }
      }
    }

    // Get intensity configuration from shared module (single source of truth)
    const config = INTENSITY_CONFIG[args.intensity]
    const bwConfig = BODYWEIGHT_INTENSITY_CONFIG[args.intensity]
    const avgPercent = (config.oneRepMaxPercent.min + config.oneRepMaxPercent.max) / 2

    // Apply intensity scaling to each exercise
    const scaledExercises = template.exercises.map((prescription) => {
      const exercise = exerciseMap.get(prescription.exerciseId.toString())
      const oneRepMax = userMaxMap[prescription.exerciseId.toString()]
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
          if (args.intensity === 'Low' && exercise.progressions.easier) {
            exerciseSlug = exercise.progressions.easier
            isSubstituted = true
          } else if (args.intensity === 'High' && exercise.progressions.harder) {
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
        const scaledRest = Math.max(
          15,
          Math.round(prescription.restSeconds * config.restMultiplier)
        )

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

    return {
      ...template,
      exercises: scaledExercises,
      appliedIntensity: args.intensity,
      intensityConfig: {
        percentOf1RM: Math.round(avgPercent * 100),
        rpeTarget: config.rpeTarget,
      },
    }
  },
})

// ─────────────────────────────────────────────────────────────────────────────
// CATEGORY-SPECIFIC INTENSITY SCALING
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Get workout template with category-specific intensity scaling applied
 *
 * This query uses the athlete's profile (category, age, experience) to
 * automatically calculate appropriate exercise parameters without requiring
 * the user to select an intensity level.
 *
 * Key differences from getWorkoutWithIntensity:
 * - No user-selected intensity (Low/Moderate/High)
 * - Parameters derived from CATEGORY_PHASE_CONFIG matrix
 * - Sets/reps determined by AGE_EXPERIENCE_MATRIX
 * - Safety caps from AGE_SAFETY_CONSTRAINTS
 * - Bodyweight variants from BODYWEIGHT_VARIANT_MATRIX
 */
export const getWorkoutWithScaling = query({
  args: {
    ...workoutEquipmentArgs,
    templateId: v.id('program_templates'),
    // The athlete's day, as Start gets it, so a cascade lands the same way
    ...athleteDayArgs,
    // The copy the athlete opened, when the phase repeats the workout. The
    // answer's `slot` tells the app this backend takes one (useScaledWorkout)
    ...workoutSlotArgs,
  },
  handler: async (ctx, args) => {
    const user = await getContinuityUser(ctx)
    if (!user) {
      return null
    }

    // Get the template
    const template = await ctx.db.get(args.templateId)
    if (!template) {
      return null
    }

    // Get user's program for category and age group
    const userProgram = await ctx.db
      .query('user_programs')
      .withIndex('by_user', (q) => q.eq('userId', user._id))
      .first()

    if (!userProgram) {
      return null
    }

    // A workout already open shows the dose its session started with, as
    // Execute and Today do (sessionDosedRows). Any other shows the dose Start
    // would give it now: the week of the slot it lands in, after the cascade
    // a future workout triggers (see planStart).
    const openSession = await ctx.db
      .query('gpp_workout_sessions')
      .withIndex('by_user_status', (q) => q.eq('userId', user._id).eq('status', 'in_progress'))
      .first()
    const completion = await loadProgramCompletion(ctx, userProgram)
    // Undefined for a slot that doesn't hold the workout (any more): the answer
    // then has no slot, and no other copy's open session
    const opened = args.slot && completion.slotHolding(args.slot, template._id)
    const openSlot =
      openSession?.templateId === template._id ? completion.openSlot(openSession) : undefined
    const open =
      openSession?.templateId === template._id &&
      (!args.slot || (opened && openSlot && slotKey(openSlot) === slotKey(opened)))
        ? openSession
        : null
    const { plan, profile: fresh } = await startDoseProfile(
      ctx,
      user._id,
      userProgram,
      template,
      args,
      // An open workout is resumed, which never cascades
      { skipCascade: !!open, completion, slot: opened }
    )
    // The slot it fills: an open workout's own, as the calendar marks it
    const slot = open ? openSlot : plan.slot
    // The copy on screen: the one opened, before Start moves it to today
    const shown = args.slot ? opened : slot
    const categoryId = userProgram.gppCategoryId as CategoryId
    const phase = template.phase as Phase
    // One finished before the athlete moved to an easier level can't be started
    // again, so there is no fresh dose to show: it reads as it was done
    const saved =
      open ??
      (shown && isAboveLevel(userProgram, template) ? completion.lastSessionFor(shown) : undefined)
    const ageGroup = normalizeAgeGroup(saved?.scalingSnapshot?.ageGroup ?? fresh.ageGroup)
    const yearsOfExperience = saved?.scalingSnapshot?.yearsOfExperience ?? fresh.yearsOfExperience
    const experienceBucket = getExperienceBucket(yearsOfExperience)

    const equipment = workoutEquipment(
      user,
      saved ? saved.equipmentSetup : (args.equipmentSetup ?? userProgram.equipmentSetup),
      args.restoreIndices
    )
    const exerciseMap = await loadTemplateExercises(
      ctx,
      [template],
      saved ? [saved] : [],
      equipment
    )
    const maxes = saved?.scalingSnapshot?.prescriptions ? {} : await loadMaxes(ctx, user._id)

    // Every screen's dose comes from prescribeTemplateExercise
    const scaledExercises = saved
      ? sessionDosedRows(saved, template.exercises, exerciseMap, maxes)
      : await suggestLoads(
          ctx,
          user._id,
          dosedRows(template, exerciseMap, fresh, maxes, equipment),
          fresh,
          maxes,
          equipment.setup
        )

    // Category name mapping for display
    const categoryNames: Record<number, string> = {
      1: 'Endurance',
      2: 'Power',
      3: 'Rotational',
      4: 'Strength',
    }

    return {
      ...template,
      exercises: scaledExercises.map((row) => ({
        ...row,
        equipmentNeeds: equipmentNeeds(row.exercise),
      })),
      plannedOrder: plan.plannedOrder,
      equipmentSetup: equipment.setup,
      // Only the Home options this workout's lifts or their replacements can use
      equipmentGear: relevantHomeGear(
        scaledExercises.map((row) => ({
          slug:
            'equipmentChange' in row && row.equipmentChange
              ? row.equipmentChange.sourceSlug
              : (row.exercise?.slug ?? ''),
          equipment: row.exercise?.equipment,
        })),
        swapsForTemplate(template.exercises, equipment.swaps)
      ),
      // The plan week the workout is scheduled in (user week), for headings
      scheduledWeek: (shown ?? args.slot)?.week ?? template.week,
      // Null for a slot that was named but doesn't hold the workout: it has moved
      slot: completion.slotForClient(shown),
      // Finished before a move to an easier level: it can be read, not started
      aboveLevel: isAboveLevel(userProgram, template),
      // The length of the dose shown, not of the template's own numbers
      estimatedDurationMinutes: estimateSessionMinutes(scaledExercises),
      // Scaling context for reference (used internally)
      scalingContext: {
        categoryId,
        phase,
        templateWeek: saved ? saved.scalingSnapshot?.templateWeek : fresh.templateWeek,
        ageGroup,
        yearsOfExperience,
        experienceBucket,
      },
      // User-friendly scaling info for display
      scalingInfo: {
        ageGroup,
        categoryName: categoryNames[categoryId] || 'General',
      },
    }
  },
})
