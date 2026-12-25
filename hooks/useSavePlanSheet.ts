import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Keyboard } from 'react-native'
import { useRouter, type Href } from 'expo-router'
import { useClerk, useSignUp, useSSO, useUser } from '@clerk/clerk-expo'
import { ConvexError } from 'convex/values'
import { NO_STARTING_WORKOUT_MESSAGE } from '../convex/programShape'
import { oauthRedirectUrl } from '../lib/oauthRedirect'
import { ssoBrowserSucceeded } from '../lib/ssoSignIn'
import type { SavePlanFieldErrors, SavePlanSheetProps } from '../components/screens/onboarding'
import { ageCheckRestriction } from '../lib/ageCheckRestrictionStorage'
import { isAppleSignInEnabled } from '../lib/appleSignIn'
import { analytics, type AuthMethod } from '../lib/analytics'
import { isComplete } from '../lib/firstRun'
import { clearFirstRunGender, useFirstRunGender } from '../lib/firstRunGender'
import { programWelcomeParams } from '../lib/firstRunScreens'
import { makesAccount, stepBefore, type SavePlanStep } from '../lib/savePlanSteps'
import { signOutOrSay } from '../lib/signOut'
import { getSignUpFormErrors, getVerificationErrorMessage } from '../lib/signUpErrors'
import { useFirstRunDraft } from './useFirstRunDraft'
import { useOfflineLine } from './useOffline'
import { AccountChangedError, useSavePlan } from './useSavePlan'

/**
 * What the hook knows of the sheet's box. `checked`: a button was pressed with it checked, and it
 * still is. `closed`: the sheet has closed since, which unchecks it, but a code sent before that
 * still works. A new age group or person is back to `none`.
 */
type Agreement = 'none' | 'checked' | 'closed'

/** The props `SavePlanSheet` takes from the adapter (everything but sport and scheme). */
export type SavePlanSheetState = Omit<SavePlanSheetProps, 'sport' | 'scheme' | 'testID'>

/**
 * "Save your plan": the account is created and the program saved in one
 * step, after the reveal. Email goes email → first name → Clerk's code (`lib/savePlanSteps`).
 * A Clerk instance that still requires a password asks for that too.
 * Google and Apple go through SSO. Closing the sheet keeps the draft, so
 * nothing is lost. The save lands on the Program tab.
 */
