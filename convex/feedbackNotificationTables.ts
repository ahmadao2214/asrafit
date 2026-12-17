import { defineTable } from 'convex/server'
import { v, type Infer } from 'convex/values'

const counts = v.object({
  rating: v.number(),
  bug_report: v.number(),
  feature_request: v.number(),
  blocking: v.number(),
})

export type FeedbackCounts = Infer<typeof counts>

export const deliveryResult = v.union(
  v.literal('sent'),
  v.literal('retry'),
  v.literal('quota'),
  v.literal('rejected'),
  v.literal('uncertain')
)
export type DeliveryResult = Infer<typeof deliveryResult>

export const feedbackNotificationTables = {
  feedback_notification_batches: defineTable({
    counts,
    // Only daily batches have a digest cutoff. Blocking alerts stand alone.
    digestAt: v.optional(v.number()),
    state: v.union(v.literal('pending'), v.literal('sent'), v.literal('failed')),
    nextAttemptAt: v.number(),
    attempts: v.number(),
    nonce: v.optional(v.string()),
    lastResult: v.optional(deliveryResult),
  })
    .index('by_digest', ['digestAt'])
    .index('by_due', ['state', 'nextAttemptAt']),
}
