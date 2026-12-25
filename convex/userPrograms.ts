import {
  query,
  mutation,
  internalQuery,
  type MutationCtx,
  type QueryCtx,
} from './_generated/server'
import { ConvexError, v } from 'convex/values'
import type { Doc, Id } from './_generated/dataModel'
import { phasesIn, phaseWeeks, templateWeekAt, weeksOf, type PlanWeeks } from './weekPlan'
import {
  CATEGORY_UNAVAILABLE_MESSAGE,
  earnedSkillLevel,
  NO_STARTING_WORKOUT_MESSAGE,
  isAboveLevel,
  lastYearsAnswer,
  LEVEL_UNAVAILABLE_MESSAGE,
  programShape,
  skillLevelFromYears,
  trainingYears,
  type SkillLevel,
} from './programShape'
import { ExerciseUnavailable, loadTemplateExercises, selectExercises } from './exerciseSelection'
import { isWarmupExercise } from '../lib/executionOrder'
import {
  addDays,
  changedSlots,
  daysAfterCheckIn,
  defaultTrainingDays,
  hasDayRecord,
  parseDate,
  PHASES,
  trainingSchedule,
  weeksOfWorkouts,
  workoutCounts,
  type ChangedSlots,
  type WorkoutCounts,
} from './trainingDays'
import { clearOfMoves } from './trainingDaysChange'
import { loadProgramCompletion } from './programCompletion'
import { slotKey } from './blockCompletion'
import { athleteDayArgs, athleteToday, isoDate, possibleDay, type AthleteDay } from './athleteClock'
import { isOpenDate } from './targetDate'
import {
  blockAfterCheckIn,
  firstPhase,
  isNewerAthlete,
  isShortPhase,
  newDatedPlan,
  planFields,
  strengthAnswer,
} from './peakPlan'
import { isHeld, localDayOf, programStreak } from './streak'
import { seasonSource, seasonStartsAt } from '../lib/sportScreen'
import { yearsChoiceFor, yearsForChoice } from '../lib/firstRun'
import { normalizeEquipmentSetup, type EquipmentSetup } from '../lib/trainingEquipment'
import { equipmentSetupValidator, homeWeightsValidator } from './equipmentValidators'
import { changeHomeWeights } from './homeWeights'
import { placeAthlete, positionWorkoutsLoaded, questionForSport } from './positionCategories'
import { strengthTrainingExperienceValidator } from './intakeValidators'
import {
  getActiveIdentity,
  getContinuityUser,
  requireCurrentUser,
  requireExpectedAccount,
} from './authHelpers'

/**
 * User Programs - Active State Management
 *
 * Manages where each user is in the training matrix:
 * - Handles intake completion and initial assignment
 * - Tracks progression through phases and weeks
 * - Provides workout lookup parameters
 */

// Shared validators
const phaseValidator = v.union(v.literal('GPP'), v.literal('SPP'), v.literal('SSP'))

const intakeTypeValidator = v.union(v.literal('initial'), v.literal('reassessment'))

// ─────────────────────────────────────────────────────────────────────────────
// QUERIES
// ─────────────────────────────────────────────────────────────────────────────

function programForUser(ctx: QueryCtx, userId: Id<'users'>) {
  return ctx.db
    .query('user_programs')
    .withIndex('by_user', (q) => q.eq('userId', userId))
    .first()
}

/**
 * Get current user's program
 */
export const getCurrentUserProgram = query({
  args: {},
  handler: async (ctx) => {
    const user = await getContinuityUser(ctx)
    return user && (await programForUser(ctx, user._id))
  },
})

/** The default for future workouts. A started session keeps its own. */
export const setEquipmentSetup = mutation({
  args: { equipmentSetup: equipmentSetupValidator },
  handler: async (ctx, args) => {
    const user = await requireCurrentUser(ctx)
    const program = await programForUser(ctx, user._id)
    if (!program) throw new Error('Program not found')

    return await saveEquipmentSetup(ctx, program, args.equipmentSetup)
  },
})

/** The weights the athlete owns. A kind left out keeps what it had; an empty one is cleared. */
export const setHomeWeights = mutation({
  args: { homeWeights: homeWeightsValidator },
  handler: async (ctx, args) => {
    const user = await requireCurrentUser(ctx)
    const program = await programForUser(ctx, user._id)
    if (!program) throw new Error('Program not found')

    const homeWeights = changeHomeWeights(program.homeWeights, args.homeWeights)
    await ctx.db.patch(program._id, { homeWeights, updatedAt: Date.now() })
    return homeWeights ?? null
  },
})

export async function saveEquipmentSetup(
  ctx: MutationCtx,
  program: Doc<'user_programs'>,
  setup: EquipmentSetup
) {
  const equipmentSetup = normalizeEquipmentSetup(setup)
  await ctx.db.patch(program._id, { equipmentSetup, updatedAt: Date.now() })
  return equipmentSetup
}

/**
 * Get user program by user ID
 */
export const getByUserId = internalQuery({
  args: { userId: v.id('users') },
  handler: async (ctx, args) => {
    return await ctx.db
      .query('user_programs')
      .withIndex('by_user', (q) => q.eq('userId', args.userId))
      .first()
  },
})

/** The athlete's own linked intake, their sport and when their season starts. */
export async function sportAndSeason(
  ctx: QueryCtx,
  user: Doc<'users'>,
  program: Doc<'user_programs'>
) {
  const linked = await ctx.db.get(program.intakeResponseId)
  const intake = linked?.userId === user._id ? linked : null
  const sport = intake?.sportId ? await ctx.db.get(intake.sportId) : null
  // The first game stays on the initial intake, not a later check-in that
  // copies the same weeks
  const intakes = await ctx.db
    .query('intake_responses')
    .withIndex('by_user', (q) => q.eq('userId', user._id))
    .collect()
  const supplied = seasonSource(intakes)
  return {
    intake,
    sportName: sport?.name ?? null,
    sportCategoryId: sport?.gppCategoryId ?? null,
    seasonStartsAt: supplied && seasonStartsAt(supplied.completedAt, supplied.weeksUntilSeason),
  }
}

/**
 * Get current program state (for workout lookup)
 * Returns the coordinates needed to fetch the scheduled workout template
 * Also includes today's focus override if set
 */
export const getCurrentProgramState = query({
  args: {},
  handler: async (ctx) => {
    const user = await getContinuityUser(ctx)
    if (!user || !user.intakeCompletedAt) return null

    const program = await programForUser(ctx, user._id)

    if (!program) return null

    // Check for today's focus override
    const scheduleOverride = await ctx.db
      .query('user_schedule_overrides')
      .withIndex('by_user_program', (q) => q.eq('userProgramId', program._id))
      .first()

    const { intake, sportName, sportCategoryId, seasonStartsAt } = await sportAndSeason(
      ctx,
      user,
      program
    )

    // Get GPP category info
    let categoryName: string | null = null
    let categoryShortName: string | null = null
    const gppCategory = await ctx.db
      .query('gpp_categories')
      .withIndex('by_category_id', (q) => q.eq('categoryId', program.gppCategoryId))
      .first()
    if (gppCategory) {
      categoryName = gppCategory.name
      categoryShortName = gppCategory.shortName
    }

    const freeFrom = trainingSchedule(program, intake).freeFromIn({
      phase: program.currentPhase,
      week: 1,
    })

    return {
      hasLinkedIntake: !!intake,
      equipmentSetup: normalizeEquipmentSetup(program.equipmentSetup),
      gppCategoryId: program.gppCategoryId,
      // What the sport alone gives, for an athlete without a position
      sportCategoryId,
      position: program.position ?? null,
      // Whether Profile has a position to show and change
      asksPosition: questionForSport(sportName) !== null && (await positionWorkoutsLoaded(ctx)),
      phase: program.currentPhase,
      skillLevel: program.skillLevel,
      ageGroup: intake?.ageGroup ?? program.ageGroup ?? null,
      week: program.currentWeek,
      day: program.currentDay,
      programId: program._id,
      // Program duration
      totalProgramWeeks: program.totalProgramWeeks ?? null,
      weeksPerPhase: program.weeksPerPhase ?? null,
      /** How many weeks each phase has. */
      phaseWeeks: phaseWeeks(program),
      // When the first game is, from the intake that set the season; null with no set season
      seasonStartsAt,
      /** The date they train for, YYYY-MM-DD. Null: none, or a plan from before it was kept. */
      targetDate: program.targetDate ?? null,
      /** From this day on, a workout missed before the date no longer comes up. Only in a plan for a date. */
      ...(freeFrom && { freeFrom: isoDate(freeFrom) }),
      // Sport and category info
      sportName,
      categoryName,
      categoryShortName,
      // Override info
      todayFocusTemplateId: scheduleOverride?.todayFocusTemplateId,
      hasTodayFocusOverride: !!scheduleOverride?.todayFocusTemplateId,
      hasSlotOverrides: (scheduleOverride?.slotOverrides?.length ?? 0) > 0,
      /** The athlete said they're hurt or away, and not yet that they're back. */
      streakHeld: isHeld(program.streakHolds),
    }
  },
})

