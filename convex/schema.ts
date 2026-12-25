import { equipmentSetupValidator, homeWeightsValidator } from './equipmentValidators'
import { workoutDraftValidator } from './draftValidators'
import { strengthTrainingExperienceValidator } from './intakeValidators'
import { defineSchema, defineTable } from 'convex/server'
import { v } from 'convex/values'
import { feedbackNotificationTables } from './feedbackNotificationTables'
import {
  sectionValidator,
  sessionRowValidator,
  suggestedLoadValidator,
  ladderValidator,
  unfittedLoadValidator,
  warmupPhaseValidator,
} from './sessionRows'

// ═══════════════════════════════════════════════════════════════════════════════
// SHARED VALIDATORS
// ═══════════════════════════════════════════════════════════════════════════════

const skillLevelValidator = v.union(
  v.literal('Novice'),
  v.literal('Moderate'),
  v.literal('Advanced')
)

const ageGroupValidator = v.union(v.literal('14-17'), v.literal('18-35'), v.literal('36+'))

/**
 * Phase Validator
 *
 * GPP = General Physical Preparedness
 *   - Foundation phase focusing on overall fitness, movement quality, work capacity
 *   - 2 to 8 weeks, prepares athlete for sport-specific training
 *
 * SPP = Specific Physical Preparedness  
 *   - Sport-specific phase with movements that transfer to sport demands
 *   - 2 to 8 weeks, bridges general fitness to competition readiness
 *
 * SSP = Sport-Specific Preparedness (Competition/Peaking Phase)
 *   - Final preparation phase closest to competition
 *   - 2 to 8 weeks, maintains fitness while reducing volume for freshness
 */
const phaseValidator = v.union(v.literal('GPP'), v.literal('SPP'), v.literal('SSP'))

const sessionStatusValidator = v.union(
  v.literal('in_progress'),
  v.literal('completed'),
  v.literal('abandoned')
)

const intensityValidator = v.union(v.literal('Low'), v.literal('Moderate'), v.literal('High'))

const oneRepMaxSourceValidator = v.union(
  v.literal('user_input'), // Athlete entered manually
  v.literal('calculated'), // Derived from workout history
  v.literal('assessment') // Nothing writes this
)

const feedbackPlatformValidator = v.union(v.literal('ios'), v.literal('android'), v.literal('web'))

const feedbackColorSchemeValidator = v.union(v.literal('light'), v.literal('dark'))

const bugSeverityValidator = v.union(
  v.literal('blocking'),
  v.literal('annoying'),
  v.literal('minor')
)

const bugStatusValidator = v.union(
  v.literal('new'),
  v.literal('triaged'),
  v.literal('in_progress'),
  v.literal('fixed'),
  v.literal('wont_fix')
)

const featureCategoryValidator = v.union(
  v.literal('workouts_exercises'),
  v.literal('program_schedule'),
  v.literal('progress_maxes'),
  v.literal('equipment_gym_home'),
  v.literal('app_experience'),
  v.literal('other')
)

const featureStatusValidator = v.union(
  v.literal('new'),
  v.literal('under_review'),
  v.literal('planned'),
  v.literal('shipped'),
  v.literal('declined')
)

const feedbackContextValidator = v.object({
  platform: feedbackPlatformValidator,
  osVersion: v.optional(v.string()),
  appVersion: v.string(),
  buildNumber: v.optional(v.string()),
  screenRoute: v.string(),
  colorScheme: v.optional(feedbackColorSchemeValidator),
  programContext: v.optional(
    v.object({
      phase: phaseValidator,
      week: v.number(),
      day: v.number(),
      skillLevel: skillLevelValidator,
    })
  ),
})

// ═══════════════════════════════════════════════════════════════════════════════
// GPP TABLES (MVP)
//
// Athletes can see every workout, and start any in an unlocked phase that isn't
// above their level. Phases unlock in order: GPP, SPP, SSP.
// ═══════════════════════════════════════════════════════════════════════════════

/** Matches `Gender` in lib/gender.ts. Declining is not a value: it clears the field. */
export const genderValidator = v.union(v.literal('male'), v.literal('female'))

