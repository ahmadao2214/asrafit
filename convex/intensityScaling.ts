/**
 * Intensity Scaling Utilities
 *
 * The one place a displayed dose is decided: `prescribeTemplateExercise`
 * (and `getExerciseDose` under it) feeds preview, session start, execution,
 * resume, review and the duration estimate. Templates only choose exercises
 * and their order. The Low/Moderate/High tables below serve sessions saved
 * before the scaling snapshot existed.
 * lib/intensityScaling.ts re-exports this for the app.
 *
 * Intensity Levels:
 * - Low: Lighter load, fewer sets, longer rest, lower RPE
 * - Moderate: Baseline prescription from template
 * - High: Heavier load, more sets, fewer reps, shorter rest, higher RPE
 */

import { workingLoad } from './doseUnits'
import { weekSets } from './weekMapping'
import { workoutMinutes } from '../lib/workoutMinutes'

// ═══════════════════════════════════════════════════════════════════════════════
// TYPES
// ═══════════════════════════════════════════════════════════════════════════════

export type Intensity = 'Low' | 'Moderate' | 'High'
export type AgeGroup = '14-17' | '18-35' | '36+'
export type Phase = 'GPP' | 'SPP' | 'SSP'

// Category-specific intensity types
export const CATEGORY_IDS = [1, 2, 3, 4, 5, 6, 7] as const
export type CategoryId = (typeof CATEGORY_IDS)[number]
export type ExperienceBucket = '0-1' | '2-5' | '6+'
export type ExerciseFocus = 'strength' | 'power' | 'bodyweight'
export type ExercisePrescriptionProfile =
  | 'bodyweight'
  | 'power'
  | 'general_strength'
  | 'primary_loaded_lift'
  | 'unilateral_accessory'
  | 'anti_rotation'
  | 'upper_body_accessory'
  | 'core_accessory'
  | 'mobility_recovery'
  | 'power_conditioning'
export type PositionType =
  | 'lowest'
  | 'lowest_plus_1'
  | 'lowest_plus_2'
  | 'second_lowest'
  | 'middle'
  | 'max_minus_2'
  | 'max_minus_1'
  | 'max'

// ═══════════════════════════════════════════════════════════════════════════════
// AGE GROUP NORMALIZATION (Legacy Migration Safety)
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * Maps legacy age group values to current values.
 * Exists because database records written before the age group migration
 * may still contain old values. Convex validators enforce at write time only,
 * so old values pass through reads and crash when used as config map keys.
 */
const LEGACY_AGE_GROUP_MAP: Record<string, AgeGroup> = {
  '10-13': '14-17',
  '18+': '18-35',
}

/**
 * Normalize an age group value, converting legacy values to current ones.
 * - Current valid values pass through unchanged
 * - Legacy values ("10-13", "18+") are mapped to new equivalents
 * - Null/undefined/unknown defaults to "18-35"
 */
export function normalizeAgeGroup(ageGroup: string | null | undefined): AgeGroup {
  if (!ageGroup) return '18-35'
  if (ageGroup in LEGACY_AGE_GROUP_MAP) return LEGACY_AGE_GROUP_MAP[ageGroup]
  const valid: AgeGroup[] = ['14-17', '18-35', '36+']
  return valid.includes(ageGroup as AgeGroup) ? (ageGroup as AgeGroup) : '18-35'
}

export interface IntensityConfig {
  oneRepMaxPercent: { min: number; max: number }
  setsMultiplier: number
  repsMultiplier: number
  restMultiplier: number
  rpeTarget: { min: number; max: number }
}

export interface WeightedPrescription {
  sets: number
  reps: number
  restSeconds: number
}

export interface ScaledWeightedPrescription {
  sets: number
  reps: number
  restSeconds: number
  weight?: number
  percentOf1RM: number
  rpeTarget: { min: number; max: number }
}

export interface BodyweightPrescription {
  reps: string
  restSeconds: number
}

export interface ExerciseProgressions {
  easier?: string
  harder?: string
}

export interface ScaledBodyweightPrescription {
  exerciseSlug: string
  isSubstituted: boolean
  reps: string
  restSeconds: number
  rpeTarget: { min: number; max: number }
}

export interface AgeIntensityRules {
  maxIntensity: Intensity
  oneRepMaxCeiling: number
  plyometricAllowed: boolean
  maxSetsPerExercise: number
  maxRepsMultiplier: number
}

export interface PhaseIntensityRange {
  min: number
  max: number
}

// ═══════════════════════════════════════════════════════════════════════════════
// CATEGORY-SPECIFIC INTENSITY TYPES
// ═══════════════════════════════════════════════════════════════════════════════

export interface ParameterRange {
  min: number
  max: number
}

export interface Tempo {
  eccentric: number | 'x'
  isometric: number | 'x'
  concentric: number | 'x'
}

export interface CategoryPhaseConfig {
  oneRepMaxPercent: {
    strength: ParameterRange
    power: ParameterRange
  }
  reps: {
    strength: ParameterRange
    power: ParameterRange
  }
  sets: ParameterRange
  restSeconds: {
    strength: number
    power: number
  }
  tempo: Tempo
  rpe: ParameterRange
}

export interface AgeExperienceModifier {
  setsPosition: PositionType
  repsPosition: PositionType
}

export interface ScaledCategoryParameters {
  oneRepMaxPercent: ParameterRange
  sets: number
  reps: number | string
  restSeconds: number
  tempo: Tempo
  rpe: ParameterRange
}

// ═══════════════════════════════════════════════════════════════════════════════
// INTENSITY CONFIGURATION
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * Complete Intensity Matrix for Weighted Exercises
 *
 * | Variable          | Low       | Moderate  | High      |
 * |-------------------|-----------|-----------|-----------|
 * | Weight (% of 1RM) | 60-70%    | 75-80%    | 85-90%    |
 * | Sets              | 0.75x     | 1x        | 1.25x     |
 * | Reps              | 1x        | 1x        | 0.85x     |
 * | Rest              | 1.25x     | 1x        | 0.75x     |
 * | RPE Target        | 5-6       | 6-7       | 8-9       |
 */
export const INTENSITY_CONFIG: Record<Intensity, IntensityConfig> = {
  Low: {
    oneRepMaxPercent: { min: 0.6, max: 0.7 },
    setsMultiplier: 0.75,
    repsMultiplier: 1.0,
    restMultiplier: 1.25,
    rpeTarget: { min: 5, max: 6 },
  },
  Moderate: {
    oneRepMaxPercent: { min: 0.75, max: 0.8 },
    setsMultiplier: 1.0,
    repsMultiplier: 1.0,
    restMultiplier: 1.0,
    rpeTarget: { min: 6, max: 7 },
  },
  High: {
    oneRepMaxPercent: { min: 0.85, max: 0.9 },
    setsMultiplier: 1.25,
    repsMultiplier: 0.85,
    restMultiplier: 0.75,
    rpeTarget: { min: 8, max: 9 },
  },
}

/**
 * Bodyweight-specific intensity modifiers for reps/duration scaling
 *
 * | Intensity | Reps Modifier   | Duration Modifier |
 * |-----------|-----------------|-------------------|
 * | Low       | 0.67x (≈2/3)    | 0.67x (≈2/3)      |
 * | Moderate  | 1x              | 1x                |
 * | High      | 1.33x (≈4/3)    | 1.33x (≈4/3)      |
 */
export const BODYWEIGHT_INTENSITY_CONFIG: Record<
  Intensity,
  { repsMultiplier: number; durationMultiplier: number }
> = {
  Low: {
    repsMultiplier: 0.67,
    durationMultiplier: 0.67,
  },
  Moderate: {
    repsMultiplier: 1.0,
    durationMultiplier: 1.0,
  },
  High: {
    repsMultiplier: 1.33,
    durationMultiplier: 1.33,
  },
}

// ═══════════════════════════════════════════════════════════════════════════════
// AGE-BASED INTENSITY RULES
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * Age Group Intensity Rules
 *
 * These rules modify workout prescriptions based on athlete age:
 * - maxIntensity: Ceiling for intensity level selection
 * - oneRepMaxCeiling: Maximum % of 1RM allowed
 * - plyometricAllowed: Whether explosive movements are permitted
 * - maxSetsPerExercise: Cap on sets per exercise
 * - maxRepsMultiplier: Adjustment for rep ranges (higher = more reps, lower weight)
 *
 * | Age Group | Max Intensity | 1RM Ceiling | Plyometrics | Max Sets |
 * |-----------|---------------|-------------|-------------|----------|
 * | 14-17     | High          | 85%         | Yes         | 5        |
 * | 18-35     | High          | 90%         | Yes         | 6        |
 * | 36+       | High          | 90%         | Yes         | 6        |
 */
export const AGE_INTENSITY_RULES: Record<AgeGroup, AgeIntensityRules> = {
  '14-17': {
    maxIntensity: 'High',
    oneRepMaxCeiling: 0.85,
    plyometricAllowed: true,
    maxSetsPerExercise: 5,
    maxRepsMultiplier: 1.0,
  },
  '18-35': {
    maxIntensity: 'High',
    oneRepMaxCeiling: 0.9,
    plyometricAllowed: true,
    maxSetsPerExercise: 6,
    maxRepsMultiplier: 1.0,
  },
  '36+': {
    maxIntensity: 'High',
    oneRepMaxCeiling: 0.9, // Same as 18-35 for now
    plyometricAllowed: true,
    maxSetsPerExercise: 6,
    maxRepsMultiplier: 1.0,
  },
}

// ═══════════════════════════════════════════════════════════════════════════════
// PHASE-BASED INTENSITY RANGES
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * Phase-Specific 1RM Ranges
 *
 * These define the appropriate loading ranges for each training phase:
 *
 * | Phase | 1RM Range | Focus |
 * |-------|-----------|-------|
 * | GPP   | 60-75%    | Foundation, movement quality, work capacity |
 * | SPP   | 75-85%    | Sport-specific strength, power development |
 * | SSP   | 85-90%    | Peaking, maintain gains, competition prep |
 */
