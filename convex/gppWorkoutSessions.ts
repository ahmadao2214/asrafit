import { mutation, query, type MutationCtx, type QueryCtx } from './_generated/server'
import { slotOnDate } from './blockCompletion'
import { loadProgramCompletion } from './programCompletion'
import { athleteDayArgs, athleteToday } from './athleteClock'
import { getWorkoutForDate } from './workoutCalendar'
import { DEFAULT_WEEKS_PER_PHASE, mapUserWeekToTemplateWeek } from './weekMapping'
import { ConvexError, v } from 'convex/values'
import { getCurrentUser } from './authHelpers'
import { isPhaseUnlocked, PHASE_LOCKED_MESSAGE } from './phaseUnlocks'
import { ABOVE_LEVEL_MESSAGE, isAboveLevel } from './programShape'
import type { Doc, Id } from './_generated/dataModel'
import { alignCompletionsToTemplate, isWarmupExercise } from '../lib/executionOrder'
import {
  abandonedPause,
  activeSeconds,
  PAUSED_SESSION_MESSAGE,
  pausedSecondsAfterResume,
} from '../lib/sessionTiming'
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
  getCategoryExerciseParameters,
  getExerciseFocus,
  getExperienceBucket,
  getBodyweightVariant,
  formatTempo,
  normalizeAgeGroup,
} from './intensityScaling'

/**
 * GPP Workout Sessions - Execution Tracking
 *
 * Tracks workout execution against program templates.
 * Athletes create sessions for their scheduled workout of the day.
 *
 * UX Model: "Start = Swap" with Cascade
 * When starting a workout scheduled for a future date:
 * 1. That workout moves to today's slot
 * 2. Today's original workout shifts to the next slot
 * 3. All workouts between cascade down
 */

// Calendar date mapping types
type CalendarPhase = 'GPP' | 'SPP' | 'SSP'

interface WorkoutSlot {
  phase: CalendarPhase
  week: number
  day: number
}

// Constants for calendar calculations
const PHASE_ORDER: CalendarPhase[] = ['GPP', 'SPP', 'SSP']

const DEFAULT_TRAINING_DAYS: Record<number, number[]> = {
  1: [1],
  2: [1, 4],
  3: [1, 3, 5],
  4: [1, 2, 4, 5],
  5: [1, 2, 3, 4, 5],
  6: [1, 2, 3, 4, 5, 6],
  7: [0, 1, 2, 3, 4, 5, 6],
}

function getAbsoluteIndex(
  slot: WorkoutSlot,
  workoutsPerWeek: number,
  weeksPerPhase: number
): number {
  const phaseIdx = PHASE_ORDER.indexOf(slot.phase)
  return (
    phaseIdx * weeksPerPhase * workoutsPerWeek + (slot.week - 1) * workoutsPerWeek + (slot.day - 1)
  )
}

// Validators
const phaseValidator = v.union(v.literal('GPP'), v.literal('SPP'), v.literal('SSP'))

const sessionStatusValidator = v.union(
  v.literal('in_progress'),
  v.literal('completed'),
  v.literal('abandoned')
)

const setCompletionValidator = v.object({
  repsCompleted: v.optional(v.number()),
  durationSeconds: v.optional(v.number()),
  weight: v.optional(v.number()),
  rpe: v.optional(v.number()), // Rate of Perceived Exertion 1-10
  completed: v.boolean(),
  skipped: v.boolean(),
})

const exerciseCompletionValidator = v.object({
  exerciseId: v.id('exercises'),
  completed: v.boolean(),
  skipped: v.boolean(),
  notes: v.optional(v.string()),
  sets: v.array(setCompletionValidator),
})

function buildEmptySetCompletions(count: number) {
  return Array.from({ length: Math.max(1, count) }, () => ({
    repsCompleted: undefined,
    durationSeconds: undefined,
    weight: undefined,
    rpe: undefined,
    completed: false,
    skipped: false,
  }))
}

type SessionCompletion = Doc<'gpp_workout_sessions'>['exercises'][number]

/**
 * A session as queries hand it out: without `lastActiveAt`. That is server
 * bookkeeping for sessions left open (no client reads it), and an open
 * workout's heartbeat rewrites it every 30 seconds; returned, every beat
 * would change these results and re-render Execute and Today.
 */
export function sessionForClient<T extends { lastActiveAt?: number }>(
  session: T
): Omit<T, 'lastActiveAt'> {
  const { lastActiveAt: _lastActiveAt, ...rest } = session
  return rest
}

/**
 * The saved completions in template order, one per template exercise, each
 * sized to its own exercise's prescription. Saves from earlier builds can hold
 * an exercise's sets in another exercise's slot, so they are matched by
 * exerciseId before any resizing. A main exercise with nothing saved gets
 * empty sets; a warmup with nothing saved counts as skipped, as the execution
 * screen treats it.
 */
function alignSessionExercises(
  templateExercises: ReadonlyArray<{
    exerciseId: SessionCompletion['exerciseId']
    section?: string
    notes?: string
  }>,
  saved: SessionCompletion[],
  prescribedSetsAt: (index: number) => number
): SessionCompletion[] {
  const slots = templateExercises.map((ex) => ({
    exerciseId: String(ex.exerciseId),
    section: ex.section,
    notes: ex.notes,
  }))
  const aligned = alignCompletionsToTemplate(slots, saved)
  return aligned.map((completion, index) => {
    const prescribedSets = prescribedSetsAt(index)
    if (completion) {
      return { ...completion, sets: normalizeSetCompletions(completion.sets, prescribedSets) }
    }
    const exerciseId = templateExercises[index].exerciseId
    if (isWarmupExercise(slots[index])) {
      return {
        exerciseId,
        completed: true,
        skipped: true,
        sets: Array.from({ length: Math.max(1, prescribedSets) }, () => ({
          completed: true,
          skipped: true,
        })),
      }
    }
    return {
      exerciseId,
      completed: false,
      skipped: false,
      sets: buildEmptySetCompletions(prescribedSets),
    }
  })
}

function normalizeSetCompletions<
  T extends {
    completed: boolean
    skipped: boolean
    repsCompleted?: number
    durationSeconds?: number
    weight?: number
    rpe?: number
  },
