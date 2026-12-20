/**
 * Template Generator
 *
 * Generates all 1,008 program templates for full flexibility:
 * 4 Categories × 3 Phases × 3 Skill Levels × 4 Weeks × 7 Days = 1,008 templates
 *
 * Run via Convex dashboard: generateTemplates.generateAllTemplates({})
 * Every function here is internal: run it from the Convex dashboard or `npx convex run`, never from the app.
 *
 * Template Structure:
 * - Day 1: Lower Body A (Squat dominant)
 * - Day 2: Upper Body A (Presses first, pulls to balance them)
 * - Day 3: Power/Conditioning (3-5 power exercises, then a conditioning block)
 * - Day 4: Lower Body B (Hinge dominant)
 * - Day 5: Upper Body B (Pull emphasis)
 * - Day 6: Full Body / Athletic
 * - Day 7: Active Recovery / Mobility
 *
 * Templates choose the exercises and their order. They do not decide the
 * dose the athlete sees: preview, workout, Today, review and the duration
 * estimate all read the runtime scaler (`prescribeTemplateExercise` in
 * convex/intensityScaling.ts), which replaces the sets, reps, rest and tempo
 * stored here for every main exercise. Warm-ups keep the values stored here.
 *
 * What main lifts really get (PRIMARY_LOADED_PERCENT_BY_PHASE): GPP 65%,
 * SPP 70-75%, SSP 75-80% of 1RM; 65% in every phase for athletes in their
 * first year. The phase tempo, rep and rest modifiers below shape only the
 * stored template values. The week volume multipliers
 * (WEEK_VOLUME_MULTIPLIERS in convex/weekMapping.ts) are shared with the
 * runtime: it scales the athlete's sets by the week of the slot a workout
 * fills (0.7 / 0.85 / 1.0 / 0.6), and the deload cuts sets only.
 */

import { internalMutation, internalQuery, type QueryCtx } from './_generated/server'
import { v } from 'convex/values'
import type { Doc, Id } from './_generated/dataModel'
import { generateWarmupPrescriptions } from './warmupSequences'
import { isWarmupExercise } from '../lib/executionOrder'
import {
  CONDITIONING_INTERVALS,
  estimateSessionMinutes,
  CATEGORY_PHASE_CONFIG,
  CONDITIONING_NOTE,
} from './intensityScaling'
import { WEEK_VOLUME_MULTIPLIERS } from './weekMapping'
import type { WarmupPhase, ExerciseSection } from '../types'

// ═══════════════════════════════════════════════════════════════════════════════
// TYPES
// ═══════════════════════════════════════════════════════════════════════════════

type Phase = 'GPP' | 'SPP' | 'SSP'
type SkillLevel = 'Novice' | 'Moderate' | 'Advanced'
export type GppCategoryId = 1 | 2 | 3 | 4

interface ExercisePrescription {
  exerciseSlug: string
  sets: number
  reps: string
  tempo?: string
  restSeconds: number
  notes?: string
  orderIndex: number
  superset?: string
  section?: ExerciseSection
  warmupPhase?: WarmupPhase
}

export interface TemplateDefinition {
  gppCategoryId: GppCategoryId
  phase: Phase
  skillLevel: SkillLevel
  week: number
  day: number
  name: string
  description: string
  estimatedDurationMinutes: number
  exercises: ExercisePrescription[]
}

// ═══════════════════════════════════════════════════════════════════════════════
// CONFIGURATION
// ═══════════════════════════════════════════════════════════════════════════════

export const PHASES: Phase[] = ['GPP', 'SPP', 'SSP']
export const SKILL_LEVELS: SkillLevel[] = ['Novice', 'Moderate', 'Advanced']
const CATEGORIES: GppCategoryId[] = [1, 2, 3, 4]
export const WEEKS = [1, 2, 3, 4]
export const DAYS = [1, 2, 3, 4, 5, 6, 7] // Support up to 7 workout days per week

// Day type definitions for each workout day
type DayType = 'lower_a' | 'upper_a' | 'power' | 'lower_b' | 'upper_b' | 'full_body' | 'recovery'
const DAY_TYPES: Record<number, DayType> = {
  1: 'lower_a', // Lower Body A - Squat dominant
  2: 'upper_a', // Upper Body A - Presses first, pulls to balance them
  3: 'power', // Power/Conditioning
  4: 'lower_b', // Lower Body B - Hinge dominant
  5: 'upper_b', // Upper Body B - Pull emphasis
  6: 'full_body', // Full Body / Athletic
  7: 'recovery', // Active Recovery / Mobility
}

const DAY_NAMES: Record<number, string> = {
  1: 'Lower Body A',
  2: 'Upper Body A',
  3: 'Power & Conditioning',
  4: 'Lower Body B',
  5: 'Upper Body B',
  6: 'Full Body Athletic',
  7: 'Active Recovery',
}

// Phase characteristics
const PHASE_CONFIG: Record<
  Phase,
  {
    tempo: string
    repsModifier: number // Multiplier for base reps
    restModifier: number // Multiplier for base rest
    focus: string
  }
> = {
  GPP: {
    tempo: '3010',
    repsModifier: 1.2, // Higher reps
    restModifier: 1.0,
    focus: 'Foundation, movement quality, work capacity',
  },
  SPP: {
    tempo: '2010',
    repsModifier: 1.0, // Moderate reps
    restModifier: 0.9,
    focus: 'Sport-specific strength, power development',
  },
  SSP: {
    tempo: 'X010',
    repsModifier: 0.8, // Lower reps, higher intensity
    restModifier: 1.1, // More rest for heavier loads
    focus: 'Peaking, maintain gains, competition prep',
  },
}

// Skill level base parameters
const SKILL_CONFIG: Record<
  SkillLevel,
  {
    baseSets: number
    baseReps: number
    baseRest: number
    complexity: 'basic' | 'moderate' | 'advanced'
  }
> = {
  Novice: {
    baseSets: 3,
    baseReps: 12,
    baseRest: 60,
    complexity: 'basic',
  },
  Moderate: {
    baseSets: 4,
    baseReps: 10,
    baseRest: 60,
    complexity: 'moderate',
  },
  Advanced: {
    baseSets: 5,
    baseReps: 8,
    baseRest: 45,
    complexity: 'advanced',
  },
}

// Category names for template naming
const CATEGORY_NAMES: Record<GppCategoryId, string> = {
  1: 'Endurance',
  2: 'Power',
  3: 'Rotation',
  4: 'Strength',
}

// ═══════════════════════════════════════════════════════════════════════════════
// EXERCISE POOLS BY CATEGORY
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * Exercise pools organized by:
 * - Category (1-4)
 * - Day (1=Lower, 2=Upper, 3=Power)
 * - Complexity (basic, moderate, advanced)
 *
 * Days 1-3 are the whole week for an athlete who trains three days. Across
 * them each plan trains a knee, a hip, a horizontal push and pull and a
 * vertical pull, with push:pull and knee:hip sets in balance: see
 * `movementPatterns.ts` and `__tests__/threeDayBalance.test.ts` before
 * swapping an exercise on those days.
 */

/**
 * The one cooldown stretch that ends each day, by body region: the hips after
 * lower body, power and full body days, the chest and upper back after upper
 * body days (the hip flexor stretch fits nothing an upper day trained, #395).
 * Recovery days are all mobility and add no cooldown.
 */
export const COOLDOWN_BY_DAY_TYPE: Record<Exclude<DayType, 'recovery'>, string> = {
  lower_a: '90_90_hip_stretch',
  lower_b: '90_90_hip_stretch',
  upper_a: 'thoracic_rotation',
  upper_b: 'thoracic_rotation',
  power: 'hip_flexor_stretch',
  full_body: 'hip_flexor_stretch',
}

// Exercise pool type for each day type
type ExerciseComplexityPool = { basic: string[]; moderate: string[]; advanced: string[] }

// Type for category exercise pools
type CategoryExercisePools = Record<
  GppCategoryId,
  {
    lower_a: ExerciseComplexityPool
    lower_b: ExerciseComplexityPool
    upper_a: ExerciseComplexityPool
    upper_b: ExerciseComplexityPool
    power: ExerciseComplexityPool
    full_body: ExerciseComplexityPool
    recovery: ExerciseComplexityPool
    core: ExerciseComplexityPool
  }
>

// ═══════════════════════════════════════════════════════════════════════════════
// GPP EXERCISE POOLS (General Physical Preparation)
// Focus: Foundation movements, movement quality, work capacity
// ═══════════════════════════════════════════════════════════════════════════════

