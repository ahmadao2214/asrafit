import { assistantAuthorizationReady } from './mcpAuth'
import { mutation, query } from './_generated/server'
import type { MutationCtx, QueryCtx } from './_generated/server'
import type { Doc, Id } from './_generated/dataModel'
import { ConvexError, v } from 'convex/values'
import { getContinuityUser, requireCurrentUser } from './authHelpers'
import { APP_NAME } from '../lib/appName'
import {
  ASSISTANT_ACCESS_VERSION,
  assistantAccessAllowed,
  assistantAgeEligible,
} from '../lib/assistantAccess'

/**
 * The athlete's permission for an outside assistant (docs/ASSISTANT_DATA_ACCESS.md).
 *
 * The public functions take the app's own sign-in (`ctx.auth`). An assistant's
 * OAuth token doesn't pass there, so an assistant can't allow itself.
 *
 * Only adults can use it during the pilot. The age check runs on the yes and
 * again on every read and write, so a saved yes alone is never enough.
 */

const ACCESS_OFF = 'assistant_access_off'

/**
 * What the assistant is told. The same for no account, never allowed, turned off
 * and not an adult, so it can't learn an athlete's age from a refusal.
 */
export const ACCESS_OFF_MESSAGE = `Assistant access is off for this ${APP_NAME} account, so nothing was read or changed. Only the athlete can turn it on, and only if they are 18 or older: in the ${APP_NAME} app, open Profile, then App settings, then Assistant access. Tell them that and stop.`

export function isAccessOff(error: unknown): boolean {
  // Convex can hand error data across a function call JSON-encoded
  return (
    error instanceof ConvexError && (error.data === ACCESS_OFF || error.data === `"${ACCESS_OFF}"`)
  )
}

/** True only when the athlete's own program, its intake and their terms all say adult. */
async function isEligible(ctx: QueryCtx, user: Doc<'users'>): Promise<boolean> {
  const program = await ctx.db
    .query('user_programs')
    .withIndex('by_user', (q) => q.eq('userId', user._id))
    .first()
  if (!program) return false
  const intake = await ctx.db.get(program.intakeResponseId)
  return assistantAgeEligible({
    programAgeGroup: program.ageGroup,
    intakeAgeGroup: intake?.userId === user._id ? intake.ageGroup : undefined,
    termsAcceptedAt: user.termsAcceptedAt,
    guardianConsentAcknowledgedAt: user.guardianConsentAcknowledgedAt,
  })
}

async function endAccess(ctx: MutationCtx, user: Doc<'users'>) {
  const access = user.assistantAccess
  if (access && access.revokedAt === undefined) {
    await ctx.db.patch(user._id, { assistantAccess: { ...access, revokedAt: Date.now() } })
  }
}

/**
 * Call after a write that can change the athlete's age records. Takes back the
 * yes of an athlete who no longer counts as an adult, so becoming eligible
 * again needs a new yes.
 */
export async function endAccessUnlessEligible(ctx: MutationCtx, userId: Id<'users'>) {
  const user = await ctx.db.get(userId)
  if (user && !(await isEligible(ctx, user))) await endAccess(ctx, user)
}

/**
 * The athlete an assistant acts for. Throws unless they are an adult and allow
 * it right now.
 * Runs in the same transaction as the read or write it guards, so a change
 * can't land after access is turned off.
 */
export async function requireAssistantAccess(
  ctx: QueryCtx,
  clerkId: string
): Promise<Doc<'users'>> {
  const user = await ctx.db
    .query('users')
    .withIndex('by_clerk', (q) => q.eq('clerkId', clerkId))
    .first()
  if (!user || !assistantAccessAllowed(user.assistantAccess) || !(await isEligible(ctx, user))) {
    throw new ConvexError(ACCESS_OFF)
  }
  return user
}

/** Resolve disclosure versions on the server so older apps can revoke a newer grant. */
export const status = query({
  args: {},
  returns: v.object({ eligible: v.boolean(), granted: v.boolean() }),
  handler: async (ctx) => {
    const user = await getContinuityUser(ctx)
    return {
      eligible: assistantAuthorizationReady() && user !== null && (await isEligible(ctx, user)),
      granted: assistantAccessAllowed(user?.assistantAccess),
    }
  },
})

/** `version` is the disclosure the athlete was shown; an outdated one can't grant anything. */
export const allow = mutation({
  args: { version: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const user = await requireCurrentUser(ctx)
    if (!assistantAuthorizationReady() || !(await isEligible(ctx, user)))
      throw new ConvexError('assistant_adults_only')
    if (args.version !== ASSISTANT_ACCESS_VERSION) {
      throw new ConvexError('assistant_disclosure_outdated')
    }
    if (!assistantAccessAllowed(user.assistantAccess)) {
      await ctx.db.patch(user._id, {
        assistantAccess: { version: args.version, allowedAt: Date.now() },
      })
    }
    return null
  },
})

/** Open to every athlete: anyone can take back a yes, whatever their age. */
export const revoke = mutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    await endAccess(ctx, await requireCurrentUser(ctx))
    return null
  },
})