export const PHASE_INTENSITY_RANGES: Record<Phase, PhaseIntensityRange> = {
  GPP: { min: 0.6, max: 0.75 },
  SPP: { min: 0.75, max: 0.85 },
  SSP: { min: 0.85, max: 0.9 },
}

// ═══════════════════════════════════════════════════════════════════════════════
// CATEGORY-SPECIFIC INTENSITY CONFIGURATION
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * Category-Phase Configuration Matrix
 *
 * Each sport category has specific parameters for each training phase.
 * Parameters include 1RM%, reps, sets, rest, tempo, and RPE.
 *
 * Categories:
 * - 1: Endurance (Soccer, Hockey, Lacrosse)
 * - 2: Power (Basketball, Volleyball)
 * - 3: Rotational (Baseball, Tennis, Golf)
 * - 4: Strength (Wrestling, Football)
 *
 * Speed (5) and Keeper (7) are dosed like Power, Defense (6) like Strength:
 * the exercises set them apart, not the sets and reps.
 */
const BASE_PHASE_CONFIG: Record<1 | 2 | 3 | 4, Record<Phase, CategoryPhaseConfig>> = {
  // Category 1: Endurance (Soccer, Hockey, Lacrosse)
  1: {
    GPP: {
      oneRepMaxPercent: { strength: { min: 0.5, max: 0.65 }, power: { min: 0.3, max: 0.3 } },
      reps: { strength: { min: 10, max: 14 }, power: { min: 6, max: 8 } },
      sets: { min: 4, max: 6 },
      restSeconds: { strength: 30, power: 60 },
      tempo: { eccentric: 2, isometric: 1, concentric: 2 },
      rpe: { min: 6, max: 7 },
    },
    SPP: {
      oneRepMaxPercent: { strength: { min: 0.65, max: 0.75 }, power: { min: 0.4, max: 0.4 } },
      reps: { strength: { min: 6, max: 8 }, power: { min: 4, max: 6 } },
      sets: { min: 4, max: 6 },
      restSeconds: { strength: 60, power: 60 },
      tempo: { eccentric: 2, isometric: 0, concentric: 2 },
      rpe: { min: 7, max: 8 },
    },
    SSP: {
      oneRepMaxPercent: { strength: { min: 0.75, max: 0.8 }, power: { min: 0.55, max: 0.55 } },
      reps: { strength: { min: 4, max: 6 }, power: { min: 4, max: 6 } },
      sets: { min: 3, max: 5 },
      restSeconds: { strength: 60, power: 60 },
      tempo: { eccentric: 'x', isometric: 'x', concentric: 'x' },
      rpe: { min: 8, max: 9 },
    },
  },
  // Category 2: Power (Basketball, Volleyball)
  2: {
    GPP: {
      oneRepMaxPercent: { strength: { min: 0.55, max: 0.65 }, power: { min: 0.35, max: 0.35 } },
      reps: { strength: { min: 10, max: 14 }, power: { min: 6, max: 8 } },
      sets: { min: 4, max: 6 },
      restSeconds: { strength: 30, power: 60 },
      tempo: { eccentric: 1, isometric: 1, concentric: 1 },
      rpe: { min: 6, max: 7 },
    },
    SPP: {
      oneRepMaxPercent: { strength: { min: 0.65, max: 0.8 }, power: { min: 0.45, max: 0.45 } },
      reps: { strength: { min: 8, max: 12 }, power: { min: 4, max: 6 } },
      sets: { min: 4, max: 6 },
      restSeconds: { strength: 60, power: 60 },
      tempo: { eccentric: 2, isometric: 0, concentric: 2 },
      rpe: { min: 7, max: 8 },
    },
    SSP: {
      oneRepMaxPercent: { strength: { min: 0.8, max: 0.9 }, power: { min: 0.5, max: 0.6 } },
      reps: { strength: { min: 4, max: 6 }, power: { min: 3, max: 6 } },
      sets: { min: 4, max: 6 },
      restSeconds: { strength: 120, power: 120 },
      tempo: { eccentric: 'x', isometric: 'x', concentric: 'x' },
      rpe: { min: 9, max: 9 },
    },
  },
  // Category 3: Rotational (Baseball, Tennis, Golf)
  3: {
    GPP: {
      oneRepMaxPercent: { strength: { min: 0.5, max: 0.6 }, power: { min: 0.3, max: 0.3 } },
      reps: { strength: { min: 10, max: 14 }, power: { min: 8, max: 10 } },
      sets: { min: 2, max: 4 },
      restSeconds: { strength: 40, power: 60 },
      tempo: { eccentric: 2, isometric: 0, concentric: 2 },
      rpe: { min: 6, max: 7 },
    },
    SPP: {
      oneRepMaxPercent: { strength: { min: 0.6, max: 0.7 }, power: { min: 0.35, max: 0.4 } },
      reps: { strength: { min: 8, max: 12 }, power: { min: 6, max: 8 } },
      sets: { min: 3, max: 5 },
      restSeconds: { strength: 90, power: 60 },
      tempo: { eccentric: 2, isometric: 0, concentric: 2 },
      rpe: { min: 7, max: 8 },
    },
    SSP: {
      oneRepMaxPercent: { strength: { min: 0.7, max: 0.85 }, power: { min: 0.5, max: 0.5 } },
      reps: { strength: { min: 4, max: 6 }, power: { min: 3, max: 6 } },
      sets: { min: 4, max: 6 },
      restSeconds: { strength: 120, power: 120 },
      tempo: { eccentric: 'x', isometric: 'x', concentric: 'x' },
      rpe: { min: 8, max: 9 },
    },
  },
  // Category 4: Strength (Wrestling, Football)
  4: {
    GPP: {
      oneRepMaxPercent: { strength: { min: 0.6, max: 0.7 }, power: { min: 0.35, max: 0.4 } },
      reps: { strength: { min: 10, max: 12 }, power: { min: 6, max: 8 } },
      sets: { min: 3, max: 5 },
      restSeconds: { strength: 30, power: 60 },
      tempo: { eccentric: 2, isometric: 1, concentric: 2 },
      rpe: { min: 7, max: 7 },
    },
    SPP: {
      oneRepMaxPercent: { strength: { min: 0.7, max: 0.85 }, power: { min: 0.45, max: 0.5 } },
      reps: { strength: { min: 8, max: 12 }, power: { min: 4, max: 6 } },
      sets: { min: 4, max: 5 },
      restSeconds: { strength: 90, power: 60 },
      tempo: { eccentric: 2, isometric: 0, concentric: 2 },
      rpe: { min: 7, max: 9 },
    },
    SSP: {
      oneRepMaxPercent: { strength: { min: 0.85, max: 0.9 }, power: { min: 0.55, max: 0.55 } },
      reps: { strength: { min: 3, max: 5 }, power: { min: 3, max: 6 } },
      sets: { min: 4, max: 6 },
      restSeconds: { strength: 120, power: 120 },
      tempo: { eccentric: 'x', isometric: 'x', concentric: 'x' },
      rpe: { min: 8, max: 9 },
    },
  },
}

export const CATEGORY_PHASE_CONFIG: Record<CategoryId, Record<Phase, CategoryPhaseConfig>> = {
  ...BASE_PHASE_CONFIG,
  5: BASE_PHASE_CONFIG[2],
  6: BASE_PHASE_CONFIG[4],
  7: BASE_PHASE_CONFIG[2],
}

/**
 * Age + Experience Matrix
 *
 * Determines position within parameter ranges based on age group and experience.
 * For example, if sets range is 4-6:
 * - "lowest" = 4
 * - "middle" = 5
 * - "max" = 6
 */
export const AGE_EXPERIENCE_MATRIX: Record<
  AgeGroup,
  Record<ExperienceBucket, AgeExperienceModifier>
> = {
  '14-17': {
    '0-1': { setsPosition: 'middle', repsPosition: 'middle' },
    '2-5': { setsPosition: 'max', repsPosition: 'max_minus_1' },
    '6+': { setsPosition: 'max', repsPosition: 'max' },
  },
  '18-35': {
    '0-1': { setsPosition: 'max', repsPosition: 'max_minus_2' },
    '2-5': { setsPosition: 'max', repsPosition: 'max_minus_1' },
    '6+': { setsPosition: 'max', repsPosition: 'max' },
  },
  '36+': {
    '0-1': { setsPosition: 'max', repsPosition: 'max_minus_2' },
    '2-5': { setsPosition: 'max', repsPosition: 'max_minus_1' },
    '6+': { setsPosition: 'max', repsPosition: 'max' },
  },
}

/**
 * Age Group Safety Constraints
 *
 * Additional safety caps that override category-specific values for younger athletes.
 * - 14-17: Uses category ranges with 85% 1RM ceiling
 * - 18-35 and 36+: Use full category ranges (no additional caps)
 */
export const AGE_SAFETY_CONSTRAINTS: Record<
  AgeGroup,
  { maxSets: number | null; oneRepMaxCeiling: number }
> = {
  '14-17': { maxSets: null, oneRepMaxCeiling: 0.85 },
  '18-35': { maxSets: null, oneRepMaxCeiling: 0.9 },
  '36+': { maxSets: null, oneRepMaxCeiling: 0.9 },
}

/**
 * Bodyweight Progression Variant Matrix
 *
 * Determines which exercise variant to use based on phase and experience.
 * - "easier": Use easier progression variant
 * - "base": Use base exercise
 * - "harder": Use harder progression variant
 */
export const BODYWEIGHT_VARIANT_MATRIX: Record<
  Phase,
  Record<ExperienceBucket, 'easier' | 'base' | 'harder'>
> = {
  GPP: {
    '0-1': 'easier',
    '2-5': 'base',
    '6+': 'base',
  },
  SPP: {
    '0-1': 'base',
    '2-5': 'base',
    '6+': 'base',
  },
  SSP: {
    '0-1': 'base',
    '2-5': 'base',
    '6+': 'harder',
  },
}

