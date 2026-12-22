import { ConvexError } from 'convex/values'

/**
 * What the server answers when a write names one Clerk account and arrives as
 * another. Convex holds a write while the phone is offline and sends it as
 * whoever is signed in by then, so the app names the account it means. A
 * ConvexError, because production hides the words of any other error.
 */
export const ACCOUNT_MISMATCH = 'account_mismatch'

export function isAccountMismatch(error: unknown): boolean {
  return error instanceof ConvexError && error.data === ACCOUNT_MISMATCH
}
