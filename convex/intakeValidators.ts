import { v } from 'convex/values'

/**
 * How long the athlete has done strength training, as they answered it.
 * Separate from `yearsOfExperience`, which sets level and dose. This answer is
 * only recorded: nothing in the plan reads it.
 */
export const strengthTrainingExperienceValidator = v.union(
  v.literal('new'),
  v.literal('1-2'),
  v.literal('3+')
)