// ═══════════════════════════════════════════════════════════════════════════════
// REPS/DURATION PARSING AND SCALING
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * Parse a reps/duration string and extract the numeric value and unit.
 *
 * Supported formats:
 * - "10" → { value: 10, unit: "reps" }
 * - "30s" → { value: 30, unit: "seconds" }
 * - "2 min" → { value: 120, unit: "seconds" }
 * - "10-12" → { value: 11, unit: "reps" } (uses midpoint)
 * - "AMRAP" → null (cannot scale)
 * - "5 each side" → { value: 5, unit: "reps", suffix: " each side" }
 */
export function parseRepsString(reps: string): {
  value: number
  unit: 'reps' | 'seconds'
  suffix?: string
} | null {
  const trimmed = reps.trim().toLowerCase()

  // Handle AMRAP - cannot scale
  if (trimmed === 'amrap') {
    return null
  }

  // Handle "each side", "per side", "each leg", etc.
  const sideMatch = reps.match(/^([\d\s-]+)\s*(each|per)\s+(side|leg|arm)/i)
  if (sideMatch) {
    const numPart = sideMatch[1].trim()
    const suffix = reps.substring(numPart.length)

    // Parse the numeric part
    if (numPart.includes('-')) {
      const [min, max] = numPart.split('-').map(Number)
      return { value: Math.round((min + max) / 2), unit: 'reps', suffix }
    }
    return { value: parseInt(numPart, 10), unit: 'reps', suffix }
  }

  // Handle minutes: "2 min", "2min", "2 minutes"
  const minMatch = reps.match(/^(\d+(?:\.\d+)?)\s*min(?:utes?)?$/i)
  if (minMatch) {
    return { value: parseFloat(minMatch[1]) * 60, unit: 'seconds' }
  }

  // Handle seconds: "30s", "30 sec", "30 seconds"
  const secMatch = reps.match(/^(\d+(?:\.\d+)?)\s*s(?:ec(?:onds?)?)?$/i)
  if (secMatch) {
    return { value: parseFloat(secMatch[1]), unit: 'seconds' }
  }

  // Handle ranges: "10-12" (use midpoint)
  const rangeMatch = reps.match(/^(\d+)\s*-\s*(\d+)$/)
  if (rangeMatch) {
    const min = parseInt(rangeMatch[1], 10)
    const max = parseInt(rangeMatch[2], 10)
    return { value: Math.round((min + max) / 2), unit: 'reps' }
  }

  // Handle plain numbers: "10"
  const numMatch = reps.match(/^(\d+)$/)
  if (numMatch) {
    return { value: parseInt(numMatch[1], 10), unit: 'reps' }
  }

  // Cannot parse
  return null
}

/**
 * Format a scaled value back to a string.
 */
export function formatScaledValue(
  value: number,
  unit: 'reps' | 'seconds',
  suffix?: string
): string {
  if (unit === 'seconds') {
    // Round to nearest 5 seconds for cleaner display
    const rounded = Math.round(value / 5) * 5
    const clampedSeconds = Math.max(5, rounded)

    if (clampedSeconds >= 60 && clampedSeconds % 60 === 0) {
      return `${clampedSeconds / 60} min`
    }
    return `${clampedSeconds}s`
  }

  // Reps - round to nearest whole number
  const rounded = Math.max(1, Math.round(value))
  return suffix ? `${rounded}${suffix}` : String(rounded)
}

/**
 * Scale a reps/duration string by a multiplier.
 */
export function scaleRepsOrDuration(reps: string, multiplier: number): string {
  const parsed = parseRepsString(reps)
  if (!parsed) {
    // Cannot scale (e.g., AMRAP), return original
    return reps
  }

  const scaledValue = parsed.value * multiplier
  return formatScaledValue(scaledValue, parsed.unit, parsed.suffix)
}

// ═══════════════════════════════════════════════════════════════════════════════
// WEIGHTED EXERCISE SCALING
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * Apply intensity scaling to a weighted exercise prescription.
 *
 * @param prescription - Base prescription from template (sets, reps, restSeconds)
 * @param intensity - Target intensity level (Low, Moderate, High)
 * @param oneRepMax - Optional 1RM for calculating actual weight
 * @returns Scaled prescription with weight (if 1RM known) and RPE guidance
 *
 * @example
 * const base = { sets: 4, reps: 8, restSeconds: 60 };
 * applyIntensityToWeighted(base, "High", 200);
 * // Returns: { sets: 5, reps: 7, restSeconds: 45, weight: 175, percentOf1RM: 88, rpeTarget: { min: 8, max: 9 } }
 */
export function applyIntensityToWeighted(
  prescription: WeightedPrescription,
  intensity: Intensity,
  oneRepMax?: number
): ScaledWeightedPrescription {
  const config = INTENSITY_CONFIG[intensity]
  const avgPercent = (config.oneRepMaxPercent.min + config.oneRepMaxPercent.max) / 2

  const scaledSets = Math.max(1, Math.round(prescription.sets * config.setsMultiplier))
  const scaledReps = Math.max(1, Math.round(prescription.reps * config.repsMultiplier))
  const scaledRest = Math.max(15, Math.round(prescription.restSeconds * config.restMultiplier))

  return {
    sets: scaledSets,
    reps: scaledReps,
    restSeconds: scaledRest,
    weight: oneRepMax ? Math.round(oneRepMax * avgPercent) : undefined,
    percentOf1RM: Math.round(avgPercent * 100),
    rpeTarget: config.rpeTarget,
  }
}

// ═══════════════════════════════════════════════════════════════════════════════
// BODYWEIGHT EXERCISE SCALING
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * Apply intensity scaling to a bodyweight exercise prescription.
 *
 * For bodyweight exercises, intensity is applied via TWO mechanisms:
 * 1. Reps/Duration Scaling - increase or decrease volume
 * 2. Progression Variant Selection - substitute with easier/harder variant
 */
export function applyIntensityToBodyweight(
  prescription: BodyweightPrescription,
  intensity: Intensity,
  baseExerciseSlug: string,
  exerciseProgressions?: ExerciseProgressions
): ScaledBodyweightPrescription {
  const config = INTENSITY_CONFIG[intensity]
  const bwConfig = BODYWEIGHT_INTENSITY_CONFIG[intensity]

  // Parse to determine if this is a duration or rep-based exercise
  const parsed = parseRepsString(prescription.reps)
  const multiplier =
    parsed?.unit === 'seconds' ? bwConfig.durationMultiplier : bwConfig.repsMultiplier

  // Scale the reps/duration
  const scaledReps = scaleRepsOrDuration(prescription.reps, multiplier)

  // Determine which exercise variant to use based on intensity
  let exerciseSlug: string
  switch (intensity) {
    case 'Low':
      exerciseSlug = exerciseProgressions?.easier ?? baseExerciseSlug
      break
    case 'Moderate':
      exerciseSlug = baseExerciseSlug
      break
    case 'High':
      exerciseSlug = exerciseProgressions?.harder ?? baseExerciseSlug
      break
  }

  return {
    exerciseSlug,
    isSubstituted: exerciseSlug !== baseExerciseSlug,
    reps: scaledReps,
    restSeconds: Math.max(15, Math.round(prescription.restSeconds * config.restMultiplier)),
    rpeTarget: config.rpeTarget,
  }
}

// ═══════════════════════════════════════════════════════════════════════════════
// 1RM CALCULATION UTILITIES
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * Calculate estimated 1RM using the Epley formula.
 * Formula: 1RM = weight × (1 + reps/30)
 */
export function calculateOneRepMax(weight: number, reps: number): number {
  if (reps <= 0 || weight <= 0) {
    return 0
  }

  if (reps === 1) {
    return weight
  }

  return Math.round(weight * (1 + reps / 30))
}

/**
 * Calculate target weight for a given percentage of 1RM.
 */
export function calculateTargetWeight(oneRepMax: number, percent: number): number {
  const targetWeight = oneRepMax * percent
  // Round to nearest 2.5 lbs (common weight increments)
  return Math.round(targetWeight / 2.5) * 2.5
}

// ═══════════════════════════════════════════════════════════════════════════════
// EXERCISE TYPE DETECTION
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * Determine if an exercise is bodyweight-only based on its equipment tags.
 */
export function isBodyweightExercise(equipment?: string[]): boolean {
  if (!equipment || equipment.length === 0) {
    return true
  }
  return equipment.length === 1 && equipment[0] === 'bodyweight'
}

/**
 * Get the average 1RM percentage for an intensity level.
 */
export function getAvgOneRepMaxPercent(intensity: Intensity): number {
  const config = INTENSITY_CONFIG[intensity]
  return (config.oneRepMaxPercent.min + config.oneRepMaxPercent.max) / 2
}

/**
 * Get the RPE target for an intensity level.
 */
export function getRpeTarget(intensity: Intensity): { min: number; max: number } {
  return INTENSITY_CONFIG[intensity].rpeTarget
}

// ═══════════════════════════════════════════════════════════════════════════════
// AGE & PHASE MODIFIER UTILITIES
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * Get the effective 1RM ceiling based on age group and phase.
 * Takes the minimum of the age ceiling and phase max to ensure safety.
 */
export function getEffectiveOneRepMaxCeiling(ageGroup: AgeGroup, phase: Phase): number {
  const ageRules = AGE_INTENSITY_RULES[ageGroup]
  const phaseRanges = PHASE_INTENSITY_RANGES[phase]
  return Math.min(ageRules.oneRepMaxCeiling, phaseRanges.max)
}

/**
 * Get the 1RM range for a given age group and phase.
 * Adjusts the phase range based on age ceiling.
 */
export function getOneRepMaxRange(ageGroup: AgeGroup, phase: Phase): { min: number; max: number } {
  const phaseRanges = PHASE_INTENSITY_RANGES[phase]
  const effectiveCeiling = getEffectiveOneRepMaxCeiling(ageGroup, phase)
  return {
    min: phaseRanges.min,
    max: effectiveCeiling,
  }
}

/**
 * Get the maximum intensity allowed for an age group.
 */
export function getMaxIntensityForAge(ageGroup: AgeGroup): Intensity {
  return AGE_INTENSITY_RULES[ageGroup].maxIntensity
}

/**
 * Cap the intensity based on age group restrictions.
 */