>(sets: T[], prescribedSets: number): T[] {
  const targetCount = Math.max(1, prescribedSets)

  if (sets.length === targetCount) {
    return sets
  }

  if (sets.length > targetCount) {
    // Trim only trailing sets that hold nothing. Sessions saved by older
    // builds can have an exercise's sets in another exercise's slot; the
    // client re-aligns them by exerciseId, so logged sets must survive here.
    const hasData = (set: T) =>
      set.completed ||
      set.skipped ||
      set.repsCompleted !== undefined ||
      set.durationSeconds !== undefined ||
      set.weight !== undefined ||
      set.rpe !== undefined
    let keep = targetCount
    sets.forEach((set, index) => {
      if (hasData(set)) keep = Math.max(keep, index + 1)
    })
    return sets.slice(0, keep)
  }

  return [
    ...sets,
    ...Array.from(
      { length: targetCount - sets.length },
      () =>
        ({
          repsCompleted: undefined,
          durationSeconds: undefined,
          weight: undefined,
          rpe: undefined,
          completed: false,
          skipped: false,
        }) as T
    ),
  ]
}

// ─────────────────────────────────────────────────────────────────────────────
// QUERIES
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Get the current in-progress session for the user
 *
 * NOTE: This query is defensive and returns null on any error
 * to prevent client crashes when data is inconsistent.
 */
export const getCurrentSession = query({
  args: {},
  handler: async (ctx) => {
    try {
      const identity = await ctx.auth.getUserIdentity()
      if (!identity) {
        return null
      }

      const user = await ctx.db
        .query('users')
        .withIndex('by_clerk', (q) => q.eq('clerkId', identity.subject))
        .first()

      if (!user) {
        return null
      }

      const session = await ctx.db
        .query('gpp_workout_sessions')
        .withIndex('by_user_status', (q) => q.eq('userId', user._id).eq('status', 'in_progress'))
        .first()

      if (!session) {
        return null
      }

      // Get the template for context (may be null if deleted)
      const template = await ctx.db.get(session.templateId)

      return {
        ...sessionForClient(session),
        template,
      }
    } catch (error) {
      console.error('getCurrentSession error:', error)
      return null
    }
  },
})

/**
 * Get the most recent session for a specific template
 * Used to check if today's workout has been completed
 *
 * NOTE: This query is defensive and returns null on any error
 * to prevent client crashes when data is inconsistent or when
 * called with invalid parameters from older client builds.
 *
 * The templateId is optional to allow old clients that might pass
 * undefined values to gracefully fail instead of throwing validation errors.
 */
export const getSessionForTemplate = query({
  args: { templateId: v.optional(v.id('program_templates')) },
  handler: async (ctx, args) => {
    try {
      // Early return if no templateId provided
      if (!args.templateId) {
        return null
      }

      const identity = await ctx.auth.getUserIdentity()
      if (!identity) {
        return null
      }

      const user = await ctx.db
        .query('users')
        .withIndex('by_clerk', (q) => q.eq('clerkId', identity.subject))
        .first()

      if (!user) {
        return null
      }

      // This athlete's most recent session for the template. Templates are
      // shared, so the index starts with the user: other athletes' sessions
      // must not push this one out of the result.
      const userSession = await ctx.db
        .query('gpp_workout_sessions')
        .withIndex('by_user_template', (q) =>
          q.eq('userId', user._id).eq('templateId', args.templateId!)
        )
        .order('desc')
        .first()

      if (!userSession) {
        return null
      }

      // A completed session only makes the workout done for where the athlete
      // is now: not from an earlier run of the phase, and not in a later week
      // that repeats the workout (phases longer than four weeks)
      if (userSession.status === 'completed') {
        const program = await ctx.db
          .query('user_programs')
          .withIndex('by_user', (q) => q.eq('userId', user._id))
          .first()
        if (program) {
          const completion = await loadProgramCompletion(ctx, program)
          if (!completion.isWorkoutDone(userSession.templateId)) {
            return null
          }
        }
      }

      // Get the template for context (may be null if deleted)
      const template = await ctx.db.get(userSession.templateId)

      return {
        ...sessionForClient(userSession),
        template,
      }
    } catch (error) {
      // Log error for debugging but don't crash the client
      console.error('getSessionForTemplate error:', error)
      return null
    }
  },
})

/**
 * Get a specific session by ID with full details
 *
 * INTENSITY SCALING (v2 - Category-Specific):
 * If the session has a scalingSnapshot, uses the category-specific intensity
 * system to calculate exercise parameters. Falls back to targetIntensity
 * (the old Low/Moderate/High system) for backward compatibility.
 */
