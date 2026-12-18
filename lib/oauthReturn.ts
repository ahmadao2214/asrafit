/**
 * Clerk sends the browser back to `wanderfit://oauth` after Apple or Google
 * sign-in (`lib/oauthRedirect.ts`). On iOS the auth session catches that link
 * itself. On Android the link also reaches the app as an intent, and Expo
 * Router tried to open it as the route `/oauth`, which doesn't exist: the
 * athlete saw "Page not found" until the sign-in finished.
 *
 * Kept free of React Native imports so it runs under `bun test`.
 */

// The URL scheme, as `OAUTH_SCHEME` in `lib/oauthRedirect.ts` (that file
// imports React Native, so it can't be shared here).
const SCHEME = 'wanderfit'
const OAUTH_RETURN = new RegExp(`^${SCHEME}:///?oauth(?:[/?#]|$)`, 'i')

/** True for the link Clerk returns to after Apple or Google sign-in. */
export function isOAuthReturn(path: string | null | undefined): boolean {
  return typeof path === 'string' && OAUTH_RETURN.test(path.trim())
}

/**
 * Expo Router's `redirectSystemPath` (`app/+native-intent.ts`). While the app
 * is running, the OAuth return goes nowhere: the sign-in that opened the
 * browser is still waiting for it and moves on by itself. If Android started
 * the app from that link, open the root, which routes the athlete.
 */
export function redirectOAuthReturn({
  path,
  initial,
}: {
  path: string | null
  initial: boolean
}): string | null {
  if (!isOAuthReturn(path)) return path
  return initial ? '/' : null
}