export function capIntensityForAge(intensity: Intensity, ageGroup: AgeGroup): Intensity {
  const maxIntensity = AGE_INTENSITY_RULES[ageGroup].maxIntensity

  // Intensity ordering: Low < Moderate < High
  const intensityOrder: Intensity[] = ['Low', 'Moderate', 'High']
  const requestedIndex = intensityOrder.indexOf(intensity)
  const maxIndex = intensityOrder.indexOf(maxIntensity)

  return intensityOrder[Math.min(requestedIndex, maxIndex)]
}

/**
 * Get the maximum sets allowed for an exercise based on age group.
 */
export function getMaxSetsForAge(ageGroup: AgeGroup): number {
  return AGE_INTENSITY_RULES[ageGroup].maxSetsPerExercise
}

/**
 * Apply all age-based modifiers to a prescription.
 */
export function applyAgeModifiers(
  prescription: {
    sets: number
    reps: string
    intensity?: Intensity
  },
  ageGroup: AgeGroup,
  phase: Phase
): {
  sets: number
  reps: string
  intensity: Intensity
  oneRepMaxRange: { min: number; max: number }
} {
  const ageRules = AGE_INTENSITY_RULES[ageGroup]
  const cappedIntensity = prescription.intensity
    ? capIntensityForAge(prescription.intensity, ageGroup)
    : 'Moderate'

  // Cap sets based on age
  const cappedSets = Math.min(prescription.sets, ageRules.maxSetsPerExercise)

  // Scale reps for younger athletes (they do more reps at lower weight)
  const scaledReps =
    ageRules.maxRepsMultiplier !== 1.0
      ? scaleRepsOrDuration(prescription.reps, ageRules.maxRepsMultiplier)
      : prescription.reps

  return {
    sets: cappedSets,
    reps: scaledReps,
    intensity: cappedIntensity,
    oneRepMaxRange: getOneRepMaxRange(ageGroup, phase),
  }
}

// ═══════════════════════════════════════════════════════════════════════════════
// CATEGORY-SPECIFIC INTENSITY FUNCTIONS
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * Tags that indicate a power/explosive exercise
 */
const POWER_TAGS = ['power', 'explosive', 'plyometric', 'reactive']
const PRIMARY_LOADED_EQUIPMENT = ['barbell', 'trap_bar']
const PRIMARY_LOADED_TAGS = ['compound', 'squat', 'hinge', 'push', 'bilateral']
const UNILATERAL_TAGS = ['unilateral', 'single_leg']
const ANTI_ROTATION_TAGS = ['anti_rotation', 'dynamic']
const UPPER_BODY_ACCESSORY_TAGS = ['upper_body', 'push', 'pull']
const CORE_ACCESSORY_TAGS = ['core', 'anti_extension', 'anti_lateral_flexion', 'hip_flexor']
const MOBILITY_RECOVERY_TAGS = ['mobility', 'cooldown', 'warmup']
const POWER_CONDITIONING_TAGS = [
  'carry',
  'conditioning',
  'power',
  'explosive',
  'plyometric',
  'reactive',
]
const PRIMARY_LOADED_REPS_BY_PHASE: Record<Phase, number> = {
  GPP: 10,
  SPP: 8,
  SSP: 6,
}
const PRIMARY_LOADED_SETS_BY_EXPERIENCE: Record<ExperienceBucket, number> = {
  '0-1': 3,
  '2-5': 4,
  '6+': 4,
}
/** A first-year athlete's (0–1 years) %1RM on main lifts; 14–17s start Build at YOUTH_START_PRIMARY_PERCENT. */
export const FIRST_YEAR_PRIMARY_PERCENT = 0.65

const PRIMARY_LOADED_PERCENT_BY_PHASE: Record<'general' | 'max_strength', Record<Phase, number>> = {
  general: {
    GPP: 0.65,
    SPP: 0.7,
    SSP: 0.75,
  },
  max_strength: {
    GPP: 0.65,
    SPP: 0.75,
    SSP: 0.8,
  },
}
const UNILATERAL_REPS_BY_PHASE: Record<Phase, number> = {
  GPP: 8,
  SPP: 8,
  SSP: 6,
}
const ANTI_ROTATION_SETS_BY_EXPERIENCE: Record<ExperienceBucket, number> = {
  '0-1': 3,
  '2-5': 4,
  '6+': 4,
}
const ANTI_ROTATION_REPS_BY_PHASE: Record<Phase, string> = {
  GPP: '6 steps',
  SPP: '6 steps',
  SSP: '6 steps',
}
const UPPER_BODY_ACCESSORY_SETS_BY_EXPERIENCE: Record<ExperienceBucket, number> = {
  '0-1': 3,
  '2-5': 4,
  '6+': 4,
}
const UPPER_BODY_ACCESSORY_REPS_BY_PHASE: Record<Phase, number> = {
  GPP: 8,
  SPP: 8,
  SSP: 6,
}
const CORE_ACCESSORY_REPS_BY_PHASE: Record<Phase, number> = {
  GPP: 8,
  SPP: 8,
  SSP: 6,
}
const POWER_CONDITIONING_SETS_BY_EXPERIENCE: Record<ExperienceBucket, number> = {
  '0-1': 3,
  '2-5': 4,
  '6+': 4,
}
const POWER_CONDITIONING_REPS_BY_PHASE: Record<Phase, number> = {
  GPP: 6,
  SPP: 6,
  SSP: 6,
}

/**
 * Convert years of experience to an experience bucket.
 */
export function getExperienceBucket(yearsOfExperience: number): ExperienceBucket {
  if (yearsOfExperience <= 1) return '0-1'
  if (yearsOfExperience <= 5) return '2-5'
  return '6+'
}

/**
 * Calculate the exact value from a range given a position.
 *
 * @param range - The min/max range
 * @param position - The position within the range
 * @returns The calculated value
 */
export function getValueFromPosition(range: ParameterRange, position: PositionType): number {
  const { min, max } = range
  const spread = max - min

  switch (position) {
    case 'lowest':
      return min
    case 'lowest_plus_1':
      return min + 1
    case 'lowest_plus_2':
      return min + 2
    case 'second_lowest':
      return min + 1
    case 'middle':
      return Math.round((min + max) / 2)
    case 'max_minus_2':
      return Math.max(min, max - 2)
    case 'max_minus_1':
      return Math.max(min, max - 1)
    case 'max':
      return max
    default:
      return Math.round((min + max) / 2)
  }
}

/**
 * Determine the exercise focus type based on tags and equipment.
 *
 * @param tags - Exercise tags
 * @param equipment - Exercise equipment
 * @returns The exercise focus type (strength, power, or bodyweight)
 */
export function getExerciseFocus(tags?: string[], equipment?: string[]): ExerciseFocus {
  // Check for power/explosive tags
  if (tags?.some((tag) => POWER_TAGS.includes(tag.toLowerCase()))) {
    return 'power'
  }

  // Check if bodyweight
  if (isBodyweightExercise(equipment)) {
    return 'bodyweight'
  }

  // Default to strength
  return 'strength'
}

/**
 * Distinguish primary loaded lifts from generic weighted strength work.
 *
 * This keeps the general category matrix for accessories while allowing more
 * conservative, easier-to-reason-about guardrails for the highest-load lifts.
 */
export function getExercisePrescriptionProfile(
  exerciseFocus: ExerciseFocus,
  tags?: string[],
  equipment?: string[]
): ExercisePrescriptionProfile {
  const normalizedTags = (tags ?? []).map((tag) => tag.toLowerCase())
  const normalizedEquipment = (equipment ?? []).map((item) => item.toLowerCase())

  const usesPrimaryImplement = normalizedEquipment.some((item) =>
    PRIMARY_LOADED_EQUIPMENT.includes(item)
  )
  const matchesPrimaryPattern = normalizedTags.some((tag) => PRIMARY_LOADED_TAGS.includes(tag))
  const isUnilateralAccessory = normalizedTags.some((tag) => UNILATERAL_TAGS.includes(tag))
  const isAntiRotationDrill = normalizedTags.includes('anti_rotation')
  const isDynamicAntiRotation =
    isAntiRotationDrill && normalizedTags.some((tag) => ANTI_ROTATION_TAGS.includes(tag))
  const isMobilityRecovery = normalizedTags.some((tag) => MOBILITY_RECOVERY_TAGS.includes(tag))
  const isUpperBodyAccessory =
    normalizedTags.includes('upper_body') &&
    normalizedTags.some((tag) => UPPER_BODY_ACCESSORY_TAGS.includes(tag))
  const isCoreAccessory =
    normalizedTags.includes('core') &&
    normalizedTags.some((tag) => CORE_ACCESSORY_TAGS.includes(tag))
  const isPowerConditioning =
    exerciseFocus === 'power' || normalizedTags.some((tag) => POWER_CONDITIONING_TAGS.includes(tag))

  if (isMobilityRecovery) {
    return 'mobility_recovery'
  }

  if (usesPrimaryImplement && matchesPrimaryPattern) {
    return 'primary_loaded_lift'
  }

  if (isPowerConditioning) {
    return 'power_conditioning'
  }

  if (isUnilateralAccessory) {
    return 'unilateral_accessory'
  }

  if (isDynamicAntiRotation) {
    return 'anti_rotation'
  }

  if (isUpperBodyAccessory) {
    return 'upper_body_accessory'
  }

  if (isCoreAccessory) {
    return 'core_accessory'
  }

  if (exerciseFocus === 'bodyweight') {
    return 'bodyweight'
  }

  return 'general_strength'
}

function getPrimaryLoadedLiftParameters(
  categoryId: CategoryId,
  phase: Phase,
  ageGroup: AgeGroup,
  experienceBucket: ExperienceBucket,
  config: CategoryPhaseConfig
): ScaledCategoryParameters {
  const safetyConstraints = AGE_SAFETY_CONSTRAINTS[ageGroup]
  const intensityTrack = categoryId === 4 || categoryId === 6 ? 'max_strength' : 'general'
  const phaseTargetPercent = PRIMARY_LOADED_PERCENT_BY_PHASE[intensityTrack][phase]
  const targetPercent = Math.min(
    experienceBucket === '0-1' ? FIRST_YEAR_PRIMARY_PERCENT : phaseTargetPercent,
    safetyConstraints.oneRepMaxCeiling
  )

  return {
    oneRepMaxPercent: {
      min: targetPercent,
      max: targetPercent,
    },
    sets: PRIMARY_LOADED_SETS_BY_EXPERIENCE[experienceBucket],
    reps: PRIMARY_LOADED_REPS_BY_PHASE[phase],
    restSeconds: config.restSeconds.strength,
    tempo: config.tempo,
    rpe: config.rpe,
  }
}