export const getById = query({
  args: { sessionId: v.id('gpp_workout_sessions') },
  handler: async (ctx, args) => {
    // Same "not found" result for someone else's session, so IDs can't be probed
    const user = await getCurrentUser(ctx)
    if (!user) {
      return null
    }

    const session = await ctx.db.get(args.sessionId)
    if (!session || session.userId !== user._id) {
      return null
    }

    const template = await ctx.db.get(session.templateId)
    if (!template) {
      return { ...sessionForClient(session), template: null, exerciseDetails: [] }
    }

    // Fetch all exercise details
    const exerciseIds = template.exercises.map((e) => e.exerciseId)
    const exercises = await Promise.all(exerciseIds.map((id) => ctx.db.get(id)))

    const exerciseMap = new Map(exercises.filter(Boolean).map((ex) => [ex!._id.toString(), ex!]))

    // Get user's 1RM records for intensity scaling
    let userMaxMap: Record<string, number> = {}
    if (session.userId) {
      const userMaxes = await ctx.db
        .query('user_maxes')
        .withIndex('by_user', (q) => q.eq('userId', session.userId))
        .collect()

      for (const max of userMaxes) {
        userMaxMap[max.exerciseId.toString()] = max.oneRepMax
      }
    }

    // Check if we have the new scaling snapshot (category-specific system)
    if (session.scalingSnapshot) {
      // Use category-specific intensity system
      const {
        categoryId,
        phase,
        ageGroup: rawAgeGroup,
        yearsOfExperience,
      } = session.scalingSnapshot
      const ageGroup = normalizeAgeGroup(rawAgeGroup)
      const experienceBucket = getExperienceBucket(yearsOfExperience)

      const scaledExercises = template.exercises.map((prescription) => {
        const exercise = exerciseMap.get(prescription.exerciseId.toString())
        const oneRepMax = userMaxMap[prescription.exerciseId.toString()]

        // Detect exercise focus
        const exerciseFocus = getExerciseFocus(exercise?.tags, exercise?.equipment)

        // Get category-specific parameters
        const params = getCategoryExerciseParameters(
          categoryId as CategoryId,
          phase as Phase,
          ageGroup as AgeGroup,
          yearsOfExperience,
          exerciseFocus,
          exercise?.tags,
          exercise?.equipment
        )

        // Calculate average 1RM% for weight recommendation
        const avgPercent = (params.oneRepMaxPercent.min + params.oneRepMaxPercent.max) / 2

        if (exerciseFocus === 'bodyweight') {
          // Bodyweight exercise - get variant based on phase + experience
          const variantResult = getBodyweightVariant(
            exercise?.slug || '',
            phase as Phase,
            experienceBucket,
            exercise?.progressions
          )

          return {
            ...prescription,
            exercise,
            // Scaled values from category-specific system
            scaledSets: params.sets,
            scaledReps: String(params.reps),
            scaledRestSeconds: params.restSeconds,
            // Intensity metadata
            isBodyweight: true,
            isSubstituted: variantResult.isSubstituted,
            substitutedExerciseSlug: variantResult.isSubstituted ? variantResult.slug : undefined,
            rpeTarget: params.rpe,
            tempo: formatTempo(params.tempo),
            // No weight for bodyweight exercises
            targetWeight: undefined,
            percentOf1RM: undefined,
            hasOneRepMax: false,
          }
        } else {
          // Weighted exercise (strength or power)
          return {
            ...prescription,
            exercise,
            // Scaled values from category-specific system
            scaledSets: params.sets,
            scaledReps: String(params.reps),
            scaledRestSeconds: params.restSeconds,
            // Weight calculation (if 1RM known)
            targetWeight: oneRepMax ? Math.round(oneRepMax * avgPercent) : undefined,
            percentOf1RM: Math.round(avgPercent * 100),
            // Intensity metadata
            isBodyweight: false,
            isSubstituted: false,
            rpeTarget: params.rpe,
            tempo: formatTempo(params.tempo),
            hasOneRepMax: !!oneRepMax,
            exerciseFocus,
          }
        }
      })

      const normalizedSessionExercises = alignSessionExercises(
        template.exercises,
        session.exercises,
        (index) => {
          const scaledExercise = scaledExercises[index]
          return scaledExercise?.scaledSets ?? scaledExercise?.sets ?? 1
        }
      )

      return {
        ...sessionForClient(session),
        exercises: normalizedSessionExercises,
        template: {
          ...template,
          exercises: scaledExercises,
          // Category-specific context
          scalingContext: {
            categoryId,
            phase,
            ageGroup,
            yearsOfExperience,
            experienceBucket,
          },
        },
      }
    }

    // FALLBACK: Use old intensity system (Low/Moderate/High) for backward compatibility
    const intensity = (session.targetIntensity || 'Moderate') as Intensity
    const config = INTENSITY_CONFIG[intensity]
    const bwConfig = BODYWEIGHT_INTENSITY_CONFIG[intensity]
    const avgPercent = (config.oneRepMaxPercent.min + config.oneRepMaxPercent.max) / 2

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

    const normalizedSessionExercises = alignSessionExercises(
      template.exercises,
      session.exercises,
      (index) => {
        const scaledExercise = scaledExercises[index]
        return scaledExercise?.scaledSets ?? scaledExercise?.sets ?? 1
      }
    )

    return {
      ...sessionForClient(session),
      exercises: normalizedSessionExercises,
      template: {
        ...template,
        exercises: scaledExercises,
        appliedIntensity: intensity,
        intensityConfig: {
          percentOf1RM: Math.round(avgPercent * 100),
          rpeTarget: config.rpeTarget,
        },
      },
    }
  },
})

/**
 * Get session history for the current user
 */
/** The caller's GPP sessions, newest first, with their template's name and position. */
export async function loadHistory(ctx: QueryCtx, limit = 20) {
  const identity = await ctx.auth.getUserIdentity()
  if (!identity) {
    return []
  }

  const user = await ctx.db
    .query('users')
    .withIndex('by_clerk', (q) => q.eq('clerkId', identity.subject))
    .first()

  if (!user) {
    return []
  }

  const sessions = await ctx.db
    .query('gpp_workout_sessions')
    .withIndex('by_user', (q) => q.eq('userId', user._id))
    .order('desc')
    .take(limit)

  // Enrich with template names
  return Promise.all(
    sessions.map(async (session) => {
      const template = await ctx.db.get(session.templateId)
      return {
        ...sessionForClient(session),
        templateName: template?.name || 'Unknown Workout',
        phase: template?.phase,
        week: template?.week,
        day: template?.day,
      }
    })
  )
}