const GPP_EXERCISE_POOLS: CategoryExercisePools = {
  // Category 1: Continuous/Directional (Soccer, etc.)
  // Emphasis: Single-leg stability, rotational core, conditioning
  1: {
    lower_a: {
      basic: ['goblet_squat', 'romanian_deadlift', 'reverse_lunge', 'glute_bridge'],
      moderate: ['back_squat', 'romanian_deadlift', 'bulgarian_split_squat', 'single_leg_rdl'],
      advanced: ['back_squat', 'trap_bar_deadlift', 'bulgarian_split_squat', 'single_leg_deadlift'],
    },
    lower_b: {
      basic: ['romanian_deadlift', 'goblet_squat', 'lateral_lunge', 'hip_thrust'],
      moderate: ['trap_bar_deadlift', 'back_squat', 'single_leg_rdl', 'hip_thrust'],
      advanced: [
        'trap_bar_deadlift',
        'front_squat',
        'single_leg_rdl',
        'hip_thrust',
        'lateral_lunge',
      ],
    },
    upper_a: {
      basic: [
        'push_up',
        'elevated_inverted_row',
        'assisted_pull_up',
        'db_shoulder_press',
        'face_pull',
      ],
      moderate: ['db_bench_press', 'inverted_row', 'overhead_press', 'pull_up', 'face_pull'],
      advanced: [
        'db_bench_press',
        'feet_elevated_inverted_row',
        'overhead_press',
        'weighted_pull_up',
        'incline_db_press',
      ],
    },
    upper_b: {
      basic: ['inverted_row', 'push_up', 'face_pull', 'db_shoulder_press'],
      moderate: ['pull_up', 'db_bench_press', 'face_pull', 'db_row', 'overhead_press'],
      advanced: ['weighted_pull_up', 'incline_db_press', 'db_row', 'overhead_press', 'face_pull'],
    },
    power: {
      basic: [
        'snap_down',
        'med_ball_chest_pass',
        'kettlebell_swing',
        'med_ball_slam',
        'ascending_skater_jumps',
      ],
      moderate: [
        'broad_jump',
        'med_ball_rotational_throw',
        'deceleration_skater_jump',
        'med_ball_slam',
      ],
      advanced: ['consecutive_broad_jumps', 'box_jump', 'lateral_single_leg_bounds', 'sprint'],
    },
    full_body: {
      basic: ['goblet_squat', 'push_up', 'romanian_deadlift', 'inverted_row', 'kettlebell_swing'],
      moderate: ['back_squat', 'db_bench_press', 'romanian_deadlift', 'db_row', 'box_jump'],
      advanced: ['back_squat', 'db_bench_press', 'trap_bar_deadlift', 'pull_up', 'broad_jump'],
    },
    recovery: {
      basic: ['cat_cow', 'worlds_greatest_stretch', '90_90_hip_stretch', 'hip_flexor_stretch'],
      moderate: [
        'cat_cow',
        'worlds_greatest_stretch',
        '90_90_hip_stretch',
        'thoracic_rotation',
        'dead_bug',
      ],
      advanced: [
        'cat_cow',
        'worlds_greatest_stretch',
        '90_90_hip_stretch',
        'thoracic_rotation',
        'bird_dog',
      ],
    },
    core: {
      basic: ['plank', 'dead_bug', 'bird_dog', 'knee_side_plank'],
      moderate: ['pallof_press', 'plank_shoulder_taps', 'side_plank', 'band_woodchop'],
      advanced: ['pallof_press_march', 'hanging_leg_raise', 'side_plank_hip_dip', 'cable_woodchop'],
    },
  },

  // Category 2: Explosive/Vertical (Basketball, etc.)
  // Emphasis: Vertical power, landing mechanics, reactive strength
  2: {
    lower_a: {
      basic: ['goblet_squat', 'hip_thrust', 'kickstand_rdl', 'reverse_lunge', 'glute_bridge'],
      moderate: ['back_squat', 'hip_thrust', 'bulgarian_split_squat', 'single_leg_rdl'],
      advanced: [
        'front_squat',
        'trap_bar_deadlift',
        'assisted_pistol_squat',
        'single_leg_hip_thrust',
      ],
    },
    lower_b: {
      basic: ['hip_thrust', 'goblet_squat', 'walking_lunge', 'glute_bridge'],
      moderate: ['romanian_deadlift', 'back_squat', 'hip_thrust', 'reverse_lunge'],
      advanced: [
        'trap_bar_deadlift',
        'front_squat',
        'hip_thrust',
        'single_leg_rdl',
        'reverse_lunge',
      ],
    },
    upper_a: {
      basic: [
        'push_up',
        'elevated_inverted_row',
        'assisted_pull_up',
        'db_shoulder_press',
        'face_pull',
      ],
      moderate: ['db_bench_press', 'lat_pulldown', 'overhead_press', 'inverted_row'],
      advanced: [
        'db_bench_press',
        'feet_elevated_inverted_row',
        'push_press',
        'weighted_pull_up',
        'incline_db_press',
      ],
    },
    upper_b: {
      basic: ['inverted_row', 'push_up', 'face_pull', 'db_row'],
      moderate: ['lat_pulldown', 'db_bench_press', 'db_row', 'overhead_press', 'face_pull'],
      advanced: ['pull_up', 'incline_db_press', 'db_row', 'overhead_press', 'weighted_pull_up'],
    },
    power: {
      basic: [
        'snap_down',
        'pogo_hops',
        'med_ball_chest_pass',
        'kettlebell_swing',
        'jump_squat',
        'med_ball_slam',
        'ascending_skater_jumps',
      ],
      moderate: ['drop_landing', 'box_jump', 'med_ball_slam', 'deceleration_skater_jump'],
      advanced: ['depth_jump', 'drop_jump', 'consecutive_broad_jumps', 'lateral_single_leg_bounds'],
    },
    full_body: {
      basic: ['goblet_squat', 'push_up', 'hip_thrust', 'inverted_row', 'box_jump'],
      moderate: ['back_squat', 'db_bench_press', 'romanian_deadlift', 'pull_up', 'med_ball_slam'],
      advanced: [
        'front_squat',
        'db_bench_press',
        'trap_bar_deadlift',
        'weighted_pull_up',
        'depth_jump',
      ],
    },
    recovery: {
      basic: ['cat_cow', 'worlds_greatest_stretch', '90_90_hip_stretch', 'hip_flexor_stretch'],
      moderate: [
        'cat_cow',
        'worlds_greatest_stretch',
        '90_90_hip_stretch',
        'thoracic_rotation',
        'dead_bug',
      ],
      advanced: [
        'cat_cow',
        'worlds_greatest_stretch',
        '90_90_hip_stretch',
        'thoracic_rotation',
        'bird_dog',
      ],
    },
    core: {
      basic: ['plank', 'dead_bug', 'glute_bridge', 'knee_side_plank'],
      moderate: ['pallof_press', 'plank_shoulder_taps', 'hanging_leg_raise', 'side_plank'],
      advanced: ['toes_to_bar', 'pallof_press_march', 'side_plank_hip_dip', 'cable_woodchop'],
    },
  },

  // Category 3: Rotational/Unilateral (Baseball, Tennis, Golf, etc.)
  // Emphasis: Anti-rotation, thoracic mobility, hip power
  3: {
    lower_a: {
      basic: ['goblet_squat', 'kickstand_rdl', 'lateral_lunge', 'glute_bridge'],
      moderate: [
        'back_squat',
        'single_leg_rdl',
        'cossack_squat',
        'single_leg_hip_thrust',
        'bulgarian_split_squat',
      ],
      advanced: [
        'back_squat',
        'single_leg_deadlift',
        'assisted_pistol_squat',
        'single_leg_hip_thrust',
      ],
    },
    lower_b: {
      basic: ['romanian_deadlift', 'goblet_squat', 'reverse_lunge', 'hip_thrust'],
      moderate: ['single_leg_rdl', 'back_squat', 'lateral_lunge', 'hip_thrust'],
      advanced: [
        'trap_bar_deadlift',
        'back_squat',
        'lateral_lunge',
        'single_leg_rdl',
        'hip_thrust',
      ],
    },
    upper_a: {
      basic: ['push_up', 'db_row', 'assisted_pull_up', 'sa_db_floor_press', 'face_pull'],
      moderate: ['sa_db_bench_press', 'db_row', 'overhead_press', 'pull_up', 'inverted_row'],
      advanced: ['sa_rotational_bench_press', 'kroc_row', 'push_press', 'pull_up'],
    },
    upper_b: {
      basic: ['db_row', 'push_up', 'face_pull', 'inverted_row'],
      moderate: ['db_row', 'db_bench_press', 'inverted_row', 'overhead_press', 'face_pull'],
      advanced: ['db_row', 'incline_db_press', 'pull_up', 'overhead_press', 'face_pull'],
    },
    power: {
      basic: [
        'med_ball_rotational_throw',
        'med_ball_chest_pass',
        'kettlebell_swing',
        'med_ball_slam',
        'pogo_hops',
      ],
      moderate: [
        'med_ball_rotational_throw',
        'rotational_med_ball_slam',
        'broad_jump',
        'deceleration_skater_jump',
      ],
      advanced: [
        'rotational_med_ball_slam',
        'med_ball_rotational_throw',
        'box_jump',
        'lateral_single_leg_bounds',
      ],
    },
    full_body: {
      basic: ['goblet_squat', 'push_up', 'romanian_deadlift', 'db_row', 'med_ball_slam'],
      moderate: [
        'back_squat',
        'db_bench_press',
        'single_leg_rdl',
        'db_row',
        'med_ball_rotational_throw',
      ],
      advanced: [
        'back_squat',
        'incline_db_press',
        'trap_bar_deadlift',
        'pull_up',
        'cable_woodchop',
      ],
    },
    recovery: {
      basic: ['cat_cow', 'worlds_greatest_stretch', '90_90_hip_stretch', 'thoracic_rotation'],
      moderate: [
        'cat_cow',
        'worlds_greatest_stretch',
        '90_90_hip_stretch',
        'thoracic_rotation',
        'dead_bug',
      ],
      advanced: [
        'cat_cow',
        'worlds_greatest_stretch',
        '90_90_hip_stretch',
        'thoracic_rotation',
        'bird_dog',
      ],
    },
    core: {
      basic: ['dead_bug', 'bird_dog', 'knee_side_plank', 'lying_leg_raise'],
      moderate: ['pallof_press', 'band_woodchop', 'side_plank', 'plank_shoulder_taps'],
      advanced: ['pallof_press_march', 'cable_woodchop', 'side_plank_hip_dip', 'toes_to_bar'],
    },
  },

  // Category 4: General Strength (Football, Wrestling, etc.)
  // Emphasis: Bilateral strength, work capacity, grip endurance
  4: {
    lower_a: {
      basic: ['goblet_squat', 'romanian_deadlift', 'walking_lunge', 'hip_thrust'],
      moderate: ['back_squat', 'trap_bar_deadlift', 'walking_lunge', 'single_leg_rdl'],
      advanced: ['back_squat', 'conventional_deadlift', 'front_squat', 'nordic_curl'],
    },
    lower_b: {
      basic: ['romanian_deadlift', 'goblet_squat', 'hip_thrust', 'reverse_lunge'],
      moderate: ['trap_bar_deadlift', 'back_squat', 'hip_thrust', 'walking_lunge'],
      advanced: [
        'trap_bar_deadlift',
        'front_squat',
        'hip_thrust',
        'bulgarian_split_squat',
        'single_leg_rdl',
      ],
    },
    upper_a: {
      basic: [
        'push_up',
        'elevated_inverted_row',
        'assisted_pull_up',
        'db_shoulder_press',
        'db_bench_press',
      ],
      moderate: ['db_bench_press', 'inverted_row', 'overhead_press', 'pull_up'],
      advanced: ['bench_press', 'weighted_pull_up', 'push_press', 'kroc_row'],
    },
    upper_b: {
      basic: ['inverted_row', 'push_up', 'db_row', 'face_pull'],
      moderate: ['db_row', 'db_bench_press', 'pull_up', 'overhead_press', 'face_pull'],
      advanced: ['weighted_pull_up', 'incline_db_press', 'db_row', 'overhead_press', 'face_pull'],
    },
    power: {
      basic: ['kettlebell_swing', 'med_ball_chest_pass', 'med_ball_slam', 'broad_jump'],
      moderate: ['kettlebell_swing', 'med_ball_slam', 'broad_jump', 'box_jump'],
      advanced: [
        'box_jump',
        'med_ball_slam',
        'consecutive_broad_jumps',
        'med_ball_rotational_throw',
      ],
    },
    full_body: {
      basic: ['goblet_squat', 'push_up', 'romanian_deadlift', 'inverted_row', 'kettlebell_swing'],
      moderate: ['back_squat', 'db_bench_press', 'trap_bar_deadlift', 'db_row', 'sled_push'],
      advanced: [
        'back_squat',
        'db_bench_press',
        'trap_bar_deadlift',
        'weighted_pull_up',
        'sled_push',
      ],
    },
    recovery: {
      basic: ['cat_cow', 'worlds_greatest_stretch', '90_90_hip_stretch', 'hip_flexor_stretch'],
      moderate: [
        'cat_cow',
        'worlds_greatest_stretch',
        '90_90_hip_stretch',
        'thoracic_rotation',
        'dead_bug',
      ],
      advanced: [
        'cat_cow',
        'worlds_greatest_stretch',
        '90_90_hip_stretch',
        'thoracic_rotation',
        'bird_dog',
      ],
    },
    core: {
      basic: ['plank', 'dead_bug', 'glute_bridge', 'knee_side_plank'],
      moderate: ['pallof_press', 'plank_shoulder_taps', 'side_plank', 'hanging_leg_raise'],
      advanced: ['toes_to_bar', 'pallof_press_march', 'side_plank_hip_dip', 'front_rack_carry'],
    },
  },
}

