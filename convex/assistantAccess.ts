import { assistantAuthorizationReady } from './mcpAuth'
import { mutation, query } from './_generated/server'
import type { MutationCtx, QueryCtx } from './_generated/server'
import type { Doc } from './_generated/dataModel'
import { ConvexError, v } from 'convex/values'
import { getContinuityUser, requireCurrentUser } from './authHelpers'
import { APP_NAME } from '../lib/appName'
import { ASSISTANT_ACCESS_VERSION, assistantAccessAllowed } from '../lib/assistantAccess'

/**
 * The athlete's permission for an outside assistant (docs/ASSISTANT_DATA_ACCESS.md).
 *
 * The public functions take the app's own sign-in (`ctx.auth`). An assistant's
 * OAuth token doesn't pass there, so an assistant can't allow itself.
 *
 * Every athlete can use it, at any age (Azhar, 2026-12-22). It stays off until
 * they turn it on.
 */

const ACCESS_OFF = 'assistant_access_off'

/**
 * What the assistant is told. The same for no account, never allowed and
 * turned off.
 */
export const ACCESS_OFF_MESSAGE = `Assistant access is off for this ${APP_NAME} account, so nothing was read or changed. Only the athlete can turn it on: in the ${APP_NAME} app, open Profile, then App settings, then MCP, and turn on Assistant access. Tell them that and stop.`

export function isAccessOff(error: unknown): boolean {
  // Convex can hand error data across a function call JSON-encoded
  return (
    error instanceof ConvexError && (error.data === ACCESS_OFF || error.data === `"${ACCESS_OFF}"`)
  )
}

async function endAccess(ctx: MutationCtx, user: Doc<'users'>) {
  const access = user.assistantAccess
  if (access && access.revokedAt === undefined) {
    await ctx.db.patch(user._id, { assistantAccess: { ...access, revokedAt: Date.now() } })
  }
}

/**
 * The athlete an assistant acts for. Throws unless they allow it right now.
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
  if (!user || !assistantAccessAllowed(user.assistantAccess)) {
    throw new ConvexError(ACCESS_OFF)
  }
  return user
}

/**
 * Resolve disclosure versions on the server so older apps can revoke a newer grant.
 * `eligible`: access can be offered here. Installed apps read it by this name.
 */
export const status = query({
  args: {},
  returns: v.object({ eligible: v.boolean(), granted: v.boolean() }),
  handler: async (ctx) => {
    const user = await getContinuityUser(ctx)
    return {
      eligible: assistantAuthorizationReady() && user !== null,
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
    if (!assistantAuthorizationReady()) throw new ConvexError('assistant_unavailable')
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

/** Works even where access can't be offered: anyone can take back a yes. */
export const revoke = mutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    await endAccess(ctx, await requireCurrentUser(ctx))
    return null
  },
})
