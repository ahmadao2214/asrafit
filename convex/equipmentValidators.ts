import { v } from 'convex/values'

export const equipmentSetupValidator = v.object({
  mode: v.union(v.literal('gym'), v.literal('home')),
  gear: v.array(v.string()),
})

const ownedCount = v.union(v.literal(1), v.literal(2))
const ownedWeightsValidator = v.object({
  fixed: v.array(v.object({ lb: v.number(), count: ownedCount })),
  adjustable: v.optional(v.object({ from: v.number(), to: v.number(), count: ownedCount })),
})

const ownedKinds = {
  dumbbell: v.optional(ownedWeightsValidator),
  kettlebell: v.optional(ownedWeightsValidator),
}

/** The weights a home athlete owns, in pounds. `count` is a pair or one. Limits: homeWeights.ts. */
export const ownedWeightsArg = v.object(ownedKinds)

/** The same as saved. */
export const homeWeightsValidator = v.object({
  ...ownedKinds,
  /** Exercises they swapped back to, by slug. Kept until their weights change. */
  keep: v.optional(v.array(v.string())),
})

/** What the weights an athlete owns made of a suggestion. */
export const ownedFitValidator = v.object({
  /** The weight suggested before it was fitted. The row's is lighter, equal, or one step heavier. */
  suggested: v.number(),
  /**
   * The plan their reps raised it to: what the row works up to, and not proven yet. Every weight
   * is given for `suggested`. Read this only through `planToReach`.
   */
  raisedTo: v.optional(v.number()),
  /** What the row's weight is. Absent when nothing they own can be used, so the row has none. */
  gear: v.optional(v.union(v.literal('dumbbell'), v.literal('kettlebell'))),
  /** They own one that would do, and the lift needs two. */
  needsTwo: v.optional(v.literal(true)),
})

export const workoutEquipmentArgs = {
  equipmentSetup: v.optional(equipmentSetupValidator),
  restoreIndices: v.optional(v.array(v.number())),
}
