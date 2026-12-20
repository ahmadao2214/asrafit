import { identityCutoverPaused } from './authHelpers'
import { type Infer, v } from 'convex/values'
import { internalMutation, internalQuery, type QueryCtx } from './_generated/server'

// Internal maintenance only. See docs/PRODUCTION_AUTH_CUTOVER.md before handling identity data.

// #303: use the private snapshot for both directions. The row ID pins each
// pair to the original account even if a Clerk subject has since been reused.
const identityMapping = v.object({
  pairs: v.array(v.object({ userId: v.id('users'), oldId: v.string(), newId: v.string() })),
  unmatchedUsers: v.optional(v.array(v.object({ userId: v.id('users'), clerkId: v.string() }))),
})
const mappingSummary = v.object({ ready: v.boolean(), matched: v.number(), unmatched: v.number() })
const clerkUserId = /^user_[A-Za-z0-9]+$/

async function checkIdentityMapping(
  ctx: QueryCtx,
  { pairs, unmatchedUsers = [] }: Infer<typeof identityMapping>
) {
  if (!pairs.length) throw new Error('Empty identity mapping')
  // All endpoints must be disjoint, including across columns (chains and swaps).
  const endpoints = new Set<string>()
  for (const [index, { oldId, newId }] of pairs.entries()) {
    for (const id of [oldId, newId]) {
      if (!clerkUserId.test(id)) throw new Error(`Invalid Clerk ID at pair ${index + 1}`)
      if (endpoints.has(id)) throw new Error(`Repeated Clerk ID at pair ${index + 1}`)
      endpoints.add(id)
    }
  }

  // Check the whole population in one transaction, including unexpected rows.
  // Bound the scan to one Convex array's worth of users. Never apply in chunks.
  const limit = 8192
  const users = await ctx.db.query('users').take(limit + 1)
  if (users.length > limit) throw new Error('Too many users for a single identity mapping')
  const byClerk = new Map(users.map((user) => [user.clerkId, user._id]))
  if (byClerk.size !== users.length) throw new Error('Ambiguous Clerk ID in users')
  for (const [index, { oldId, newId, userId }] of pairs.entries()) {
    if (byClerk.has(newId)) throw new Error(`Destination occupied at pair ${index + 1}`)
    if (byClerk.get(oldId) !== userId) throw new Error(`Source mismatch at pair ${index + 1}`)
    byClerk.delete(oldId)
  }

  const exceptions = new Map(unmatchedUsers.map(({ clerkId, userId }) => [clerkId, userId]))
  const ready =
    exceptions.size === unmatchedUsers.length &&
    exceptions.size === byClerk.size &&
    [...byClerk].every(([clerkId, id]) => exceptions.get(clerkId) === id)
  return { ready, matched: pairs.length, unmatched: byClerk.size }
}

export const dryRunIdentityMapping = internalQuery({
  args: identityMapping,
  returns: mappingSummary,
  handler: checkIdentityMapping,
})

export const applyIdentityMapping = internalMutation({
  args: identityMapping,
  returns: mappingSummary,
  handler: async (ctx, args) => {
    if (!identityCutoverPaused()) throw new Error('Identity mapping requires a cutover pause')
    const summary = await checkIdentityMapping(ctx, args)
    if (!summary.ready) throw new Error('Unmatched users differ from the reviewed exceptions')
    for (const { userId, newId } of args.pairs) {
      await ctx.db.patch(userId, { clerkId: newId })
    }
    return summary
  },
})

const VALID_AGE_GROUPS = ['14-17', '18-35', '36+']

function isLegacyAgeGroup(ag: unknown): boolean {
  return typeof ag === 'string' && !VALID_AGE_GROUPS.includes(ag)
}

function mapLegacyAgeGroup(ag: string): '14-17' | '18-35' | '36+' {
  if (ag === '10-13') return '14-17'
  if (ag === '18+') return '18-35'
  return '18-35' // safe default
}

/**
 * Find all documents with legacy ageGroup values across tables
 */
export const findLegacyAgeGroups = internalQuery({
  args: {},
  handler: async (ctx) => {
    const results: Array<{ table: string; id: string; ageGroup: string }> = []

    const sessions = await ctx.db.query('gpp_workout_sessions').collect()
    for (const s of sessions) {
      const ag = (s.scalingSnapshot as any)?.ageGroup
      if (isLegacyAgeGroup(ag)) {
        results.push({ table: 'gpp_workout_sessions', id: s._id, ageGroup: ag })
      }
    }

    const intakes = await ctx.db.query('intake_responses').collect()
    for (const i of intakes) {
      if (isLegacyAgeGroup(i.ageGroup)) {
        results.push({ table: 'intake_responses', id: i._id, ageGroup: i.ageGroup as string })
      }
    }

    const programs = await ctx.db.query('user_programs').collect()
    for (const p of programs) {
      if (isLegacyAgeGroup(p.ageGroup)) {
        results.push({ table: 'user_programs', id: p._id, ageGroup: p.ageGroup as string })
      }
    }

    return results
  },
})

/**
 * Fix all legacy ageGroup values across tables
 */
export const fixLegacyAgeGroups = internalMutation({
  args: {},
  handler: async (ctx) => {
    let fixed = 0

    const sessions = await ctx.db.query('gpp_workout_sessions').collect()
    for (const s of sessions) {
      const snapshot = s.scalingSnapshot as any
      if (snapshot?.ageGroup && isLegacyAgeGroup(snapshot.ageGroup)) {
        await ctx.db.patch(s._id, {
          scalingSnapshot: { ...snapshot, ageGroup: mapLegacyAgeGroup(snapshot.ageGroup) },
        })
        fixed++
      }
    }

    const intakes = await ctx.db.query('intake_responses').collect()
    for (const i of intakes) {
      if (isLegacyAgeGroup(i.ageGroup)) {
        await ctx.db.patch(i._id, { ageGroup: mapLegacyAgeGroup(i.ageGroup as string) } as any)
        fixed++
      }
    }

    const programs = await ctx.db.query('user_programs').collect()
    for (const p of programs) {
      if (isLegacyAgeGroup(p.ageGroup)) {
        await ctx.db.patch(p._id, { ageGroup: mapLegacyAgeGroup(p.ageGroup as string) } as any)
        fixed++
      }
    }

    return { fixed }
  },
})
