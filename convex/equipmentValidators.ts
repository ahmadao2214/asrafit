import { v } from 'convex/values'

export const equipmentSetupValidator = v.object({
  mode: v.union(v.literal('gym'), v.literal('home')),
  gear: v.array(v.string()),
})

export const workoutEquipmentArgs = {
  equipmentSetup: v.optional(equipmentSetupValidator),
  restoreIndices: v.optional(v.array(v.number())),
}
