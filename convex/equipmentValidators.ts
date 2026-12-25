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

/** The weights a home athlete owns, in pounds. `count` is a pair or one. Limits: homeWeights.ts. */
export const homeWeightsValidator = v.object({
  dumbbell: v.optional(ownedWeightsValidator),
  kettlebell: v.optional(ownedWeightsValidator),
})

export const workoutEquipmentArgs = {
  equipmentSetup: v.optional(equipmentSetupValidator),
  restoreIndices: v.optional(v.array(v.number())),
}