// ═══════════════════════════════════════════════════════════════════════════════
// SPP EXERCISE POOLS (Sport-Specific Preparation)
// Focus: Sport-specific power, skill transfer, moderate intensity
// ═══════════════════════════════════════════════════════════════════════════════

const SPP_EXERCISE_POOLS: CategoryExercisePools = {
  // Category 1: Continuous/Directional (Soccer, etc.)
  // SPP Focus: Directional speed, reactive agility, endurance under fatigue
  1: {
    lower_a: {
      basic: ['goblet_squat', 'single_leg_rdl', 'lateral_lunge', 'single_leg_glute_bridge'],
      moderate: [
        'back_squat',
        'single_leg_rdl',
        'lateral_step_up',
        'single_leg_hip_thrust',
        'bulgarian_split_squat',
      ],
      advanced: ['back_squat', 'single_leg_deadlift', 'cossack_squat', 'single_leg_hip_thrust'],
    },
    lower_b: {
      basic: ['single_leg_rdl', 'goblet_squat', 'hip_thrust', 'lateral_lunge'],
      moderate: ['single_leg_rdl', 'back_squat', 'hip_thrust', 'lateral_step_up'],
      advanced: ['single_leg_deadlift', 'back_squat', 'hip_thrust', 'cossack_squat'],
    },
    upper_a: {
      basic: ['push_up', 'inverted_row', 'assisted_pull_up', 'db_shoulder_press', 'face_pull'],
      moderate: ['db_bench_press', 'pull_up', 'push_press', 'db_row'],
      advanced: ['db_bench_press', 'weighted_pull_up', 'push_press', 'kroc_row'],
    },
    upper_b: {
      basic: ['inverted_row', 'push_up', 'face_pull', 'db_row'],
      moderate: ['pull_up', 'db_bench_press', 'db_row', 'push_press', 'face_pull'],
      advanced: ['weighted_pull_up', 'db_bench_press', 'kroc_row', 'push_press', 'face_pull'],
    },
    power: {
      basic: ['deceleration_skater_jump', 'med_ball_chest_pass', 'kettlebell_swing', 'broad_jump'],
      moderate: [
        'box_jump',
        'deceleration_skater_jump',
        'med_ball_rotational_throw',
        'shuttle_sprint',
      ],
      advanced: [
        'depth_jump',
        'consecutive_broad_jumps',
        'shuttle_sprint',
        'med_ball_rotational_throw',
      ],
    },
    full_body: {
      basic: ['goblet_squat', 'push_up', 'single_leg_rdl', 'inverted_row', 'broad_jump'],
      moderate: ['back_squat', 'db_bench_press', 'single_leg_rdl', 'pull_up', 'box_jump'],
      advanced: [
        'back_squat',
        'db_bench_press',
        'single_leg_deadlift',
        'weighted_pull_up',
        'depth_jump',
      ],
    },
    recovery: {
      basic: ['cat_cow', 'worlds_greatest_stretch', '90_90_hip_stretch', 'hip_flexor_stretch'],
      moderate: [
        'cat_cow',
        'worlds_greatest_stretch',
        '90_90_hip_stretch',
        'thoracic_rotation',
        'dead_bug',
      ],
      advanced: [
        'cat_cow',
        'worlds_greatest_stretch',
        '90_90_hip_stretch',
        'thoracic_rotation',
        'bird_dog',
      ],
    },
    core: {
      basic: ['pallof_press', 'side_plank', 'plank_shoulder_taps', 'dead_bug'],
      moderate: ['pallof_press_march', 'side_plank_hip_dip', 'cable_woodchop', 'hanging_leg_raise'],
      advanced: ['cable_woodchop', 'toes_to_bar', 'side_plank_hip_dip', 'pallof_press_march'],
    },
  },

  // Category 2: Explosive/Vertical (Basketball, etc.)
  // SPP Focus: Vertical power, reactive jumping, landing mechanics
  2: {
    lower_a: {
      basic: ['back_squat', 'hip_thrust', 'step_up', 'single_leg_glute_bridge'],
      moderate: [
        'back_squat',
        'single_leg_hip_thrust',
        'bulgarian_split_squat',
        'romanian_deadlift',
        'lateral_step_up',
      ],
      advanced: ['front_squat', 'trap_bar_deadlift', 'assisted_pistol_squat', 'nordic_curl'],
    },
    lower_b: {
      basic: ['hip_thrust', 'back_squat', 'reverse_lunge', 'glute_bridge'],
      moderate: ['single_leg_hip_thrust', 'back_squat', 'step_up', 'bulgarian_split_squat'],
      advanced: [
        'trap_bar_deadlift',
        'front_squat',
        'assisted_pistol_squat',
        'single_leg_hip_thrust',
      ],
    },
    upper_a: {
      basic: ['push_up', 'pull_up', 'inverted_row', 'db_shoulder_press'],
      moderate: ['db_bench_press', 'pull_up', 'push_press', 'inverted_row', 'lat_pulldown'],
      advanced: ['bench_press', 'weighted_pull_up', 'push_press', 'chest_supported_row'],
    },
    upper_b: {
      basic: ['pull_up', 'push_up', 'inverted_row', 'db_row'],
      moderate: ['pull_up', 'db_bench_press', 'lat_pulldown', 'push_press', 'face_pull'],
      advanced: ['weighted_pull_up', 'bench_press', 'pull_up', 'push_press', 'db_row'],
    },
    power: {
      basic: ['box_jump', 'broad_jump', 'med_ball_chest_pass', 'med_ball_slam', 'jump_squat'],
      moderate: ['box_jump', 'consecutive_broad_jumps', 'med_ball_chest_pass', 'split_squat_jump'],
      advanced: ['drop_jump', 'depth_jump', 'alternating_lunge_jump', 'lateral_single_leg_bounds'],
    },
    full_body: {
      basic: ['back_squat', 'push_up', 'hip_thrust', 'pull_up', 'box_jump'],
      moderate: ['back_squat', 'db_bench_press', 'single_leg_hip_thrust', 'pull_up', 'box_jump'],
      advanced: [
        'front_squat',
        'bench_press',
        'trap_bar_deadlift',
        'weighted_pull_up',
        'drop_jump',
      ],
    },
    recovery: {
      basic: ['cat_cow', 'worlds_greatest_stretch', '90_90_hip_stretch', 'hip_flexor_stretch'],
      moderate: [
        'cat_cow',
        'worlds_greatest_stretch',
        '90_90_hip_stretch',
        'thoracic_rotation',
        'dead_bug',
      ],
      advanced: [
        'cat_cow',
        'worlds_greatest_stretch',
        '90_90_hip_stretch',
        'thoracic_rotation',
        'bird_dog',
      ],
    },
    core: {
      basic: ['pallof_press', 'hanging_leg_raise', 'plank_shoulder_taps', 'side_plank'],
      moderate: ['hanging_leg_raise', 'pallof_press_march', 'cable_woodchop', 'side_plank_hip_dip'],
      advanced: ['toes_to_bar', 'pallof_press_march', 'cable_woodchop', 'hanging_leg_raise'],
    },
  },

  // Category 3: Rotational/Unilateral (Baseball, Tennis, Golf, etc.)
  // SPP Focus: Rotational power transfer, hip-shoulder separation, anti-rotation
  3: {
    lower_a: {
      basic: ['back_squat', 'single_leg_rdl', 'cossack_squat', 'lateral_lunge'],
      moderate: [
        'back_squat',
        'single_leg_rdl',
        'lateral_step_up',
        'single_leg_hip_thrust',
        'deficit_reverse_lunge',
      ],
      advanced: ['front_squat', 'single_leg_deadlift', 'cossack_squat', 'single_leg_hip_thrust'],
    },
    lower_b: {
      basic: ['single_leg_rdl', 'back_squat', 'hip_thrust', 'lateral_lunge'],
      moderate: ['single_leg_rdl', 'back_squat', 'cossack_squat', 'hip_thrust'],
      advanced: [
        'single_leg_deadlift',
        'front_squat',
        'cossack_squat',
        'hip_thrust',
        'lateral_step_up',
      ],
    },
    upper_a: {
      basic: ['sa_db_bench_press', 'db_row', 'assisted_pull_up', 'landmine_press', 'face_pull'],
      moderate: ['sa_db_bench_press', 'kroc_row', 'push_press', 'pull_up'],
      advanced: ['sa_rotational_bench_press', 'kroc_row', 'push_press', 'weighted_pull_up'],
    },
    upper_b: {
      basic: ['db_row', 'sa_db_bench_press', 'face_pull', 'inverted_row'],
      moderate: ['kroc_row', 'sa_db_bench_press', 'pull_up', 'push_press', 'face_pull'],
      advanced: [
        'kroc_row',
        'sa_rotational_bench_press',
        'weighted_pull_up',
        'push_press',
        'face_pull',
      ],
    },
    power: {
      basic: [
        'med_ball_rotational_throw',
        'med_ball_chest_pass',
        'broad_jump',
        'kneeling_med_ball_rotation',
        'kettlebell_swing',
      ],
      moderate: [
        'rotational_med_ball_slam',
        'med_ball_rotational_throw',
        'box_jump',
        'deceleration_skater_jump',
      ],
      advanced: [
        'rotational_med_ball_slam',
        'med_ball_rotational_throw',
        'depth_jump',
        'deceleration_skater_jump',
      ],
    },
    full_body: {
      basic: [
        'back_squat',
        'sa_db_bench_press',
        'single_leg_rdl',
        'db_row',
        'med_ball_rotational_throw',
      ],
      moderate: [
        'back_squat',
        'sa_db_bench_press',
        'single_leg_rdl',
        'kroc_row',
        'rotational_med_ball_slam',
      ],
      advanced: [
        'front_squat',
        'sa_rotational_bench_press',
        'single_leg_deadlift',
        'weighted_pull_up',
        'low_high_woodchop',
      ],
    },
    recovery: {
      basic: ['cat_cow', 'worlds_greatest_stretch', '90_90_hip_stretch', 'thoracic_rotation'],
      moderate: [
        'cat_cow',
        'worlds_greatest_stretch',
        '90_90_hip_stretch',
        'thoracic_rotation',
        'dead_bug',
      ],
      advanced: [
        'cat_cow',
        'worlds_greatest_stretch',
        '90_90_hip_stretch',
        'thoracic_rotation',
        'bird_dog',
      ],
    },
    core: {
      basic: ['pallof_press', 'cable_woodchop', 'side_plank', 'band_woodchop'],
      moderate: ['pallof_press_march', 'low_high_woodchop', 'side_plank_hip_dip', 'cable_woodchop'],
      advanced: ['pallof_press_march', 'low_high_woodchop', 'toes_to_bar', 'side_plank_hip_dip'],
    },
  },

  // Category 4: General Strength (Football, Wrestling, etc.)
  // SPP Focus: Maximal strength, power under load, grip strength
  4: {
    lower_a: {
      basic: ['back_squat', 'romanian_deadlift', 'walking_lunge', 'hip_thrust'],
      moderate: [
        'back_squat',
        'trap_bar_deadlift',
        'lateral_step_up',
        'hip_thrust',
        'bulgarian_split_squat',
      ],
      advanced: ['back_squat', 'conventional_deadlift', 'front_squat', 'nordic_curl'],
    },
    lower_b: {
      basic: ['romanian_deadlift', 'back_squat', 'hip_thrust', 'walking_lunge'],
      moderate: ['trap_bar_deadlift', 'back_squat', 'hip_thrust', 'lateral_step_up'],
      advanced: ['conventional_deadlift', 'back_squat', 'hip_thrust', 'nordic_curl', 'front_squat'],
    },
    upper_a: {
      basic: ['db_bench_press', 'inverted_row', 'pull_up', 'overhead_press'],
      moderate: ['bench_press', 'pull_up', 'push_press', 'kroc_row'],
      advanced: ['bench_press', 'weighted_pull_up', 'push_press', 'chest_supported_row'],
    },
    upper_b: {
      basic: ['pull_up', 'db_bench_press', 'inverted_row', 'overhead_press', 'face_pull'],
      moderate: ['pull_up', 'bench_press', 'kroc_row', 'push_press', 'face_pull'],
      advanced: [
        'weighted_pull_up',
        'bench_press',
        'chest_supported_row',
        'push_press',
        'face_pull',
      ],
    },
    power: {
      basic: ['kettlebell_swing', 'med_ball_chest_pass', 'med_ball_slam', 'broad_jump'],
      moderate: ['med_ball_slam', 'box_jump', 'broad_jump', 'med_ball_rotational_throw'],
      advanced: [
        'box_jump',
        'med_ball_slam',
        'consecutive_broad_jumps',
        'rotational_med_ball_slam',
      ],
    },
    full_body: {
      basic: ['back_squat', 'db_bench_press', 'romanian_deadlift', 'pull_up', 'kettlebell_swing'],
      moderate: ['back_squat', 'bench_press', 'trap_bar_deadlift', 'pull_up', 'sled_push'],
      advanced: [
        'back_squat',
        'bench_press',
        'conventional_deadlift',
        'weighted_pull_up',
        'sled_push',
      ],
    },
    recovery: {
      basic: ['cat_cow', 'worlds_greatest_stretch', '90_90_hip_stretch', 'hip_flexor_stretch'],
      moderate: [
        'cat_cow',
        'worlds_greatest_stretch',
        '90_90_hip_stretch',
        'thoracic_rotation',
        'dead_bug',
      ],
      advanced: [
        'cat_cow',
        'worlds_greatest_stretch',
        '90_90_hip_stretch',
        'thoracic_rotation',
        'bird_dog',
      ],
    },
    core: {
      basic: ['pallof_press', 'plank_shoulder_taps', 'side_plank', 'hanging_leg_raise'],
      moderate: ['hanging_leg_raise', 'pallof_press_march', 'side_plank_hip_dip', 'cable_woodchop'],
      advanced: ['toes_to_bar', 'front_rack_carry', 'pallof_press_march', 'cable_woodchop'],
    },
  },
}

