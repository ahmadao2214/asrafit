import { useCallback, useRef, useState } from 'react'
import { Platform } from 'react-native'
import { useRouter } from 'expo-router'
import { useSignIn } from '@clerk/clerk-expo'
import * as WebBrowser from 'expo-web-browser'
import { oauthRedirectUrl } from '../lib/oauthRedirect'
import { signInWithSsoOnly, type SsoStrategy } from '../lib/ssoSignIn'

/**
 * Email-code sign-in for returning athletes, the flow `SignInScreen` draws:
 * email -> a 6-digit code -> Today.
 *
 * The Clerk calls live in plain functions so they can be tested without a
 * React Native renderer. The hook only adds state and the redirect.
 */

type ClerkErrorLike = { code?: string; message?: string; longMessage?: string }

type SignInResource = NonNullable<ReturnType<typeof useSignIn>['signIn']>

/** The few Clerk calls this flow makes. Clerk's `signIn` satisfies it. */
export type EmailCodeSignIn = Pick<
  SignInResource,
  'create' | 'prepareFirstFactor' | 'attemptFirstFactor'
> &
  Partial<Pick<SignInResource, 'identifier' | 'firstFactorVerification'>>

export type SendCodeResult = { ok: true } | { ok: false; error: string }
export type VerifyCodeResult = { ok: true; sessionId: string } | { ok: false; error: string }

export const SEND_CODE_FALLBACK = "We couldn't send a code. Check your connection and try again."
export const VERIFY_CODE_FALLBACK = "We couldn't check that code. Try again."
export const NO_EMAIL_CODE = "This account can't get a sign-in code. Contact support to sign in."
export const SECOND_FACTOR_REQUIRED =
  "This account needs two-step sign-in, which the app doesn't support yet."
export const SIGN_IN_INCOMPLETE = "Sign-in didn't finish. Try again."

/** Apple or Google came back with an ID that has no account. Accounts start in the First Run. */
export function ssoNoAccountMessage(label: string): string {
  return `No account uses this ${label} sign-in. Tap Build your play to start one.`
}

function firstClerkError(err: unknown): ClerkErrorLike | undefined {
  const errors = (err as { errors?: ClerkErrorLike[] } | null)?.errors
  return errors?.[0]
}

/** Maps a Clerk error from starting sign-in or sending the code to a message an athlete can act on. */
export function sendCodeErrorMessage(err: unknown): string {
  const first = firstClerkError(err)
  switch (first?.code) {
    case 'form_identifier_not_found':
      return 'No account found with this email address.'
    case 'form_param_format_invalid':
      return 'Enter a valid email address.'
    case 'too_many_requests':
      return 'Too many attempts. Wait a moment, then try again.'
    case undefined:
      return SEND_CODE_FALLBACK
    default:
      return first?.longMessage || first?.message || SEND_CODE_FALLBACK
  }
}

/** Maps a Clerk error from checking the code to a message an athlete can act on. */
export function verifyCodeErrorMessage(err: unknown): string {
  const first = firstClerkError(err)
  switch (first?.code) {
    case 'form_code_incorrect':
      return "That code isn't right. Check your email and try again."
    case 'verification_expired':
      return 'This code has expired. Tap Use a different email to send a new one.'
    case 'verification_failed':
    case 'too_many_requests':
      return 'Too many attempts. Wait a moment, then send a new code.'
    case undefined:
      return VERIFY_CODE_FALLBACK
    default:
      return first?.longMessage || first?.message || VERIFY_CODE_FALLBACK
  }
}

/** When the last code sent runs out. Each code gets a new time. */
const codeExpiry = (signIn: Partial<Pick<SignInResource, 'firstFactorVerification'>>) =>
  signIn.firstFactorVerification?.expireAt?.getTime()

/**
 * Starts a sign-in for `email` and sends the 6-digit code to it.
 *
 * On a phone Clerk resolves a request that never left it with whatever it had:
 * nothing, or the sign-in from an earlier try, for another address, with no code
 * sent yet or with an old one. None of these may read as "sent".
 */
export async function sendSignInCode(
  signIn: EmailCodeSignIn,
  email: string
): Promise<SendCodeResult> {
  try {
    const { identifier: before } = signIn
    const expiryBefore = codeExpiry(signIn)
    const attempt = await signIn.create({ identifier: email })
    const unchanged =
      !!before && attempt.identifier === before && before.toLowerCase() !== email.toLowerCase()
    if (attempt.status === null || unchanged) return { ok: false, error: SEND_CODE_FALLBACK }
    const factor = attempt.supportedFirstFactors?.find((f) => f.strategy === 'email_code')
    if (!factor || !('emailAddressId' in factor)) return { ok: false, error: NO_EMAIL_CODE }
    const prepared = await signIn.prepareFirstFactor({
      strategy: 'email_code',
      emailAddressId: factor.emailAddressId,
    })
    const expiry = codeExpiry(prepared)
    if (expiry === undefined || expiry === expiryBefore)
      return { ok: false, error: SEND_CODE_FALLBACK }
    return { ok: true }
  } catch (err) {
    return { ok: false, error: sendCodeErrorMessage(err) }
  }
}