/**
 * @deprecated Use getCurrentProgramState instead
 */
export const getWorkoutLookupParams = getCurrentProgramState

/**
 * Get user's progress summary with all metrics
 *
 * Shows the scheduled workout and the unlocked phases
 * PROGRESS METRICS: Completion (days/weeks/blocks), coverage, consistency
 */
export const getProgressSummary = query({
  // The athlete's local date and UTC offset (lib/weeksOnPlan localDayArgs).
  // Optional so builds that don't send them keep working, on UTC days.
  args: {
    today: v.optional(v.string()),
    timezoneOffsetMinutes: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const user = await getContinuityUser(ctx)
    if (!user) return null

    const program = await ctx.db
      .query('user_programs')
      .withIndex('by_user', (q) => q.eq('userId', user._id))
      .first()

    if (!program) return null

    // Get completed sessions
    const sessions = await ctx.db
      .query('gpp_workout_sessions')
      .withIndex('by_user_program', (q) => q.eq('userProgramId', program._id))
      .collect()

    const completedSessions = sessions.filter((s) => s.status === 'completed')
    const localDay = localDayOf(args)

    // Determine unlocked phases (Sequential Access)
    const unlockedPhases: ('GPP' | 'SPP' | 'SSP')[] = ['GPP']
    if (program.sppUnlockedAt) unlockedPhases.push('SPP')
    if (program.sspUnlockedAt) unlockedPhases.push('SSP')

    // Calculate unique exercises performed
    const uniqueExerciseIds = new Set<string>()
    for (const session of completedSessions) {
      for (const exercise of session.exercises) {
        if (exercise.completed) {
          uniqueExerciseIds.add(exercise.exerciseId)
        }
      }
    }

    // Get intake record for training days per week
    const intake = program.intakeResponseId ? await ctx.db.get(program.intakeResponseId) : null
    const trainingDaysPerWeek = intake?.preferredTrainingDaysPerWeek ?? 3

    // Calculate weeks and blocks completed
    const weeksCompleted = hasDayRecord(program)
      ? weeksOfWorkouts(completedSessions, trainingDaysPerWeek)
      : Math.floor(completedSessions.length / trainingDaysPerWeek) || 0
    const blocksCompleted = phasesIn(program, weeksCompleted)

    return {
      // Scheduled workout pointer
      scheduledPhase: program.currentPhase,
      scheduledWeek: program.currentWeek,
      scheduledDay: program.currentDay,

      // Phase access (SEQUENTIAL)
      unlockedPhases,

      // Assignment
      category: program.gppCategoryId,
      skillLevel: program.skillLevel,

      // Completion metrics
      daysCompleted: completedSessions.length,
      weeksCompleted,
      blocksCompleted,

      // Coverage metrics
      uniqueExercisesPerformed: uniqueExerciseIds.size,

      // Consistency: the streak, derived from the sessions (lib/streak).
      // user_progress is never written, so it isn't read.
      weeksOnPlan: programStreak(program, intake, completedSessions, localDay).weeks,

      // Pause status
      isPaused: !!program.pausedAt,
      pausedAt: program.pausedAt,
    }
  },
})

/**
 * The phases the athlete has unlocked. They can open and start workouts in these.
 */
export const getUnlockedPhases = query({
  args: {},
  handler: async (ctx) => {
    const user = await getContinuityUser(ctx)
    if (!user) return null

    const program = await ctx.db
      .query('user_programs')
      .withIndex('by_user', (q) => q.eq('userId', user._id))
      .first()

    if (!program) return { phases: ['GPP' as const], allUnlocked: false }

    const phases: ('GPP' | 'SPP' | 'SSP')[] = ['GPP']
    if (program.sppUnlockedAt) phases.push('SPP')
    if (program.sspUnlockedAt) phases.push('SSP')

    return {
      phases,
      allUnlocked: phases.length === 3,
      sppUnlockedAt: program.sppUnlockedAt,
      sspUnlockedAt: program.sspUnlockedAt,
    }
  },
})

/**
 * Get user's intake history
 * Useful for tracking progression through re-assessments
 */
export const getIntakeHistory = query({
  args: {},
  handler: async (ctx) => {
    const user = await getContinuityUser(ctx)
    if (!user) return null

    const intakes = await ctx.db
      .query('intake_responses')
      .withIndex('by_user', (q) => q.eq('userId', user._id))
      .collect()

    // Sort by completedAt descending (most recent first)
    return intakes.sort((a, b) => b.completedAt - a.completedAt)
  },
})

// ─────────────────────────────────────────────────────────────────────────────
// MUTATIONS
// ─────────────────────────────────────────────────────────────────────────────

/** A new plan starts here; a level change starts where the athlete is. */
const FIRST_WORKOUT = { phase: 'GPP' as Doc<'user_programs'>['currentPhase'], week: 1, day: 1 }

/** The workout must be startable using the same selection rules as a real session. */
async function hasStartingTemplate(
  ctx: MutationCtx,
  gppCategoryId: number,
  skillLevel: SkillLevel,
  yearsOfExperience: number,
  at = FIRST_WORKOUT
): Promise<boolean> {
  const first = await ctx.db
    .query('program_templates')
    .withIndex('by_assignment', (q) =>
      q
        .eq('gppCategoryId', gppCategoryId)
        .eq('phase', at.phase)
        .eq('skillLevel', skillLevel)
        .eq('week', at.week)
        .eq('day', at.day)
    )
    .first()
  if (!first || !first.exercises.some((row) => !isWarmupExercise(row))) return false
  const exercises = await loadTemplateExercises(ctx, [first])
  try {
    selectExercises(
      first.exercises,
      exercises,
      { phase: first.phase, yearsOfExperience },
      skillLevel
    )
    return true
  } catch (error) {
    if (error instanceof ExerciseUnavailable) return false
    throw error
  }
}

export const MAX_DAY_SKEW_MS = 48 * 60 * 60 * 1000

/**
 * Where a new plan's calendar counts from. The calendar reads dates with the
 * runtime's getters (UTC on Convex), so createdAt alone starts a US evening
 * signup on tomorrow's UTC date. With the athlete's day this anchors every
 * phase to the athlete's local date instead. A build that sends no day, or a
 * day far from now, keeps the old createdAt start (no anchors stored).
 */
export function newPlanAnchors(
  day: AthleteDay,
  now: number
): { calendarAnchors?: { GPP: number; SPP: number; SSP: number } } {
  if (day.today === undefined && day.timezoneOffsetMinutes === undefined) return {}
  if (day.timezoneOffsetMinutes !== undefined && !Number.isFinite(day.timezoneOffsetMinutes))
    return {}
  const anchor = athleteToday(day, now).getTime()
  if (!Number.isFinite(anchor) || Math.abs(anchor - now) > MAX_DAY_SKEW_MS) return {}
  return { calendarAnchors: { GPP: anchor, SPP: anchor, SSP: anchor } }
}

/**
 * The date a new plan is for and the weeks that lead up to it, if it is 1 to 364
 * days after the plan's first day. Any other date is left out: a bad date must
 * not lose a signup.
 */