// ═══════════════════════════════════════════════════════════════════════════════
// SSP EXERCISE POOLS (Sport-Specific Peaking)
// Focus: Peak power expression, competition prep, maintain strength
// ═══════════════════════════════════════════════════════════════════════════════

const SSP_EXERCISE_POOLS: CategoryExercisePools = {
  // Category 1: Continuous/Directional (Soccer, etc.)
  // SSP Focus: Game-speed movements, reactive power, minimal fatigue
  1: {
    lower_a: {
      basic: ['back_squat', 'single_leg_rdl', 'bulgarian_split_squat', 'hip_thrust'],
      moderate: ['back_squat', 'single_leg_rdl', 'lateral_step_up', 'single_leg_hip_thrust'],
      advanced: ['back_squat', 'trap_bar_deadlift', 'deficit_reverse_lunge', 'single_leg_deadlift'],
    },
    lower_b: {
      basic: ['single_leg_rdl', 'back_squat', 'hip_thrust', 'bulgarian_split_squat'],
      moderate: ['single_leg_rdl', 'back_squat', 'single_leg_hip_thrust', 'lateral_step_up'],
      advanced: ['trap_bar_deadlift', 'back_squat', 'single_leg_deadlift', 'deficit_reverse_lunge'],
    },
    upper_a: {
      basic: ['db_bench_press', 'pull_up', 'inverted_row', 'push_press', 'db_row'],
      moderate: ['db_bench_press', 'pull_up', 'push_press', 'kroc_row'],
      advanced: ['bench_press', 'weighted_pull_up', 'push_press', 'kroc_row'],
    },
    upper_b: {
      basic: ['pull_up', 'db_bench_press', 'db_row', 'push_press', 'face_pull'],
      moderate: ['pull_up', 'db_bench_press', 'kroc_row', 'push_press', 'face_pull'],
      advanced: ['weighted_pull_up', 'bench_press', 'kroc_row', 'push_press', 'face_pull'],
    },
    power: {
      basic: ['box_jump', 'med_ball_chest_pass', 'shuttle_sprint', 'skater_jump'],
      moderate: ['box_jump', 'consecutive_broad_jumps', 'sprint', 'deceleration_skater_jump'],
      advanced: ['drop_jump', 'lateral_single_leg_bounds', 'sprint', 'consecutive_broad_jumps'],
    },
    full_body: {
      basic: ['back_squat', 'db_bench_press', 'single_leg_rdl', 'pull_up', 'box_jump'],
      moderate: ['back_squat', 'db_bench_press', 'single_leg_rdl', 'pull_up', 'box_jump'],
      advanced: ['back_squat', 'bench_press', 'trap_bar_deadlift', 'weighted_pull_up', 'drop_jump'],
    },
    recovery: {
      basic: ['cat_cow', 'worlds_greatest_stretch', '90_90_hip_stretch', 'hip_flexor_stretch'],
      moderate: [
        'cat_cow',
        'worlds_greatest_stretch',
        '90_90_hip_stretch',
        'thoracic_rotation',
        'dead_bug',
      ],
      advanced: [
        'cat_cow',
        'worlds_greatest_stretch',
        '90_90_hip_stretch',
        'thoracic_rotation',
        'bird_dog',
      ],
    },
    core: {
      basic: ['pallof_press_march', 'side_plank_hip_dip', 'hanging_leg_raise', 'cable_woodchop'],
      moderate: ['pallof_press_march', 'hanging_leg_raise', 'cable_woodchop', 'side_plank_hip_dip'],
      advanced: ['toes_to_bar', 'pallof_press_march', 'cable_woodchop', 'side_plank_hip_dip'],
    },
  },

  // Category 2: Explosive/Vertical (Basketball, etc.)
  // SSP Focus: Maximal vertical power, reactive strength, game-ready explosiveness
  2: {
    lower_a: {
      basic: ['back_squat', 'hip_thrust', 'bulgarian_split_squat', 'single_leg_hip_thrust'],
      moderate: [
        'back_squat',
        'trap_bar_deadlift',
        'bulgarian_split_squat',
        'single_leg_hip_thrust',
      ],
      advanced: [
        'front_squat',
        'trap_bar_deadlift',
        'assisted_pistol_squat',
        'single_leg_hip_thrust',
      ],
    },
    lower_b: {
      basic: ['hip_thrust', 'back_squat', 'single_leg_hip_thrust', 'bulgarian_split_squat'],
      moderate: [
        'trap_bar_deadlift',
        'back_squat',
        'single_leg_hip_thrust',
        'bulgarian_split_squat',
      ],
      advanced: [
        'trap_bar_deadlift',
        'front_squat',
        'single_leg_hip_thrust',
        'assisted_pistol_squat',
      ],
    },
    upper_a: {
      basic: ['db_bench_press', 'assisted_pull_up', 'inverted_row', 'push_press', 'pull_up'],
      moderate: ['bench_press', 'pull_up', 'push_press', 'db_row', 'explosive_pushup'],
      advanced: ['bench_press', 'weighted_pull_up', 'push_press', 'kroc_row'],
    },
    upper_b: {
      basic: ['assisted_pull_up', 'db_bench_press', 'db_row', 'push_press', 'face_pull'],
      moderate: ['pull_up', 'bench_press', 'explosive_pushup', 'push_press', 'db_row'],
      advanced: ['weighted_pull_up', 'bench_press', 'plyo_push_up', 'push_press', 'db_row'],
    },
    power: {
      basic: ['box_jump', 'broad_jump', 'med_ball_chest_pass', 'split_squat_jump'],
      moderate: ['box_jump', 'standing_long_jump', 'split_squat_jump', 'consecutive_broad_jumps'],
      advanced: ['drop_jump', 'depth_jump', 'lateral_single_leg_bounds', 'standing_long_jump'],
    },
    full_body: {
      basic: ['back_squat', 'db_bench_press', 'hip_thrust', 'assisted_pull_up', 'box_jump'],
      moderate: ['back_squat', 'bench_press', 'trap_bar_deadlift', 'pull_up', 'box_jump'],
      advanced: [
        'front_squat',
        'bench_press',
        'trap_bar_deadlift',
        'weighted_pull_up',
        'drop_jump',
      ],
    },
    recovery: {
      basic: ['cat_cow', 'worlds_greatest_stretch', '90_90_hip_stretch', 'hip_flexor_stretch'],
      moderate: [
        'cat_cow',
        'worlds_greatest_stretch',
        '90_90_hip_stretch',
        'thoracic_rotation',
        'dead_bug',
      ],
      advanced: [
        'cat_cow',
        'worlds_greatest_stretch',
        '90_90_hip_stretch',
        'thoracic_rotation',
        'bird_dog',
      ],
    },
    core: {
      basic: ['lying_leg_raise', 'pallof_press_march', 'hanging_leg_raise', 'side_plank_hip_dip'],
      moderate: ['hanging_leg_raise', 'pallof_press_march', 'cable_woodchop', 'side_plank_hip_dip'],
      advanced: ['toes_to_bar', 'pallof_press_march', 'cable_woodchop', 'hanging_leg_raise'],
    },
  },

  // Category 3: Rotational/Unilateral (Baseball, Tennis, Golf, etc.)
  // SSP Focus: Peak rotational power, explosive hip rotation, competition-ready
  3: {
    lower_a: {
      basic: ['back_squat', 'single_leg_rdl', 'cossack_squat', 'lateral_step_up'],
      moderate: [
        'back_squat',
        'single_leg_rdl',
        'bulgarian_split_squat',
        'single_leg_hip_thrust',
        'deficit_reverse_lunge',
      ],
      advanced: ['front_squat', 'single_leg_deadlift', 'cossack_squat', 'single_leg_hip_thrust'],
    },
    lower_b: {
      basic: ['single_leg_rdl', 'back_squat', 'lateral_step_up', 'cossack_squat'],
      moderate: ['single_leg_rdl', 'back_squat', 'deficit_reverse_lunge', 'bulgarian_split_squat'],
      advanced: ['single_leg_deadlift', 'front_squat', 'cossack_squat', 'assisted_pistol_squat'],
    },
    upper_a: {
      basic: ['sa_db_bench_press', 'kroc_row', 'assisted_pull_up', 'push_press', 'pull_up'],
      moderate: ['sa_db_bench_press', 'kroc_row', 'push_press', 'pull_up'],
      advanced: ['sa_rotational_bench_press', 'kroc_row', 'push_press', 'weighted_pull_up'],
    },
    upper_b: {
      basic: ['kroc_row', 'sa_db_bench_press', 'pull_up', 'push_press', 'face_pull'],
      moderate: ['kroc_row', 'sa_db_bench_press', 'pull_up', 'push_press', 'face_pull'],
      advanced: [
        'kroc_row',
        'sa_rotational_bench_press',
        'weighted_pull_up',
        'push_press',
        'face_pull',
      ],
    },
    power: {
      basic: [
        'rotational_med_ball_slam',
        'med_ball_chest_pass',
        'box_jump',
        'med_ball_rotational_throw',
        'deceleration_skater_jump',
      ],
      moderate: [
        'rotational_med_ball_slam',
        'med_ball_rotational_throw',
        'box_jump',
        'deceleration_skater_jump',
      ],
      advanced: [
        'rotational_med_ball_slam',
        'med_ball_rotational_throw',
        'drop_jump',
        'lateral_single_leg_bounds',
      ],
    },
    full_body: {
      basic: [
        'back_squat',
        'sa_db_bench_press',
        'single_leg_rdl',
        'kroc_row',
        'rotational_med_ball_slam',
      ],
      moderate: [
        'back_squat',
        'sa_db_bench_press',
        'single_leg_rdl',
        'pull_up',
        'low_high_woodchop',
      ],
      advanced: [
        'front_squat',
        'sa_rotational_bench_press',
        'single_leg_deadlift',
        'weighted_pull_up',
        'low_high_woodchop',
      ],
    },
    recovery: {
      basic: ['cat_cow', 'worlds_greatest_stretch', '90_90_hip_stretch', 'thoracic_rotation'],
      moderate: [
        'cat_cow',
        'worlds_greatest_stretch',
        '90_90_hip_stretch',
        'thoracic_rotation',
        'dead_bug',
      ],
      advanced: [
        'cat_cow',
        'worlds_greatest_stretch',
        '90_90_hip_stretch',
        'thoracic_rotation',
        'bird_dog',
      ],
    },
    core: {
      basic: ['pallof_press_march', 'low_high_woodchop', 'side_plank_hip_dip', 'lying_leg_raise'],
      moderate: ['pallof_press_march', 'low_high_woodchop', 'hanging_leg_raise', 'cable_woodchop'],
      advanced: ['pallof_press_march', 'low_high_woodchop', 'toes_to_bar', 'cable_woodchop'],
    },
  },

  // Category 4: General Strength (Football, Wrestling, etc.)
  // SSP Focus: Peak strength expression, power maintenance, competition prep
  4: {
    lower_a: {
      basic: ['back_squat', 'trap_bar_deadlift', 'bulgarian_split_squat', 'hip_thrust'],
      moderate: [
        'back_squat',
        'conventional_deadlift',
        'bulgarian_split_squat',
        'single_leg_hip_thrust',
      ],
      advanced: ['back_squat', 'conventional_deadlift', 'front_squat', 'nordic_curl'],
    },
    lower_b: {
      basic: ['trap_bar_deadlift', 'back_squat', 'hip_thrust', 'bulgarian_split_squat'],
      moderate: [
        'conventional_deadlift',
        'back_squat',
        'single_leg_hip_thrust',
        'bulgarian_split_squat',
      ],
      advanced: ['conventional_deadlift', 'back_squat', 'nordic_curl', 'front_squat'],
    },
    upper_a: {
      basic: ['bench_press', 'assisted_pull_up', 'chest_supported_row', 'push_press', 'kroc_row'],
      moderate: ['bench_press', 'pull_up', 'push_press', 'chest_supported_row'],
      advanced: ['bench_press', 'weighted_pull_up', 'push_press', 'kroc_row'],
    },
    upper_b: {
      basic: ['assisted_pull_up', 'bench_press', 'kroc_row', 'push_press', 'face_pull'],
      moderate: ['pull_up', 'bench_press', 'chest_supported_row', 'push_press', 'face_pull'],
      advanced: ['weighted_pull_up', 'bench_press', 'kroc_row', 'push_press', 'face_pull'],
    },
    power: {
      basic: ['box_jump', 'med_ball_chest_pass', 'med_ball_slam', 'broad_jump'],
      moderate: ['box_jump', 'med_ball_slam', 'broad_jump', 'med_ball_chest_pass'],
      advanced: ['sprint', 'box_jump', 'med_ball_slam', 'consecutive_broad_jumps'],
    },
    full_body: {
      basic: ['back_squat', 'bench_press', 'trap_bar_deadlift', 'assisted_pull_up', 'sled_push'],
      moderate: ['back_squat', 'bench_press', 'conventional_deadlift', 'pull_up', 'sled_push'],
      advanced: [
        'back_squat',
        'bench_press',
        'conventional_deadlift',
        'weighted_pull_up',
        'sled_push',
      ],
    },
    recovery: {
      basic: ['cat_cow', 'worlds_greatest_stretch', '90_90_hip_stretch', 'hip_flexor_stretch'],
      moderate: [
        'cat_cow',
        'worlds_greatest_stretch',
        '90_90_hip_stretch',
        'thoracic_rotation',
        'dead_bug',
      ],
      advanced: [
        'cat_cow',
        'worlds_greatest_stretch',
        '90_90_hip_stretch',
        'thoracic_rotation',
        'bird_dog',
      ],
    },
    core: {
      basic: ['lying_leg_raise', 'pallof_press_march', 'front_rack_carry', 'side_plank_hip_dip'],
      moderate: ['hanging_leg_raise', 'front_rack_carry', 'pallof_press_march', 'cable_woodchop'],
      advanced: ['toes_to_bar', 'front_rack_carry', 'pallof_press_march', 'cable_woodchop'],
    },
  },
}

