import { v } from 'convex/values'
import { internal } from './_generated/api'
import { internalMutation, type MutationCtx } from './_generated/server'
import { deliveryResult, type FeedbackCounts } from './feedbackNotificationTables'
import { feedbackRelayConfig } from './feedbackRelay'

const MINUTE = 60_000
const DAY = 24 * 60 * MINUTE
const RETRY_DELAYS = [MINUTE, 5 * MINUTE, 30 * MINUTE]
const MAX_ATTEMPTS = RETRY_DELAYS.length + 1
// Keep all retries inside the relay's 48-hour deduplication window.
const MAX_AGE = 36 * 60 * MINUTE

// America/Los_Angeles at 09:00 under the US rules in effect since 2007.
// Both transitions happen before 09:00. Use UTC calendar math in the
// deterministic mutation runtime, including on days with 23 or 25 hours.
function cutoffOn(utcDay: number) {
  const year = new Date(utcDay).getUTCFullYear()
  const firstSunday = (month: number) => {
    const first = Date.UTC(year, month, 1)
    return first + ((7 - new Date(first).getUTCDay()) % 7) * DAY
  }
  const daylight = utcDay >= firstSunday(2) + 7 * DAY && utcDay < firstSunday(10)
  return utcDay + (daylight ? 16 : 17) * 60 * MINUTE
}

export function nextFeedbackDigestAt(now: number) {
  const utcDay = Math.floor(now / DAY) * DAY
  const cutoff = cutoffOn(utcDay)
  return now < cutoff ? cutoff : cutoffOn(utcDay + DAY)
}

export async function recordFeedbackNotification(
  ctx: MutationCtx,
  category: keyof FeedbackCounts,
  now: number
): Promise<void> {
  if (!feedbackRelayConfig()) return

  const digestAt = category === 'blocking' ? undefined : nextFeedbackDigestAt(now)
  if (digestAt !== undefined) {
    // The indexed read and write share the submission's transaction. Concurrent
    // first submissions for this cutoff conflict and Convex retries one of them.
    const batch = await ctx.db
      .query('feedback_notification_batches')
      .withIndex('by_digest', (q) => q.eq('digestAt', digestAt))
      .unique()
    if (batch) {
      await ctx.db.patch(batch._id, {
        counts: { ...batch.counts, [category]: batch.counts[category] + 1 },
      })
      return
    }
  }

  const counts = { rating: 0, bug_report: 0, feature_request: 0, blocking: 0 }
  counts[category] = 1
  const batchId = await ctx.db.insert('feedback_notification_batches', {
    counts,
    digestAt,
    state: 'pending',
    nextAttemptAt: digestAt ?? now,
    attempts: 0,
  })
  if (category === 'blocking') {
    await ctx.scheduler.runAfter(0, internal.feedbackDelivery.deliver, { batchId })
  }
}

// Also recovers interrupted actions when their lease expires.
export const dispatchDue = internalMutation({
  args: {},
  handler: async (ctx): Promise<void> => {
    if (!feedbackRelayConfig()) return
    const due = await ctx.db
      .query('feedback_notification_batches')
      .withIndex('by_due', (q) => q.eq('state', 'pending').lte('nextAttemptAt', Date.now()))
      .take(25)
    for (const batch of due) {
      await ctx.scheduler.runAfter(0, internal.feedbackDelivery.deliver, { batchId: batch._id })
    }
  },
})

export const claim = internalMutation({
  args: { batchId: v.id('feedback_notification_batches'), nonce: v.string() },
  handler: async (ctx, { batchId, nonce }) => {
    const batch = await ctx.db.get(batchId)
    const now = Date.now()
    if (!batch || batch.state !== 'pending' || batch.nextAttemptAt > now) return null

    const stableNonce = batch.nonce ?? nonce
    const counts = Object.values(batch.counts)
    if (
      batch.attempts >= MAX_ATTEMPTS ||
      !/^[a-f0-9]{32}$/.test(stableNonce) ||
      now - (batch.digestAt ?? batch._creationTime) >= MAX_AGE ||
      !counts.every((n) => Number.isSafeInteger(n) && n >= 0) ||
      !counts.some((n) => n > 0)
    ) {
      await ctx.db.patch(batchId, { state: 'failed' })
      return null
    }

    const attempt = batch.attempts + 1
    await ctx.db.patch(batchId, {
      attempts: attempt,
      nonce: stableNonce,
      nextAttemptAt: now + 10 * MINUTE,
    })
    return { counts: batch.counts, nonce: stableNonce, attempt }
  },
})

export const finish = internalMutation({
  args: {
    batchId: v.id('feedback_notification_batches'),
    attempt: v.number(),
    result: deliveryResult,
  },
  handler: async (ctx, { batchId, attempt, result }) => {
    const batch = await ctx.db.get(batchId)
    if (!batch || batch.state !== 'pending' || batch.attempts !== attempt) return

    const delay =
      result === 'quota' ? DAY : result === 'retry' ? RETRY_DELAYS[attempt - 1] : undefined
    const deadline = (batch.digestAt ?? batch._creationTime) + MAX_AGE
    if (delay && attempt < MAX_ATTEMPTS && Date.now() + delay < deadline) {
      await ctx.db.patch(batchId, { lastResult: result, nextAttemptAt: Date.now() + delay })
    } else {
      await ctx.db.patch(batchId, {
        lastResult: result,
        state: result === 'sent' ? 'sent' : 'failed',
      })
    }
  },
})