function newPlanForDate(
  targetDate: string | undefined,
  day: AthleteDay,
  now: number,
  newer: boolean
) {
  if (targetDate === undefined) return undefined
  const anchor = newPlanAnchors(day, now).calendarAnchors?.GPP
  const start = isoDate(anchor === undefined ? athleteToday({}, now) : new Date(anchor))
  if (!isOpenDate(targetDate, start)) return undefined
  return { targetDate, ...planFields(newDatedPlan({ start, targetDate, newer })) }
}

/** What opens a phase that isn't the first: it and the ones before it are unlocked. */
function unlocksUpTo(phase: Doc<'user_programs'>['currentPhase'], now: number) {
  const reached = PHASES.indexOf(phase)
  return {
    sppUnlockedAt: reached >= 1 ? now : undefined,
    sspUnlockedAt: reached >= 2 ? now : undefined,
  }
}

/** The first launch time, kept the first time it arrives and never in the future. */
function firstLaunchPatch(
  user: Doc<'users'>,
  firstLaunchAt: number | undefined,
  now: number
): { firstLaunchAt?: number } {
  return firstLaunchAt !== undefined && user.firstLaunchAt === undefined
    ? { firstLaunchAt: Math.min(firstLaunchAt, now) }
    : {}
}

/**
 * Records how long the athlete has done strength training on the intake they
 * just saved, for installed apps from before `completeIntake` took the answer.
 * It arrives after the plan, so it counts from the next check-in.
 */
export const saveStrengthTrainingExperience = mutation({
  args: {
    intakeResponseId: v.id('intake_responses'),
    strengthTrainingExperience: strengthTrainingExperienceValidator,
  },
  handler: async (ctx, args) => {
    const user = await requireCurrentUser(ctx)
    const intake = await ctx.db.get(args.intakeResponseId)
    if (!intake || intake.userId !== user._id) throw new Error('Intake not found')
    await ctx.db.patch(intake._id, {
      strengthTrainingExperience: args.strengthTrainingExperience,
    })
  },
})

/**
 * Complete intake and create user program
 *
 * Creates:
 * 1. intake_responses record (preserved for history/re-assessment)
 * 2. user_programs record (active state)
 *
 * Intake data is stored separately to:
 * - Preserve intake history even if program is reset
 * - Enable re-assessment intakes (multiple over time)
 * - Track how athletes progress through assessments
 */
export const completeIntake = mutation({
  args: {
    sportId: v.id('sports'),
    // An id in lib/positions. Left out for "Not sure yet" and sports without one.
    position: v.optional(v.string()),
    yearsOfExperience: v.number(),
    // Decides which phases a plan too short for all three keeps (convex/peakPlan.ts).
    strengthTrainingExperience: v.optional(strengthTrainingExperienceValidator),
    preferredTrainingDaysPerWeek: v.number(), // 1-7
    selectedTrainingDays: v.optional(v.array(v.number())), // [1, 3, 5] = Mon, Wed, Fri (0=Sun, 6=Sat)
    equipmentSetup: v.optional(equipmentSetupValidator),
    weeksUntilSeason: v.optional(v.number()),
    // The date they train for, YYYY-MM-DD. Left out for "No date yet".
    targetDate: v.optional(v.string()),
    ageGroup: v.union(v.literal('14-17'), v.literal('18-35'), v.literal('36+')),
    intakeType: v.optional(intakeTypeValidator), // Defaults to "initial"
    // First Run: when the app first opened on this device (ms since epoch).
    firstLaunchAt: v.optional(v.number()),
    // The athlete's local date and UTC offset (lib/weeksOnPlan localDayArgs),
    // so a new plan's calendar starts on the athlete's day, not the UTC day.
    ...athleteDayArgs,
    // The account the app is saving to. Builds from before the check don't send it.
    expectedClerkId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const identity = await getActiveIdentity(ctx)
    if (!identity) {
      throw new Error('Not authenticated')
    }
    requireExpectedAccount(identity, args.expectedClerkId)

    const user = await ctx.db
      .query('users')
      .withIndex('by_clerk', (q) => q.eq('clerkId', identity.subject))
      .first()

    if (!user) {
      throw new Error('User not found')
    }

    // Get sport to determine GPP category
    const sport = await ctx.db.get(args.sportId)
    if (!sport) {
      throw new Error('Invalid sport')
    }

    const placed = placeAthlete(sport, args.position)

    const now = Date.now()
    const intakeType = args.intakeType ?? 'initial'
    const shape = programShape({
      yearsOfExperience: args.yearsOfExperience,
      weeksUntilSeason: args.weeksUntilSeason,
      trainingDaysPerWeek: args.preferredTrainingDaysPerWeek,
    })
    const skillLevel = shape.skillLevel

    const existingProgram = await ctx.db
      .query('user_programs')
      .withIndex('by_user', (q) => q.eq('userId', user._id))
      .first()

    // First Run: an athlete who signs in to an account that already has a
    // program keeps it. Replacing it would overwrite real training history,
    // so the new answers are dropped and the client shows a short notice.
    if (existingProgram && intakeType === 'initial') {
      // A program left half-saved (no linked intake, or the user never marked
      // done) is repaired in place: its sessions and progress stay, the
      // answers fill only what is missing, and nothing is deleted.
      const linked = await ctx.db.get(existingProgram.intakeResponseId)
      let intakeResponseId = existingProgram.intakeResponseId
      if (!linked || linked.userId !== user._id) {
        const equipmentSetup = normalizeEquipmentSetup(
          existingProgram.equipmentSetup ?? args.equipmentSetup
        )
        intakeResponseId = await ctx.db.insert('intake_responses', {
          userId: user._id,
          equipmentSetup,
          sportId: args.sportId,
          yearsOfExperience: args.yearsOfExperience,
          strengthTrainingExperience: args.strengthTrainingExperience,
          preferredTrainingDaysPerWeek: args.preferredTrainingDaysPerWeek,
          selectedTrainingDays:
            args.selectedTrainingDays ?? defaultTrainingDays(args.preferredTrainingDaysPerWeek),
          weeksUntilSeason: args.weeksUntilSeason,
          // What the kept program actually runs, not what the answers would pick.
          position: existingProgram.position,
          assignedGppCategoryId: existingProgram.gppCategoryId,
          assignedSkillLevel: existingProgram.skillLevel,
          ageGroup: existingProgram.ageGroup ?? args.ageGroup,
          intakeType: 'initial',
          completedAt: now,
        })
        await ctx.db.patch(existingProgram._id, {
          intakeResponseId,
          equipmentSetup,
          ...(existingProgram.ageGroup === undefined ? { ageGroup: args.ageGroup } : {}),
          updatedAt: now,
        })
      }
      if (user.intakeCompletedAt === undefined) {
        await ctx.db.patch(user._id, {
          intakeCompletedAt: linked?.userId === user._id ? linked.completedAt : now,
          ...firstLaunchPatch(user, args.firstLaunchAt, now),
        })
      }
      return {
        programId: existingProgram._id,
        intakeResponseId,
        gppCategoryId: existingProgram.gppCategoryId,
        skillLevel: existingProgram.skillLevel,
        keptExistingProgram: true,
        message: 'Kept the existing program',
      }
    }

    // Never save a plan with nothing in it: the level this intake assigns
    // must have a first workout for the program's category.
    const { gppCategoryId, position } = existingProgram ?? placed
    const dated = existingProgram
      ? undefined
      : newPlanForDate(args.targetDate, args, now, isNewerAthlete(args))
    const startsIn = dated ? firstPhase(dated.weekPlan) : FIRST_WORKOUT.phase
    const firstWorkout = dated
      ? { phase: startsIn, week: dated.weekPlan[startsIn][0], day: 1 }
      : FIRST_WORKOUT
    if (
      !(await hasStartingTemplate(
        ctx,
        gppCategoryId,
        skillLevel,
        args.yearsOfExperience,
        firstWorkout
      ))
    ) {
      throw new ConvexError(NO_STARTING_WORKOUT_MESSAGE)
    }

    // Generate default training days if not provided (based on count)
    // Common patterns: 3 days = Mon/Wed/Fri, 4 days = Mon/Tue/Thu/Fri, etc.
    const selectedTrainingDays =
      args.selectedTrainingDays ?? defaultTrainingDays(args.preferredTrainingDaysPerWeek)
    const equipmentSetup = normalizeEquipmentSetup(
      args.equipmentSetup ?? existingProgram?.equipmentSetup
    )

    // Resetting a program clears intakeCompletedAt but preserves intake history.
    const firstPlan =
      !existingProgram &&
      intakeType === 'initial' &&
      user.intakeCompletedAt === undefined &&
      user.appTour === undefined &&
      !(await ctx.db
        .query('intake_responses')
        .withIndex('by_user', (q) => q.eq('userId', user._id))
        .first())

    // 1. Create intake_responses record (always created, preserved for history)
    const intakeResponseId = await ctx.db.insert('intake_responses', {
      userId: user._id,
      sportId: args.sportId,
      yearsOfExperience: args.yearsOfExperience,
      strengthTrainingExperience: args.strengthTrainingExperience,
      preferredTrainingDaysPerWeek: args.preferredTrainingDaysPerWeek,
      selectedTrainingDays,
      equipmentSetup,
      weeksUntilSeason: args.weeksUntilSeason,
      position,
      assignedGppCategoryId: gppCategoryId,
      assignedSkillLevel: skillLevel,
      ageGroup: args.ageGroup,
      intakeType,
      completedAt: now,
    })

    let programId

    if (existingProgram) {
      // Re-assessment: Update existing program with new skill level
      await ctx.db.patch(existingProgram._id, {
        intakeResponseId,
        equipmentSetup,
        skillLevel,
        // The dose reads the program's age group; the new answer wins.
        ageGroup: args.ageGroup,
        updatedAt: now,
      })
      await dropPicksAboveLevel(ctx, existingProgram._id, skillLevel)
      programId = existingProgram._id
    } else {
      // Initial intake: Create new program. With a date its weeks are shared
      // out up to it (convex/peakPlan.ts). Otherwise uses weeksUntilSeason if
      // provided, or 12 weeks (4 per phase); see programShape.
      programId = await ctx.db.insert('user_programs', {
        userId: user._id,
        intakeResponseId,
        equipmentSetup,
        gppCategoryId,
        position,
        skillLevel,
        ageGroup: args.ageGroup,
        totalProgramWeeks: shape.totalProgramWeeks,
        weeksPerPhase: shape.weeksPerPhase,
        ...(dated && { ...dated, ...unlocksUpTo(startsIn, now), cycleStartedAt: now }),
        currentPhase: startsIn,
        currentWeek: 1,
        currentDay: 1,
        phaseStartDate: now,
        ...newPlanAnchors(args, now),
        createdAt: now,
        updatedAt: now,
      })

      // Mark intake complete, and keep the first launch time the first
      // time it arrives. A time in the future is clamped to now.
      await ctx.db.patch(user._id, {
        intakeCompletedAt: now,
        ...(firstPlan ? { appTour: 'pending' as const } : {}),
        ...firstLaunchPatch(user, args.firstLaunchAt, now),
      })
    }

    return {
      programId,
      intakeResponseId,
      gppCategoryId,
      skillLevel,
      keptExistingProgram: false,
      message:
        intakeType === 'initial'
          ? 'Program created successfully'
          : 'Skill level updated via re-assessment',
    }
  },
})

