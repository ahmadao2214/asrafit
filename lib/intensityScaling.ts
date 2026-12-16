/**
 * Intensity Scaling Utilities
 *
 * This module re-exports from the single source of truth in convex/intensityScaling.ts
 * to provide a clean API for frontend code while avoiding code duplication.
 *
 * The actual implementation lives in convex/intensityScaling.ts, which is imported
 * by both this file (for frontend) and convex/programTemplates.ts (for backend queries).
 *
 * Intensity Levels:
 * - Low: Lighter load, fewer sets, longer rest, lower RPE
 * - Moderate: Baseline prescription from template
 * - High: Heavier load, more sets, fewer reps, shorter rest, higher RPE
 */

// Re-export everything from the single source of truth
export {
  // Types
  type Intensity,
  type IntensityConfig,
  type WeightedPrescription,
  type ScaledWeightedPrescription,
  type BodyweightPrescription,
  type ExerciseProgressions,
  type ScaledBodyweightPrescription,

  // Configuration constants
  INTENSITY_CONFIG,
  // What main lifts really get, for Training Science
  primaryLiftLoadRange,
  primaryLiftExample,
  FIRST_YEAR_PRIMARY_PERCENT,
  YOUTH_START_PRIMARY_PERCENT,
  HEAVY_AND_EXPLOSIVE_MIN_REST_SECONDS,
  BODYWEIGHT_INTENSITY_CONFIG,

  // Reps/duration parsing
  parseRepsString,
  formatScaledValue,
  scaleRepsOrDuration,

  // Weighted exercise scaling
  applyIntensityToWeighted,

  // Bodyweight exercise scaling
  applyIntensityToBodyweight,

  // 1RM calculations
  calculateOneRepMax,
  calculateTargetWeight,

  // Exercise type detection
  isBodyweightExercise,

  // Utility functions
  getAvgOneRepMaxPercent,
  getRpeTarget,
} from '../convex/intensityScaling'

// A working load from a max, rounded as the workout's target load is
export { workingLoad } from '../convex/doseUnits'