/** Checks the code against the sign-in that `sendSignInCode` started. */
export async function verifySignInCode(
  signIn: EmailCodeSignIn,
  code: string
): Promise<VerifyCodeResult> {
  try {
    const attempt = await signIn.attemptFirstFactor({ strategy: 'email_code', code })
    if (attempt.status === 'complete' && attempt.createdSessionId) {
      return { ok: true, sessionId: attempt.createdSessionId }
    }
    if (attempt.status === 'needs_second_factor')
      return { ok: false, error: SECOND_FACTOR_REQUIRED }
    return { ok: false, error: SIGN_IN_INCOMPLETE }
  } catch (err) {
    return { ok: false, error: verifyCodeErrorMessage(err) }
  }
}

/** Native waits a beat for the session to reach Convex before leaving; web goes at once. Same as before the redesign. */
export const NATIVE_REDIRECT_DELAY_MS = 500

export interface EmailCodeSignInState {
  error: string
  isSubmitting: boolean
  /** Resolves `true` when the code was sent, so the screen moves to the code step. */
  sendCode: (email: string) => Promise<boolean>
  verifyCode: (payload: { email: string; code: string }) => Promise<void>
  resendCode: (email: string) => Promise<void>
  continueWithGoogle: () => Promise<void>
  /** Sign in with Apple. The route offers it only when `isAppleSignInEnabled()`. */
  continueWithApple: () => Promise<void>
  /** "Build your play": a new athlete starts the First Run instead. */
  buildPlanInstead: () => void
}

export function useEmailCodeSignIn(): EmailCodeSignInState {
  const { signIn, setActive, isLoaded } = useSignIn()
  const router = useRouter()
  const [error, setError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  // A ref, not state, so a second tap in the same frame can't start a second request.
  const inFlight = useRef(false)

  const goToToday = useCallback(() => {
    if (Platform.OS !== 'web') {
      setTimeout(() => router.replace('/'), NATIVE_REDIRECT_DELAY_MS)
    } else {
      router.replace('/')
    }
  }, [router])

  const sendCode = useCallback(
    async (email: string) => {
      if (!isLoaded || !signIn || inFlight.current) return false
      inFlight.current = true
      setError('')
      setIsSubmitting(true)
      try {
        const result = await sendSignInCode(signIn, email)
        if (!result.ok) setError(result.error)
        return result.ok
      } finally {
        inFlight.current = false
        setIsSubmitting(false)
      }
    },
    [isLoaded, signIn]
  )

  const verifyCode = useCallback(
    async ({ code }: { email: string; code: string }) => {
      if (!isLoaded || !signIn || inFlight.current) return
      inFlight.current = true
      setError('')
      setIsSubmitting(true)
      try {
        const result = await verifySignInCode(signIn, code)
        if (!result.ok) {
          setError(result.error)
          return
        }
        await setActive({ session: result.sessionId })
        goToToday()
      } catch (err) {
        console.error('Sign-in failed:', err)
        setError(SIGN_IN_INCOMPLETE)
      } finally {
        inFlight.current = false
        setIsSubmitting(false)
      }
    },
    [isLoaded, signIn, setActive, goToToday]
  )

  const resendCode = useCallback(
    async (email: string) => {
      await sendCode(email)
    },
    [sendCode]
  )

  // Google and Apple sign in existing accounts only. An Apple or Google ID
  // with no account is sent to the First Run, where accounts are made after
  // the age check; `signInWithSsoOnly` never creates one. A closed or
  // cancelled browser sheet does nothing.
  const continueWithSso = useCallback(
    async (strategy: SsoStrategy, label: string) => {
      if (!isLoaded || !signIn || inFlight.current) return
      inFlight.current = true
      setError('')
      setIsSubmitting(true)
      try {
        const outcome = await signInWithSsoOnly({
          signIn,
          strategy,
          redirectUrl: oauthRedirectUrl(),
          openAuthSession: (url, redirectUrl) => WebBrowser.openAuthSessionAsync(url, redirectUrl),
        })
        switch (outcome.kind) {
          case 'cancelled':
            return
          case 'no-account':
            setError(ssoNoAccountMessage(label))
            return
          case 'incomplete':
            setError(SIGN_IN_INCOMPLETE)
            return
          case 'signed-in':
            await setActive({ session: outcome.sessionId })
            goToToday()
        }
      } catch (err) {
        console.error(`${label} sign-in failed:`, err)
        setError(`${label} sign-in didn't finish. Try again, or sign in with email.`)
      } finally {
        inFlight.current = false
        setIsSubmitting(false)
      }
    },
    [isLoaded, signIn, setActive, goToToday]
  )

  const continueWithGoogle = useCallback(
    () => continueWithSso('oauth_google', 'Google'),
    [continueWithSso]
  )
  const continueWithApple = useCallback(
    () => continueWithSso('oauth_apple', 'Apple'),
    [continueWithSso]
  )

  const buildPlanInstead = useCallback(() => {
    router.push('/(first-run)')
  }, [router])

  return {
    error,
    isSubmitting,
    sendCode,
    verifyCode,
    resendCode,
    continueWithGoogle,
    continueWithApple,
    buildPlanInstead,
  }
}