export const getHistory = query({
  args: {
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => loadHistory(ctx, args.limit || 20),
})

/**
 * What the session's scaling snapshot prescribes for one exercise, from the
 * exercise's metadata as it is now: how `startSession` sized its sets. Null
 * for older sessions saved before the snapshot existed. The catalog can change
 * after the workout, so a review reads the sets the session saved
 * (`allocatedSets`) and uses this only for reps and for a record that saved
 * no sets.
 */
export function sessionPrescription(
  session: Doc<'gpp_workout_sessions'>,
  exercise: Pick<Doc<'exercises'>, 'tags' | 'equipment'> | null
): { sets: number; reps: string } | null {
  const snapshot = session.scalingSnapshot
  if (!snapshot) return null
  const params = getCategoryExerciseParameters(
    snapshot.categoryId as CategoryId,
    snapshot.phase as Phase,
    normalizeAgeGroup(snapshot.ageGroup) as AgeGroup,
    snapshot.yearsOfExperience,
    getExerciseFocus(exercise?.tags, exercise?.equipment),
    exercise?.tags,
    exercise?.equipment
  )
  return { sets: params.sets, reps: String(params.reps) }
}

/** A set the athlete logged: done, not skipped. */
export const isLoggedSet = (set: SessionCompletion['sets'][number]) => set.completed && !set.skipped

/**
 * The sets the session allocated for one saved record: the sets array it
 * saved (`startSession` sized it, the workout screen logs into it, and a
 * skipped set stays in it as skipped). Recomputed only for a record that
 * saved no sets.
 */
export function allocatedSets(record: SessionCompletion, recompute: () => number | undefined) {
  return record.sets.length > 0 ? record.sets.length : (recompute() ?? 0)
}

/**
 * Whether a saved record is one of the session's main lifts, read from the
 * session alone, never from the template as it is now (a regenerated
 * template can list the same exercise in the other section):
 * - a record with a logged set is a lift;
 * - so is one at a position the session's exercise order lists (the order
 *   holds only main exercises, as template positions when the session
 *   started, which are the saved records' positions);
 * - a record saved completed and skipped is a warm-up: the workout screen
 *   saves every warm-up that way, and never a lift (a skipped lift's sets
 *   are skipped, the lift itself is not);
 * - anything else is a lift the athlete didn't log, as older builds saved
 *   them (main exercises only).
 */
export function isMainRecord(session: Doc<'gpp_workout_sessions'>, index: number): boolean {
  const record = session.exercises[index]
  if (!record) return false
  if (record.sets.some(isLoggedSet)) return true
  if (session.exerciseOrder?.includes(index)) return true
  return !(record.completed && record.skipped)
}

/**
 * The lifts a completed session's review lists: its main records (see
 * `isMainRecord`), in the order the session saved them, each with its
 * exercise's name and what the session prescribed. Both review entry points
 * (Workout detail's latest session, History's tapped session) read this, so
 * they list the same rows for the same session, whatever happened to the
 * template since.
 */
async function reviewedLifts(
  ctx: QueryCtx,
  session: Doc<'gpp_workout_sessions'>,
  template: Doc<'program_templates'> | null
) {
  const slots = template?.exercises ?? []
  // Reps for a session without a snapshot: the template's slot for the same
  // exercise, a main slot first
  const slotFor = (exerciseId: Id<'exercises'>) =>
    slots.find((slot) => slot.exerciseId === exerciseId && !isWarmupExercise(slot)) ??
    slots.find((slot) => slot.exerciseId === exerciseId)

  const lifts = await Promise.all(
    session.exercises.map(async (record, index) => {
      if (!isMainRecord(session, index)) return null
      const exercise = await ctx.db.get(record.exerciseId)
      const slot = slotFor(record.exerciseId)
      const prescription = sessionPrescription(session, exercise)

      return {
        exerciseId: record.exerciseId,
        exerciseName: exercise?.name || 'Unknown',
        exerciseSlug: exercise?.slug || 'unknown',
        prescribedSets: allocatedSets(record, () => prescription?.sets ?? slot?.sets),
        prescribedReps: prescription?.reps ?? slot?.reps ?? '?',
        completed: record.completed,
        skipped: record.skipped,
        sets: record.sets.map((set, setIdx) => ({
          ...set,
          setNumber: setIdx + 1,
        })),
      }
    })
  )
  return lifts.filter((lift) => lift !== null)
}

/**
 * Get the last completed session for a specific template with full performance data
 * Used to show comparison on workout detail screen and inline during execution
 */
export const getLastCompletedSessionForTemplate = query({
  args: { templateId: v.id('program_templates') },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity()
    if (!identity) {
      return null
    }

    const user = await ctx.db
      .query('users')
      .withIndex('by_clerk', (q) => q.eq('clerkId', identity.subject))
      .first()

    if (!user) {
      return null
    }

    // This athlete's most recent completed session for the template
    const lastCompleted = await ctx.db
      .query('gpp_workout_sessions')
      .withIndex('by_user_template', (q) =>
        q.eq('userId', user._id).eq('templateId', args.templateId)
      )
      .order('desc')
      .filter((q) => q.eq(q.field('status'), 'completed'))
      .first()

    if (!lastCompleted) {
      return null
    }

    // Get template for exercise names
    const template = await ctx.db.get(args.templateId)
    if (!template) {
      return null
    }

    // The lifts only: warm-up records are left out on the server (see isMainRecord)
    const exerciseDetails = await reviewedLifts(ctx, lastCompleted, template)

    return {
      _id: lastCompleted._id,
      // The review's date, as History dates the session: the day it started
      startedAt: lastCompleted.startedAt,
      completedAt: lastCompleted.completedAt,
      totalDurationSeconds: lastCompleted.totalDurationSeconds,
      targetIntensity: lastCompleted.targetIntensity,
      exercises: exerciseDetails,
      templateName: template.name,
    }
  },
})

/**
 * One completed session's review, by its id: what History opens. Built from
 * the session's own log, so it still opens after the workout's template is
 * regenerated or removed (`hasTemplate` false: no Preview). Warm-up records
 * are left out. Null for a session that is not the caller's (the same result
 * as a missing one, so ids can't be probed) or one that is not completed.
 */
export const getCompletedSessionReview = query({
  args: { sessionId: v.id('gpp_workout_sessions') },
  handler: async (ctx, args) => {
    const user = await getCurrentUser(ctx)
    if (!user) {
      return null
    }

    const session = await ctx.db.get(args.sessionId)
    if (!session || session.userId !== user._id || session.status !== 'completed') {
      return null
    }

    const template = await ctx.db.get(session.templateId)
    const exercises = await reviewedLifts(ctx, session, template)

    return {
      _id: session._id,
      templateId: session.templateId,
      hasTemplate: template !== null,
      // The name the athlete saw on the History row
      name: session.templateSnapshot?.name || template?.name || 'Workout',
      // The review's date is the History row's: the day the session started
      startedAt: session.startedAt,
      completedAt: session.completedAt,
      totalDurationSeconds: session.totalDurationSeconds,
      exerciseOrder: session.exerciseOrder,
      exercises,
    }
  },
})

// ─────────────────────────────────────────────────────────────────────────────
// MUTATIONS
// ─────────────────────────────────────────────────────────────────────────────

// Intensity validator
const intensityValidator = v.union(v.literal('Low'), v.literal('Moderate'), v.literal('High'))

