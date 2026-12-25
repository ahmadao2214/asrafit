import { v } from 'convex/values'
import { equipmentSetupValidator } from './equipmentValidators'

const handValue = v.object({ n: v.number(), held: v.boolean() })

/** `Hand` in lib/workoutDraft.ts. */
export const handValidator = v.object({
  rows: v.record(
    v.string(),
    v.object({
      removed: v.optional(v.literal(true)),
      swap: v.optional(v.string()),
      sets: v.optional(handValue),
      rest: v.optional(handValue),
    })
  ),
  added: v.array(
    v.object({
      id: v.string(),
      slug: v.string(),
      sets: v.number(),
      restSeconds: v.number(),
    })
  ),
  never: v.array(v.string()),
})

/** What an athlete changed in one workout: `Draft` in lib/workoutDraft.ts. */
export const workoutDraftValidator = v.object({
  place: equipmentSetupValidator,
  time: v.union(
    v.object({ is: v.literal('plan') }),
    v.object({
      is: v.literal('fit'),
      asked: v.number(),
      typed: v.boolean(),
      around: handValidator,
    })
  ),
  hand: handValidator,
  order: v.union(v.null(), v.array(v.string())),
  homeGear: v.optional(v.array(v.string())),
})