export default defineSchema({
  ...feedbackNotificationTables,
  // ─────────────────────────────────────────────────────────────────────────────
  // REFERENCE DATA (Static, Seeded Once)
  // ─────────────────────────────────────────────────────────────────────────────

  /**
   * exercises - Static exercise library
   * Contains all movements available in the program.
   *
   * Tags can include: body part, movement pattern, warmup/cooldown suitability
   * Examples: ["lower_body", "squat", "bilateral", "warmup", "mobility"]
   */
  exercises: defineTable({
    name: v.string(),
    slug: v.string(), // e.g., "goblet_squat" - stable identifier for seeding
    instructions: v.optional(v.string()), // Markdown formatted
    tags: v.array(v.string()), // Flexible tagging system
    equipment: v.optional(v.array(v.string())), // ["dumbbell", "kettlebell"]
    difficulty: v.optional(
      v.union(v.literal('beginner'), v.literal('intermediate'), v.literal('advanced'))
    ),
    // Progressions for bodyweight intensity scaling
    // At Low intensity: use easier variant if available
    // At High intensity: use harder variant if available
    progressions: v.optional(
      v.object({
        easier: v.optional(v.string()), // Slug of easier variant
        harder: v.optional(v.string()), // Slug of harder variant
      })
    ),
    // FUTURE: videoUrl, thumbnailUrl (with blob storage)
  }).index('by_slug', ['slug']),

  /**
   * user_maxes - 1RM (One Rep Max) tracking for key lifts
   *
   * Athletes need a way to establish their 1RM for key lifts to calculate intensity.
   *
   * The lifts are CORE_LIFT_SLUGS in userMaxes.ts.
   */
  user_maxes: defineTable({
    userId: v.id('users'),
    exerciseId: v.id('exercises'), // e.g., back_squat, bench_press, deadlift
    oneRepMax: v.number(), // in pounds
    source: oneRepMaxSourceValidator,
    recordedAt: v.number(), // timestamp
    notes: v.optional(v.string()),
  })
    .index('by_user', ['userId'])
    .index('by_user_exercise', ['userId', 'exerciseId']),

  /**
   * sports - Maps sports to GPP categories for intake flow
   * GPP Categories:
   *   1: Continuous/Directional (Soccer, Hockey, Lacrosse)
   *   2: Explosive/Vertical (Basketball, Volleyball)
   *   3: Rotational/Unilateral (Baseball, Tennis, Golf)
   *   4: General Strength (Wrestling, Football, General)
   *   5: Speed (Badminton, Ultimate Frisbee)
   *   6: Defense, 7: Keeper (only through a position)
   *
   * A sport's category is the one it trains in without a position. The athlete's
   * position can lead to another: lib/positions.ts has the map.
   */
  sports: defineTable({
    name: v.string(), // "Soccer", "Basketball", etc.
    gppCategoryId: v.number(), // 1-7
    description: v.optional(v.string()),
  })
    .index('by_category', ['gppCategoryId'])
    .index('by_name', ['name']),

  /**
   * gpp_categories - Reference data for GPP category definitions
   * Provides metadata about each category's focus areas.
   */
  gpp_categories: defineTable({
    categoryId: v.number(), // 1-7
    name: v.string(), // "Continuous/Directional"
    shortName: v.string(), // "Endurance"
    description: v.string(),
    tags: v.array(v.string()), // Focus areas: ["high_rep", "single_leg", "rotational_core"]
  }).index('by_category_id', ['categoryId']),

  // ─────────────────────────────────────────────────────────────────────────────
  // PROGRAM TEMPLATES (The Logic Engine)
  // ─────────────────────────────────────────────────────────────────────────────

  /**
   * program_templates - The workout prescription matrix
   *
   * Formula: 4 Categories × 3 Phases × 3 Skill Levels × 4 Weeks × 7 Days
   * Every day has a template. The athlete's training days decide which they get.
   */
  program_templates: defineTable({
    // Matrix coordinates
    gppCategoryId: v.number(), // 1-7
    phase: phaseValidator, // "GPP", "SPP", "SSP"
    skillLevel: skillLevelValidator, // "Novice", "Moderate", "Advanced"
    week: v.number(), // 1-4 (within a phase)
    day: v.number(), // 1-7 (day of week)

    // Workout metadata
    name: v.string(), // e.g., "Lower Body Power"
    description: v.optional(v.string()),
    estimatedDurationMinutes: v.number(), // Duration in minutes

    /**
     * exercises - The workout prescription
     * Order determined by orderIndex. Warm-ups use `section` and `warmupPhase`; the cooldown is marked by its note.
     */
    exercises: v.array(
      v.object({
        exerciseId: v.id('exercises'),
        sets: v.number(),
        reps: v.string(), // "10-12", "5", "AMRAP", "30s", "2 min"
        tempo: v.optional(v.string()), // "3010", "X010" (X = explosive)
        restSeconds: v.number(), // Seconds between sets
        notes: v.optional(v.string()), // "Focus on depth", "Warmup pace"
        orderIndex: v.number(),
        superset: v.optional(v.string()), // Group ID for supersets: "A", "B"
        intensityPercent: v.optional(v.number()), // e.g., 65 for "65% of 1RM"
        section: v.optional(sectionValidator), // Workout section grouping
        warmupPhase: v.optional(warmupPhaseValidator), // Warmup phase within section: "warmup"
      })
    ),
  })
    .index('by_assignment', ['gppCategoryId', 'phase', 'skillLevel', 'week', 'day'])
    .index('by_category_phase', ['gppCategoryId', 'phase'])
    .index('by_category_skill', ['gppCategoryId', 'skillLevel']),

  // ─────────────────────────────────────────────────────────────────────────────
  // USER DATA
  // ─────────────────────────────────────────────────────────────────────────────

  /**
   * users - Core user record
   */
  users: defineTable({
    equipmentFixture: v.optional(v.boolean()),
    email: v.string(),
    name: v.string(),
    clerkId: v.string(), // from Clerk authentication
    createdAt: v.number(),

    // DEPRECATED: Will be removed after migration
    role: v.optional(v.union(v.literal('trainer'), v.literal('client'))),
    trainerId: v.optional(v.id('users')),

    // GPP intake tracking
    intakeCompletedAt: v.optional(v.number()), // null = needs intake flow
    // First Run: when the app first opened on the athlete's device, sent with
    // the intake so time from first launch to Day 1 can be measured.
    firstLaunchAt: v.optional(v.number()),

    // Missing for pre-tour accounts. Replay is available without changing this state.
    appTour: v.optional(
      v.union(v.literal('pending'), v.literal('offered'), v.literal('skipped'), v.literal('done'))
    ),
    // From an onboarding flow whose screens are gone (see onboarding.ts)
    onboardingCompletedAt: v.optional(v.number()),
    onboardingProgress: v.optional(v.number()),
    onboardingSkipped: v.optional(v.boolean()),

    // Telemetry & privacy preferences
    analyticsOptOut: v.optional(v.boolean()), // Default false (undefined = opted in to zero-PII events)
    // Session replay consents, one per recorder so a yes to one never turns on
    // the other (#288, #289). Both default false and are adult (18+) only.
    sessionReplayOptIn: v.optional(v.boolean()), // PostHog, on web
    sentryReplayOptIn: v.optional(v.boolean()), // Sentry, on iOS and Android

    // Terms acceptance, from the First Run's checkbox. No date of birth is kept.
    termsAcceptedAt: v.optional(v.number()),
    termsVersion: v.optional(v.string()), // lib/legal.ts TERMS_VERSION
    // Set only for 14-17: the athlete confirmed a parent or legal guardian's permission.
    guardianConsentAcknowledgedAt: v.optional(v.number()),

    // Optional, asked in the First Run and on Profile (lib/gender.ts). It picks
    // the exercise figure and never changes training.
    // Missing covers both "never answered" and "prefers not to say".
    gender: v.optional(genderValidator),

    // The lifts the athlete chose to see on History, in the order they picked
    // them. Missing means never chosen; empty means none ticked.
    historyLifts: v.optional(v.array(v.id('exercises'))),

    // Permission for an outside AI assistant to use the MCP connector. Missing
    // means never allowed. Only the latest answer is kept (lib/assistantAccess.ts).
    assistantAccess: v.optional(
      v.object({
        version: v.string(), // the disclosure the athlete said yes to
        allowedAt: v.number(),
        revokedAt: v.optional(v.number()),
      })
    ),
  })
    .index('by_email', ['email'])
    .index('by_clerk', ['clerkId'])
    .index('by_trainer', ['trainerId']),

  /**
   * intake_responses - Stores all intake questionnaire answers
   *
   * Separated from user_programs to:
   * 1. Preserve intake history even if program is deleted/reset
   * 2. Enable re-assessment intakes (multiple intakes over time)
   * 3. Track how athletes progress through assessments
   *
   * Each intake creates a new record; latest is used for current program.
   */
  intake_responses: defineTable({
    equipmentSetup: v.optional(equipmentSetupValidator),
    userId: v.id('users'),

    // Core intake questions
    sportId: v.id('sports'),
    yearsOfExperience: v.number(), // How many years of training
    // Stored only when the athlete answered it in this intake. Missing means
    // not asked; never inferred from yearsOfExperience or an earlier intake.
    strengthTrainingExperience: v.optional(strengthTrainingExperienceValidator),
    preferredTrainingDaysPerWeek: v.number(), // 1-7
    selectedTrainingDays: v.optional(v.array(v.number())), // [1, 3, 5] = Mon, Wed, Fri (0=Sun, 6=Sat)

    // Age group - determines intensity ceiling
    ageGroup: v.optional(ageGroupValidator), // "14-17", "18-35", "36+" (optional for migration)
    dateOfBirth: v.optional(v.number()), // Unused: no date of birth is kept

    // Time-based intake (for planning)
    weeksUntilSeason: v.optional(v.number()), // How long until their season starts

    // The position, event or style (an id in lib/positions). Missing: the sport
    // has no question, it wasn't asked yet, or the athlete wasn't sure.
    position: v.optional(v.string()),

    // Calculated results
    assignedGppCategoryId: v.number(), // Derived from sport and position
    assignedSkillLevel: skillLevelValidator, // Derived from experience + assessments

    // Assessment type
    intakeType: v.union(
      v.literal('initial'), // First time intake
      v.literal('reassessment'), // After training block completion
      v.literal('correction') // Experience corrected from Profile (changeExperience)
    ),

    // Reassessment-specific fields (only present for intakeType: "reassessment")
    selfAssessment: v.optional(
      v.object({
        phaseDifficulty: v.union(
          v.literal('too_easy'),
          v.literal('just_right'),
          v.literal('challenging'),
          v.literal('too_hard')
        ),
        energyLevel: v.optional(
          v.union(v.literal('low'), v.literal('moderate'), v.literal('high'))
        ),
        completionRate: v.optional(v.number()),
        notes: v.optional(v.string()),
      })
    ),
    previousSkillLevel: v.optional(skillLevelValidator),
    skillLevelChanged: v.optional(v.boolean()),
    completedPhase: v.optional(phaseValidator),
    maxesUpdated: v.optional(v.boolean()),
    // What the athlete chose after the check-in: start the next phase or run
    // the same block again. Missing on older records, which always moved on.
    reassessmentDecision: v.optional(v.union(v.literal('move_on'), v.literal('repeat'))),

    // Meta
    completedAt: v.number(),
  })
    .index('by_user', ['userId'])
    .index('by_user_type', ['userId', 'intakeType']),

  /**
   * user_programs - Active program state for each athlete
   * Links to the most recent intake_response for assignment data.
   */
  user_programs: defineTable({
    equipmentSetup: v.optional(equipmentSetupValidator),
    // Apart from `equipmentSetup`, which installed apps save whole: they would erase it
    homeWeights: v.optional(homeWeightsValidator),
    userId: v.id('users'),
    intakeResponseId: v.id('intake_responses'), // Links to intake that created this

    // Assignment Results (from linked intake)
    gppCategoryId: v.number(), // 1-7
    // What the athlete plays now (an id in lib/positions). It can change from
    // Profile, so read it here and not on an intake record.
    position: v.optional(v.string()),
    skillLevel: skillLevelValidator, // "Novice", "Moderate", "Advanced"
    ageGroup: v.optional(ageGroupValidator), // "14-17", "18-35", "36+" - affects intensity ceiling (optional for migration)

    // Dynamic Program Duration (from intake weeksUntilSeason)
    totalProgramWeeks: v.optional(v.number()), // Total weeks from intake (weeksUntilSeason)
    weeksPerPhase: v.optional(v.number()), // Calculated: totalProgramWeeks / 3, min 2, max 8
    // The template week (1-4) of each week, for phases of different lengths. Empty: the phase isn't
    // in the plan. Missing: every phase has weeksPerPhase weeks. Read through weekPlan.ts only.
    weekPlan: v.optional(
      v.object({ GPP: v.array(v.number()), SPP: v.array(v.number()), SSP: v.array(v.number()) })
    ),
    // The athlete's local date they train for, YYYY-MM-DD (convex/targetDate.ts).
    // Missing: no date, or a plan from before it was kept.
    targetDate: v.optional(v.string()),

    // "Scheduled Workout" pointer
    currentPhase: phaseValidator, // The active phase
    currentWeek: v.number(), // 1 to weeksPerPhase (within current phase)
    currentDay: v.number(), // Which day in the week (1 to trainingDaysPerWeek)
    lastWorkoutDate: v.optional(v.number()),

    // Phase Unlocking (Sequential Access)
    // GPP is always unlocked from start
    sppUnlockedAt: v.optional(v.number()), // Set when GPP completes
    sspUnlockedAt: v.optional(v.number()), // Set when SPP completes

    // Reassessment tracking
    reassessmentPendingForPhase: v.optional(phaseValidator), // Set when phase completes, cleared on reassessment
    gppReassessmentCompletedAt: v.optional(v.number()),
    sppReassessmentCompletedAt: v.optional(v.number()),
    sspReassessmentCompletedAt: v.optional(v.number()),

    // Phase tracking
    phaseStartDate: v.number(),
    // Where the calendar counts each phase's slots from, set at each check-in
    // (convex/blockCompletion.ts). Missing phases count from createdAt.
    calendarAnchors: v.optional(
      v.object({
        GPP: v.optional(v.number()),
        SPP: v.optional(v.number()),
        SSP: v.optional(v.number()),
      })
    ),
    // The days the athlete trains, from each program week they changed in.
    // Missing until a change is saved: the intake's days apply to every week.
    // Oldest first. Days that started stay; read through convex/trainingDays.ts.
    trainingDaySets: v.optional(
      v.array(
        v.object({
          phase: phaseValidator,
          week: v.number(), // The first program week with these days
          startDate: v.string(), // The day that week starts, YYYY-MM-DD
          days: v.array(v.number()), // One to seven different days, 0=Sun to 6=Sat
          checkInAt: v.optional(v.number()), // When the check-in that set them was done
        })
      )
    ),
    // Days chosen in a phase's last week. The check-in decides which phase
    // comes next and when, so it dates them and moves them into the record.
    nextPhaseDays: v.optional(v.array(v.number())),

    // The stretches the athlete was hurt or away: the streak loses nothing
    // for them (lib/streak). Local dates. The last one is open while on hold.
    streakHolds: v.optional(v.array(v.object({ from: v.string(), until: v.optional(v.string()) }))),
    // The local date the athlete answered "Were you hurt or away?", so a fire
    // that went out is asked about once.
    streakAwayAnsweredOn: v.optional(v.string()),

    // Unused: nothing sets these on a program
    pausedAt: v.optional(v.number()),
    pauseReason: v.optional(v.string()),

    // Meta
    createdAt: v.number(),
    updatedAt: v.number(),
  }).index('by_user', ['userId']),

  // ─────────────────────────────────────────────────────────────────────────────
  // EXECUTION TRACKING
  // ─────────────────────────────────────────────────────────────────────────────

  /**
   * gpp_workout_sessions - Tracks workout execution against templates
   *
   * An athlete can start any workout in an unlocked phase that isn't above their level.
   */
  gpp_workout_sessions: defineTable({
    equipmentSetup: v.optional(equipmentSetupValidator),
    userId: v.id('users'),
    templateId: v.id('program_templates'),
    userProgramId: v.id('user_programs'),

    // Session timing (timestamps in milliseconds)
    startedAt: v.number(),
    // First-start telemetry marker: set once when warm-up finishes
    // OR the first non-skipped main set is logged, so workout_started never double-fires
    // across reloads, autosave, or pause/resume cycles.
    workoutStartedAt: v.optional(v.number()),
    completedAt: v.optional(v.number()),
    totalDurationSeconds: v.optional(v.number()), // Total workout time in seconds

    // Session state
    status: sessionStatusValidator,

    // Pausing: Exit keeps the session in_progress and sets pausedAt; opening
    // it again adds the pause to pausedSeconds, which the duration leaves out
    pausedAt: v.optional(v.number()),
    pausedSeconds: v.optional(v.number()),
    // The last time the athlete's device saved anything to the session while
    // in progress. A session left without Exit (app closed, reloaded,
    // crashed) is paused from here when Today next shows it.
    lastActiveAt: v.optional(v.number()),
    // Why the session is paused, set with pausedAt and cleared with it:
    // 'exit' when the athlete tapped Exit, 'left_open' when the server paused
    // a session nobody had open (pauseAbandonedSession, or Start on the same
    // workout). A workout screen open on another device resumes a left_open
    // pause by itself, but not an Exit. A paused session without one is an
    // Exit (it predates the field).
    pauseReason: v.optional(v.union(v.literal('exit'), v.literal('left_open'))),

    // Target intensity for this session (affects all prescription variables)
    // Defaults to "Moderate" if not specified
    targetIntensity: v.optional(intensityValidator),

    // Set indices that need a baseline to distinguish logging from restoring
    // an older value. Each list belongs to the exercise in the same position.
    setLogProtectedSets: v.optional(v.array(v.array(v.number()))),

    // Exercise completion tracking
    exercises: v.array(
      v.object({
        exerciseId: v.id('exercises'),
        completed: v.boolean(),
        skipped: v.boolean(),
        notes: v.optional(v.string()),
        sets: v.array(
          v.object({
            repsCompleted: v.optional(v.number()),
            durationSeconds: v.optional(v.number()), // For timed exercises
            weight: v.optional(v.number()), // Weight used (future: unit preference)
            rpe: v.optional(v.number()), // Rating of Perceived Exertion (1-10)
            completed: v.boolean(),
            skipped: v.boolean(),
          })
        ),
      })
    ),

    // The workout as Start showed it (sessionRows.ts). Missing on sessions
    // started before it was saved: their rows come from the template.
    rows: v.optional(v.array(sessionRowValidator)),
    // How often the athlete changed the rows since Start (sessionEdits.ts)
    rowsVersion: v.optional(v.number()),

    // Exercise order (indices into `rows`, which start out as the template's)
    // Allows athletes to reorder exercises during workout execution
    exerciseOrder: v.optional(v.array(v.number())),

    /**
     * templateSnapshot - Captures template state at time of workout
     * Preserves history even if template is later modified.
     */
    /**
     * True when the athlete started a workout that was already done for
     * where they are in the program (Redo). A Redo is logged like any other
     * workout but doesn't fill a slot or move the program forward.
     */
    redo: v.optional(v.boolean()),

    templateSnapshot: v.optional(
      v.object({
        name: v.string(),
        phase: phaseValidator,
        week: v.number(),
        day: v.number(),
        workoutDate: v.number(), // The actual date this workout was done
      })
    ),

    /**
     * scalingSnapshot - Captures athlete profile at time of workout
     *
     * Used by category-specific intensity system to calculate exercise parameters.
     * Preserves the exact scaling context so historical workouts show
     * the same parameters even if athlete's profile changes.
     *
     * @see convex/intensityScaling.ts for prescribeTemplateExercise()
     */
    scalingSnapshot: v.optional(
      v.object({
        categoryId: v.number(), // 1-7, see lib/positions
        phase: phaseValidator, // GPP, SPP, SSP
        ageGroup: ageGroupValidator, // 14-17, 18-35, 36+
        yearsOfExperience: v.number(), // Used to determine experience bucket
        // Which dose rules the session started under (CURRENT_DOSE_VERSION).
        // Missing on sessions started before version 2: they keep version 1.
        doseVersion: v.optional(v.number()),
        // Template week (1-4) of the slot the session fills: its sets follow
        // that week (weekSets). Missing on sessions started before the week
        // was recorded: they keep the full (peak-week) sets.
        templateWeek: v.optional(v.number()),
        // The scheduled occurrence selected at Start, including a fallback
        // when a saved swap was unavailable. Older sessions infer their slot.
        slotKey: v.optional(v.string()),
        // How many workouts that slot's week planned, so a finished week adds
        // up to one whatever the training days change to later. Missing on
        // sessions from before days could change: the intake's days apply.
        workoutsInWeek: v.optional(v.number()),
        // Only this unavailable pick was superseded by the default at Start.
        fallbackFor: v.optional(v.id('program_templates')),
        warmupPrescriptions: v.optional(
          v.array(
            v.object({
              sourceId: v.id('exercises'),
              exerciseId: v.id('exercises'),
              equipmentSkipped: v.optional(v.boolean()),
            })
          )
        ),
        // Main lifts as prescribed at Start. No max on a row means no target
        // was available, even if the athlete adds a max during the workout.
        // `suggested` is the weight a related lift showed (suggestedLoads.ts),
        // `unfitted` the plan behind it, which later workouts start from,
        // `ladder` how far they got with it, and `eachHand` that its weight is
        // one dumbbell's.
        prescriptions: v.optional(
          v.array(
            v.object({
              sourceId: v.id('exercises'),
              exerciseId: v.id('exercises'),
              oneRepMax: v.optional(v.number()),
              suggested: v.optional(suggestedLoadValidator),
              unfitted: v.optional(unfittedLoadValidator),
              ladder: v.optional(ladderValidator),
              eachHand: v.optional(v.boolean()),
              equipmentSkipped: v.optional(v.boolean()),
            })
          )
        ),
      })
    ),
  })
    .index('by_user', ['userId'])
    .index('by_user_status', ['userId', 'status'])
    .index('by_template', ['templateId'])
    .index('by_template_status', ['templateId', 'status'])
    .index('by_user_template', ['userId', 'templateId'])
    .index('by_user_program', ['userProgramId'])
    // History reads a stretch of time (getHistoryRange): finished sessions by
    // when they finished, then, under no finish time, the rest by their start
    .index('by_user_completedAt_startedAt', ['userId', 'completedAt', 'startedAt']),

  // ─────────────────────────────────────────────────────────────────────────────
  // PROGRESS TRACKING
  // ─────────────────────────────────────────────────────────────────────────────

  /**
   * user_progress - Unused: only the example seed inserts a row.
   */
  user_progress: defineTable({
    userId: v.id('users'),
    userProgramId: v.id('user_programs'),

    // Completion metrics
    daysCompleted: v.number(), // Individual workout days
    weeksCompleted: v.number(), // Full weeks
    blocksCompleted: v.number(), // Training blocks (typically 4 weeks)

    // Exercise coverage
    uniqueExercisesPerformed: v.array(v.id('exercises')),
    totalExercisesInCategory: v.number(), // For calculating coverage %

    // Consistency
    averageWorkoutsPerWeek: v.number(),
    currentStreak: v.number(), // Consecutive scheduled workouts completed
    longestStreak: v.number(),

    // Last updated
    updatedAt: v.number(),
  })
    .index('by_user', ['userId'])
    .index('by_program', ['userProgramId']),

  // ─────────────────────────────────────────────────────────────────────────────
  // SCHEDULE OVERRIDES (User Customization)
  // ─────────────────────────────────────────────────────────────────────────────

  /**
   * user_schedule_overrides - Stores user's schedule customizations
   *
   * Allows athletes to:
   * 1. Set a different workout as "today's focus" (override scheduled workout)
   * 2. Swap/reorder workouts within a phase
   *
   * DESIGN:
   * - One record per user program
   * - todayFocusTemplateId: temporary override for what to work on today
   * - slotOverrides: persistent swaps within phases (same phase only)
   */
  user_schedule_overrides: defineTable({
    userId: v.id('users'),
    userProgramId: v.id('user_programs'),

    // Today's workout focus (optional)
    // If set, this template is shown as "today's workout" instead of default
    todayFocusTemplateId: v.optional(v.id('program_templates')),
    todayFocusSetAt: v.optional(v.number()), // Timestamp when focus was set

    // Slot overrides within phases
    // Each entry maps a specific slot (phase/week/day) to a different template
    // Used for persistent swaps - when you swap A and B, both slots get entries
    slotOverrides: v.array(
      v.object({
        phase: phaseValidator,
        week: v.number(),
        day: v.number(),
        templateId: v.id('program_templates'), // The workout assigned to this slot
      })
    ),

    // Date overrides - move workouts to specific calendar dates
    // When a workout is moved to a different day (e.g., rest day), store the override here
    // The key is the slot (phase/week/day), the value is the target date
    dateOverrides: v.optional(
      v.array(
        v.object({
          phase: phaseValidator,
          week: v.number(),
          day: v.number(),
          dateISO: v.string(), // Target date in YYYY-MM-DD format
        })
      )
    ),

    // Exercise orders set before a workout starts (by an assistant). One counts
    // only while its slot holds this workout. The app shows it and sends it at
    // Start; the server never applies it. Cleared at Start and at the check-in
    plannedOrders: v.optional(
      v.array(
        v.object({
          phase: phaseValidator,
          week: v.number(),
          day: v.number(),
          templateId: v.id('program_templates'),
          exerciseOrder: v.array(v.number()), // Main exercises' template indices
        })
      )
    ),

    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index('by_user', ['userId'])
    .index('by_user_program', ['userProgramId']),

  /** What an athlete changed in a workout before starting it, one per slot (draftStore.ts). */
  workout_drafts: defineTable({
    userId: v.id('users'),
    userProgramId: v.id('user_programs'),
    slotKey: v.string(),
    // The workout it is for, whatever its level or week
    phase: phaseValidator,
    day: v.number(),
    // The plan it was made on (`planKeyOf`)
    planKey: v.string(),
    draft: workoutDraftValidator,
    // One more at every save, and the device that saved it
    version: v.number(),
    savedBy: v.string(),
    updatedAt: v.number(),
  })
    .index('by_user', ['userId'])
    .index('by_program_slot', ['userProgramId', 'slotKey']),

  // ─────────────────────────────────────────────────────────────────────────────
  // IN-APP FEEDBACK (Ratings, Bug Reports, Feature Requests & Prompt Cooldowns)
  // ─────────────────────────────────────────────────────────────────────────────

  /**
   * athlete_ratings - Private in-app 1-5 star ratings
   *
   * Strictly decoupled from native App Store / Google Play review prompts
   * to comply with Apple and Google review policies.
   */
  athlete_ratings: defineTable({
    userId: v.id('users'),
    isInternal: v.boolean(),
    stars: v.number(), // 1..5 integer
    note: v.optional(v.string()),
    trigger: v.union(v.literal('post_workout_prompt'), v.literal('profile_manual')),
    completedWorkoutsAtSubmission: v.number(),
    context: feedbackContextValidator,
    createdAt: v.number(),
  })
    .index('by_user', ['userId'])
    .index('by_user_createdAt', ['userId', 'createdAt'])
    .index('by_createdAt', ['createdAt'])
    .index('by_internal_createdAt', ['isInternal', 'createdAt']),

  /**
   * bug_reports - Structured zero-PII bug reports with triage status
   */
  bug_reports: defineTable({
    userId: v.optional(v.id('users')), // Absent only for rate-limited, signed-out reports.
    isInternal: v.boolean(),
    title: v.string(),
    details: v.string(),
    severity: bugSeverityValidator,
    source: v.union(
      v.literal('screen'),
      v.literal('profile'),
      v.literal('error_boundary'),
      v.literal('workout_detail'),
      v.literal('workout_execute')
    ),
    control: v.optional(v.string()),
    subjectScreen: v.optional(v.string()),
    context: feedbackContextValidator,
    workoutContext: v.optional(
      v.object({
        gppSessionId: v.optional(v.id('gpp_workout_sessions')),
        templateId: v.optional(v.id('program_templates')),
        exerciseId: v.optional(v.id('exercises')),
        exerciseName: v.optional(v.string()),
        workoutName: v.optional(v.string()),
        setNumber: v.optional(v.number()),
      })
    ),
    errorCode: v.optional(v.string()),
    posthogSessionId: v.optional(v.string()),
    status: bugStatusValidator,
    triageNotes: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index('by_user', ['userId'])
    .index('by_user_createdAt', ['userId', 'createdAt'])
    .index('by_status_createdAt', ['status', 'createdAt'])
    .index('by_internal_status', ['isInternal', 'status', 'createdAt']),

  /**
   * feature_requests - Categorized Athlete feature ideas with triage status
   */
  feature_requests: defineTable({
    userId: v.id('users'),
    isInternal: v.boolean(),
    category: featureCategoryValidator,
    title: v.string(),
    details: v.string(),
    context: feedbackContextValidator,
    status: featureStatusValidator,
    triageNotes: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index('by_user', ['userId'])
    .index('by_user_createdAt', ['userId', 'createdAt'])
    .index('by_status_createdAt', ['status', 'createdAt'])
    .index('by_category_status', ['category', 'status', 'createdAt'])
    .index('by_internal_status', ['isInternal', 'status', 'createdAt']),

  /**
   * feedback_prompt_state - Per-Athlete cooldowns for private rating & store review prompts
   */
  feedback_prompt_state: defineTable({
    userId: v.id('users'),
    lastRatingPromptedAt: v.optional(v.number()),
    lastRatingSubmittedAt: v.optional(v.number()),
    lastRatingDismissedAt: v.optional(v.number()),
    ratingDismissCount: v.number(),
    lastStoreReviewRequestedAt: v.optional(v.number()),
    storeReviewRequestCount: v.number(),
    updatedAt: v.number(),
  }).index('by_user', ['userId']),

  // ═══════════════════════════════════════════════════════════════════════════════
  // LEGACY TABLES (Kept for backward compatibility during migration)
  // ═══════════════════════════════════════════════════════════════════════════════

  /** @deprecated Use program_templates instead */
  workouts: defineTable({
    trainerId: v.id('users'),
    clientId: v.id('users'),
    name: v.string(),
    description: v.optional(v.string()),
    exercises: v.array(
      v.object({
        id: v.string(),
        name: v.string(),
        sets: v.number(),
        reps: v.optional(v.number()),
        duration: v.optional(v.number()),
        restDuration: v.number(),
        orderIndex: v.number(),
        notes: v.optional(v.string()),
      })
    ),
    createdAt: v.number(),
    isActive: v.boolean(),
  })
    .index('by_client', ['clientId'])
    .index('by_trainer', ['trainerId'])
    .index('by_client_active', ['clientId', 'isActive']),

  /** @deprecated Use gpp_workout_sessions instead */
  workoutSessions: defineTable({
    workoutId: v.id('workouts'),
    clientId: v.id('users'),
    startedAt: v.number(),
    completedAt: v.optional(v.number()),
    totalDuration: v.optional(v.number()),
    status: sessionStatusValidator,
    exercises: v.array(
      v.object({
        exerciseId: v.string(),
        completed: v.boolean(),
        skipped: v.boolean(),
        notes: v.optional(v.string()),
        sets: v.array(
          v.object({
            repsCompleted: v.optional(v.number()),
            durationCompleted: v.optional(v.number()),
            completed: v.boolean(),
            skipped: v.boolean(),
          })
        ),
      })
    ),
  })
    .index('by_client', ['clientId'])
    .index('by_workout', ['workoutId'])
    .index('by_client_status', ['clientId', 'status']),

  /** @deprecated No longer needed in GPP model */
  trainerClientRelationships: defineTable({
    trainerId: v.id('users'),
    clientId: v.id('users'),
    status: v.union(v.literal('active'), v.literal('pending'), v.literal('inactive')),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index('by_trainer', ['trainerId'])
    .index('by_client', ['clientId'])
    .index('by_trainer_status', ['trainerId', 'status'])
    .index('by_client_status', ['clientId', 'status']),

  /** @deprecated No longer needed in GPP model */
  clientInvitations: defineTable({
    email: v.string(),
    name: v.string(),
    trainerId: v.id('users'),
    status: v.union(
      v.literal('pending'),
      v.literal('accepted'),
      v.literal('expired'),
      v.literal('cancelled')
    ),
    createdAt: v.number(),
    expiresAt: v.number(),
    acceptedAt: v.optional(v.number()),
  })
    .index('by_email', ['email'])
    .index('by_trainer', ['trainerId'])
    .index('by_status', ['status'])
    .index('by_email_status', ['email', 'status']),

  /**
   * Landing-page Beta On-Ramp sign-ups (landing/). Written only by the public
   * POST /waitlist HTTP route through internal.waitlist.record.
   * One row per normalized email. Updates require the original signup’s private token.
   */
  waitlist_signups: defineTable({
    role: v.union(v.literal('athlete_14_17'), v.literal('athlete_18_plus'), v.literal('parent')),
    email: v.string(),
    parentEmail: v.optional(v.string()), // optional, accepted only for athlete_14_17
    // Willingness-to-pay anchor: $35 Season Pass, $15/mo, or just trying the free beta
    intent: v.union(v.literal('season_pass'), v.literal('monthly'), v.literal('free_beta_only')),
    seasonDate: v.optional(v.string()), // YYYY-MM-DD from hero calendar, optional
    updateTokenHash: v.optional(v.string()),
    source: v.optional(v.string()), // ?ref= or utm_source on the landing URL (e.g. gym-flyer)
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index('by_email', ['email'])
    .index('by_created', ['createdAt']),

  /**
   * Fixed-window rate limiting buckets for public HTTP routes (POST /waitlist).
   */
  waitlist_rate_limits: defineTable({
    key: v.string(),
    windowStart: v.number(),
    count: v.number(),
  })
    .index('by_key', ['key'])
    .index('by_window_start', ['windowStart']),

  /**
   * Support, privacy and account-deletion requests from the public support
   * form (landing/support). Written only by POST /contact through
   * internal.contact.record. `status` is set by hand when a request is handled.
   */
  contact_requests: defineTable({
    topic: v.union(v.literal('support'), v.literal('privacy'), v.literal('delete_account')),
    email: v.string(),
    message: v.string(),
    status: v.union(v.literal('open'), v.literal('done')),
    createdAt: v.number(),
  })
    .index('by_status', ['status', 'createdAt'])
    .index('by_email', ['email']),
})