/**
 * Start a new workout session
 *
 * UX Model: "Start = Swap" with Cascade
 * When starting a workout scheduled for a future date, the schedule
 * automatically cascades so that:
 * 1. The started workout moves to today's slot
 * 2. Today's original workout shifts to the next slot
 * 3. All workouts between cascade down
 *
 * @param templateId - The workout template to start
 * @param exerciseOrder - Optional custom exercise order
 * @param targetIntensity - Optional target intensity
 * @param skipCascade - Optional flag to skip cascade (default false)
 */
export const startSession = mutation({
  args: {
    templateId: v.id('program_templates'),
    exerciseOrder: v.optional(v.array(v.number())),
    targetIntensity: v.optional(intensityValidator),
    skipCascade: v.optional(v.boolean()),
    ...athleteDayArgs,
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

    // Get user's program for linking
    const userProgram = await ctx.db
      .query('user_programs')
      .withIndex('by_user', (q) => q.eq('userId', user._id))
      .first()

    if (!userProgram) {
      throw new Error('No active program found. Please complete intake first.')
    }

    // Check for existing in-progress session
    const existingSession = await ctx.db
      .query('gpp_workout_sessions')
      .withIndex('by_user_status', (q) => q.eq('userId', user._id).eq('status', 'in_progress'))
      .first()

    if (existingSession) {
      // A paused workout isn't dropped to start another: the athlete resumes
      // or discards it from Today first
      if (existingSession.templateId !== args.templateId) {
        throw new Error(PAUSED_SESSION_MESSAGE)
      }
      // Same workout: resume it instead of starting over. A running session
      // nobody has saved to for a while was left without Exit: pause it as
      // of its last save first, so the gap stays out of the clock when the
      // workout screen resumes it. Then mark this as the athlete's activity.
      const now = Date.now()
      const left = abandonedPause(existingSession, now)
      await ctx.db.patch(existingSession._id, {
        ...(left && 'pausedAt' in left
          ? { pausedAt: left.pausedAt, pauseReason: 'left_open' as const }
          : {}),
        lastActiveAt: now,
      })
      return {
        sessionId: existingSession._id,
        isExisting: true,
        message: 'Resuming existing workout session',
        cascadeApplied: false,
      }
    }

    // Get the template to initialize exercises
    const template = await ctx.db.get(args.templateId)
    if (!template) {
      throw new Error('Workout template not found')
    }

    // A workout in a phase the athlete hasn't unlocked can't be started, from
    // any entry point (the calendar's move enforces the same rule)
    if (!isPhaseUnlocked(userProgram, template.phase)) {
      throw new Error(PHASE_LOCKED_MESSAGE)
    }

    // Nor can one from a harder plan: only the Advanced plan holds advanced
    // exercises, and the level decides who gets it
    if (isAboveLevel(userProgram, template)) {
      throw new ConvexError(ABOVE_LEVEL_MESSAGE)
    }

    // Starting a workout that's already done for where the athlete is now is
    // a Redo: logged, but it doesn't fill a slot or move the program forward
    const completion = await loadProgramCompletion(ctx, userProgram)
    const redo = completion.isWorkoutDone(args.templateId)

    // ─────────────────────────────────────────────────────────────────────────
    // CASCADE LOGIC: Auto-swap when starting a future workout
    // ─────────────────────────────────────────────────────────────────────────
    let cascadeApplied = false
    let cascadeAffectedSlots = 0

    if (!args.skipCascade) {
      // Get intake for training days
      const intake = await ctx.db.get(userProgram.intakeResponseId)

      if (intake) {
        const trainingDays =
          intake.selectedTrainingDays ??
          DEFAULT_TRAINING_DAYS[intake.preferredTrainingDaysPerWeek] ??
          DEFAULT_TRAINING_DAYS[3]

        // The athlete's today, on their clock (see athleteClock)
        const today = athleteToday(args)
        const weeksPerPhase = userProgram.weeksPerPhase ?? DEFAULT_WEEKS_PER_PHASE

        // Get existing schedule overrides
        const existingOverride = await ctx.db
          .query('user_schedule_overrides')
          .withIndex('by_user_program', (q) => q.eq('userProgramId', userProgram._id))
          .first()

        // Today's slot, with the calendar's own mapping
        const todaySlot = slotOnDate(userProgram, (anchor) =>
          getWorkoutForDate(anchor, trainingDays, today, weeksPerPhase)
        )

        if (todaySlot) {
          const selectedSlot: WorkoutSlot = {
            phase: template.phase as CalendarPhase,
            week: template.week,
            day: template.day,
          }

          const workoutsPerWeek = trainingDays.length
          const todayIndex = getAbsoluteIndex(todaySlot, workoutsPerWeek, weeksPerPhase)

          // Get all templates for user's category and skill level
          const allTemplates = await ctx.db
            .query('program_templates')
            .withIndex('by_category_skill', (q) =>
              q
                .eq('gppCategoryId', userProgram.gppCategoryId)
                .eq('skillLevel', userProgram.skillLevel)
            )
            .collect()

          // Build template lookup
          const templateLookup = new Map<string, (typeof allTemplates)[0]>()
          for (const t of allTemplates) {
            const key = `${t.phase}-${t.week}-${t.day}`
            templateLookup.set(key, t)
          }

          // Build current slot assignments (considering existing overrides)
          const slotOverrides = existingOverride?.slotOverrides ?? []
          const overrideLookup = new Map<string, string>()
          for (const override of slotOverrides) {
            const key = `${override.phase}-${override.week}-${override.day}`
            overrideLookup.set(key, override.templateId.toString())
          }

          // Get current template for a slot
          // A slot's default workout, as the calendar maps it: with fewer or
          // more than four weeks a phase, user weeks map to template weeks
          const defaultTemplateForSlot = (slot: WorkoutSlot) =>
            templateLookup.get(
              `${slot.phase}-${mapUserWeekToTemplateWeek(slot.week, weeksPerPhase)}-${slot.day}`
            )
          const getTemplateForSlot = (slot: WorkoutSlot) => {
            const key = `${slot.phase}-${slot.week}-${slot.day}`
            if (overrideLookup.has(key)) {
              // What the slot really holds: its own workout, if the override's
              // was deleted or is from another skill level
              const overrideId = completion.templateAt(slot)?.toString()
              return allTemplates.find((t) => t._id.toString() === overrideId)
            }
            return defaultTemplateForSlot(slot)
          }

          // Find which slot currently contains the selected template
          let selectedTemplateCurrentSlot: WorkoutSlot | null = null
          for (const phase of PHASE_ORDER) {
            for (let week = 1; week <= weeksPerPhase; week++) {
              for (let day = 1; day <= workoutsPerWeek; day++) {
                const slot: WorkoutSlot = { phase, week, day }
                const slotTemplate = getTemplateForSlot(slot)
                if (slotTemplate && slotTemplate._id.toString() === args.templateId.toString()) {
                  selectedTemplateCurrentSlot = slot
                  break
                }
              }
              if (selectedTemplateCurrentSlot) break
            }
            if (selectedTemplateCurrentSlot) break
          }

          if (selectedTemplateCurrentSlot) {
            const selectedIndex = getAbsoluteIndex(
              selectedTemplateCurrentSlot,
              workoutsPerWeek,
              weeksPerPhase
            )

            // Only cascade if selected workout is in the future (not today or past)
            if (selectedIndex > todayIndex) {
              // Generate all slots in order
              const allSlots: WorkoutSlot[] = []
              for (const phase of PHASE_ORDER) {
                for (let week = 1; week <= weeksPerPhase; week++) {
                  for (let day = 1; day <= workoutsPerWeek; day++) {
                    allSlots.push({ phase, week, day })
                  }
                }
              }

              // Get slots in the cascade range
              const slotsInRange = allSlots.slice(todayIndex, selectedIndex + 1)

              // Don't cascade over a workout that's done, or over one the
              // athlete moved to another date on the calendar: the cascade
              // follows slot order, not dates, so it would undo the move
              // (a workout moved onto today could land back off it, or one
              // swapped away could land in the past)
              const movedSlots = new Set(
                (existingOverride?.dateOverrides ?? []).map((o) => `${o.phase}-${o.week}-${o.day}`)
              )
              const canCascade = !slotsInRange.some(
                (slot) =>
                  completion.isSlotDone(slot) ||
                  movedSlots.has(`${slot.phase}-${slot.week}-${slot.day}`)
              )

              if (canCascade) {
                // Build new slot overrides with cascade
                const rangeTemplates: Array<{
                  slot: WorkoutSlot
                  template: (typeof allTemplates)[0]
                }> = []
                for (const slot of slotsInRange) {
                  const t = getTemplateForSlot(slot)
                  if (t) {
                    rangeTemplates.push({ slot, template: t })
                  }
                }

                // Create new assignments
                const newAssignments: Array<{ slot: WorkoutSlot; templateId: string }> = []

                // Today's slot gets the selected template
                newAssignments.push({
                  slot: slotsInRange[0],
                  templateId: args.templateId.toString(),
                })

                // Each subsequent slot gets what was in the previous slot
                for (let i = 1; i < slotsInRange.length; i++) {
                  const prevSlotTemplate = rangeTemplates[i - 1]?.template
                  if (prevSlotTemplate) {
                    newAssignments.push({
                      slot: slotsInRange[i],
                      templateId: prevSlotTemplate._id.toString(),
                    })
                  }
                }

                // Build final slot overrides
                const newSlotOverrides = slotOverrides.filter((o) => {
                  const oIndex = getAbsoluteIndex(
                    { phase: o.phase as CalendarPhase, week: o.week, day: o.day },
                    workoutsPerWeek,
                    weeksPerPhase
                  )
                  return oIndex < todayIndex || oIndex > selectedIndex
                })

                // Add new cascade overrides
                for (const assignment of newAssignments) {
                  const defaultTemplate = defaultTemplateForSlot(assignment.slot)
                  if (
                    !defaultTemplate ||
                    defaultTemplate._id.toString() !== assignment.templateId
                  ) {
                    const assignedTemplate = allTemplates.find(
                      (t) => t._id.toString() === assignment.templateId
                    )
                    if (assignedTemplate) {
                      newSlotOverrides.push({
                        phase: assignment.slot.phase,
                        week: assignment.slot.week,
                        day: assignment.slot.day,
                        templateId: assignedTemplate._id,
                      })
                    }
                  }
                }

                const now = Date.now()

                // Save override record, unless it would hand a finished
                // session to a different slot (see keepsDone)
                const keepsDone = completion.keepsDone(newSlotOverrides)
                if (!keepsDone) {
                  // Leave the schedule as it is
                } else if (existingOverride) {
                  await ctx.db.patch(existingOverride._id, {
                    slotOverrides: newSlotOverrides,
                    updatedAt: now,
                  })
                } else {
                  await ctx.db.insert('user_schedule_overrides', {
                    userId: user._id,
                    userProgramId: userProgram._id,
                    slotOverrides: newSlotOverrides,
                    createdAt: now,
                    updatedAt: now,
                  })
                }

                if (keepsDone) {
                  cascadeApplied = true
                  cascadeAffectedSlots = slotsInRange.length
                }
              }
            }
          }
        }
      }
    }

    // ─────────────────────────────────────────────────────────────────────────
    // CREATE SESSION
    // ─────────────────────────────────────────────────────────────────────────

    // Get the latest intake for years of experience (for scaling snapshot)
    const intake = await ctx.db
      .query('intake_responses')
      .withIndex('by_user', (q) => q.eq('userId', user._id))
      .order('desc')
      .first()

    // Create scaling snapshot to capture athlete profile at workout time
    const scalingSnapshot = {
      categoryId: userProgram.gppCategoryId,
      phase: template.phase as 'GPP' | 'SPP' | 'SSP',
      ageGroup: normalizeAgeGroup(userProgram.ageGroup),
      yearsOfExperience: intake?.yearsOfExperience ?? 0,
    }

    const exerciseIds = template.exercises.map((ex) => ex.exerciseId)
    const exercises = await Promise.all(exerciseIds.map((id) => ctx.db.get(id)))
    const exerciseMap = new Map(exercises.filter(Boolean).map((ex) => [ex!._id.toString(), ex!]))

    // Initialize exercise tracking structure using scaled set counts when available.
    const initialExercises = template.exercises.map((ex) => {
      let prescribedSets = ex.sets

      if (scalingSnapshot) {
        const exercise = exerciseMap.get(ex.exerciseId.toString())
        const exerciseFocus = getExerciseFocus(exercise?.tags, exercise?.equipment)
        const params = getCategoryExerciseParameters(
          scalingSnapshot.categoryId as CategoryId,
          scalingSnapshot.phase as Phase,
          scalingSnapshot.ageGroup as AgeGroup,
          scalingSnapshot.yearsOfExperience,
          exerciseFocus,
          exercise?.tags,
          exercise?.equipment
        )
        prescribedSets = params.sets
      }

      return {
        exerciseId: ex.exerciseId,
        completed: false,
        skipped: false,
        sets: buildEmptySetCompletions(prescribedSets),
      }
    })

    const now = Date.now()

    const sessionId = await ctx.db.insert('gpp_workout_sessions', {
      userId: user._id,
      templateId: args.templateId,
      userProgramId: userProgram._id,
      startedAt: now,
      lastActiveAt: now,
      status: 'in_progress',
      exercises: initialExercises,
      exerciseOrder: args.exerciseOrder,
      targetIntensity: args.targetIntensity,
      scalingSnapshot,
      ...(redo ? { redo: true } : {}),
      templateSnapshot: {
        name: template.name,
        phase: template.phase,
        week: template.week,
        day: template.day,
        workoutDate: now,
      },
    })

    return {
      sessionId,
      isExisting: false,
      message: cascadeApplied
        ? `Workout started! Schedule cascaded (${cascadeAffectedSlots} workouts shifted).`
        : 'Workout session started',
      cascadeApplied,
      cascadeAffectedSlots,
    }
  },
})