function getUnilateralAccessoryParameters(
  ageGroup: AgeGroup,
  phase: Phase,
  config: CategoryPhaseConfig
): ScaledCategoryParameters {
  const safetyConstraints = AGE_SAFETY_CONSTRAINTS[ageGroup]
  const oneRepMaxRange = config.oneRepMaxPercent.strength

  return {
    oneRepMaxPercent: {
      min: Math.min(oneRepMaxRange.min, safetyConstraints.oneRepMaxCeiling),
      max: Math.min(oneRepMaxRange.max, safetyConstraints.oneRepMaxCeiling),
    },
    sets: 3,
    reps: UNILATERAL_REPS_BY_PHASE[phase],
    restSeconds: config.restSeconds.strength,
    tempo: config.tempo,
    rpe: config.rpe,
  }
}

function getAntiRotationParameters(
  ageGroup: AgeGroup,
  phase: Phase,
  experienceBucket: ExperienceBucket,
  config: CategoryPhaseConfig
): ScaledCategoryParameters {
  const safetyConstraints = AGE_SAFETY_CONSTRAINTS[ageGroup]
  const oneRepMaxRange = config.oneRepMaxPercent.strength

  return {
    oneRepMaxPercent: {
      min: Math.min(oneRepMaxRange.min, safetyConstraints.oneRepMaxCeiling),
      max: Math.min(oneRepMaxRange.max, safetyConstraints.oneRepMaxCeiling),
    },
    sets: ANTI_ROTATION_SETS_BY_EXPERIENCE[experienceBucket],
    reps: ANTI_ROTATION_REPS_BY_PHASE[phase],
    restSeconds: config.restSeconds.strength,
    tempo: config.tempo,
    rpe: config.rpe,
  }
}

function getUpperBodyAccessoryParameters(
  ageGroup: AgeGroup,
  phase: Phase,
  experienceBucket: ExperienceBucket,
  config: CategoryPhaseConfig
): ScaledCategoryParameters {
  const safetyConstraints = AGE_SAFETY_CONSTRAINTS[ageGroup]
  const oneRepMaxRange = config.oneRepMaxPercent.strength

  return {
    oneRepMaxPercent: {
      min: Math.min(oneRepMaxRange.min, safetyConstraints.oneRepMaxCeiling),
      max: Math.min(oneRepMaxRange.max, safetyConstraints.oneRepMaxCeiling),
    },
    sets: UPPER_BODY_ACCESSORY_SETS_BY_EXPERIENCE[experienceBucket],
    reps: UPPER_BODY_ACCESSORY_REPS_BY_PHASE[phase],
    restSeconds: config.restSeconds.strength,
    tempo: config.tempo,
    rpe: config.rpe,
  }
}

function getCoreAccessoryParameters(
  ageGroup: AgeGroup,
  phase: Phase,
  config: CategoryPhaseConfig
): ScaledCategoryParameters {
  const safetyConstraints = AGE_SAFETY_CONSTRAINTS[ageGroup]
  const oneRepMaxRange = config.oneRepMaxPercent.strength

  return {
    oneRepMaxPercent: {
      min: Math.min(oneRepMaxRange.min, safetyConstraints.oneRepMaxCeiling),
      max: Math.min(oneRepMaxRange.max, safetyConstraints.oneRepMaxCeiling),
    },
    sets: 3,
    reps: CORE_ACCESSORY_REPS_BY_PHASE[phase],
    restSeconds: config.restSeconds.strength,
    tempo: config.tempo,
    rpe: config.rpe,
  }
}

function getMobilityRecoveryParameters(): ScaledCategoryParameters {
  return {
    oneRepMaxPercent: { min: 0, max: 0 },
    sets: 1,
    reps: '30s each side',
    restSeconds: 30,
    tempo: { eccentric: 2, isometric: 0, concentric: 2 },
    rpe: { min: 2, max: 3 },
  }
}

function getPowerConditioningParameters(
  ageGroup: AgeGroup,
  phase: Phase,
  experienceBucket: ExperienceBucket,
  config: CategoryPhaseConfig
): ScaledCategoryParameters {
  const safetyConstraints = AGE_SAFETY_CONSTRAINTS[ageGroup]
  const oneRepMaxRange = config.oneRepMaxPercent.power

  return {
    oneRepMaxPercent: {
      min: Math.min(oneRepMaxRange.min, safetyConstraints.oneRepMaxCeiling),
      max: Math.min(oneRepMaxRange.max, safetyConstraints.oneRepMaxCeiling),
    },
    sets: POWER_CONDITIONING_SETS_BY_EXPERIENCE[experienceBucket],
    reps: POWER_CONDITIONING_REPS_BY_PHASE[phase],
    restSeconds: config.restSeconds.power,
    tempo: config.tempo,
    rpe: config.rpe,
  }
}

/**
 * Get exercise parameters based on category, phase, age, and experience.
 *
 * This is the main function for the category-specific intensity system.
 * It calculates the appropriate sets, reps, rest, tempo, RPE, and 1RM%
 * based on the athlete's profile.
 *
 * @param categoryId - Training category (1-7)
 * @param phase - Training phase (GPP, SPP, SSP)
 * @param ageGroup - Athlete's age group
 * @param yearsOfExperience - Years of training experience
 * @param exerciseFocus - Type of exercise (strength, power, bodyweight)
 * @returns Scaled parameters for the exercise
 */
export function getCategoryExerciseParameters(
  categoryId: CategoryId,
  phase: Phase,
  ageGroup: AgeGroup,
  yearsOfExperience: number,
  exerciseFocus: ExerciseFocus,
  exerciseTags?: string[],
  exerciseEquipment?: string[]
): ScaledCategoryParameters {
  const config = CATEGORY_PHASE_CONFIG[categoryId][phase]
  const expBucket = getExperienceBucket(yearsOfExperience)
  const ageExpModifier = AGE_EXPERIENCE_MATRIX[ageGroup][expBucket]
  const safetyConstraints = AGE_SAFETY_CONSTRAINTS[ageGroup]
  const prescriptionProfile = getExercisePrescriptionProfile(
    exerciseFocus,
    exerciseTags,
    exerciseEquipment
  )

  if (prescriptionProfile === 'primary_loaded_lift') {
    return getPrimaryLoadedLiftParameters(categoryId, phase, ageGroup, expBucket, config)
  }

  if (prescriptionProfile === 'unilateral_accessory') {
    return getUnilateralAccessoryParameters(ageGroup, phase, config)
  }

  if (prescriptionProfile === 'anti_rotation') {
    return getAntiRotationParameters(ageGroup, phase, expBucket, config)
  }

  if (prescriptionProfile === 'upper_body_accessory') {
    return getUpperBodyAccessoryParameters(ageGroup, phase, expBucket, config)
  }

  if (prescriptionProfile === 'core_accessory') {
    return getCoreAccessoryParameters(ageGroup, phase, config)
  }

  if (prescriptionProfile === 'mobility_recovery') {
    return getMobilityRecoveryParameters()
  }

  if (prescriptionProfile === 'power_conditioning') {
    return getPowerConditioningParameters(ageGroup, phase, expBucket, config)
  }

  // Determine which config values to use based on exercise focus
  const focusKey = exerciseFocus === 'power' ? 'power' : 'strength'

  // Calculate sets from range using age+experience position
  let sets = getValueFromPosition(config.sets, ageExpModifier.setsPosition)

  // Apply age safety cap if applicable
  if (safetyConstraints.maxSets !== null) {
    sets = Math.min(sets, safetyConstraints.maxSets)
  }

  // Calculate reps from range using age+experience position
  const repsRange = config.reps[focusKey]
  const reps = getValueFromPosition(repsRange, ageExpModifier.repsPosition)

  // Get rest seconds based on exercise focus
  const restSeconds = config.restSeconds[focusKey]

  // Calculate 1RM% range with age safety ceiling applied
  const oneRepMaxRange = config.oneRepMaxPercent[focusKey]
  const cappedOneRepMaxPercent: ParameterRange = {
    min: Math.min(oneRepMaxRange.min, safetyConstraints.oneRepMaxCeiling),
    max: Math.min(oneRepMaxRange.max, safetyConstraints.oneRepMaxCeiling),
  }

  return {
    oneRepMaxPercent: cappedOneRepMaxPercent,
    sets,
    reps,
    restSeconds,
    tempo: config.tempo,
    rpe: config.rpe,
  }
}

// ═══════════════════════════════════════════════════════════════════════════════
// EXERCISE DOSE (dose version 2)
// ═══════════════════════════════════════════════════════════════════════════════
//
// `getExerciseDose` decides every dose an athlete sees for a main exercise:
// preview, session start, execution, resume, review and the duration estimate
// all read it through `prescribeTemplateExercise`. Templates choose exercises
// and their order; they carry no dose the athlete sees.
//
// `getCategoryExerciseParameters` above is dose version 1. It stays only so a
// session started before version 2 keeps the dose it started with: never
// change it, and never call it for anything new.

/** The dose version new sessions record in their scaling snapshot. */
export const CURRENT_DOSE_VERSION = 2

/**
 * The only lifts that show a %1RM and a target load: barbell lifts with a
 * meaningful one-rep max. Everything else shows effort (RPE).
 */
export const PERCENT_1RM_LIFTS: ReadonlySet<string> = new Set([
  'back_squat',
  'bench_press',
  'trap_bar_deadlift',
  'front_squat',
  'romanian_deadlift',
  'conventional_deadlift',
  'hip_thrust',
  'overhead_press',
  'push_press',
  'close_grip_bench_press',
  'incline_bench_press',
  'landmine_press',
])