// ═══════════════════════════════════════════════════════════════════════════════
// PHASE-TO-POOL MAPPING
// ═══════════════════════════════════════════════════════════════════════════════

export const PHASE_EXERCISE_POOLS: Record<Phase, CategoryExercisePools> = {
  GPP: GPP_EXERCISE_POOLS,
  SPP: SPP_EXERCISE_POOLS,
  SSP: SSP_EXERCISE_POOLS,
}

// ═══════════════════════════════════════════════════════════════════════════════
// CONDITIONING BLOCK (power day, #394)
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * The power day is 3-5 power exercises (the `power` pool: jumps, throws,
 * slams, swings, sprints), then this conditioning block, then the cooldown.
 * Novices do the first exercise, everyone else the first two.
 *
 * - Endurance: the rower and the air bike, aerobic work for running sports.
 * - Power: the air bike first, so jumping athletes condition without more landings.
 * - Rotation: the ski erg and the rower, trunk and hips driving every stroke.
 * - Strength: combine leg drive with upper-body work without further loaded carries.
 *
 * One clock-based format works with the set logger on all three equipment presets.
 */
const CONDITIONING_POOLS: Record<Phase, Record<GppCategoryId, [string, string]>> = {
  GPP: {
    1: ['rower', 'air_bike'],
    2: ['air_bike', 'rower'],
    3: ['rower', 'ski_erg'],
    4: ['air_bike', 'ski_erg'],
  },
  SPP: {
    1: ['rower', 'ski_erg'],
    2: ['air_bike', 'ski_erg'],
    3: ['ski_erg', 'rower'],
    4: ['rower', 'air_bike'],
  },
  SSP: {
    1: ['air_bike', 'rower'],
    2: ['air_bike', 'ski_erg'],
    3: ['ski_erg', 'air_bike'],
    4: ['ski_erg', 'air_bike'],
  },
}