/** Which set of workouts a plan draws from. */
type Track = Pick<Doc<'user_programs'>, 'gppCategoryId' | 'skillLevel'>

/** The new track holds a workout everywhere the athlete's plan does now, starting from here. */
async function trackFillsPlan(
  ctx: MutationCtx,
  program: Doc<'user_programs'>,
  track: Track,
  yearsOfExperience: number
): Promise<boolean> {
  const slotsAt = async ({ gppCategoryId, skillLevel }: Track) => {
    const templates = await ctx.db
      .query('program_templates')
      .withIndex('by_category_skill', (q) =>
        q.eq('gppCategoryId', gppCategoryId).eq('skillLevel', skillLevel)
      )
      .collect()
    return new Set(templates.map(slotKey))
  }
  const [now, next] = await Promise.all([slotsAt(program), slotsAt(track)])
  if (![...now].every((slot) => next.has(slot))) return false
  const week = templateWeekAt(program, { phase: program.currentPhase, week: program.currentWeek })
  if (week === undefined) return false
  return await hasStartingTemplate(ctx, track.gppCategoryId, track.skillLevel, yearsOfExperience, {
    phase: program.currentPhase,
    week,
    day: program.currentDay,
  })
}

/**
 * Carry the athlete's swaps, and today's pick, over to the same workouts on
 * the new track. A pick already done or open is dropped: its session holds it.
 */
async function movePicks(ctx: MutationCtx, program: Doc<'user_programs'>, track: Track) {
  const completion = await loadProgramCompletion(ctx, program)
  const { override } = completion
  if (!override) return
  const onTrack = async (id: Id<'program_templates'>) => {
    const template = await ctx.db.get(id)
    if (!template) return undefined
    // The first one, as loadProgramCompletion picks a slot's own workout
    const match = await ctx.db
      .query('program_templates')
      .withIndex('by_assignment', (q) =>
        q
          .eq('gppCategoryId', track.gppCategoryId)
          .eq('phase', template.phase)
          .eq('skillLevel', track.skillLevel)
          .eq('week', template.week)
          .eq('day', template.day)
      )
      .first()
    return match?._id
  }
  const slotOverrides = await Promise.all(
    override.slotOverrides.map(async (o) => {
      const templateId = await onTrack(o.templateId)
      return templateId ? [{ ...o, templateId }] : []
    })
  )
  const picked = override.todayFocusTemplateId
  const started =
    picked !== undefined &&
    (completion.isWorkoutDone(picked) ||
      (await ctx.db
        .query('gpp_workout_sessions')
        .withIndex('by_user_status', (q) =>
          q.eq('userId', program.userId).eq('status', 'in_progress')
        )
        .filter((q) => q.eq(q.field('templateId'), picked))
        .first()) !== null)
  const focus = picked && !started ? await onTrack(picked) : undefined
  await ctx.db.patch(override._id, {
    slotOverrides: slotOverrides.flat(),
    todayFocusTemplateId: focus,
    todayFocusSetAt: focus && override.todayFocusSetAt,
    updatedAt: Date.now(),
  })
}

/**
 * Correct the experience answer from Profile (#385). The level follows from
 * the answer by the First Run's own rule, so Advanced still needs the years
 * (ADVANCED_MIN_TRAINING_YEARS).
 *
 * Every workout not started moves to the new level. A finished or open one
 * stays as it is and keeps its slot (loadProgramCompletion), and the phase,
 * week and day don't move. The answer is a record of its own, which
 * `trainingYears` counts from; the program stays linked to its intake, whose
 * sport, days, season and check-in still hold.
 *
 * Saving the answer already on file writes nothing, so a repeat is safe.
 */
export const changeExperience = mutation({
  args: {
    experience: v.union(v.literal('new'), v.literal('1-2'), v.literal('3+')),
    // The account the sheet opened for: a save that lands after another account
    // signed in is refused instead of changing that account's plan.
    expectedUserId: v.id('users'),
  },
  handler: async (ctx, args) => {
    const user = await requireCurrentUser(ctx)
    if (user._id !== args.expectedUserId) {
      throw new ConvexError('This change was for another account.')
    }
    const program = await programForUser(ctx, user._id)
    const intakes = await ctx.db
      .query('intake_responses')
      .withIndex('by_user', (q) => q.eq('userId', user._id))
      .collect()
    const answer = lastYearsAnswer(intakes)
    const intake = intakes.find((i) => i._id === program?.intakeResponseId) ?? answer
    if (!program || !intake) {
      throw new ConvexError('You need a training plan before you can change this.')
    }

    const previousSkillLevel = program.skillLevel
    if (yearsChoiceFor((answer ?? intake).yearsOfExperience) === args.experience) {
      return { changed: false, previousSkillLevel, skillLevel: previousSkillLevel }
    }

    const yearsOfExperience = yearsForChoice(args.experience)
    const skillLevel = skillLevelFromYears(yearsOfExperience)
    const now = Date.now()
    if (skillLevel !== previousSkillLevel) {
      const track = { gppCategoryId: program.gppCategoryId, skillLevel }
      if (!(await trackFillsPlan(ctx, program, track, yearsOfExperience))) {
        throw new ConvexError(LEVEL_UNAVAILABLE_MESSAGE)
      }
      await movePicks(ctx, program, track)
      await ctx.db.patch(program._id, { skillLevel, updatedAt: now })
    }
    await ctx.db.insert('intake_responses', {
      userId: user._id,
      sportId: intake.sportId,
      yearsOfExperience,
      preferredTrainingDaysPerWeek: intake.preferredTrainingDaysPerWeek,
      selectedTrainingDays: intake.selectedTrainingDays,
      equipmentSetup: normalizeEquipmentSetup(program.equipmentSetup),
      weeksUntilSeason: intake.weeksUntilSeason,
      position: program.position,
      assignedGppCategoryId: program.gppCategoryId,
      assignedSkillLevel: skillLevel,
      ageGroup: intake.ageGroup ?? program.ageGroup,
      intakeType: 'correction',
      previousSkillLevel,
      skillLevelChanged: skillLevel !== previousSkillLevel,
      completedAt: now,
    })
    return { changed: true, previousSkillLevel, skillLevel }
  },
})