export function useSavePlanSheet({
  nextLabel,
}: {
  nextLabel?: string
}): SavePlanSheetState & { show: () => void } {
  const router = useRouter()
  const { isLoaded, signUp, setActive } = useSignUp()
  const { startSSOFlow } = useSSO()
  const { user: clerkUser } = useUser()
  const clerk = useClerk()
  const { account, clear, draft, ageCheckMatches } = useFirstRunDraft()
  const savePlan = useSavePlan()

  const [open, setOpen] = useState(false)
  const [at, setStep] = useState<SavePlanStep>('choose')
  const [agreement, setShownAgreement] = useState<Agreement>('none')
  // Also in a ref: a sign-up checks it after waiting, when the sheet may have closed.
  const agreementNow = useRef<Agreement>('none')
  const setAgreement = (next: Agreement) => {
    agreementNow.current = next
    setShownAgreement(next)
  }
  const [email, setEmail] = useState('')
  const [codeSentTo, setCodeSentTo] = useState('')
  const [name, setName] = useState('')
  // From the About step. In memory only: never in the saved draft or analytics.
  const gender = useFirstRunGender()
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [fieldErrors, setFieldErrors] = useState<SavePlanFieldErrors>({})
  const [accountExists, setAccountExists] = useState(false)
  const [busy, setBusy] = useState(false)
  const inFlight = useRef(false)
  const completedFor = useRef<string | null>(null)
  const wasOpen = useRef(false)
  const hasDraft = !!draft
  const ageGroup = draft?.answers.ageGroup
  const offline = useOfflineLine()
  const isOffline = useRef(offline)
  useEffect(() => {
    isOffline.current = offline
  }, [offline])
  // The email steps are for someone without an account whose box is checked. Once the sheet has
  // closed only the code step opens again. While it closes, it keeps the step it had.
  const mayMakeAccount = clerkUser
    ? busy
    : agreement === 'checked' || (agreement === 'closed' && (at === 'code' || !open))
  const step: SavePlanStep = makesAccount(at) && !mayMakeAccount ? 'choose' : at
  // At 14 to 17 the agreement is another one, with a parent's permission, so an age changed
  // halfway goes back to the box.
  const agreedAge = useRef(ageGroup)
  useLayoutEffect(() => {
    if (agreedAge.current === ageGroup) return
    agreedAge.current = ageGroup
    setAgreement('none')
  }, [ageGroup])
  /**
   * Every request that starts a sign-up asks this right before it goes out, after any wait.
   * Without the box checked it doesn't go, whichever way the athlete came.
   */
  const mayStartSignUp = () => agreementNow.current === 'checked'
  const close = () => {
    if (agreementNow.current === 'checked') setAgreement('closed')
    setOpen(false)
  }
  const reset = () => {
    setError('')
    setNotice('')
    setFieldErrors({})
    setAccountExists(false)
  }

  // What was typed, picked and agreed to belongs to one person: the account
  // signed in, or whoever is making one here. It goes when anyone else is
  // signed in or they sign out, even from another tab. So does the plan draft
  // (`useFirstRunDraft`), which sends them to the opening screen.
  const accountId = account ?? undefined
  const owner = useRef(accountId)
  const sessionMadeHere = useRef<string | null>(null)
  const [person, setPerson] = useState(0)
  const forgetPerson = () => {
    owner.current = clerk.user?.id
    sessionMadeHere.current = null
    setPerson((n) => n + 1)
    setEmail('')
    setCodeSentTo('')
    setName('')
    setAgreement('none')
    // A save under way still ends by itself.
    setStep((now) => (now === 'saving' ? now : 'choose'))
    reset()
  }
  // Before anything can be pressed: no render shows the next account with the
  // last one's fields.
  useLayoutEffect(() => {
    if (owner.current === accountId) return
    const madeHere = !owner.current && !!accountId && clerk.session?.id === sessionMadeHere.current
    if (!madeHere) {
      forgetPerson()
      clearFirstRunGender()
    }
    owner.current = accountId
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a new account matters
  }, [accountId])
  useEffect(() => {
    if (open && !wasOpen.current) analytics.trackFirstRunSaveSheetOpened({ has_draft: hasDraft })
    wasOpen.current = open
  }, [open, hasDraft])

  // The sixth digit and a Verify tap can arrive before React renders busy.
  // Claim the whole submission synchronously, including the device check.
  const submit = async (action: () => Promise<void>) => {
    if (inFlight.current || step === 'saving') return
    inFlight.current = true
    setBusy(true)
    try {
      await action()
    } finally {
      inFlight.current = false
      setBusy(false)
    }
  }

  // New enrollment needs a checked age group and an unrestricted device
  // before any account is made or plan saved, whatever the sign-in route.
  const enrollmentBlocked = async (): Promise<boolean> => {
    const status = await ageCheckRestriction.status().catch(() => null)
    const allowed =
      !!draft && status?.restricted === false && isComplete(draft.answers) && ageCheckMatches(draft)
    if (!allowed) setError(ENROLLMENT_BLOCKED)
    return !allowed
  }

  /**
   * `clerkId` is the account being saved to, read by the caller before it
   * awaits anything else: a switch in another tab must not redirect the save.
   */
  const finish = async (
    method: AuthMethod,
    clerkId: string | undefined,
    account: { email?: string; name?: string }
  ) => {
    reset()
    if (await enrollmentBlocked()) return
    setStep('saving')
    // Not capturePeriod: a new sign-up reaches here while capture waits for
    // the account to load, which would drop every new athlete's completion.
    const period = analytics.consentPeriod
    try {
      if (!clerkId) throw new AccountChangedError()
      const { keptExistingProgram } = await savePlan({ ...account, clerkId, gender })
      // A failed redirect leaves this sheet available for retry. The save
      // already succeeded, so count it only once for this account.
      const sameAccount = clerk.user?.id === clerkId
      if (completedFor.current !== clerkId) {
        completedFor.current = clerkId
        if (sameAccount) {
          analytics.trackFirstRunCompleted(
            {
              auth_method: method,
              kept_existing_program: keptExistingProgram,
              age_group: draft?.answers.ageGroup,
            },
            period
          )
        }
      }
      // Someone else is signed in now: their Program tab isn't this plan.
      if (!sameAccount) throw new AccountChangedError()
      // Land on the Program tab. Nothing starts by itself; Day 1 waits there.
      router.replace({
        pathname: '/(athlete)/program',
        params: programWelcomeParams(keptExistingProgram, nextLabel),
      } as Href)
      await clear(clerkId)
    } catch (err) {
      console.error('Saving the plan failed')
      if (err instanceof AccountChangedError) return accountChanged(clerkId)
      setError(savePlanErrorMessage(err, isOffline.current))
      // The account exists by now, so the first step offers "Save to this account" to retry.
      setStep('choose')
    }
  }

  /**
   * Makes a session this one, and says whose it is. Another tab can make a
   * different session active meanwhile: that account didn't ask for this plan.
   */
  const activate = async (
    makeActive: (params: { session: string | null }) => Promise<void>,
    session: string | null
  ): Promise<string> => {
    sessionMadeHere.current = session
    await makeActive({ session })
    const id = session && clerk.session?.id === session ? clerk.user?.id : undefined
    if (!id) throw new AccountChangedError()
    return id
  }

  /**
   * The account is somebody else's now, or the server says so. This can come
   * late, so it leaves a gender the next account has already given.
   */
  const accountChanged = (savingTo: string | null = null) => {
    forgetPerson()
    clearFirstRunGender(savingTo)
    setError(SAVE_PLAN_FAILED)
    setStep('choose')
  }

  const sso = async (strategy: 'oauth_google' | 'oauth_apple', label: string) => {
    reset()
    if (await enrollmentBlocked()) return
    if (!mayStartSignUp()) return
    try {
      const result = await startSSOFlow({ strategy, redirectUrl: oauthRedirectUrl() })
      // A closed, cancelled or dismissed browser sheet still returns `signUp`:
      // go no further. `startSSOFlow` has already turned a new Apple or Google
      // ID into an account by now; one that still has no session can't finish.
      if (!ssoBrowserSucceeded(result)) return
      const sessionId = result.createdSessionId
      if (!sessionId) {
        setError(`${label} sign-in didn't finish. Try again, or continue with email.`)
        return
      }
      const clerkId = await activate(result.setActive!, sessionId)
      const su = result.signUp
      const ssoName = `${su?.firstName ?? ''} ${su?.lastName ?? ''}`.trim()
      // Also for a retry, in place of a name typed for an email sign-up before.
      setName(ssoName)
      await finish(strategy === 'oauth_google' ? 'google' : 'apple', clerkId, {
        email: su?.emailAddress ?? undefined,
        name: ssoName || undefined,
      })
    } catch (err) {
      if (err instanceof AccountChangedError) return accountChanged()
      console.error(`${label} sign-in failed`)
      setError(`${label} sign-in didn't finish. Try again, or continue with email.`)
    }
  }

  const submitEmail = async (next: string) => {
    if (!isLoaded) return
    Keyboard.dismiss()
    reset()
    setEmail(next)
    // The steps after this one name the address, and the last code went to another.
    setCodeSentTo('')
    if (await enrollmentBlocked()) return
    if (!mayStartSignUp()) return
    try {
      const created = await signUp.create({ emailAddress: next })
      const missingFields =
        (created as { missingFields?: string[] } | undefined)?.missingFields ?? []
      if (missingFields.includes('password')) {
        // Clerk instance still requires a password on sign-up; fall back cleanly.
        setStep('account')
        return
      }
      setStep('name')
    } catch (err) {
      const mapped = getSignUpFormErrors(err)
      setFieldErrors({ email: mapped.email, password: mapped.password })
      setError(mapped.general || '')
      setAccountExists(mapped.accountExists)
    }
  }

  const submitName = async (nextName: string) => {
    if (!isLoaded) return
    Keyboard.dismiss()
    const trimmed = nextName.trim()
    reset()
    if (!trimmed) {
      setFieldErrors({ name: 'Enter your first name.' })
      return
    }
    setName(trimmed)
    if (!mayStartSignUp()) return
    try {
      await signUp.prepareEmailAddressVerification({ strategy: 'email_code' })
      setCodeSentTo(email)
      setStep('code')
    } catch (err) {
      const mapped = getSignUpFormErrors(err)
      setFieldErrors({ email: mapped.email })
      setError(mapped.general || '')
      setAccountExists(mapped.accountExists)
    }
  }

  const createAccount = async (fields: { name: string; password: string }) => {
    if (!isLoaded) return
    Keyboard.dismiss()
    const trimmedName = fields.name.trim()
    const missing: SavePlanFieldErrors = {
      name: trimmedName ? undefined : 'Enter your first name.',
      password: fields.password ? undefined : 'Use at least 8 characters.',
    }
    reset()
    if (missing.name || missing.password) {
      setFieldErrors(missing)
      return
    }
    setName(trimmedName)
    if (await enrollmentBlocked()) return
    if (!mayStartSignUp()) return
    try {
      // The Clerk instance doesn't collect names; the name goes to our users row.
      await signUp.create({ emailAddress: email, password: fields.password })
      await signUp.prepareEmailAddressVerification({ strategy: 'email_code' })
      setCodeSentTo(email)
      setStep('code')
    } catch (err) {
      const mapped = getSignUpFormErrors(err)
      setFieldErrors({ email: mapped.email, password: mapped.password })
      setError(mapped.general || '')
      setAccountExists(mapped.accountExists)
    }
  }

  const submitCode = async (code: string) => {
    if (!isLoaded) return
    reset()
    if (await enrollmentBlocked()) return
    try {
      const attempt = await signUp.attemptEmailAddressVerification({ code })
      if (attempt.status !== 'complete') {
        setError('Verification could not be completed. Try again.')
        return
      }
      const clerkId = await activate(setActive, attempt.createdSessionId)
      await finish('email', clerkId, { email, name })
    } catch (err) {
      if (err instanceof AccountChangedError) return accountChanged()
      setError(getVerificationErrorMessage(err))
    }
  }

  const resendCode = async () => {
    if (!isLoaded) return
    // First, so an old "New code sent." goes, and a second failure is new to the sheet.
    reset()
    try {
      await signUp.prepareEmailAddressVerification({ strategy: 'email_code' })
      setNotice('New code sent.')
    } catch {
      setError("We couldn't resend the code. Try again in a moment.")
    }
  }

  const goTo = (next: SavePlanStep) => {
    if (inFlight.current) return
    reset()
    setStep(next)
  }

  return {
    open,
    person,
    ageGroup,
    show: () => {
      // The box is unchecked again, so start from it. A code already sent still works.
      if (step !== 'code') goTo('choose')
      setOpen(true)
    },
    // Saving can't be cancelled halfway.
    onOpenChange: (next: boolean) => {
      if (step === 'saving') return
      if (next) setOpen(true)
      else close()
    },
    step,
    initialEmail: email,
    codeSentTo: codeSentTo || email,
    initialError: error,
    notice,
    fieldErrors,
    accountExists,
    isSubmitting: busy || step === 'saving',
    signedInAs: clerkUser ? (clerkUser.primaryEmailAddress?.emailAddress ?? 'your account') : null,
    showApple: isAppleSignInEnabled(),
    // The sheet calls these three only with the box checked. Google and Apple start from the first
    // step: an email sign-up that ended after the sheet closed can have left a later one behind.
    onContinueWithGoogle: () => {
      if (inFlight.current) return
      setAgreement('checked')
      setStep('choose')
      void submit(() => sso('oauth_google', 'Google'))
    },
    onContinueWithApple: () => {
      if (inFlight.current) return
      setAgreement('checked')
      setStep('choose')
      void submit(() => sso('oauth_apple', 'Apple'))
    },
    onChooseEmail: () => {
      if (inFlight.current) return
      setAgreement('checked')
      goTo('email')
    },
    onSubmitEmail: (next: string) => void submit(() => submitEmail(next)),
    onSubmitName: (nextName: string) => void submit(() => submitName(nextName)),
    onCreateAccount: (fields) => void submit(() => createAccount(fields)),
    onSubmitCode: (code) => void submit(() => submitCode(code)),
    onResendCode: () => void submit(resendCode),
    // Another address is another sign-up, so it starts from the box when that is unchecked.
    onChangeEmail: () => goTo(agreement === 'checked' ? 'email' : 'choose'),
    onBack: () => {
      const before = stepBefore(step)
      if (before) goTo(before)
    },
    onSaveSignedIn: () =>
      void submit(() => finish('existing_session', clerkUser?.id, { name: name || undefined })),
    onSwitchAccount: () =>
      void submit(async () => {
        await signOutOrSay(clerk)
      }),
    onSignInInstead: () => {
      if (inFlight.current) return
      close()
      router.push('/(auth)/sign-in' as Href)
    },
  }
}

export const ENROLLMENT_BLOCKED = 'Go back and answer every question before saving your plan.'

export const SAVE_PLAN_FAILED = "We couldn't save your plan. Check your connection and try again."

export const SAVE_PLAN_OFFLINE =
  "No connection, so your plan isn't saved yet. It's still on this phone."

/**
 * The server's own words when the plan has no workout to start on. Otherwise that there is no
 * connection, when the app knows it, and connection advice when it doesn't.
 */
export function savePlanErrorMessage(error: unknown, offline = false): string {
  if (error instanceof ConvexError) {
    const data = error.data as unknown
    const message =
      typeof data === 'string' ? data : (data as { message?: unknown } | null)?.message
    if (message === NO_STARTING_WORKOUT_MESSAGE) return NO_STARTING_WORKOUT_MESSAGE
  }
  return offline ? SAVE_PLAN_OFFLINE : SAVE_PLAN_FAILED
}
