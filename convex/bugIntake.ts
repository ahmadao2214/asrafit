import type { MutationCtx } from './_generated/server'
import { RATE_LIMIT_WINDOW_MS } from './waitlist'
import { BUG_CONTROLS, isBugScreen } from '../lib/bugScreens'
import { FEEDBACK_DETAILS_MAX, FEEDBACK_TITLE_MAX } from '../lib/feedbackValidation'

export const isBugControl = (value: string) =>
  Object.prototype.hasOwnProperty.call(BUG_CONTROLS, value)

const fields = new Set([
  'title',
  'details',
  'severity',
  'screenRoute',
  'control',
  'appVersion',
  'platform',
])

/** Public endpoint. Never accept workout, account, replay or intake data from this form. */
export function parseSignedOutBug(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  if (Object.keys(value).some((key) => !fields.has(key))) return null
  const { title, details, severity, screenRoute, control, appVersion, platform } = value as Record<
    string,
    unknown
  >
  if (
    typeof title !== 'string' ||
    !title.trim() ||
    title.length > FEEDBACK_TITLE_MAX ||
    typeof details !== 'string' ||
    !details.trim() ||
    details.length > FEEDBACK_DETAILS_MAX ||
    (severity !== 'minor' && severity !== 'annoying' && severity !== 'blocking') ||
    typeof screenRoute !== 'string' ||
    !isBugScreen(screenRoute) ||
    typeof control !== 'string' ||
    !isBugControl(control) ||
    typeof appVersion !== 'string' ||
    !/^(unknown|\d[\d.]{0,20}(?:[-+][\w.-]{1,10})?)$/.test(appVersion) ||
    (platform !== 'android' && platform !== 'ios' && platform !== 'web')
  )
    return null
  return {
    title: title.trim(),
    details: details.trim(),
    severity,
    screenRoute,
    control,
    appVersion,
    platform,
  } as const
}

/** Use one shared limit when the deployment lacks a secret or a usable client address. */
export async function bugRateKey(address: string | null) {
  const secret = process.env.BUG_REPORT_RATE_LIMIT_SECRET
  if (!secret || !address) return 'signed-out-bug:shared'
  const encoder = new TextEncoder()
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  )
  const digest = await crypto.subtle.sign('HMAC', key, encoder.encode(address))
  return (
    'signed-out-bug:' +
    Array.from(new Uint8Array(digest), (n) => n.toString(16).padStart(2, '0')).join('')
  )
}

// Admission, receipt and report share the same transaction. Read all three
// counters before writing so a rejected attempt never consumes another slot.
export async function admitSignedOutBug(
  ctx: MutationCtx,
  sourceKey: string,
  receiptKey: string,
  now: number
) {
  const slots = await Promise.all(
    [receiptKey, sourceKey, 'bug-submissions-global'].map(async (key) => {
      const row = await ctx.db
        .query('waitlist_rate_limits')
        .withIndex('by_key', (q) => q.eq('key', key))
        .first()
      const active = row && now - row.windowStart < RATE_LIMIT_WINDOW_MS
      return {
        key,
        row,
        count: active ? row.count : 0,
        windowStart: active ? row.windowStart : now,
      }
    })
  )
  const [receipt, source, global] = slots
  if (receipt.count) return 'duplicate'
  if (source.count >= 5 || global.count >= 100) return 'limited'
  for (const { key, row, count, windowStart } of slots) {
    const values = { key, count: count + 1, windowStart }
    if (row) await ctx.db.patch(row._id, values)
    else await ctx.db.insert('waitlist_rate_limits', values)
  }
  return 'accepted'
}