/**
 * What kind of work an exercise is, which decides its dose's shape: unit,
 * rest floor, tempo and whether it carries a %1RM.
 * - primary_lift: a PERCENT_1RM_LIFTS lift. %1RM, rest ≥ 2 min.
 * - loaded_lift: any other barbell or trap-bar squat, hinge or press. The
 *   main-lift sets and reps with effort (RPE) instead of %, rest ≥ 2 min.
 * - explosive: jumps, throws, ballistic lifts. Reps, explosive tempo, rest ≥ 2 min.
 * - sprint: meters, rest ≥ 2 min.
 * - carry: meters, short rest.
 * - conditioning: meters or seconds (see CONDITIONING_UNITS), short rest; the
 *   machines and their Home stand-ins are timed intervals (CONDITIONING_INTERVALS).
 * - hold: seconds.
 * - per_side: reps each side (anti-rotation and coordination core work).
 * - walking: steps.
 * - unilateral, upper_accessory, core, bodyweight, general_strength: reps.
 * - mobility: one easy set of 30 s each side.
 */
export type DoseKind =
  | 'primary_lift'
  | 'loaded_lift'
  | 'explosive'
  | 'sprint'
  | 'carry'
  | 'conditioning'
  | 'hold'
  | 'per_side'
  | 'walking'
  | 'unilateral'
  | 'upper_accessory'
  | 'core'
  | 'bodyweight'
  | 'general_strength'
  | 'mobility'

/**
 * Exercises whose tags would put them in the wrong kind. Explicit data wins
 * over tags: a `mobility` or `warmup` tag on a strength move, a `power` tag on
 * a controlled one, a `conditioning` tag on a walking drill.
 */
export const DOSE_KIND_BY_SLUG: Readonly<Record<string, DoseKind>> = {
  // Strength moves tagged mobility: main work gets a strength dose
  lateral_lunge: 'unilateral',
  cossack_squat: 'unilateral',
  // A two-leg squat holding a support, tagged mobility: reps, not a hold
  assisted_squat: 'bodyweight',
  // Core drills tagged warmup: main work gets a core dose, reps each side
  dead_bug: 'per_side',
  dead_bug_with_reach: 'per_side',
  bird_dog: 'per_side',
  bird_dog_crunch: 'per_side',
  bird_dog_band: 'per_side',
  glute_bridge_march: 'per_side',
  core_bicycle: 'core',
  // Anti-rotation done as reps each side, not steps
  pallof_press: 'per_side',
  pallof_press_march: 'per_side',
  plank_shoulder_taps: 'per_side',
  // Rotational core work tagged power: controlled reps each side, not throws
  band_woodchop: 'per_side',
  cable_woodchop: 'per_side',
  low_high_woodchop: 'per_side',
  // Pressing and rowing tagged power: loaded strength reps
  kroc_row: 'unilateral',
  sa_rotational_bench_press: 'unilateral',
  // A light machine lift: the accessory dose, not a main lift's sets
  hamstring_curl: 'upper_accessory',
  // Dips down and back up from a side plank: reps each side, not a hold
  side_plank_hip_dip: 'per_side',
  // Walking drills count steps
  walking_lunge: 'walking',
  // Conditioning tagged explosive
  burpee: 'conditioning',
  // A warm-up drill that stands in for a conditioning machine at Home
  high_knees: 'conditioning',
  // Plyometrics without a power tag
  deceleration_skater_jump: 'explosive',
  // Ballistic hinge tagged conditioning
  kettlebell_swing: 'explosive',
  med_ball_slam: 'explosive',
  rotational_med_ball_slam: 'explosive',
  // "Rotate torso side to side with control": controlled reps each side
  kneeling_med_ball_rotation: 'per_side',
}

/** Distance or time for conditioning work, by slug. Anything else is reps. */
const CONDITIONING_UNITS: Readonly<Record<string, string>> = {
  sled_push: '20 m',
  sled_pull: '20 m',
  tank_push: '20 m',
  tank_pull: '20 m',
  bear_crawl: '10 m',
  reverse_bear_crawl: '10 m',
  mountain_climbers: '30s',
  squat_thrust: '30s',
  bicycle_crunch: '30s',
  aggressive_dribble: '30s',
}

/** Day 3 uses the existing set logger. One set is one timed effort. */
export const CONDITIONING_NOTE = 'Conditioning'
/** Marks a day's last row, the stretch after the lifts. */
export const COOLDOWN_NOTE = 'Cooldown'
export const CONDITIONING_INTERVALS: Readonly<
  Record<Phase, { workSeconds: number; rpe: ParameterRange }>
> = {
  GPP: { workSeconds: 30, rpe: { min: 6, max: 7 } },
  SPP: { workSeconds: 20, rpe: { min: 7, max: 7 } },
  SSP: { workSeconds: 15, rpe: { min: 7, max: 8 } },
}

// Mountain climbers and squat thrusts also replace lifts on other days.
// Those rows keep the fixed 30s above, even in a session already in progress.
export const CONDITIONING_MACHINES: ReadonlySet<string> = new Set(['air_bike', 'rower', 'ski_erg'])
const INTERVAL_CONDITIONING = new Set([...CONDITIONING_MACHINES, 'high_knees'])

/** Distance per set for carries and sprints. */
const CARRY_DISTANCE = '20 m'
const SPRINT_DISTANCE = '20 m'
/** Seconds per set for holds. */
const HOLD_SECONDS = 30

/** Rest floor for main barbell lifts and explosive work (ACSM 2009: at least 2–3 min). */
export const HEAVY_AND_EXPLOSIVE_MIN_REST_SECONDS = 120
/** Novices (0–1 years, one year included) do at most this many sets of anything (ACSM 2009: 1–3). */
export const NOVICE_MAX_SETS = 3
/**
 * A 14–17 athlete in their first year starts lighter: through Build (GPP) they
 * do at most this many sets of anything, with main lifts at this share of 1RM.
 * From Train on they get the same dose as every other first-year athlete.
 */
export const YOUTH_START_MAX_SETS = 2
export const YOUTH_START_PRIMARY_PERCENT = 0.6

/**
 * Nordic curls lower the whole body on the hamstrings, so they are dosed as
 * hard eccentric work in every category and phase: few reps and a full rest,
 * not the category matrix's 11-13 reps on 30 seconds.
 */
const NORDIC_CURLS: ReadonlySet<string> = new Set(['nordic_curl', 'band_assisted_nordic_curl'])
/** Heavy and explosive lifts and Nordic curls rest two minutes or more. */
export const needsFullRest = (exercise: { slug: string; tags?: string[]; equipment?: string[] }) =>
  needsLongRest(getDoseKind(exercise)) || NORDIC_CURLS.has(exercise.slug)
export const NORDIC_SETS = 3
export const NORDIC_REPS = 6

/** Move as fast as possible: shown for jumps, throws, sprints and ballistic lifts. */
export const EXPLOSIVE_TEMPO: Tempo = { eccentric: 'x', isometric: 'x', concentric: 'x' }

function hasAnyTag(tags: readonly string[], wanted: readonly string[]): boolean {
  return tags.some((tag) => wanted.includes(tag))
}

/** An exercise's dose kind, from explicit data first and its tags second. */
export function getDoseKind(exercise: {
  slug?: string
  tags?: string[]
  equipment?: string[]
}): DoseKind {
  const slug = exercise.slug ?? ''
  const explicit = DOSE_KIND_BY_SLUG[slug]
  if (explicit) return explicit
  if (PERCENT_1RM_LIFTS.has(slug)) return 'primary_lift'

  const tags = (exercise.tags ?? []).map((tag) => tag.toLowerCase())
  if (tags.includes('carry')) return 'carry'
  if (slug.includes('sprint')) return 'sprint'
  if (tags.includes('isometric') || slug.includes('plank')) return 'hold'
  // A throw or jump drilled in the warm-up is still a throw or jump as main work
  const explosive = hasAnyTag(tags, ['plyometric', 'explosive'])
  if (hasAnyTag(tags, ['mobility', 'cooldown', 'foam_rolling'])) return 'mobility'
  if (tags.includes('warmup') && !explosive) return 'mobility'
  if (hasAnyTag(tags, ['plyometric', 'explosive', 'reactive', 'power'])) return 'explosive'
  if (tags.includes('conditioning')) return 'conditioning'
  if (slug.startsWith('walking_')) return 'walking'

  const focus = getExerciseFocus(exercise.tags, exercise.equipment)
  switch (getExercisePrescriptionProfile(focus, exercise.tags, exercise.equipment)) {
    case 'unilateral_accessory':
      return 'unilateral'
    case 'anti_rotation':
      return 'per_side'
    case 'upper_body_accessory':
      return 'upper_accessory'
    case 'core_accessory':
      return 'core'
    case 'bodyweight':
      return 'bodyweight'
    case 'primary_loaded_lift':
      return 'loaded_lift'
    default:
      return 'general_strength'
  }
}

/**
 * True when a set of this exercise is counted in repetitions, so its count
 * times its load is lifted work: an estimated max may come from it. Carries,
 * sprints, holds, walking drills, mobility and conditioning done for distance
 * or time count something else.
 */
export function countsLiftedReps(exercise: {
  slug: string
  tags: string[]
  equipment?: string[]
}): boolean {
  const kind = getDoseKind(exercise)
  if (kind === 'conditioning')
    return !(exercise.slug in CONDITIONING_UNITS) && !INTERVAL_CONDITIONING.has(exercise.slug)
  return !(
    kind === 'carry' ||
    kind === 'sprint' ||
    kind === 'hold' ||
    kind === 'walking' ||
    kind === 'mobility'
  )
}

/** True for doses that rest at least HEAVY_AND_EXPLOSIVE_MIN_REST_SECONDS. */
export function needsLongRest(kind: DoseKind): boolean {
  return (
    kind === 'primary_lift' || kind === 'loaded_lift' || kind === 'explosive' || kind === 'sprint'
  )
}