/**
 * Change what the athlete plays from Profile (#499). Null is "Not sure yet",
 * which trains in the sport's own category.
 *
 * Like a corrected experience, every workout not started moves to the new
 * category; a finished or open one stays and keeps its slot, and the phase,
 * week, day and maxes don't move. Only the program is written: an intake record
 * of its own would restart the clock `trainingYears` counts from.
 *
 * Saving the answer already on file writes nothing, so a repeat is safe.
 */
export const changePosition = mutation({
  args: {
    position: v.union(v.string(), v.null()),
    // As changeExperience: a late save never changes another account's plan.
    expectedUserId: v.id('users'),
  },
  handler: async (ctx, args) => {
    const user = await requireCurrentUser(ctx)
    if (user._id !== args.expectedUserId) {
      throw new ConvexError('This change was for another account.')
    }
    const program = await programForUser(ctx, user._id)
    const intake = program && (await ctx.db.get(program.intakeResponseId))
    const sport = intake?.userId === user._id ? await ctx.db.get(intake.sportId) : null
    if (!program || !sport) {
      throw new ConvexError('You need a training plan before you can change this.')
    }
    // A sport that asks nothing has nothing to change.
    if (!questionForSport(sport.name)) {
      return { changed: false, gppCategoryId: program.gppCategoryId }
    }
    const { gppCategoryId, position } = placeAthlete(sport, args.position)
    if (args.position !== null && position === undefined) {
      throw new ConvexError('Your sport doesn’t have that choice.')
    }
    if (position === program.position && gppCategoryId === program.gppCategoryId) {
      return { changed: false, gppCategoryId }
    }

    if (gppCategoryId !== program.gppCategoryId) {
      const track = { gppCategoryId, skillLevel: program.skillLevel }
      if (!(await trackFillsPlan(ctx, program, track, await userTrainingYears(ctx, user._id)))) {
        throw new ConvexError(CATEGORY_UNAVAILABLE_MESSAGE)
      }
      await movePicks(ctx, program, track)
    }
    await ctx.db.patch(program._id, { gppCategoryId, position, updatedAt: Date.now() })
    return { changed: true, gppCategoryId }
  },
})

/**
 * Convex commits cursor advancement together with the finished log.
 * Legacy clients can reconcile logs saved before those writes were atomic.
 */
export async function advanceFinishedWorkout(
  ctx: MutationCtx,
  session: Doc<'gpp_workout_sessions'>,
  now: number
) {
  const program = await ctx.db.get(session.userProgramId)
  if (!program || program.pausedAt !== undefined) return {}
  const intake = await ctx.db.get(program.intakeResponseId)
  const checkIn = blockCheckInCreationTime(program, intake)
  const activity = { lastWorkoutDate: now, updatedAt: now }
  if (
    session.redo ||
    program.reassessmentPendingForPhase ||
    session.startedAt < program.phaseStartDate ||
    session._creationTime <= checkIn ||
    (session.templateSnapshot?.phase ?? (await ctx.db.get(session.templateId))?.phase) !==
      program.currentPhase
  ) {
    await ctx.db.patch(program._id, activity)
    return {}
  }

  const counts = workoutCounts(program, intake)
  const planned = counts.workoutsInPhase(program.currentPhase)
  if (planned === 0) {
    await ctx.db.patch(program._id, activity)
    return {}
  }
  // The last week with a workout: the few days before a date can hold none
  const weeks = counts.slotAt(program.currentPhase, planned - 1).week
  const daysIn = (week: number) => counts.workoutsInWeek({ phase: program.currentPhase, week })
  const days = daysIn(program.currentWeek)
  const finished =
    program.currentWeek >= weeks &&
    (program.currentDay >= days || (await pendingCheckIn(ctx, program)) !== undefined)
  if (finished) {
    await ctx.db.patch(program._id, {
      ...activity,
      currentWeek: weeks,
      currentDay: daysIn(weeks),
      reassessmentPendingForPhase: program.currentPhase,
    })
    return { triggerReassessment: true, completedPhase: program.currentPhase }
  }
  await ctx.db.patch(program._id, {
    ...activity,
    currentWeek: program.currentWeek + (program.currentDay >= days ? 1 : 0),
    currentDay: program.currentDay >= days ? 1 : program.currentDay + 1,
  })
  return {}
}

/** Compatibility for installed clients that send a second request after Finish. */
export const advanceToNextDay = mutation({
  args: {
    programId: v.id('user_programs'),
    sessionId: v.optional(v.id('gpp_workout_sessions')),
  },
  handler: async (ctx, args) => {
    const user = await requireCurrentUser(ctx)
    const program = await ctx.db.get(args.programId)
    if (!program) throw new Error('Program not found')
    if (program.userId !== user._id) throw new Error('Not authorized')

    const requested = args.sessionId ? await ctx.db.get(args.sessionId) : null
    if (args.sessionId && requested?.userProgramId !== program._id) {
      throw new Error('Session is not from this program')
    }
    if (program.pausedAt !== undefined) return legacyAdvanceResult(program, false)

    const intake = await ctx.db.get(program.intakeResponseId)
    const checkIn = blockCheckInCreationTime(program, intake)
    const sessions = await ctx.db
      .query('gpp_workout_sessions')
      .withIndex('by_user_program', (q) =>
        q
          .eq('userProgramId', program._id)
          .gte('_creationTime', Math.max(program.phaseStartDate, checkIn))
      )
      .order('desc')
      .filter((q) =>
        q.and(
          q.eq(q.field('status'), 'completed'),
          q.gte(q.field('startedAt'), program.phaseStartDate),
          q.gt(q.field('_creationTime'), checkIn)
        )
      )
      .collect()
    const latest = sessions.reduce<Doc<'gpp_workout_sessions'> | undefined>((last, session) => {
      const completedAt = session.completedAt ?? session.startedAt
      return !last || completedAt > (last.completedAt ?? last.startedAt) ? session : last
    }, undefined)
    const session = requested ?? latest
    if (
      !session ||
      session.status !== 'completed' ||
      session.redo ||
      session.startedAt < program.phaseStartDate ||
      session._creationTime <= checkIn ||
      (session.templateSnapshot?.phase ?? (await ctx.db.get(session.templateId))?.phase) !==
        program.currentPhase
    ) {
      return legacyAdvanceResult(program, false)
    }
    if (program.reassessmentPendingForPhase) {
      return legacyAdvanceResult(program, false, program.reassessmentPendingForPhase)
    }
    if (session._id !== latest?._id) return legacyAdvanceResult(program, false)

    const counts = workoutCounts(program, intake)
    const advancedSlots = counts.positionInPhase({
      phase: program.currentPhase,
      week: program.currentWeek,
      day: program.currentDay,
    })
    if (sessions.length <= advancedSlots) return legacyAdvanceResult(program, false)

    // The cursor counts workouts even when athletes complete them out of order.
    // Reconcile to the number of distinct earned slots so retries converge.
    const completed = await completedBlockSlots(ctx, program, counts, checkIn)
    if (completed.length <= advancedSlots || !completed.some((s) => s._id === session._id)) {
      return legacyAdvanceResult(program, false)
    }
    const planned = counts.workoutsInPhase(program.currentPhase)
    const pending = completed.length === planned ? program.currentPhase : undefined
    const next = counts.slotAt(program.currentPhase, Math.min(completed.length, planned - 1))
    const cursor = { currentPhase: next.phase, currentWeek: next.week, currentDay: next.day }
    const now = Date.now()
    await ctx.db.patch(program._id, {
      currentWeek: cursor.currentWeek,
      currentDay: cursor.currentDay,
      reassessmentPendingForPhase: pending,
      lastWorkoutDate: Math.max(
        program.lastWorkoutDate ?? 0,
        session.completedAt ?? session.startedAt
      ),
      updatedAt: now,
    })
    return legacyAdvanceResult(cursor, true, pending)
  },
})

