import { Doc, Id } from '../convex/_generated/dataModel'

// ── GPP CORE TYPES (MVP) ──

/**
 * GPP Category identifiers (1-4)
 * Maps to category names via gpp_categories table
 *
 * 1: Continuous/Directional (Soccer, etc.)
 * 2: Explosive/Vertical (Basketball, etc.)
 * 3: Rotational/Unilateral (Baseball, etc.)
 * 4: General Strength (Football, Wrestling, etc.)
 */
export type GppCategoryId = 1 | 2 | 3 | 4

/**
 * Training phases, in order. Each runs 2 to 8 weeks (convex/weekMapping.ts).
 * GPP builds base strength, mobility and conditioning, SPP turns it into
 * sport-specific strength and power, and SSP keeps it while cutting fatigue
 * for competition.
 */
export type Phase = 'GPP' | 'SPP' | 'SSP'

/** Full phase names for display; defined once in lib/phase.ts */
export { PHASE_NAMES } from '../lib/phase'

export type SkillLevel = 'Novice' | 'Moderate' | 'Advanced'

// Sets the intensity ceiling
export type AgeGroup = '14-17' | '18-35' | '36+'

export type SessionStatus = 'in_progress' | 'completed' | 'abandoned'

export type IntakeType = 'initial' | 'reassessment'

export type Intensity = 'Low' | 'Moderate' | 'High'
export type OneRepMaxSource = 'user_input' | 'calculated' | 'assessment'

export type Exercise = Doc<'exercises'>
export type Sport = Doc<'sports'>
export type GppCategory = Doc<'gpp_categories'>
export type ProgramTemplate = Doc<'program_templates'>
export type UserProgram = Doc<'user_programs'>
export type IntakeResponse = Doc<'intake_responses'>
export type GppWorkoutSession = Doc<'gpp_workout_sessions'>
export type UserProgress = Doc<'user_progress'>
export type UserMax = Doc<'user_maxes'>

// ── Onboarding types ──
// The onboarding screens are gone and nothing uses these.

export type OnboardingScreenId =
  | 'welcome'
  | 'why-it-works'
  | 'phases-overview'
  | 'gpp-detail'
  | 'spp-detail'
  | 'ssp-detail'
  | 'personal-timeline'
  | 'commitment'
  | 'progression'

export type OnboardingSectionId = 'welcome' | 'phaseEducation' | 'timeline' | 'howItWorks'

export interface OnboardingProgressState {
  hasStarted: boolean
  currentScreen: number
  currentScreenId: OnboardingScreenId
  totalScreens: number
  isCompleted: boolean
  isSkipped: boolean
  screensViewed: OnboardingScreenId[]
  progress: number // 0-100 percentage
  completedAt?: number
  skippedAt?: number
  revisitCount?: number
}

export interface OnboardingScreenData {
  screenId: OnboardingScreenId
  screenIndex: number
  totalScreens: number
  isFirst: boolean
  isLast: boolean
  // Personalized data
  userName: string
  sport: string | null
  category: {
    id: number
    name: string
    shortName: string
    description: string
  } | null
  skillLevel: string | null
  trainingDays: number | null
}

// ── GPP Exercise Types ──

export type ExerciseDifficulty = 'beginner' | 'intermediate' | 'advanced'

export type WarmupPhase =
  | 'foam_rolling'
  | 'mobility'
  | 'core_isometric'
  | 'core_dynamic'
  | 'walking_drills'
  | 'movement_prep'
  | 'power_primer'

export type ExerciseSection = 'warmup' | 'main' | 'circuit' | 'finisher'

/**
 * Exercise prescription within a template
 */
export interface ExercisePrescription {
  exerciseId: Id<'exercises'>
  sets: number
  reps: string // "10-12", "5", "AMRAP", "30s"
  tempo?: string // "3010", "X010"
  restSeconds: number // Seconds between sets
  notes?: string
  orderIndex: number
  superset?: string // "A", "B" for grouping
  intensityPercent?: number // e.g., 65 for "65% of 1RM"
  section?: ExerciseSection
  warmupPhase?: WarmupPhase
}

// ── GPP Intake Types ──

/**
 * Intake form data - what the user enters
 */
export interface IntakeFormData {
  sportId: Id<'sports'>
  yearsOfExperience: number // How many years of training
  preferredTrainingDaysPerWeek: number // 1-7
  weeksUntilSeason?: number // Optional: for planning phase duration
  ageGroup: AgeGroup // Determines intensity ceiling
  dateOfBirth?: number
}

/**
 * Intake calculation result - what we derive from their answers
 */