/** A dose as the athlete sees it. `reps` carries its unit: "8", "8 each side", "30s", "20 m", "12 steps". */
export interface ExerciseDose {
  kind: DoseKind
  sets: number
  reps: string
  restSeconds: number
  /** Null where a tempo means nothing: holds, carries, sprints, conditioning, mobility. */
  tempo: Tempo | null
  rpe: ParameterRange
  /** Share of 1RM, 0–1. Only PERCENT_1RM_LIFTS have one. */
  oneRepMaxPercent: number | null
}

const isSideExercise = (slug: string, tags: readonly string[]) =>
  slug.includes('side') ||
  slug.includes('single_arm') ||
  hasAnyTag(tags, ['single_arm', 'anti_lateral_flexion'])

/**
 * The dose for one main exercise, for one athlete (dose version 2).
 *
 * Starts from the category/phase matrix and the per-profile tables above,
 * then applies the rules that make the dose possible to follow:
 * - novices (0–1 years) do at most NOVICE_MAX_SETS sets;
 * - 14–17 novices do at most YOUTH_START_MAX_SETS sets in GPP, main lifts at
 *   YOUTH_START_PRIMARY_PERCENT;
 * - Nordic curls are NORDIC_SETS × NORDIC_REPS at every level;
 * - primary lifts, explosive work, sprints and Nordic curls rest at least 2 minutes;
 * - only PERCENT_1RM_LIFTS carry a %1RM;
 * - holds stay in seconds, carries and sprints in meters, walking drills in steps;
 * - explosive work carries an explosive tempo.
 */
/** These drills stay one-sided even on older rows with no instructions. */
const ONE_SIDED_MOBILITY: ReadonlySet<string> = new Set([
  'worlds_greatest_stretch',
  '90_90_hip_stretch',
  'hip_flexor_stretch',
  'thoracic_rotation',
])
/**
 * Drills whose instructions mention a side but whose time is for both: the
 * scorpion stretch alternates every rep, and these two rolls start with both
 * legs (crossing one over only adds pressure).
 */
const BOTH_SIDES_MOBILITY: ReadonlySet<string> = new Set([
  'scorpion_stretch',
  'foam_roll_hamstrings',
  'foam_roll_calves',
])
/** Instructions that work one side, then the other. Alternating every rep or step is not. */
const ONE_SIDE_AT_A_TIME =
  /\b(switch|each side|other side|per (ankle|leg|arm|side)|one (leg|arm|ankle)|on your side|cross one leg)\b/i

/** True when a mobility drill works one side at a time, so its time is per side. */
export function mobilityIsOneSided(exercise: { slug?: string; instructions?: string }): boolean {
  const slug = exercise.slug ?? ''
  if (ONE_SIDED_MOBILITY.has(slug)) return true
  // Walking drills alternate legs with every step
  if (slug.startsWith('walking_') || BOTH_SIDES_MOBILITY.has(slug)) return false
  return ONE_SIDE_AT_A_TIME.test(exercise.instructions ?? '')
}

/** A count of seconds the instructions give ("lower for 3-5 seconds"), or a landing to stick. */
const WRITTEN_TIMING =
  /\b\d+(?:\s*[-–]\s*\d+)?\s*(?:secs?|seconds?)\b|\bstick (?:it|each landing|the landing)\b/i
/** A lowering the instructions ask to be slow or controlled (not Kroc Row's "controlled body English"). */
const CONTROLLED_LOWERING = /\bslow(?:ly)?\b|\bcontrol(?!led body English)/i

/**
 * True when a generic tempo would contradict the exercise's own instructions,
 * which then stand alone: they time the movement themselves (a landing stuck
 * for 2 seconds, a 3-5 second lowering, a 2 second hold at the top), it is an
 * eccentric exercise, or they ask for a slow or controlled lowering that an
 * "x" (as fast as possible) eccentric would overrule.
 */
export function instructionsTimeTheMovement(
  tempo: Tempo,
  exercise: { tags?: string[]; instructions?: string }
): boolean {
  const text = exercise.instructions ?? ''
  if (WRITTEN_TIMING.test(text)) return true
  if ((exercise.tags ?? []).includes('eccentric')) return true
  return tempo.eccentric === 'x' && CONTROLLED_LOWERING.test(text)
}

export function getExerciseDose(input: {
  conditioningBlock?: boolean
  categoryId: CategoryId
  phase: Phase
  ageGroup: AgeGroup
  yearsOfExperience: number
  exercise: { slug?: string; tags?: string[]; equipment?: string[]; instructions?: string }
}): ExerciseDose {
  const { categoryId, phase, ageGroup, yearsOfExperience, exercise } = input
  const config = CATEGORY_PHASE_CONFIG[categoryId][phase]
  const bucket = getExperienceBucket(yearsOfExperience)
  const slug = exercise.slug ?? ''
  const tags = (exercise.tags ?? []).map((tag) => tag.toLowerCase())
  const kind = getDoseKind(exercise)
  const focus = getExerciseFocus(exercise.tags, exercise.equipment)
  const coreReps = CORE_ACCESSORY_REPS_BY_PHASE[phase]

  let base: ScaledCategoryParameters
  let reps: string
  let tempo: Tempo | null = config.tempo
  switch (kind) {
    case 'primary_lift':
    case 'loaded_lift':
      base = getPrimaryLoadedLiftParameters(categoryId, phase, ageGroup, bucket, config)
      reps = String(base.reps)
      if (tags.includes('explosive')) tempo = EXPLOSIVE_TEMPO
      break
    case 'explosive':
      base = getPowerConditioningParameters(ageGroup, phase, bucket, config)
      reps = String(base.reps)
      tempo = EXPLOSIVE_TEMPO
      break
    case 'sprint':
      base = getPowerConditioningParameters(ageGroup, phase, bucket, config)
      reps = SPRINT_DISTANCE
      tempo = null
      break
    case 'carry':
      base = getPowerConditioningParameters(ageGroup, phase, bucket, config)
      reps = CARRY_DISTANCE
      tempo = null
      break
    case 'conditioning': {
      base = getPowerConditioningParameters(ageGroup, phase, bucket, config)
      reps = CONDITIONING_UNITS[slug] ?? String(base.reps)
      if (input.conditioningBlock || INTERVAL_CONDITIONING.has(slug)) {
        const interval = CONDITIONING_INTERVALS[phase]
        // Keep the existing set caps, weekly deload and category-specific rest.
        base = { ...base, rpe: bucket === '0-1' ? { min: 6, max: 7 } : interval.rpe }
        reps = `${interval.workSeconds}s`
      }
      tempo = null
      break
    }
    case 'hold':
      base = getCoreAccessoryParameters(ageGroup, phase, config)
      reps = isSideExercise(slug, tags) ? `${HOLD_SECONDS}s each side` : `${HOLD_SECONDS}s`
      tempo = null
      break
    case 'per_side':
      base = getAntiRotationParameters(ageGroup, phase, bucket, config)
      reps = `${coreReps} each side`
      break
    case 'walking':
      base = getUnilateralAccessoryParameters(ageGroup, phase, config)
      reps = `${UNILATERAL_REPS_BY_PHASE[phase] * 2} steps`
      break
    case 'unilateral':
      base = getUnilateralAccessoryParameters(ageGroup, phase, config)
      reps = String(base.reps)
      break
    case 'upper_accessory':
      base = getUpperBodyAccessoryParameters(ageGroup, phase, bucket, config)
      reps = String(base.reps)
      break
    case 'core':
      base = getCoreAccessoryParameters(ageGroup, phase, config)
      reps = String(base.reps)
      break
    case 'mobility':
      base = getMobilityRecoveryParameters()
      // Each side only for a drill that works one side at a time: Cat-Cow
      // works both at once, so "each side" would ask for, and time, twice
      reps = mobilityIsOneSided(exercise)
        ? String(base.reps)
        : String(base.reps).replace(/\s*each side$/, '')
      tempo = null
      break
    case 'bodyweight':
    case 'general_strength':
      base = getCategoryExerciseParameters(
        categoryId,
        phase,
        ageGroup,
        yearsOfExperience,
        focus === 'power' ? 'strength' : focus
      )
      reps = String(base.reps)
      break
  }

  // The exercise's own written timing stands over a generic tempo
  if (tempo && instructionsTimeTheMovement(tempo, exercise)) tempo = null

  const isNordic = NORDIC_CURLS.has(slug)
  if (isNordic) reps = String(NORDIC_REPS)

  const youthStart = ageGroup === '14-17' && bucket === '0-1' && phase === 'GPP'
  const maxSets = youthStart
    ? YOUTH_START_MAX_SETS
    : bucket === '0-1'
      ? NOVICE_MAX_SETS
      : Number.POSITIVE_INFINITY
  const sets = Math.min(isNordic ? NORDIC_SETS : base.sets, maxSets)
  const oneRepMaxPercent = youthStart
    ? Math.min(base.oneRepMaxPercent.max, YOUTH_START_PRIMARY_PERCENT)
    : base.oneRepMaxPercent.max
  const restSeconds =
    needsLongRest(kind) || isNordic
      ? Math.max(base.restSeconds, HEAVY_AND_EXPLOSIVE_MIN_REST_SECONDS)
      : base.restSeconds

  return {
    kind,
    sets,
    reps,
    restSeconds,
    tempo,
    rpe: base.rpe,
    oneRepMaxPercent: kind === 'primary_lift' ? oneRepMaxPercent : null,
  }
}

/** The lowest and highest %1RM a main lift gets in a phase, for athletes past their first year. */
export function primaryLiftLoadRange(phase: Phase): ParameterRange {
  const loads = Object.values(PRIMARY_LOADED_PERCENT_BY_PHASE).map((track) => track[phase])
  return { min: Math.min(...loads), max: Math.max(...loads) }
}

/** A main lift's dose in a phase, for an experienced athlete: the Training Science worked example. */
export function primaryLiftExample(phase: Phase): { sets: number; reps: number; percent: number } {
  return {
    sets: PRIMARY_LOADED_SETS_BY_EXPERIENCE['2-5'],
    reps: PRIMARY_LOADED_REPS_BY_PHASE[phase],
    percent: PRIMARY_LOADED_PERCENT_BY_PHASE.general[phase],
  }
}