// ═══════════════════════════════════════════════════════════════════════════════
// TEMPLATE GENERATION LOGIC
// ═══════════════════════════════════════════════════════════════════════════════

function generateExercisePrescriptions(
  categoryId: GppCategoryId,
  phase: Phase,
  skillLevel: SkillLevel,
  week: number,
  day: number
): ExercisePrescription[] {
  const phaseConfig = PHASE_CONFIG[phase]
  const skillConfig = SKILL_CONFIG[skillLevel]
  const volumeMultiplier = WEEK_VOLUME_MULTIPLIERS[week]
  const pools = PHASE_EXERCISE_POOLS[phase][categoryId]
  const complexity = skillConfig.complexity

  const exercises: ExercisePrescription[] = []
  let orderIndex = 0

  // Calculate adjusted parameters
  const adjustedSets = Math.max(2, Math.round(skillConfig.baseSets * volumeMultiplier))
  const adjustedReps = Math.round(skillConfig.baseReps * phaseConfig.repsModifier)
  const adjustedRest = Math.round(skillConfig.baseRest * phaseConfig.restModifier)

  // Get day type from DAY_TYPES mapping
  const dayType = DAY_TYPES[day] || 'lower_a'

  // 1. Warmup (structured multi-phase protocol)
  const warmupPrescriptions = generateWarmupPrescriptions(dayType, false, 0)
  for (const wp of warmupPrescriptions) {
    exercises.push({
      exerciseSlug: wp.exerciseSlug,
      sets: wp.sets,
      reps: wp.reps,
      restSeconds: wp.restSeconds,
      orderIndex: orderIndex++,
      section: wp.section,
      warmupPhase: wp.warmupPhase,
    })
  }

  // Recovery day: all mobility/stretching exercises
  if (dayType === 'recovery') {
    const recoveryPool = pools.recovery[complexity]
    for (const slug of recoveryPool.slice(0, 5)) {
      exercises.push({
        exerciseSlug: slug,
        sets: 2,
        reps: '30s each side',
        restSeconds: 30,
        notes: 'Mobility',
        orderIndex: orderIndex++,
        section: 'main',
      })
    }
    return exercises
  }

  // 2. Main exercises (3-5 based on skill level)
  const mainPool = pools[dayType][complexity]
  const corePool = pools.core[complexity]

  // Full body day: fewer exercises per muscle group
  const mainExerciseCount =
    dayType === 'full_body'
      ? skillLevel === 'Novice'
        ? 4
        : skillLevel === 'Moderate'
          ? 5
          : 5
      : skillLevel === 'Novice'
        ? 3
        : skillLevel === 'Moderate'
          ? 4
          : 5
  const selectedMain = mainPool.slice(0, mainExerciseCount)

  for (const slug of selectedMain) {
    const isCompound = [
      'back_squat',
      'trap_bar_deadlift',
      'front_squat',
      'db_bench_press',
      'overhead_press',
    ].includes(slug)

    exercises.push({
      exerciseSlug: slug,
      sets: isCompound ? adjustedSets : Math.max(2, adjustedSets - 1),
      reps: `${adjustedReps - 2}-${adjustedReps}`,
      tempo: phaseConfig.tempo,
      restSeconds: isCompound ? adjustedRest + 15 : adjustedRest,
      orderIndex: orderIndex++,
      section: 'main',
    })
  }

  // 3. Power day: the conditioning block takes the core slot (#394), so the
  // power work leads straight into conditioning and the session keeps its size
  if (dayType === 'power') {
    const block = CONDITIONING_POOLS[phase][categoryId].slice(0, skillLevel === 'Novice' ? 1 : 2)
    for (const slug of block) {
      // Stored fallback values only: the runtime scaler doses every main row
      exercises.push({
        exerciseSlug: slug,
        sets: Math.max(2, adjustedSets - 1),
        reps: `${CONDITIONING_INTERVALS[phase].workSeconds}s`,
        restSeconds: CATEGORY_PHASE_CONFIG[categoryId][phase].restSeconds.power,
        notes: CONDITIONING_NOTE,
        orderIndex: orderIndex++,
        section: 'main',
      })
    }
  } else if (dayType !== 'full_body') {
    // 4. Core exercises (1-2) on lower and upper days.
    const coreCount = skillLevel === 'Novice' ? 1 : 2
    const selectedCore = corePool.slice(0, coreCount)

    for (const slug of selectedCore) {
      const isPlank = slug.includes('plank')
      exercises.push({
        exerciseSlug: slug,
        sets: Math.max(2, adjustedSets - 1),
        reps: isPlank ? '30s' : `${adjustedReps}`,
        restSeconds: 30,
        orderIndex: orderIndex++,
        section: 'main',
      })
    }
  }

  // 5. Cooldown (1 exercise)
  // Intentionally section: "main" so cooldown appears in the trackable exercise
  // list. If finer-grained categorization is needed later, add "cooldown" to
  // the ExerciseSection type.
  const cooldownSlug = COOLDOWN_BY_DAY_TYPE[dayType]
  exercises.push({
    exerciseSlug: cooldownSlug,
    sets: 1,
    reps: '30s each side',
    restSeconds: 0,
    notes: 'Cooldown',
    orderIndex: orderIndex++,
    section: 'main',
  })

  return exercises
}