/** The order the workout screen reads from `getSessionForTemplate`. */
export async function writeExerciseOrder(
  ctx: MutationCtx,
  session: Doc<'gpp_workout_sessions'>,
  exerciseOrder: number[]
) {
  if (session.status !== 'in_progress') {
    throw new Error('Cannot update a completed or abandoned session')
  }

  await ctx.db.patch(session._id, { exerciseOrder })
}

/**
 * Update session progress (called periodically during workout)
 */
export const updateProgress = mutation({
  args: {
    sessionId: v.id('gpp_workout_sessions'),
    exercises: v.array(exerciseCompletionValidator),
    exerciseOrder: v.optional(v.array(v.number())), // For reordering (indices into template.exercises)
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

    const session = await ctx.db.get(args.sessionId)
    if (!session) {
      throw new Error('Session not found')
    }

    if (session.userId !== user._id) {
      throw new Error('Not authorized to update this session')
    }

    if (session.status !== 'in_progress') {
      throw new Error('Cannot update a completed or abandoned session')
    }

    await ctx.db.patch(args.sessionId, { exercises: args.exercises, lastActiveAt: Date.now() })

    if (args.exerciseOrder) {
      await writeExerciseOrder(ctx, session, args.exerciseOrder)
    }

    return { success: true }
  },
})