// ═══════════════════════════════════════════════════════════════════════════════
// PRESCRIBING A TEMPLATE EXERCISE (every screen reads this)
// ═══════════════════════════════════════════════════════════════════════════════

/** The athlete's profile a dose is computed for, as a session's scaling snapshot stores it. */
export interface DoseProfile {
  /** Fresh selections also respect the athlete's level on the day of preview. */
  skillLevel?: import('./programShape').SkillLevel
  categoryId: number
  phase: string
  ageGroup: string
  yearsOfExperience: number
  /** Missing on sessions started before dose version 2: they keep version 1. */
  doseVersion?: number
  /**
   * Template week (1-4) of the slot the workout fills: its sets follow the
   * week (see `weekSets`). Missing on sessions started before the week was
   * recorded: they keep the full (peak-week) sets.
   */
  templateWeek?: number
}

/** A template's exercise row, as the template stores it. */
export interface TemplateExerciseRow {
  sets: number
  reps: string
  restSeconds: number
  tempo?: string
  section?: string
  notes?: string
}

/** The exercise's catalogue entry, as far as dosing needs it. */
export interface DosedExercise {
  slug?: string
  tags?: string[]
  equipment?: string[]
  progressions?: ExerciseProgressions
}

export interface PrescribedFields {
  scaledSets: number
  scaledReps: string
  scaledRestSeconds: number
  tempo?: string
  rpeTarget?: ParameterRange
  percentOf1RM?: number
  targetWeight?: number
  hasOneRepMax: boolean
  isBodyweight: boolean
  isSubstituted: boolean
  substitutedExerciseSlug?: string
  exerciseFocus?: ExerciseFocus
}

/** A warm-up row: older templates mark it with a note instead of a section. */
export function isWarmupRow(row: { section?: string; notes?: string }): boolean {
  return row.section === 'warmup' || (!row.section && row.notes === 'Warmup')
}

/**
 * What every screen shows for one template exercise: the dose for the
 * athlete's profile, its load where it has one, and any bodyweight variant.
 *
 * Version 2 (new sessions, preview, Today): warm-ups keep their template
 * values; main work comes from `getExerciseDose`, with its sets scaled to the
 * profile's template week (`weekSets`: intro, build, peak, deload). Nothing
 * else changes by week. Version 1 (sessions started before it) reproduces the
 * old fields exactly, so a started session never changes under the athlete.
 */
export function prescribeTemplateExercise(input: {
  row: TemplateExerciseRow
  exercise: DosedExercise | null | undefined
  profile: DoseProfile
  oneRepMax?: number
}): PrescribedFields {
  const { row, exercise, profile, oneRepMax } = input
  const phase = profile.phase as Phase
  const ageGroup = normalizeAgeGroup(profile.ageGroup)
  const categoryId = profile.categoryId as CategoryId
  const focus = getExerciseFocus(exercise?.tags, exercise?.equipment)
  const isBodyweight = focus === 'bodyweight'
  const variant = isBodyweight
    ? getBodyweightVariant(
        exercise?.slug || '',
        phase,
        getExperienceBucket(profile.yearsOfExperience),
        exercise?.progressions
      )
    : { slug: exercise?.slug || '', isSubstituted: false }
  const substitution = {
    isSubstituted: variant.isSubstituted,
    substitutedExerciseSlug: variant.isSubstituted ? variant.slug : undefined,
  }

  if ((profile.doseVersion ?? 1) < 2) {
    const params = getCategoryExerciseParameters(
      categoryId,
      phase,
      ageGroup,
      profile.yearsOfExperience,
      focus,
      exercise?.tags,
      exercise?.equipment
    )
    const avgPercent = (params.oneRepMaxPercent.min + params.oneRepMaxPercent.max) / 2
    return {
      scaledSets: params.sets,
      scaledReps: String(params.reps),
      scaledRestSeconds: params.restSeconds,
      rpeTarget: params.rpe,
      tempo: formatTempo(params.tempo),
      ...(isBodyweight
        ? { ...substitution, isBodyweight: true, hasOneRepMax: false }
        : {
            isSubstituted: false,
            isBodyweight: false,
            percentOf1RM: Math.round(avgPercent * 100),
            targetWeight: oneRepMax ? Math.round(oneRepMax * avgPercent) : undefined,
            hasOneRepMax: !!oneRepMax,
            exerciseFocus: focus,
          }),
    }
  }

  if (isWarmupRow(row)) {
    return {
      scaledSets: row.sets,
      scaledReps: row.reps,
      scaledRestSeconds: row.restSeconds,
      tempo: row.tempo,
      isBodyweight,
      isSubstituted: false,
      hasOneRepMax: false,
    }
  }

  const dose = getExerciseDose({
    categoryId,
    phase,
    ageGroup,
    yearsOfExperience: profile.yearsOfExperience,
    exercise: exercise ?? {},
    conditioningBlock: row.notes === CONDITIONING_NOTE,
  })
  const percent = dose.oneRepMaxPercent
  return {
    scaledSets: weekSets(dose.sets, profile.templateWeek),
    scaledReps: dose.reps,
    scaledRestSeconds: dose.restSeconds,
    tempo: dose.tempo ? formatTempo(dose.tempo) : undefined,
    rpeTarget: dose.rpe,
    percentOf1RM: percent !== null ? Math.round(percent * 100) : undefined,
    targetWeight:
      percent !== null && oneRepMax ? workingLoad(oneRepMax, Math.round(percent * 100)) : undefined,
    hasOneRepMax: percent !== null && !!oneRepMax,
    isBodyweight,
    ...substitution,
    exerciseFocus: focus,
  }
}

// ═══════════════════════════════════════════════════════════════════════════════
// SESSION LENGTH
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * Whole minutes a workout takes (`workoutMinutes`), from the rows the athlete
 * sees (`scaledSets` etc. where present), so the number on the card is the
 * dose on the screen. A row that isn't done takes no time. The app shows it to
 * the nearest 5 (`shownMinutes`).
 */
export function estimateSessionMinutes(
  rows: readonly {
    sets: number
    reps: string
    restSeconds: number
    scaledSets?: number
    scaledReps?: string
    scaledRestSeconds?: number
    section?: string
    notes?: string
    percentOf1RM?: number
    equipmentSkipped?: boolean
    dropped?: boolean
  }[]
): number {
  return Math.round(
    workoutMinutes(
      rows.map((row) => ({
        kind: isWarmupRow(row) ? 'warmup' : row.notes === COOLDOWN_NOTE ? 'cooldown' : 'lift',
        sets: row.equipmentSkipped || row.dropped ? 0 : (row.scaledSets ?? row.sets),
        reps: row.scaledReps ?? row.reps,
        restSeconds: row.scaledRestSeconds ?? row.restSeconds,
        buildUp: row.percentOf1RM !== undefined,
      }))
    )
  )
}

/**
 * Apply age safety constraints to calculated parameters.
 *
 * @param params - The calculated parameters
 * @param ageGroup - Athlete's age group
 * @returns Parameters with age safety constraints applied
 */
export function applyAgeSafetyConstraints(
  params: ScaledCategoryParameters,
  ageGroup: AgeGroup
): ScaledCategoryParameters {
  const constraints = AGE_SAFETY_CONSTRAINTS[ageGroup]

  return {
    ...params,
    sets: constraints.maxSets !== null ? Math.min(params.sets, constraints.maxSets) : params.sets,
    oneRepMaxPercent: {
      min: Math.min(params.oneRepMaxPercent.min, constraints.oneRepMaxCeiling),
      max: Math.min(params.oneRepMaxPercent.max, constraints.oneRepMaxCeiling),
    },
  }
}

/**
 * Get the appropriate bodyweight exercise variant based on phase and experience.
 *
 * @param baseExerciseSlug - The base exercise slug
 * @param phase - Training phase
 * @param experienceBucket - Experience bucket (0-1, 2-5, 6+)
 * @param progressions - Exercise progressions (easier/harder variants)
 * @returns The exercise slug to use
 */
export function getBodyweightVariant(
  baseExerciseSlug: string,
  phase: Phase,
  experienceBucket: ExperienceBucket,
  progressions?: ExerciseProgressions
): { slug: string; isSubstituted: boolean } {
  const variantType = BODYWEIGHT_VARIANT_MATRIX[phase][experienceBucket]

  switch (variantType) {
    case 'easier':
      if (progressions?.easier) {
        return { slug: progressions.easier, isSubstituted: true }
      }
      break
    case 'harder':
      if (progressions?.harder) {
        return { slug: progressions.harder, isSubstituted: true }
      }
      break
  }

  // Default to base exercise
  return { slug: baseExerciseSlug, isSubstituted: false }
}

/**
 * Format a tempo object to a string (e.g., "2.1.2" or "x.x.x").
 */
export function formatTempo(tempo: Tempo): string {
  const ecc = tempo.eccentric === 'x' ? 'x' : String(tempo.eccentric)
  const iso = tempo.isometric === 'x' ? 'x' : String(tempo.isometric)
  const con = tempo.concentric === 'x' ? 'x' : String(tempo.concentric)
  return `${ecc}.${iso}.${con}`
}

/**
 * Get category name from category ID.
 */
export function getCategoryName(categoryId: CategoryId): string {
  const names: Record<CategoryId, string> = {
    1: 'Endurance',
    2: 'Power',
    3: 'Rotational',
    4: 'Strength',
    5: 'Speed',
    6: 'Defense',
    7: 'Keeper',
  }
  return names[categoryId]
}

/**
 * Get sports for a category.
 */
export function getCategorySports(categoryId: CategoryId): string[] {
  const sports: Record<CategoryId, string[]> = {
    1: ['Soccer', 'Hockey', 'Lacrosse'],
    2: ['Basketball', 'Volleyball'],
    3: ['Baseball', 'Tennis', 'Golf'],
    4: ['Wrestling', 'Football'],
    5: ['Badminton', 'Ultimate Frisbee'],
    // Only positions lead here, never a whole sport
    6: [],
    7: [],
  }
  return sports[categoryId]
}
