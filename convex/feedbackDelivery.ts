'use node'

import { createHmac, randomBytes } from 'node:crypto'
import { v } from 'convex/values'
import { internal } from './_generated/api'
import { internalAction } from './_generated/server'
import type { DeliveryResult, FeedbackCounts } from './feedbackNotificationTables'
import { feedbackRelayConfig } from './feedbackRelay'

async function postCounts(
  config: { url: string; secret: string },
  nonce: string,
  { rating, bug_report, feature_request, blocking }: FeedbackCounts
): Promise<DeliveryResult> {
  // Reconstruct the exact wire schema. No document, identifier or free text is forwarded.
  const counts = { rating, bug_report, feature_request, blocking }
  const payload = { nonce, timestamp: Date.now(), counts }
  const signature = createHmac('sha256', config.secret)
    .update(JSON.stringify(payload))
    .digest('base64')
  const signal = AbortSignal.timeout(20_000)
  let response = await fetch(config.url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...payload, signature }),
    signal,
    redirect: 'manual',
  })

  // ContentService returns the response via a one-time Google URL. Never
  // forward the signed POST body to a redirect or follow a sign-in page.
  if (response.status === 302 || response.status === 303) {
    const location = response.headers.get('location')
    if (!location?.startsWith('https://script.googleusercontent.com/macros/echo?')) return 'retry'
    response = await fetch(location, { signal, redirect: 'error' })
  }
  if (response.status === 429) return 'quota'
  if (
    !response.ok ||
    !/^application\/json(?:\s*;|$)/i.test(response.headers.get('content-type') ?? '')
  ) {
    return 'retry'
  }

  const reply = await response.json()
  if (!reply || reply.nonce !== nonce || Object.keys(reply).length !== 2) return 'retry'
  switch (reply.result) {
    case 'sent':
    case 'quota':
    case 'rejected':
    case 'uncertain':
      return reply.result
    default:
      return 'retry'
  }
}

export const deliver = internalAction({
  args: { batchId: v.id('feedback_notification_batches') },
  handler: async (ctx, { batchId }): Promise<void> => {
    const config = feedbackRelayConfig()
    if (!config) return
    const batch = await ctx.runMutation(internal.feedbackNotifications.claim, {
      batchId,
      nonce: randomBytes(16).toString('hex'),
    })
    if (!batch) return

    let result: DeliveryResult
    try {
      result = await postCounts(config, batch.nonce, batch.counts)
    } catch {
      // Fetch/parse errors can contain the deployment URL or response body.
      result = 'retry'
    }
    await ctx.runMutation(internal.feedbackNotifications.finish, {
      batchId,
      attempt: batch.attempt,
      result,
    })
  },
})
