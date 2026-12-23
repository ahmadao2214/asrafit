/**
 * Library exports
 *
 * Pure utility functions extracted for testability and reuse.
 */

export { getSkillLevel, getTrainingPhase } from './calculations'
export type { TrainingPhase } from './calculations'

export { getExperienceSliderColor, getSportInitials, getSportSlug } from './intakeUI'
export type { IntensityColorToken } from './intakeUI'

export {
  parseReps,
  normalizeTrackedSets,
  isCardioExercise,
  CARDIO_TAGS,
  mapIntensityToLevel,
} from './workout'
export type { IntensityLevel, BackendIntensity } from './workout'

export { computeAuthState, isTrainer, isAthlete, hasCompletedIntake } from './authState'
export type { AuthInputState, ComputedAuthState } from './authState'

// Intensity scaling (re-exported from convex/intensityScaling.ts - single source of truth)
export {
  INTENSITY_CONFIG,
  BODYWEIGHT_INTENSITY_CONFIG,
  applyIntensityToWeighted,
  applyIntensityToBodyweight,
  parseRepsString,
  formatScaledValue,
  scaleRepsOrDuration,
  calculateOneRepMax,
  calculateTargetWeight,
  isBodyweightExercise,
  getAvgOneRepMaxPercent,
  getRpeTarget,
} from './intensityScaling'
export type {
  Intensity,
  IntensityConfig,
  WeightedPrescription,
  ScaledWeightedPrescription,
  BodyweightPrescription,
  ExerciseProgressions,
  ScaledBodyweightPrescription,
} from './intensityScaling'