function legacyAdvanceResult(
  cursor: Pick<Doc<'user_programs'>, 'currentPhase' | 'currentWeek' | 'currentDay'>,
  advanced: boolean,
  pending?: Doc<'user_programs'>['currentPhase']
) {
  return {
    advanced,
    currentPhase: cursor.currentPhase,
    currentWeek: cursor.currentWeek,
    currentDay: cursor.currentDay,
    phaseComplete: Boolean(pending),
    triggerReassessment: pending ? true : undefined,
    completedPhase: pending,
    programComplete: pending === 'SSP',
  }
}

function blockCheckInCreationTime(
  program: Doc<'user_programs'>,
  intake: Doc<'intake_responses'> | null
) {
  // A workout and the check-in that starts a repeat can share a millisecond.
  // The intake was inserted after the previous block's sessions.
  return intake?.intakeType === 'reassessment' && intake.completedAt === program.phaseStartDate
    ? intake._creationTime
    : -1
}

/**
 * Delete user program (for re-doing intake completely)
 */
export const deleteProgram = mutation({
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

    if (program) {
      await ctx.db.delete(program._id)
    }

    // Reset intake flag on user
    await ctx.db.patch(user._id, {
      intakeCompletedAt: undefined,
      appTour: undefined,
    })

    // Note: intake_responses are NOT deleted - preserved for history

    return { success: true }
  },
})

// ─────────────────────────────────────────────────────────────────────────────
// REASSESSMENT
// ─────────────────────────────────────────────────────────────────────────────

const phaseDifficultyValidator = v.union(
  v.literal('too_easy'),
  v.literal('just_right'),
  v.literal('challenging'),
  v.literal('too_hard')
)

const energyLevelValidator = v.union(v.literal('low'), v.literal('moderate'), v.literal('high'))

/** Which phases a short plan keeps for this athlete (see isNewerAthlete). */
const isNewer = (
  program: Doc<'user_programs'>,
  intake: Doc<'intake_responses'> | null,
  answers: readonly Doc<'intake_responses'>[]
) =>
  isNewerAthlete({
    ageGroup: intake?.ageGroup ?? program.ageGroup,
    strengthTrainingExperience: strengthAnswer(answers),
  })

/**
 * Completed sessions in the block that just ended: the pending phase, since
 * the block started. A repeated block counts only its own sessions.
 */
function completedInBlock(
  sessions: {
    templateId: string
    status: string
    startedAt: number
    completedAt?: number
    redo?: boolean
    templateSnapshot?: { phase?: string; week?: number }
    scalingSnapshot?: { slotKey?: string; workoutsInWeek?: number }
  }[],
  phase: 'GPP' | 'SPP' | 'SSP',
  blockStartedAt: number,
  plan: PlanWeeks,
  runsInPlan?: ReadonlyMap<string, number>,
  wasExtra?: ChangedSlots['wasExtra']
): number {
  // A workout counts as many times as the block plans it, no more: a redo
  // doesn't stand in for a workout that was skipped. With more than four
  // weeks a phase, some template weeks run twice (see weekMapping). One the
  // block doesn't plan (picked from the plan by hand) counts once.
  // `runsInPlan` holds the runs of an athlete whose days changed: weeks that
  // share templates can then plan different workouts. A workout done as an
  // extra and again in its new slot moved the athlete on both times, so it
  // counts for each slot it was done in. One done before sessions saved their
  // slot counts beside those, as often as it did before the change.
  const plannedRuns = new Map<number, number>()
  for (const templateWeek of weeksOf(plan, phase)) {
    plannedRuns.set(templateWeek, (plannedRuns.get(templateWeek) ?? 0) + 1)
  }
  const done = new Map<string, number>()
  const slotsDone = new Map<string, Set<string>>()
  const withoutSlot = new Map<string, number>()
  for (const s of sessions) {
    if (
      s.status === 'completed' &&
      s.templateSnapshot?.phase === phase &&
      s.startedAt >= blockStartedAt
    ) {
      done.set(s.templateId, (done.get(s.templateId) ?? 0) + 1)
      // A redo adds nothing here, though it is saved with its slot
      if (s.redo) continue
      const slot = s.scalingSnapshot?.slotKey
      const key = slot && (wasExtra?.(s.scalingSnapshot) ? `extra ${slot}` : slot)
      if (key)
        slotsDone.set(s.templateId, (slotsDone.get(s.templateId) ?? new Set<string>()).add(key))
      else withoutSlot.set(s.templateId, (withoutSlot.get(s.templateId) ?? 0) + 1)
    }
  }
  let count = 0
  for (const s of sessions) {
    const runs = done.get(s.templateId)
    if (runs === undefined) continue
    const unchanged = plannedRuns.get(s.templateSnapshot?.week ?? 0) ?? 1
    const planned = runsInPlan
      ? Math.max(
          runsInPlan.get(s.templateId) ?? 1,
          (slotsDone.get(s.templateId)?.size ?? 0) +
            Math.min(withoutSlot.get(s.templateId) ?? 0, unchanged)
        )
      : unchanged
    count += Math.min(runs, planned)
    done.delete(s.templateId)
  }
  return count
}

/**
 * Forget the swaps and today's pick that hold a workout above `skillLevel`.
 * Anything that lowers an athlete's level calls this: startSession refuses
 * those workouts, so Today must not keep offering one.
 */
async function dropPicksAboveLevel(
  ctx: MutationCtx,
  programId: Id<'user_programs'>,
  skillLevel: SkillLevel
) {
  const override = await ctx.db
    .query('user_schedule_overrides')
    .withIndex('by_user_program', (q) => q.eq('userProgramId', programId))
    .first()
  if (!override) return

  const allowed = async (id: Id<'program_templates'>) => {
    const template = await ctx.db.get(id)
    return !template || !isAboveLevel({ skillLevel }, template)
  }
  const keep = await Promise.all(override.slotOverrides.map((o) => allowed(o.templateId)))
  const focus = override.todayFocusTemplateId
  const keepFocus = !focus || (await allowed(focus))
  await ctx.db.patch(override._id, {
    slotOverrides: override.slotOverrides.filter((_, index) => keep[index]),
    ...(keepFocus ? {} : { todayFocusTemplateId: undefined, todayFocusSetAt: undefined }),
    updatedAt: Date.now(),
  })
}

/** Every intake and check-in the athlete answered, oldest first. */
const intakesOf = (ctx: QueryCtx, userId: Id<'users'>) =>
  ctx.db
    .query('intake_responses')
    .withIndex('by_user', (q) => q.eq('userId', userId))
    .collect()

/** Years of training today, from the athlete's own answers (see `trainingYears`). */
export async function userTrainingYears(ctx: QueryCtx, userId: Id<'users'>): Promise<number> {
  return trainingYears(await intakesOf(ctx, userId), Date.now())
}

/**
 * Whether the athlete's date ended the current phase: it led up to the date, and
 * the date is over. Without the athlete's own day it is over once it is
 * everywhere: its last hour is at UTC-12.
 */