/**
 * Persists the dedicated workout-start telemetry marker once per session
 * (when warm-up finishes or the first non-skipped set is logged).
 * Idempotent: returns `alreadyStarted: true` if already marked.
 */
export const markWorkoutStarted = mutation({
  args: {
    sessionId: v.id('gpp_workout_sessions'),
  },
  handler: async (ctx, args) => {
    const user = await getCurrentUser(ctx)
    if (!user) {
      throw new Error('Not authenticated')
    }

    const session = await ctx.db.get(args.sessionId)
    if (!session) {
      throw new Error('Session not found')
    }

    if (session.userId !== user._id) {
      throw new Error('Not authorized to update this session')
    }

    if (session.status !== 'in_progress') {
      return { marked: false, alreadyStarted: session.workoutStartedAt !== undefined }
    }

    const now = Date.now()
    if (session.workoutStartedAt !== undefined) {
      await ctx.db.patch(args.sessionId, { lastActiveAt: now })
      return { marked: false, alreadyStarted: true }
    }

    await ctx.db.patch(args.sessionId, { workoutStartedAt: now, lastActiveAt: now })
    return { marked: true, alreadyStarted: false }
  },
})

/**
 * Complete the workout session
 */
export const completeSession = mutation({
  args: {
    sessionId: v.id('gpp_workout_sessions'),
    exercises: v.array(exerciseCompletionValidator),
    exerciseOrder: v.optional(v.array(v.number())), // Persist exercise order on complete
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

    const session = await ctx.db.get(args.sessionId)
    if (!session) {
      throw new Error('Session not found')
    }

    if (session.userId !== user._id) {
      throw new Error('Not authorized to complete this session')
    }

    if (session.status !== 'in_progress') {
      throw new Error('Session is not in progress')
    }

    const now = Date.now()
    const totalDurationSeconds = activeSeconds(session, now)

    const updates: {
      exercises: typeof args.exercises
      completedAt: number
      totalDurationSeconds: number
      status: 'completed'
      pausedAt: undefined
      pauseReason: undefined
      exerciseOrder?: number[]
    } = {
      exercises: args.exercises,
      completedAt: now,
      totalDurationSeconds,
      status: 'completed',
      pausedAt: undefined,
      pauseReason: undefined,
    }

    if (args.exerciseOrder) {
      updates.exerciseOrder = args.exerciseOrder
    }

    await ctx.db.patch(args.sessionId, updates)

    // Update user program's last workout date
    const userProgram = await ctx.db.get(session.userProgramId)
    if (userProgram) {
      await ctx.db.patch(userProgram._id, {
        lastWorkoutDate: now,
        updatedAt: now,
      })

      // Note: We intentionally do NOT clear todayFocusTemplateId here.
      // If user explicitly selected this workout as today's workout, it should
      // remain visible on the Today's Workout card with a "Completed" badge.
      // The focus will be cleared automatically when a new day starts or
      // when the user selects a different workout.
    }

    return {
      success: true,
      totalDurationSeconds,
      message: 'Workout completed!',
    }
  },
})

