import { v } from 'convex/values'
import { internal } from './_generated/api'
import type { Id } from './_generated/dataModel'
import { httpAction, internalQuery, type QueryCtx } from './_generated/server'
import { identityCutoverOpen } from './authHelpers'
import { bearerToken, issuerJwks } from './clerkOAuth'
import { FOUNDER_ORIGIN, idList, mailbox, verifyFounderSession } from './founderAccess'
import { readErrors, readLaunchList, readUsage, readWork } from './founderSources'

/**
 * The data behind the private founder page (docs/FOUNDER_PAGE.md).
 *
 * Names are joined here, on our server, and go only to a founder's browser.
 * PostHog keeps nothing but opaque account IDs. The page is read-only. The
 * waitlist's emails are the only ones it gets, because people left nothing else
 * there; report text and health answers never leave this file.
 */
export const FOUNDER_PATH = '/founders'

const DAY_MS = 24 * 60 * 60 * 1000
const WEEK_MS = 7 * DAY_MS
/**
 * Accounts per training query. Each one's whole history is read, sets included, and Convex stops a
 * query at 16 MB, so a few accounts at a time leaves room for hundreds of workouts each.
 */
const ACCOUNTS_PER_QUERY = 5

/** Older accounts could save a name of any length. */
const MAX_NAME = 80

export const isFounder = internalQuery({
  args: { clerkId: v.string() },
  handler: async (ctx, { clerkId }) => {
    const rows = await ctx.db
      .query('users')
      .withIndex('by_clerk', (q) => q.eq('clerkId', clerkId))
      .take(2)
    return rows.length === 1 && idList(process.env.FOUNDER_USER_IDS).has(rows[0]._id)
  },
})

/** Most test accounts are plus-addresses of a founder's own inbox. */
async function founderInboxes(ctx: QueryCtx) {
  const users = await Promise.all(
    [...idList(process.env.FOUNDER_USER_IDS)].map((id) => {
      const userId = ctx.db.normalizeId('users', id)
      return userId && ctx.db.get(userId)
    })
  )
  return new Set(users.flatMap((user) => (user ? [mailbox(user.email)] : [])))
}

export const accounts = internalQuery({
  args: {},
  handler: async (ctx) => {
    const testers = idList(process.env.FOUNDER_TEST_USER_IDS)
    const inboxes = await founderInboxes(ctx)
    const users = await ctx.db.query('users').collect()
    return users.map((user) => ({
      id: user._id,
      name: user.name.trim().slice(0, MAX_NAME),
      ours: testers.has(user._id) || inboxes.has(mailbox(user.email)),
      createdAt: user.createdAt,
      setupAt: user.intakeCompletedAt ?? null,
    }))
  },
})

/** Saved workouts for a few accounts: the first two weeks after setup, and every recent finish. */
export const training = internalQuery({
  args: { userIds: v.array(v.id('users')), since: v.number() },
  handler: async (ctx, { userIds, since }) => {
    return await Promise.all(
      userIds.map(async (userId) => {
        const user = await ctx.db.get(userId)
        const sessions = await ctx.db
          .query('gpp_workout_sessions')
          .withIndex('by_user', (q) => q.eq('userId', userId))
          .collect()
        const finishes = sessions
          .filter((session) => session.status === 'completed')
          .map((session) => session.completedAt ?? session.startedAt)
        const setupAt = user?.intakeCompletedAt
        const between = (at: number, from: number, to: number) =>
          setupAt !== undefined && at >= setupAt + from && at < setupAt + to
        return {
          id: userId,
          opened: sessions.filter((s) => between(s.startedAt, 0, 2 * WEEK_MS)).length,
          week1: finishes.filter((at) => between(at, 0, WEEK_MS)).length,
          week2: finishes.filter((at) => between(at, WEEK_MS, 2 * WEEK_MS)).length,
          finishes: finishes.filter((at) => at >= since),
        }
      })
    )
  },
})

/** Open bug reports, help requests and the waitlist. Who and when, never what they wrote. */
export const inbox = internalQuery({
  args: {},
  handler: async (ctx) => {
    const bugs = (status: 'new' | 'triaged' | 'in_progress') =>
      ctx.db
        .query('bug_reports')
        .withIndex('by_status_createdAt', (q) => q.eq('status', status))
        .order('desc')
        .collect()
    const open = (await Promise.all([bugs('new'), bugs('triaged'), bugs('in_progress')])).flat()
    const help = await ctx.db
      .query('contact_requests')
      .withIndex('by_status', (q) => q.eq('status', 'open'))
      .collect()
    const inboxes = await founderInboxes(ctx)
    const waitlist = await ctx.db
      .query('waitlist_signups')
      .withIndex('by_created')
      .order('desc')
      .collect()
    return {
      bugs: open.map((bug) => ({
        userId: bug.userId ?? null,
        isNew: bug.status === 'new',
        severity: bug.severity,
        platform: bug.context.platform,
        at: bug.createdAt,
      })),
      help: help.map((request) => ({ topic: request.topic, at: request.createdAt })),
      waitlist: waitlist.map((entry) => ({
        role: entry.role,
        email: entry.email,
        parentEmail: entry.parentEmail ?? null,
        // `.test` is reserved, so it can only be one of our own checks
        ours: entry.email.endsWith('.test') || inboxes.has(mailbox(entry.email)),
        at: entry.createdAt,
      })),
    }
  },
})

const HEADERS = {
  'Access-Control-Allow-Origin': FOUNDER_ORIGIN,
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization',
  'Access-Control-Max-Age': '600',
  'Cache-Control': 'no-store',
  'Content-Type': 'application/json',
  Vary: 'Origin',
}

const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: HEADERS })

export const founderPreflight = httpAction(
  async () => new Response(null, { status: 204, headers: HEADERS })
)

export const founderPage = httpAction(async (ctx, request) => {
  const issuer = process.env.CLERK_JWT_ISSUER_DOMAIN
  if (!issuer || !identityCutoverOpen()) return reply(503, { error: 'unavailable' })

  let session
  try {
    session = await verifyFounderSession(bearerToken(request.headers.get('Authorization')), {
      issuer,
      getJwks: issuerJwks(issuer),
    })
  } catch {
    console.error('Founder page: sign-in check unavailable')
    return reply(503, { error: 'unavailable' })
  }
  if (!session.ok) {
    console.warn('Founder page: token rejected:', session.reason)
    return reply(401, { error: 'signed_out' })
  }
  // Checked before the code, so nobody else is ever asked for one
  if (!(await ctx.runQuery(internal.founderPage.isFounder, { clerkId: session.clerkId })))
    return reply(403, { error: 'not_founder' })
  if (!session.codeIsFresh) return reply(403, { error: 'needs_code' })

  const now = Date.now()
  const people = await ctx.runQuery(internal.founderPage.accounts, {})
  const groups: Id<'users'>[][] = []
  for (let i = 0; i < people.length; i += ACCOUNTS_PER_QUERY)
    groups.push(people.slice(i, i + ACCOUNTS_PER_QUERY).map((person) => person.id))

  const [trained, inboxNow, usage, errors, launch, work] = await Promise.all([
    Promise.all(
      groups.map((userIds) =>
        ctx.runQuery(internal.founderPage.training, { userIds, since: now - 29 * DAY_MS })
      )
    ),
    ctx.runQuery(internal.founderPage.inbox, {}),
    readUsage(process.env),
    readErrors(process.env),
    readLaunchList(process.env),
    readWork(process.env, now),
  ])
  return reply(200, {
    at: now,
    people,
    training: trained.flat(),
    ...inboxNow,
    usage,
    errors,
    launch,
    work,
  })
})
