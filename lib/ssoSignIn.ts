import type { useSignIn } from '@clerk/clerk-expo'

type SignInResource = NonNullable<ReturnType<typeof useSignIn>['signIn']>

/**
 * Apple or Google sign-in for an account that already exists, and nothing else.
 *
 * Clerk Expo's `useSSO().startSSOFlow` (2.20.0, `dist/hooks/useSSO.js`) runs
 * `signUp.create({ transfer: true })` itself whenever the Apple or Google ID
 * has no account, so any caller of it creates accounts. "I have an account"
 * must not: accounts are made only in the age-checked First Run. This runs
 * the same steps as `startSSOFlow` (create the sign-in, open Clerk's page in
 * the auth browser, reload with the rotating nonce) but stops at the
 * transfer and reports `no-account` instead. It never touches `signUp`.
 */

export type SsoStrategy = 'oauth_google' | 'oauth_apple'

/** The Clerk sign-in calls this makes. Clerk's `signIn` satisfies it. */
export type SsoSignIn = Pick<SignInResource, 'create' | 'reload'>

/** The result of `WebBrowser.openAuthSessionAsync`, as far as this reads it. */
export type AuthSessionResult = { type: string; url?: string | null }

export type OpenAuthSession = (url: string, redirectUrl: string) => Promise<AuthSessionResult>

export type SsoSignInOutcome =
  /** Closed, cancelled or dismissed in the browser: do nothing. */
  | { kind: 'cancelled' }
  | { kind: 'signed-in'; sessionId: string }
  /** The Apple or Google ID has no account. Nothing was created. */
  | { kind: 'no-account' }
  /** The sign-in came back but did not finish (e.g. a second factor). */
  | { kind: 'incomplete' }

export async function signInWithSsoOnly({
  signIn,
  strategy,
  redirectUrl,
  openAuthSession,
}: {
  signIn: SsoSignIn
  strategy: SsoStrategy
  redirectUrl: string
  openAuthSession: OpenAuthSession
}): Promise<SsoSignInOutcome> {
  const started = await signIn.create({ strategy, redirectUrl })
  const externalUrl = started.firstFactorVerification?.externalVerificationRedirectURL
  if (!externalUrl) throw new Error('Missing external verification redirect URL for SSO flow')

  const result = await openAuthSession(externalUrl.toString(), redirectUrl)
  if (result.type !== 'success' || !result.url) return { kind: 'cancelled' }

  const rotatingTokenNonce = new URL(result.url).searchParams.get('rotating_token_nonce') ?? ''
  const attempt = await signIn.reload({ rotatingTokenNonce })

  if (attempt.firstFactorVerification?.status === 'transferable') return { kind: 'no-account' }
  if (attempt.status === 'complete' && attempt.createdSessionId) {
    return { kind: 'signed-in', sessionId: attempt.createdSessionId }
  }
  return { kind: 'incomplete' }
}

/** True when `startSSOFlow`'s browser step finished. A cancelled or dismissed sheet still returns `signUp`. */
export function ssoBrowserSucceeded(result: { authSessionResult?: AuthSessionResult | null }) {
  return result.authSessionResult?.type === 'success'
}