/** The signed-in athlete's in-progress session, or an error saying why not. */
async function getOwnInProgressSession(
  ctx: MutationCtx,
  sessionId: Id<'gpp_workout_sessions'>
): Promise<Doc<'gpp_workout_sessions'>> {
  const user = await getCurrentUser(ctx)
  if (!user) {
    throw new Error('Not authenticated')
  }
  const session = await ctx.db.get(sessionId)
  if (!session) {
    throw new Error('Session not found')
  }
  if (session.userId !== user._id) {
    throw new Error('Not authorized to change this session')
  }
  if (session.status !== 'in_progress') {
    throw new Error('Session is not in progress')
  }
  return session
}

/**
 * Pause the workout session: what X → Exit does. Saves the logged sets and
 * keeps the session in progress, so Today offers Resume.
 */
export const pauseSession = mutation({
  args: {
    sessionId: v.id('gpp_workout_sessions'),
    exercises: v.optional(v.array(exerciseCompletionValidator)),
    exerciseOrder: v.optional(v.array(v.number())),
  },
  handler: async (ctx, args) => {
    const session = await getOwnInProgressSession(ctx, args.sessionId)
    const now = Date.now()
    const alreadyPaused = session.pausedAt !== undefined
    const pausedAt = alreadyPaused ? session.pausedAt! : now
    await ctx.db.patch(args.sessionId, {
      // A second pause keeps the first pausedAt (the clock stopped then). The
      // reason is always 'exit': the athlete's own Exit outranks an earlier
      // left-open pause, so no other device un-does it.
      pausedAt,
      pauseReason: 'exit',
      lastActiveAt: now,
      ...(args.exercises ? { exercises: args.exercises } : {}),
      ...(args.exerciseOrder ? { exerciseOrder: args.exerciseOrder } : {}),
    })
    // The pause it wrote: a workout screen whose Exit timed out and landed
    // late claims this one to end, before its session query reads it
    return { success: true, pausedAt }
  },
})

/**
 * End a pause when the athlete opens the session again. The paused time is
 * added to pausedSeconds so the timer and duration leave it out.
 */
export const resumeSession = mutation({
  args: { sessionId: v.id('gpp_workout_sessions') },
  handler: async (ctx, args) => {
    const session = await getOwnInProgressSession(ctx, args.sessionId)
    const now = Date.now()
    if (session.pausedAt === undefined) {
      await ctx.db.patch(args.sessionId, { lastActiveAt: now })
      return { success: true }
    }
    await ctx.db.patch(args.sessionId, {
      pausedSeconds: pausedSecondsAfterResume(session, now),
      pausedAt: undefined,
      pauseReason: undefined,
      lastActiveAt: now,
    })
    return { success: true }
  },
})

/**
 * Heartbeat from an open workout screen: the session is live on a device, so
 * Today (here or elsewhere) won't take it for one left without Exit. Only for
 * the athlete's own running session; a paused or finished one is left alone.
 */
export const touchSession = mutation({
  args: { sessionId: v.id('gpp_workout_sessions') },
  handler: async (ctx, args): Promise<{ touched: boolean }> => {
    const user = await getCurrentUser(ctx)
    if (!user) {
      throw new Error('Not authenticated')
    }
    const session = await ctx.db.get(args.sessionId)
    if (!session) {
      throw new Error('Session not found')
    }
    if (session.userId !== user._id) {
      throw new Error('Not authorized to change this session')
    }
    if (session.status !== 'in_progress' || session.pausedAt !== undefined) {
      return { touched: false }
    }
    await ctx.db.patch(args.sessionId, { lastActiveAt: Date.now() })
    return { touched: true }
  },
})

/**
 * Pause a session the athlete left without Exit (app closed, reloaded or
 * crashed mid-workout), as of its last save, so its clock stops. Today calls
 * it when it shows a session that is in progress and not paused, and the
 * workout screen calls it once when it opens a running session (a web reload
 * on the workout's URL), before its first heartbeat.
 *
 * Does nothing for a session that isn't in progress or is already paused,
 * so it is safe to call again. Does nothing either when the session saved or
 * had a heartbeat within `ABANDONED_AFTER_MS` (15 minutes): the athlete may
 * be resting with the phone locked, or have it open on another device; the
 * caller asks again on its next focus or foreground. pausedSeconds is left
 * alone: Resume adds the gap.
 */
export const pauseAbandonedSession = mutation({
  args: { sessionId: v.id('gpp_workout_sessions') },
  handler: async (ctx, args): Promise<{ paused: boolean }> => {
    const user = await getCurrentUser(ctx)
    if (!user) {
      throw new Error('Not authenticated')
    }
    const session = await ctx.db.get(args.sessionId)
    if (!session) {
      throw new Error('Session not found')
    }
    if (session.userId !== user._id) {
      throw new Error('Not authorized to change this session')
    }
    if (session.status !== 'in_progress') {
      return { paused: false }
    }
    const decision = abandonedPause(session, Date.now())
    if (decision === null || !('pausedAt' in decision)) {
      return { paused: false }
    }
    await ctx.db.patch(args.sessionId, { pausedAt: decision.pausedAt, pauseReason: 'left_open' })
    return { paused: true }
  },
})

/**
 * Abandon the workout session: the athlete's explicit Discard on Today.
 * The record and its sets stay; it just can't be resumed.
 */
export const abandonSession = mutation({
  args: {
    sessionId: v.id('gpp_workout_sessions'),
    exercises: v.optional(v.array(exerciseCompletionValidator)),
    exerciseOrder: v.optional(v.array(v.number())), // Persist exercise order on abandon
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

    const session = await ctx.db.get(args.sessionId)
    if (!session) {
      throw new Error('Session not found')
    }

    if (session.userId !== user._id) {
      throw new Error('Not authorized to abandon this session')
    }

    if (session.status !== 'in_progress') {
      throw new Error('Session is not in progress')
    }

    const updates: {
      status: 'abandoned'
      exercises?: typeof args.exercises
      exerciseOrder?: number[]
    } = {
      status: 'abandoned',
    }

    if (args.exercises) {
      updates.exercises = args.exercises
    }

    if (args.exerciseOrder) {
      updates.exerciseOrder = args.exerciseOrder
    }

    await ctx.db.patch(args.sessionId, updates)

    return { success: true, message: 'Workout session abandoned' }
  },
})
