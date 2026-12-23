import { ConvexError } from 'convex/values'
import { ACCOUNT_MISMATCH } from '../lib/accountMismatch'
import type { QueryCtx } from './_generated/server'
import type { Doc } from './_generated/dataModel'

/**
 * Shared auth checks for public Convex functions.
 *
 * Every public query/mutation that touches user data must derive the caller
 * from `ctx.auth`, never from a client-supplied ID. Functions that are only
 * for seeding, debugging or migrations are `internal*` instead and do not
 * need these helpers.
 */

/** Maintenance. Only this exact value unlocks the internal identity mapping. */
export function identityCutoverPaused(): boolean {
  return process.env.IDENTITY_CUTOVER_PAUSED === '1'
}

type VerifierPin = { issuer: string; subject: string; userId: string }
type CutoverAccess =
  | { mode: 'closed' }
  | { mode: 'open'; issuer: string }
  | ({ mode: 'verify' } & VerifierPin)

const CLOSED: CutoverAccess = { mode: 'closed' }

/** The pinned verifier in an `IDENTITY_CUTOVER_ACCESS` record, or null unless it is exact. */
function parseVerifierPin(raw: string): VerifierPin | null {
  let record: unknown
  try {
    record = JSON.parse(raw)
  } catch {
    return null
  }
  if (typeof record !== 'object' || record === null || Array.isArray(record)) return null
  const { mode, issuer, subject, userId, ...extra } = record as Record<string, unknown>
  if (mode !== 'verify' || Object.keys(extra).length > 0) return null
  if (typeof issuer !== 'string' || typeof subject !== 'string' || typeof userId !== 'string')
    return null
  // JSON.parse keeps only the last duplicate. The four required string fields
  // must have exactly four separators outside quoted keys and values.
  const structure = raw.replace(/"(?:[^"\\]|\\.)*"/g, '')
  if (structure.match(/:/g)?.length !== 4) return null
  return issuer && subject && userId ? { issuer, subject, userId } : null
}

/**
 * Who athlete traffic is open to (docs/PRODUCTION_AUTH_CUTOVER.md, "Who each setting lets in").
 * Only an explicit pause of `0` with an exact access value grants anything: a
 * missing or malformed setting is closed, never a way to reopen traffic.
 */
function cutoverAccess(): CutoverAccess {
  const issuer = process.env.CLERK_JWT_ISSUER_DOMAIN
  if (!issuer || process.env.IDENTITY_CUTOVER_PAUSED !== '0') return CLOSED
  // Clerk uses an HTTPS origin. The disposable rehearsal serves OIDC on loopback.
  try {
    const url = new URL(issuer)
    if (url.origin !== issuer) return CLOSED
    if (url.protocol !== 'https:' && !(url.protocol === 'http:' && url.hostname === '127.0.0.1'))
      return CLOSED
  } catch {
    return CLOSED
  }
  const access = process.env.IDENTITY_CUTOVER_ACCESS
  if (access === 'open') return { mode: 'open', issuer }
  const pin = access ? parseVerifierPin(access) : null
  return pin && pin.issuer === issuer ? { mode: 'verify', ...pin } : CLOSED
}

/** True only when the deployment is explicitly open to every athlete. */
export function identityCutoverOpen(): boolean {
  return cutoverAccess().mode === 'open'
}

// Convex can keep an authenticated WebSocket open through an issuer change.
// Check the current deployment on every call, before trusting any claim.
// Open mode only: the cutover verifier gets null here, so writes stay blocked.
export async function getActiveIdentity(ctx: Pick<QueryCtx, 'auth'>) {
  const access = cutoverAccess()
  if (access.mode !== 'open') return null
  const identity = await ctx.auth.getUserIdentity()
  return identity?.issuer === access.issuer ? identity : null
}

/**
 * `getCurrentUser` for the reads a returning athlete's sign-in needs. While a
 * cutover is being verified it also admits the one pinned verifier, matched on
 * issuer, subject and original users row. Use it only in owner-scoped queries,
 * never in a mutation, action or tester check.
 */
export async function getContinuityUser(ctx: QueryCtx): Promise<Doc<'users'> | null> {
  const access = cutoverAccess()
  if (access.mode !== 'verify') return await getCurrentUser(ctx)

  const identity = await ctx.auth.getUserIdentity()
  if (identity?.issuer !== access.issuer || identity.subject !== access.subject) return null
  // A missing, moved or duplicate row means the mapping isn't what was reviewed
  const rows = await ctx.db
    .query('users')
    .withIndex('by_clerk', (q) => q.eq('clerkId', access.subject))
    .take(2)
  return rows.length === 1 && rows[0]._id === access.userId ? rows[0] : null
}

/** The caller's users row, or null when unauthenticated or not yet created. */
export async function getCurrentUser(ctx: QueryCtx): Promise<Doc<'users'> | null> {
  const identity = await getActiveIdentity(ctx)
  if (!identity) return null

  return await ctx.db
    .query('users')
    .withIndex('by_clerk', (q) => q.eq('clerkId', identity.subject))
    .first()
}

/**
 * Refuses a write the app meant for another account: one queued offline is sent
 * as whoever is signed in by then. `expectedClerkId` only ever refuses. Who the
 * caller is still comes from the identity alone, and an app that doesn't send
 * it (an older build) is treated as before.
 */
export function requireExpectedAccount(
  identity: { subject: string },
  expectedClerkId: string | undefined
) {
  if (expectedClerkId !== undefined && expectedClerkId !== identity.subject) {
    throw new ConvexError(ACCOUNT_MISMATCH)
  }
}

/** The caller's users row; throws when unauthenticated, missing, or not the account expected. */
export async function requireCurrentUser(
  ctx: QueryCtx,
  expectedClerkId?: string
): Promise<Doc<'users'>> {
  const identity = await getActiveIdentity(ctx)
  if (!identity) {
    throw new Error('Not authenticated')
  }
  requireExpectedAccount(identity, expectedClerkId)

  const user = await ctx.db
    .query('users')
    .withIndex('by_clerk', (q) => q.eq('clerkId', identity.subject))
    .first()

  if (!user) {
    throw new Error('User not found')
  }

  return user
}

/** Parse comma-separated internal team emails from `INTERNAL_EMAILS`. */
export function parseInternalEmails(raw: string | undefined): string[] {
  if (!raw) return []
  return raw
    .split(',')
    .map((entry) => entry.trim().toLowerCase())
    .filter((entry) => entry.length > 0)
}

/**
 * True when the caller's Clerk JWT carries a verified email address listed in
 * Convex env var `INTERNAL_EMAILS` (case-insensitive). Survives Clerk Dev -> Prod
 * cutover without redeploys and prevents spoofing via unverified email claims.
 */
export async function isInternalTester(ctx: QueryCtx): Promise<boolean> {
  const identity = await getActiveIdentity(ctx)
  if (!identity) return false
  if (identity.emailVerified !== true || !identity.email) return false

  const allowlist = parseInternalEmails(process.env.INTERNAL_EMAILS)
  if (allowlist.length === 0) return false

  return allowlist.includes(identity.email.trim().toLowerCase())
}