/**
 * The stored name is the day name alone ("Lower Body A"). The week already
 * shows in the program, so new templates carry no " - Foundation/Build/Peak/
 * Deload" suffix. Rows generated before this change keep their old names:
 * there is no migration, and history snapshots are untouched.
 */
export function generateTemplateName(day: number): string {
  return DAY_NAMES[day] || `Day ${day}`
}

function generateTemplateDescription(
  categoryId: GppCategoryId,
  phase: Phase,
  skillLevel: SkillLevel,
  week: number,
  day: number
): string {
  const phaseConfig = PHASE_CONFIG[phase]
  const weekDescriptions = {
    1: 'Introduction week focusing on movement quality and establishing baseline.',
    2: 'Building week with increased volume to drive adaptations.',
    3: 'Peak week with highest training load of the phase.',
    4: 'Deload week to recover and prepare for the next phase.',
  }

  return `${weekDescriptions[week as 1 | 2 | 3 | 4]} ${phaseConfig.focus}`
}

/**
 * The stored estimate, from the template's own values. Screens show the
 * estimate for the athlete's dose instead (convex/doses.ts); this is only the
 * fallback for a reader with no athlete. One estimator for both.
 */
function calculateDuration(exercises: ExercisePrescription[]): number {
  return estimateSessionMinutes(exercises)
}

export function generateTemplate(
  categoryId: GppCategoryId,
  phase: Phase,
  skillLevel: SkillLevel,
  week: number,
  day: number
): TemplateDefinition {
  const exercises = generateExercisePrescriptions(categoryId, phase, skillLevel, week, day)

  return {
    gppCategoryId: categoryId,
    phase,
    skillLevel,
    week,
    day,
    name: generateTemplateName(day),
    description: generateTemplateDescription(categoryId, phase, skillLevel, week, day),
    estimatedDurationMinutes: calculateDuration(exercises),
    exercises,
  }
}

// ═══════════════════════════════════════════════════════════════════════════════
// CONVEX MUTATIONS
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * Generate and seed all 1,008 templates
 * 4 Categories × 3 Phases × 3 Skill Levels × 4 Weeks × 7 Days = 1,008
 */
export const generateAllTemplates = internalMutation({
  args: {
    dryRun: v.optional(v.boolean()), // If true, just return count without inserting
  },
  handler: async (ctx, args) => {
    const results = {
      total: 0,
      created: 0,
      skipped: 0,
      errors: [] as string[],
    }

    // Build exercise slug -> ID map
    const allExercises = await ctx.db.query('exercises').collect()
    const exerciseMap = new Map(allExercises.map((e) => [e.slug, e._id]))

    // Generate all combinations
    for (const categoryId of CATEGORIES) {
      for (const phase of PHASES) {
        for (const skillLevel of SKILL_LEVELS) {
          for (const week of WEEKS) {
            for (const day of DAYS) {
              results.total++

              try {
                // Check if template already exists
                const existing = await ctx.db
                  .query('program_templates')
                  .withIndex('by_assignment', (q) =>
                    q
                      .eq('gppCategoryId', categoryId)
                      .eq('phase', phase)
                      .eq('skillLevel', skillLevel)
                      .eq('week', week)
                      .eq('day', day)
                  )
                  .first()

                if (existing) {
                  results.skipped++
                  continue
                }

                if (args.dryRun) {
                  results.created++
                  continue
                }

                // Generate template
                const template = generateTemplate(categoryId, phase, skillLevel, week, day)

                // Resolve exercise slugs to IDs
                const exercisesWithIds = template.exercises.map((ex) => {
                  const exerciseId = exerciseMap.get(ex.exerciseSlug)
                  if (!exerciseId) {
                    throw new Error(`Exercise not found: ${ex.exerciseSlug}`)
                  }
                  return {
                    exerciseId,
                    sets: ex.sets,
                    reps: ex.reps,
                    tempo: ex.tempo,
                    restSeconds: ex.restSeconds,
                    notes: ex.notes,
                    orderIndex: ex.orderIndex,
                    superset: ex.superset,
                    section: ex.section,
                    warmupPhase: ex.warmupPhase,
                  }
                })

                // Insert template
                await ctx.db.insert('program_templates', {
                  gppCategoryId: template.gppCategoryId,
                  phase: template.phase,
                  skillLevel: template.skillLevel,
                  week: template.week,
                  day: template.day,
                  name: template.name,
                  description: template.description,
                  estimatedDurationMinutes: template.estimatedDurationMinutes,
                  exercises: exercisesWithIds,
                })

                results.created++
              } catch (error) {
                results.errors.push(
                  `Category ${categoryId}, ${phase}, ${skillLevel}, Week ${week}, Day ${day}: ${error}`
                )
              }
            }
          }
        }
      }
    }

    return {
      message: args.dryRun ? 'Dry run complete' : 'Template generation complete',
      ...results,
      breakdown: {
        categories: CATEGORIES.length,
        phases: PHASES.length,
        skillLevels: SKILL_LEVELS.length,
        weeks: WEEKS.length,
        days: DAYS.length,
        formula: `${CATEGORIES.length} × ${PHASES.length} × ${SKILL_LEVELS.length} × ${WEEKS.length} × ${DAYS.length} = ${CATEGORIES.length * PHASES.length * SKILL_LEVELS.length * WEEKS.length * DAYS.length}`,
      },
    }
  },
})

/**
 * Generate templates for a specific category only
 */
export const generateCategoryTemplates = internalMutation({
  args: {
    categoryId: v.number(),
    dryRun: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const categoryId = args.categoryId as GppCategoryId
    if (![1, 2, 3, 4].includes(categoryId)) {
      throw new Error('Invalid category ID. Must be 1, 2, 3, or 4.')
    }

    const results = {
      total: 0,
      created: 0,
      skipped: 0,
      errors: [] as string[],
    }

    // Build exercise slug -> ID map
    const allExercises = await ctx.db.query('exercises').collect()
    const exerciseMap = new Map(allExercises.map((e) => [e.slug, e._id]))

    for (const phase of PHASES) {
      for (const skillLevel of SKILL_LEVELS) {
        for (const week of WEEKS) {
          for (const day of DAYS) {
            results.total++

            try {
              const existing = await ctx.db
                .query('program_templates')
                .withIndex('by_assignment', (q) =>
                  q
                    .eq('gppCategoryId', categoryId)
                    .eq('phase', phase)
                    .eq('skillLevel', skillLevel)
                    .eq('week', week)
                    .eq('day', day)
                )
                .first()

              if (existing) {
                results.skipped++
                continue
              }

              if (args.dryRun) {
                results.created++
                continue
              }

              const template = generateTemplate(categoryId, phase, skillLevel, week, day)

              const exercisesWithIds = template.exercises.map((ex) => {
                const exerciseId = exerciseMap.get(ex.exerciseSlug)
                if (!exerciseId) {
                  throw new Error(`Exercise not found: ${ex.exerciseSlug}`)
                }
                return {
                  exerciseId,
                  sets: ex.sets,
                  reps: ex.reps,
                  tempo: ex.tempo,
                  restSeconds: ex.restSeconds,
                  notes: ex.notes,
                  orderIndex: ex.orderIndex,
                  superset: ex.superset,
                  section: ex.section,
                  warmupPhase: ex.warmupPhase,
                }
              })

              await ctx.db.insert('program_templates', {
                gppCategoryId: template.gppCategoryId,
                phase: template.phase,
                skillLevel: template.skillLevel,
                week: template.week,
                day: template.day,
                name: template.name,
                description: template.description,
                estimatedDurationMinutes: template.estimatedDurationMinutes,
                exercises: exercisesWithIds,
              })

              results.created++
            } catch (error) {
              results.errors.push(`${phase}, ${skillLevel}, Week ${week}, Day ${day}: ${error}`)
            }
          }
        }
      }
    }

    return {
      message: args.dryRun ? 'Dry run complete' : `Category ${categoryId} templates generated`,
      categoryId,
      categoryName: CATEGORY_NAMES[categoryId],
      ...results,
    }
  },
})

/**
 * Preview a single template (for review before bulk generation)
 */
export const previewTemplate = internalQuery({
  args: {
    categoryId: v.number(),
    phase: v.union(v.literal('GPP'), v.literal('SPP'), v.literal('SSP')),
    skillLevel: v.union(v.literal('Novice'), v.literal('Moderate'), v.literal('Advanced')),
    week: v.number(),
    day: v.number(),
  },
  handler: async (ctx, args) => {
    const template = generateTemplate(
      args.categoryId as GppCategoryId,
      args.phase,
      args.skillLevel,
      args.week,
      args.day
    )

    // Try to resolve exercise names for better preview
    const allExercises = await ctx.db.query('exercises').collect()
    const exerciseMap = new Map(allExercises.map((e) => [e.slug, e.name]))

    return {
      ...template,
      exercises: template.exercises.map((ex) => ({
        ...ex,
        exerciseName: exerciseMap.get(ex.exerciseSlug) || ex.exerciseSlug,
      })),
    }
  },
})

/**
 * Get generation status - how many templates exist vs expected
 */
