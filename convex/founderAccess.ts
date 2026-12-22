import { verifySignedClaims, type VerifyOptions } from './clerkOAuth'

/** The only page allowed to read the founder data. */
export const FOUNDER_ORIGIN = 'https://app.asrafit.app'

/** A founder confirms an email code (or signs in) at least this often. */
export const FOUNDER_CODE_MAX_AGE_MINUTES = 12 * 60

const SESSION_TOKEN_TYPES = new Set(['jwt'])

export type FounderSession =
  | { ok: true; clerkId: string; codeIsFresh: boolean }
  | { ok: false; reason: string }

/** A comma-separated env list of Convex `users._id` values. */
export function idList(raw: string | undefined): Set<string> {
  return new Set(
    (raw ?? '')
      .split(',')
      .map((id) => id.trim())
      .filter(Boolean)
  )
}

/** The inbox behind an address: `sam+test@` and Gmail's `s.am@` both reach `sam@`. */
export function mailbox(email: string): string {
  const [local = '', domain = ''] = email.trim().toLowerCase().split('@')
  const name = local.split('+')[0]
  const isGmail = domain === 'gmail.com' || domain === 'googlemail.com'
  return isGmail ? `${name.replace(/\./g, '')}@gmail.com` : `${name}@${domain}`
}

/**
 * Checks a Clerk session token from the founder page. It has to be issued to
 * that page's origin, so a token from another site can't be replayed here.
 * `fva` is Clerk's own count of minutes since the last code or sign-in.
 */
export async function verifyFounderSession(
  token: string | null,
  options: Omit<VerifyOptions, 'audience'>
): Promise<FounderSession> {
  const verified = await verifySignedClaims(token, SESSION_TOKEN_TYPES, options)
  if (!verified.ok) return verified
  const { azp, sub, sid, sts, fva, act } = verified.claims
  // Clerk marks a session someone opened as another user, from its dashboard or by key
  if (act !== undefined) return { ok: false, reason: 'impersonated' }
  if (azp !== FOUNDER_ORIGIN) return { ok: false, reason: 'wrong_origin' }
  // Only session tokens carry a session ID; other Clerk JWTs are refused.
  if (typeof sid !== 'string' || !sid || (sts !== undefined && sts !== 'active'))
    return { ok: false, reason: 'no_session' }
  if (typeof sub !== 'string' || !sub) return { ok: false, reason: 'no_subject' }
  const age = Array.isArray(fva) ? fva[0] : undefined
  const codeIsFresh = typeof age === 'number' && age >= 0 && age <= FOUNDER_CODE_MAX_AGE_MINUTES
  return { ok: true, clerkId: sub, codeIsFresh }
}