function endedByDate(
  program: Doc<'user_programs'>,
  intake: Doc<'intake_responses'> | null,
  day: AthleteDay = {}
) {
  const { targetDate, currentPhase } = program
  if (!program.weekPlan || !targetDate) return false
  const today = possibleDay(day).today ?? possibleDay({ timezoneOffsetMinutes: 720 }).today!
  return (
    today > targetDate &&
    trainingSchedule(program, intake).freeFromIn({ phase: currentPhase, week: 1 }) !== undefined
  )
}

/**
 * The phase whose check-in is due, if one is: all its workouts are done, or the
 * athlete's date ended it, whatever they missed.
 */
export async function pendingCheckIn(
  ctx: QueryCtx,
  program: Doc<'user_programs'>,
  day?: AthleteDay
) {
  if (program.reassessmentPendingForPhase) return program.reassessmentPendingForPhase
  const intake = await ctx.db.get(program.intakeResponseId)
  if (endedByDate(program, intake, day)) return program.currentPhase
  const checkIn = blockCheckInCreationTime(program, intake)
  const counts = workoutCounts(program, intake)
  const expected = counts.workoutsInPhase(program.currentPhase)
  // Too close to the date for a workout: nothing to check in on until it is over
  if (program.weekPlan && expected === 0) return undefined
  const sessions = await ctx.db
    .query('gpp_workout_sessions')
    .withIndex('by_user_program', (q) =>
      q
        .eq('userProgramId', program._id)
        .gte('_creationTime', Math.max(program.phaseStartDate, checkIn))
    )
    .filter((q) =>
      q.and(
        q.eq(q.field('status'), 'completed'),
        q.gte(q.field('startedAt'), program.phaseStartDate),
        q.gt(q.field('_creationTime'), checkIn),
        q.neq(q.field('redo'), true)
      )
    )
    .take(expected)
  if (sessions.length < expected) return undefined

  const completed = await completedBlockSlots(ctx, program, counts, checkIn)
  return completed.length === expected ? program.currentPhase : undefined
}

async function completedBlockSlots(
  ctx: QueryCtx,
  program: Doc<'user_programs'>,
  counts: WorkoutCounts,
  checkIn: number
) {
  const { sessionFor } = await loadProgramCompletion(ctx, program, checkIn)
  const completed: Doc<'gpp_workout_sessions'>[] = []
  const recordedSlots = new Set<string>()
  const planned = counts.workoutsInPhase(program.currentPhase)
  for (let position = 0; position < planned; position++) {
    const session = sessionFor(counts.slotAt(program.currentPhase, position))
    if (!session) continue
    const key = session.scalingSnapshot?.slotKey
    if (key && recordedSlots.has(key)) continue
    if (key) recordedSlots.add(key)
    completed.push(session)
  }
  return completed
}

/** How many slots of a phase hold each workout, swaps included. */
async function runsInPlan(
  ctx: QueryCtx,
  program: Doc<'user_programs'>,
  counts: WorkoutCounts,
  phase: Doc<'user_programs'>['currentPhase']
) {
  const { workoutAt } = await loadProgramCompletion(ctx, program)
  const runs = new Map<string, number>()
  for (let position = 0; position < counts.workoutsInPhase(phase); position++) {
    const id = workoutAt(counts.slotAt(phase, position))?._id
    if (id) runs.set(id, (runs.get(id) ?? 0) + 1)
  }
  return runs
}

async function checkInCount(
  ctx: QueryCtx,
  program: Doc<'user_programs'>,
  intake: Doc<'intake_responses'> | null,
  phase: Doc<'user_programs'>['currentPhase'],
  day: AthleteDay
) {
  const counts = workoutCounts(program, intake)
  const expected = counts.workoutsInPhase(phase)
  // Without a marker, pendingCheckIn already verified every scheduled slot,
  // unless the date ended the phase. Recounting snapshots would drop older
  // completions with no snapshot.
  if (!program.reassessmentPendingForPhase && !endedByDate(program, intake, day)) return expected
  const sessions = await ctx.db
    .query('gpp_workout_sessions')
    .withIndex('by_user_program', (q) => q.eq('userProgramId', program._id))
    .collect()
  const count = completedInBlock(
    sessions,
    phase,
    program.phaseStartDate,
    program,
    hasDayRecord(program) ? await runsInPlan(ctx, program, counts, phase) : undefined,
    changedSlots(program, intake)?.wasExtra
  )
  if (
    count < expected &&
    sessions.some(
      (s) =>
        !s.templateSnapshot &&
        !s.redo &&
        s.status === 'completed' &&
        s.startedAt >= program.phaseStartDate
    )
  ) {
    const after = blockCheckInCreationTime(program, intake)
    const earned = await completedBlockSlots(ctx, program, counts, after)
    return Math.max(count, earned.length)
  }
  return Math.min(expected, count)
}

/**
 * Get reassessment status for the current user
 * Returns whether a reassessment is pending, stats, and upgrade eligibility
 */
export const getReassessmentStatus = query({
  // The athlete's own day, for the next phase of a plan with a date. Optional:
  // installed apps don't send it.
  args: athleteDayArgs,
  handler: async (ctx, args) => {
    const user = await getContinuityUser(ctx)
    if (!user) return null

    const program = await ctx.db
      .query('user_programs')
      .withIndex('by_user', (q) => q.eq('userId', user._id))
      .first()

    if (!program) return null

    const pendingPhase = await pendingCheckIn(ctx, program, args)
    if (!pendingPhase) {
      return {
        reassessmentPending: false,
        pendingForPhase: null,
        completionStats: null,
        nextPhase: null,
        isFullCycleComplete: false,
        currentSkillLevel: program.skillLevel,
        canUpgradeSkillLevel: false,
        nextSkillLevel: null,
      }
    }

    // Calculate completion stats
    const intake = await ctx.db.get(program.intakeResponseId)
    const answers = await intakesOf(ctx, user._id)
    const today = athleteToday(possibleDay(args))
    const next = blockAfterCheckIn({
      program,
      intake,
      completed: pendingPhase,
      newer: isNewer(program, intake, answers),
      today,
    })
    // An early finish: the date is still ahead, and the full plan waits for it
    const startsAfterDate =
      next.newRound &&
      next.dated !== undefined &&
      program.targetDate !== undefined &&
      isoDate(next.dated.start) > program.targetDate &&
      isoDate(today) <= program.targetDate
    const { weeksIn, workoutsInPhase } = workoutCounts(program, intake)
    const expectedWorkouts = workoutsInPhase(pendingPhase)

    const completedCount = await checkInCount(ctx, program, intake, pendingPhase, args)
    const completionRate = expectedWorkouts > 0 ? Math.min(1, completedCount / expectedWorkouts) : 0

    // Count completed reassessments for skill upgrade criteria
    const completedReassessments = [
      program.gppReassessmentCompletedAt,
      program.sppReassessmentCompletedAt,
      program.sspReassessmentCompletedAt,
    ].filter(Boolean).length

    // Determine skill upgrade eligibility
    const nextSkillLevel = earnedSkillLevel({
      skillLevel: program.skillLevel,
      completionRate,
      completedReassessments,
      trainingYears: trainingYears(answers, Date.now()),
      isShort: isShortPhase(program, pendingPhase),
    })

    return {
      reassessmentPending: true,
      pendingForPhase: pendingPhase,
      completionStats: {
        expected: expectedWorkouts,
        completed: completedCount,
        completionRate,
        weeksPerPhase: weeksIn(pendingPhase),
        blockStartedAt: program.phaseStartDate,
      },
      nextPhase: next.phase,
      isFullCycleComplete: next.newRound,
      ...(startsAfterDate && { startsAfterDate }),
      currentSkillLevel: program.skillLevel,
      canUpgradeSkillLevel: nextSkillLevel !== null,
      nextSkillLevel,
      completedReassessments,
    }
  },
})

/**
 * Complete a reassessment after a phase.
 * "move_on" (the default) starts the next phase and may raise the skill
 * level. "repeat" runs the same phase again from week 1, with no unlock and
 * no skill change. In a plan with a date the weeks left are shared out again,
 * so the next phase can be another one than the next in order
 * (`blockAfterCheckIn`).
 */