export const getGenerationStatus = internalQuery({
  args: {},
  handler: async (ctx) => {
    const templates = await ctx.db.query('program_templates').collect()

    const expected =
      CATEGORIES.length * PHASES.length * SKILL_LEVELS.length * WEEKS.length * DAYS.length
    const existing = templates.length

    // Count by category
    const byCategory: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0 }
    const byPhase: Record<string, number> = { GPP: 0, SPP: 0, SSP: 0 }

    for (const t of templates) {
      byCategory[t.gppCategoryId]++
      byPhase[t.phase]++
    }

    return {
      expected,
      existing,
      remaining: expected - existing,
      percentComplete: Math.round((existing / expected) * 100),
      byCategory,
      byPhase,
      breakdown: {
        categories: CATEGORIES.length,
        phases: PHASES.length,
        skillLevels: SKILL_LEVELS.length,
        weeks: WEEKS.length,
        days: DAYS.length,
      },
    }
  },
})

type TemplateFields = Omit<Doc<'program_templates'>, '_id' | '_creationTime'>

/**
 * What a regenerate would do to one category. `regenerateCategoryTemplates`
 * applies it and `planRefresh:preflight` reads it, so the check can't disagree
 * with the refresh.
 */
export interface CategoryRefresh {
  /** Every generated workout, and the saved one it replaces, if there is one. */
  writes: { current: Doc<'program_templates'> | undefined; next: TemplateFields }[]
  /** Duplicates, and slots the generator no longer makes. */
  removed: Doc<'program_templates'>[]
  /** Workouts that failed to generate. Their saved ones stay as they are. */
  errors: string[]
}

export async function planCategoryRefresh(
  ctx: QueryCtx,
  categoryId: GppCategoryId
): Promise<CategoryRefresh> {
  // Build exercise slug -> ID map
  const allExercises = await ctx.db.query('exercises').collect()
  const exerciseMap = new Map(allExercises.map((e) => [e.slug, e._id]))

  // Existing templates are replaced in place, so their IDs (and the saved
  // sessions that point at them) survive a regenerate.
  const existing = await ctx.db
    .query('program_templates')
    .withIndex('by_category_phase', (q) => q.eq('gppCategoryId', categoryId))
    .collect()
  const slotKey = (t: { phase: string; skillLevel: string; week: number; day: number }) =>
    `${t.phase}|${t.skillLevel}|${t.week}|${t.day}`
  const bySlot = new Map<string, Doc<'program_templates'>>()
  const removed: Doc<'program_templates'>[] = []
  for (const t of existing) {
    if (bySlot.has(slotKey(t))) removed.push(t)
    else bySlot.set(slotKey(t), t)
  }

  const generatedSlots = new Set<string>()
  const writes: CategoryRefresh['writes'] = []
  const errors: string[] = []

  for (const phase of PHASES) {
    for (const skillLevel of SKILL_LEVELS) {
      for (const week of WEEKS) {
        for (const day of DAYS) {
          const key = slotKey({ phase, skillLevel, week, day })
          generatedSlots.add(key)
          try {
            const template = generateTemplate(categoryId, phase, skillLevel, week, day)

            const exercises = template.exercises.map((ex) => {
              const exerciseId = exerciseMap.get(ex.exerciseSlug)
              if (!exerciseId) {
                throw new Error(`Exercise not found: ${ex.exerciseSlug}`)
              }
              return {
                exerciseId,
                sets: ex.sets,
                reps: ex.reps,
                tempo: ex.tempo,
                restSeconds: ex.restSeconds,
                notes: ex.notes,
                orderIndex: ex.orderIndex,
                superset: ex.superset,
                section: ex.section,
                warmupPhase: ex.warmupPhase,
              }
            })

            writes.push({
              current: bySlot.get(key),
              next: {
                gppCategoryId: template.gppCategoryId,
                phase: template.phase,
                skillLevel: template.skillLevel,
                week: template.week,
                day: template.day,
                name: template.name,
                description: template.description,
                estimatedDurationMinutes: template.estimatedDurationMinutes,
                exercises,
              },
            })
          } catch (error) {
            errors.push(`${phase}, ${skillLevel}, W${week}D${day}: ${error}`)
          }
        }
      }
    }
  }

  // A slot that failed to generate keeps its old template
  removed.push(...[...bySlot].filter(([key]) => !generatedSlots.has(key)).map(([, t]) => t))

  return { writes, removed, errors }
}

/**
 * Same exercises in the same places with the same sets and reps, warm-up
 * included. Saved orders go by place, and warm-ups and older sessions (no
 * scaling snapshot) show the template's own sets and reps.
 */
function sameLineup(
  a: Doc<'program_templates'>['exercises'],
  b: Doc<'program_templates'>['exercises']
): boolean {
  return (
    a.length === b.length &&
    a.every(
      (ex, i) =>
        ex.exerciseId === b[i].exerciseId &&
        ex.sets === b[i].sets &&
        ex.reps === b[i].reps &&
        isWarmupExercise(ex) === isWarmupExercise(b[i])
    )
  )
}

/**
 * Unfinished workouts a refresh would change under the athlete: the workout is
 * deleted, or its exercises, their order, sets or reps change. The workout screen lines
 * its sets up with the plan once, when it opens, so a change after that logs
 * sets against the wrong exercise or drops them.
 *
 * Read by workout, so workouts of athletes who started intake over count too.
 */
export async function openWorkoutsChangedBy(ctx: QueryCtx, refresh: CategoryRefresh) {
  type Change = {
    template: Doc<'program_templates'>
    /** The refreshed workout, or null when the refresh deletes it. */
    next: CategoryRefresh['writes'][number]['next'] | null
  }
  const changes: Change[] = refresh.removed.map((template) => ({ template, next: null }))
  for (const { current, next } of refresh.writes) {
    if (current && !sameLineup(current.exercises, next.exercises)) {
      changes.push({ template: current, next })
    }
  }
  const open = await Promise.all(
    changes.map(async (change) => {
      const sessions = await ctx.db
        .query('gpp_workout_sessions')
        .withIndex('by_template_status', (q) =>
          q.eq('templateId', change.template._id).eq('status', 'in_progress')
        )
        .collect()
      return sessions.map((session) => ({ session, ...change }))
    })
  )
  return open.flat()
}

/**
 * Regenerate all templates for a given category: replaces each one in place
 * with the latest generation logic, adds missing ones, and deletes duplicates
 * and slots the generator no longer makes.
 *
 * Refuses to run while an athlete has a workout open that it would change.
 * `planRefresh:preflight` lists those first. To go ahead past workouts left
 * open for good, pass their session IDs as `allowOpenWorkouts`; any other open
 * workout still stops it. 'all' is for test databases.
 *
 * Run once per category to stay within Convex mutation time limits:
 *   npx convex run generateTemplates:regenerateCategoryTemplates '{"categoryId": 1}'
 *   npx convex run generateTemplates:regenerateCategoryTemplates '{"categoryId": 2}'
 *   npx convex run generateTemplates:regenerateCategoryTemplates '{"categoryId": 3}'
 *   npx convex run generateTemplates:regenerateCategoryTemplates '{"categoryId": 4}'
 */
export const regenerateCategoryTemplates = internalMutation({
  args: {
    categoryId: v.number(),
    // Throw (and roll back) if any template fails, so a seed script exits
    // non-zero instead of leaving the category half generated.
    failOnErrors: v.optional(v.boolean()),
    allowOpenWorkouts: v.optional(v.union(v.literal('all'), v.array(v.id('gpp_workout_sessions')))),
  },
  handler: async (ctx, args) => {
    const categoryId = args.categoryId as GppCategoryId
    if (![1, 2, 3, 4].includes(categoryId)) {
      throw new Error('Invalid category ID. Must be 1, 2, 3, or 4.')
    }

    const refresh = await planCategoryRefresh(ctx, categoryId)
    const { writes, removed, errors } = refresh

    // Checked here as well as in preflight, so a workout started in between counts
    const allowed = args.allowOpenWorkouts ?? []
    if (allowed !== 'all') {
      const open = (await openWorkoutsChangedBy(ctx, refresh)).filter(
        ({ session }) => !allowed.includes(session._id)
      )
      if (open.length > 0) {
        throw new Error(
          `Category ${categoryId}: ${open.length} unfinished workouts would change: ` +
            `${open.map(({ session }) => session._id).join(', ')}. Nothing was written.`
        )
      }
    }

    let created = 0
    let updated = 0
    for (const { current, next } of writes) {
      try {
        if (current) {
          await ctx.db.replace(current._id, next)
          updated++
        } else {
          await ctx.db.insert('program_templates', next)
          created++
        }
      } catch (error) {
        errors.push(`${next.phase}, ${next.skillLevel}, W${next.week}D${next.day}: ${error}`)
      }
    }
    for (const t of removed) await ctx.db.delete(t._id)

    if (args.failOnErrors && errors.length > 0) {
      throw new Error(
        `Category ${categoryId}: ${errors.length} templates failed. First: ${errors[0]}`
      )
    }

    return {
      message: `Category ${categoryId} (${CATEGORY_NAMES[categoryId]}) regenerated`,
      deleted: removed.length,
      created,
      updated,
      errors: errors.length > 0 ? errors : undefined,
    }
  },
})

/**
 * Clear all generated templates (for development - use with caution!)
 */
export const clearAllTemplates = internalMutation({
  args: {
    confirmClear: v.boolean(),
  },
  handler: async (ctx, args) => {
    if (!args.confirmClear) {
      throw new Error('Must confirm clear by passing confirmClear: true')
    }

    const templates = await ctx.db.query('program_templates').collect()
    let deleted = 0

    for (const template of templates) {
      await ctx.db.delete(template._id)
      deleted++
    }

    return {
      message: 'All templates cleared',
      deleted,
    }
  },
})
