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

export type SkillLevel = 'Novice' | 'Moderate' | 'Advanced'

// Sets the intensity ceiling
export type AgeGroup = '14-17' | '18-35' | '36+'

export type Intensity = 'Low' | 'Moderate' | 'High'

export type Exercise = Doc<'exercises'>
export type Sport = Doc<'sports'>

// ── GPP Exercise Types ──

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

// ── SHARED/REUSABLE TYPES ──

export type User = Doc<'users'>

// ── LEGACY TYPES ──

/** @deprecated */
export type Workout = Doc<'workouts'>