export const completeReassessment = mutation({
  args: {
    phaseDifficulty: phaseDifficultyValidator,
    energyLevel: v.optional(energyLevelValidator),
    notes: v.optional(v.string()),
    maxesUpdated: v.boolean(),
    decision: v.optional(v.union(v.literal('move_on'), v.literal('repeat'))),
    // The athlete's own day, which a plan with a date starts its next phase on.
    // Optional: installed apps don't send it.
    ...athleteDayArgs,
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
      throw new Error('Program not found')
    }

    const completedPhase = await pendingCheckIn(ctx, program, args)
    if (!completedPhase) throw new Error('No reassessment pending')
    const decision = args.decision ?? 'move_on'
    const repeat = decision === 'repeat'
    const now = Date.now()

    // Calculate completion stats for the intake record
    const intake = await ctx.db.get(program.intakeResponseId)
    // The athlete can have corrected their experience since the linked intake
    const answers = await intakesOf(ctx, user._id)
    const nextBlock = (notBefore?: { phase: Doc<'user_programs'>['currentPhase']; day: Date }) =>
      blockAfterCheckIn({
        program,
        intake,
        completed: completedPhase,
        repeat,
        newer: isNewer(program, intake, answers),
        today: athleteToday(possibleDay(args, now), now),
        notBefore,
      })
    const next = nextBlock()
    const { phase: nextPhase, newRound: isFullCycleComplete } = next
    const expectedWorkouts = workoutCounts(program, intake).workoutsInPhase(completedPhase)

    const completedCount = await checkInCount(ctx, program, intake, completedPhase, args)
    const completionRate = expectedWorkouts > 0 ? Math.min(1, completedCount / expectedWorkouts) : 0

    // Count already-completed reassessments
    const completedReassessments = [
      program.gppReassessmentCompletedAt,
      program.sppReassessmentCompletedAt,
      program.sspReassessmentCompletedAt,
    ].filter(Boolean).length

    // Determine skill upgrade
    const previousSkillLevel = program.skillLevel
    const isEasyOrRight =
      args.phaseDifficulty === 'too_easy' || args.phaseDifficulty === 'just_right'
    const earned =
      isEasyOrRight && !repeat
        ? earnedSkillLevel({
            skillLevel: previousSkillLevel,
            completionRate,
            completedReassessments,
            trainingYears: trainingYears(answers, now),
            isShort: isShortPhase(program, completedPhase),
          })
        : null
    const newSkillLevel = earned ?? previousSkillLevel
    const skillLevelChanged = earned !== null

    // Create intake_responses record for this reassessment
    const intakeResponseId = await ctx.db.insert('intake_responses', {
      userId: user._id,
      sportId: intake?.sportId ?? ('' as any), // Should always have intake
      yearsOfExperience: (lastYearsAnswer(answers) ?? intake)?.yearsOfExperience ?? 0,
      // The days the program began with, even when the program holds a dated
      // record: they still place the weeks before its first entry, and never
      // the ones after (see trainingDays.ts)
      preferredTrainingDaysPerWeek: intake?.preferredTrainingDaysPerWeek ?? 4,
      selectedTrainingDays: intake?.selectedTrainingDays,
      equipmentSetup: normalizeEquipmentSetup(program.equipmentSetup),
      weeksUntilSeason: intake?.weeksUntilSeason,
      position: program.position,
      assignedGppCategoryId: program.gppCategoryId,
      assignedSkillLevel: newSkillLevel,
      ageGroup: intake?.ageGroup ?? program.ageGroup,
      intakeType: 'reassessment',
      selfAssessment: {
        phaseDifficulty: args.phaseDifficulty,
        energyLevel: args.energyLevel,
        completionRate,
        notes: args.notes,
      },
      previousSkillLevel,
      skillLevelChanged,
      completedPhase,
      maxesUpdated: args.maxesUpdated,
      reassessmentDecision: decision,
      completedAt: now,
    })

    // Determine reassessment timestamp field
    const reassessmentTimestampField =
      completedPhase === 'GPP'
        ? 'gppReassessmentCompletedAt'
        : completedPhase === 'SPP'
          ? 'sppReassessmentCompletedAt'
          : 'sspReassessmentCompletedAt'

    /** The weeks and dates from the next phase on. */
    const startBlock = ({ dated, newRound }: typeof next, notBefore?: Date) => {
      if (!dated) return daysAfterCheckIn(program, intake, nextPhase, now, notBefore)
      const { start, plan } = dated
      const days = daysAfterCheckIn(
        { ...program, ...plan },
        intake,
        nextPhase,
        start.getTime(),
        undefined,
        now
      )
      // A new round can leave out its first phases, which then have no dates of their own
      const anchor = days.calendarAnchors[nextPhase]
      return {
        ...plan,
        ...days,
        ...(newRound && { calendarAnchors: { GPP: anchor, SPP: anchor, SSP: anchor } }),
      }
    }

    // Build program update
    const programUpdate: Record<string, any> = {
      intakeResponseId,
      currentPhase: nextPhase,
      currentWeek: 1,
      currentDay: 1,
      phaseStartDate: now,
      ...startBlock(next),
      reassessmentPendingForPhase: undefined,
      [reassessmentTimestampField]: now,
      updatedAt: now,
    }

    // Unlock next phase (unless repeating, or full cycle wrapping)
    if (repeat) {
      // Same phase again: nothing new unlocks
    } else if (!isFullCycleComplete) {
      // A plan with a date can leave Train out: it opens with Sharpen
      if (nextPhase === 'SSP') programUpdate.sspUnlockedAt = now
      if (nextPhase === 'SPP' || (next.dated && !program.sppUnlockedAt))
        programUpdate.sppUnlockedAt = now
    } else {
      // A new round: only the phases up to its first one stay open
      Object.assign(programUpdate, unlocksUpTo(nextPhase, now))
      if (next.dated || program.cycleStartedAt !== undefined) programUpdate.cycleStartedAt = now
    }

    // A legacy program saved without an age group takes the intake's, so
    // the dose stops reading it as an adult's.
    if (program.ageGroup === undefined && intake?.ageGroup !== undefined) {
      programUpdate.ageGroup = intake.ageGroup
    }

    // Upgrade skill level if applicable
    if (skillLevelChanged) {
      programUpdate.skillLevel = newSkillLevel
    }

    // The new block starts clean: drop a workout picked for today in the old
    // block, and moved dates for this phase and later ones, which were placed
    // against the old block's calendar
    const override = await ctx.db
      .query('user_schedule_overrides')
      .withIndex('by_user_program', (q) => q.eq('userProgramId', program._id))
      .first()
    if (override) {
      const from = PHASES.indexOf(nextPhase)
      let dateOverrides = override.dateOverrides?.filter((o) => PHASES.indexOf(o.phase) < from)
      // An open workout moved into the new phase keeps its date, and the
      // phase makes room for it
      if (dateOverrides?.length) {
        const started = { ...program, ...programUpdate }
        const { isSlotDone } = await loadProgramCompletion(ctx, started)
        const clear = clearOfMoves(started, intake, { dateOverrides, isDone: isSlotDone })
        if (clear.startOn) {
          // A phase has to keep a whole week before the athlete's date. If it can't
          // start that late, a day holds two workouts instead.
          const lastStart =
            next.dated?.plan?.weekPlan && addDays(parseDate(program.targetDate!), -7)
          if (!lastStart || clear.startOn <= lastStart) {
            const later = nextBlock({ phase: nextPhase, day: clear.startOn })
            Object.assign(programUpdate, startBlock(later, clear.startOn))
          }
        } else dateOverrides = [...dateOverrides, ...clear.moved]
      }
      await ctx.db.patch(override._id, {
        todayFocusTemplateId: undefined,
        todayFocusSetAt: undefined,
        dateOverrides,
        plannedOrders: undefined,
        updatedAt: now,
      })
    }

    if (skillLevelChanged) {
      await movePicks(ctx, program, {
        gppCategoryId: program.gppCategoryId,
        skillLevel: newSkillLevel,
      })
    }
    await ctx.db.patch(program._id, programUpdate)

    return {
      skillLevelChanged,
      previousSkillLevel,
      newSkillLevel,
      nextPhase,
      isFullCycleComplete,
      completionRate,
      decision,
    }
  },
})