export interface IntakeResult {
  gppCategoryId: GppCategoryId
  skillLevel: SkillLevel
  sportName: string
}

// ── GPP User Program Types ──

/**
 * Current program state - where the athlete is in their journey
 */
export interface CurrentProgramState {
  gppCategoryId: GppCategoryId
  phase: Phase
  skillLevel: SkillLevel
  ageGroup: AgeGroup
  week: number // 1 to weeksPerPhase (dynamic based on intake)
  day: number // 1-7
}

/**
 * User's progress summary
 *
 * Progress defined as:
 * - Completion: days → weeks → training blocks
 * - Coverage: unique exercises performed
 * - Consistency: average workouts per week
 */
export interface ProgressSummary {
  // Current position
  scheduledPhase: Phase
  scheduledWeek: number
  scheduledDay: number

  // Phase access
  unlockedPhases: Phase[]

  // Assignment
  category: GppCategoryId
  skillLevel: SkillLevel
  ageGroup: AgeGroup

  // Completion metrics
  daysCompleted: number
  weeksCompleted: number
  blocksCompleted: number

  // Coverage metrics
  uniqueExercisesPerformed: number
  totalExercisesInCategory: number
  exerciseCoveragePercent: number // uniqueExercises / totalExercises * 100

  // Consistency
  averageWorkoutsPerWeek: number
  currentStreak: number
  longestStreak: number
}

// ── GPP Session Execution Types ──

export interface CompletedSet {
  repsCompleted?: number
  durationSeconds?: number // For timed exercises
  weight?: number
  rpe?: number // Rating of Perceived Exertion (1-10)
  completed: boolean
  skipped: boolean
}

export interface CompletedExercise {
  exerciseId: Id<'exercises'>
  completed: boolean
  skipped: boolean
  notes?: string
  sets: CompletedSet[]
}

export interface ExecutionState {
  currentExerciseIndex: number
  currentSetIndex: number
  isResting: boolean
  workoutElapsedTimeSeconds: number
  exerciseTimerSeconds: number
  restTimerSeconds: number
  completedExercises: CompletedExercise[]
}

// ── SHARED/REUSABLE TYPES ──

export type User = Doc<'users'>

export interface CreateUserInput {
  email: string
  name: string
  clerkId: string
}

// Timer types (reusable for workout execution)
export type TimerType = 'workout' | 'exercise' | 'rest'

export interface TimerState {
  workoutTimerSeconds: number
  exerciseTimerSeconds: number
  restTimerSeconds: number
  isWorkoutActive: boolean
  isExerciseActive: boolean
  isRestActive: boolean
}

export interface TimerActions {
  startWorkoutTimer: () => void
  pauseWorkoutTimer: () => void
  resetWorkoutTimer: () => void
  startExerciseTimer: (durationSeconds: number) => void
  pauseExerciseTimer: () => void
  resetExerciseTimer: () => void
  startRestTimer: (durationSeconds: number) => void
  pauseRestTimer: () => void
  resetRestTimer: () => void
  pauseAllTimers: () => void
  resetAllTimers: () => void
}

export type TimerStore = TimerState & TimerActions

export interface TabBarIconProps {
  focused: boolean
  color: string
  size: number
}

export interface TimerDisplayProps {
  type: TimerType
  seconds: number
  isActive: boolean
  onComplete?: () => void
  size?: 'small' | 'medium' | 'large'
}

export interface SetCounterProps {
  currentSet: number
  totalSets: number
  onComplete: (reps?: number) => void
  onSkip: () => void
  isRepBased: boolean
  targetReps?: number
}

export interface ProgressBarProps {
  current: number
  total: number
  label?: string
}

export interface LoginForm {
  email: string
  password: string
}

export interface ApiResponse<T = unknown> {
  success: boolean
  data?: T
  error?: string
}

export type Optional<T, K extends keyof T> = Omit<T, K> & Partial<Pick<T, K>>
export type RequiredFields<T, K extends keyof T> = T & Required<Pick<T, K>>

// ── LEGACY TYPES ──

/** @deprecated Use single athlete model */
export type UserRole = 'trainer' | 'client'

/** @deprecated Use ProgramTemplate instead */
export type Workout = Doc<'workouts'>

/** @deprecated Use GppWorkoutSession instead */
export type WorkoutSession = Doc<'workoutSessions'>

/** @deprecated Trainer relationships removed in GPP model */
export type TrainerClientRelationship = Doc<'trainerClientRelationships'>

/** @deprecated Use CurrentProgramState instead */
export type WorkoutLookupParams = CurrentProgramState
