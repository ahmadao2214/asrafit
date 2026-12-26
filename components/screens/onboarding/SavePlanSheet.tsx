import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  AccessibilityInfo,
  Platform,
  View,
  type TextInputInstance,
  type ViewInstance,
} from 'react-native'
import { XStack, YStack } from 'tamagui'
import { HEALTH_DISCLAIMER } from '../../../lib/legal'
import { isForward, stepBefore, type SavePlanStep } from '../../../lib/savePlanSteps'
import { DEFAULT_SPORT, type Scheme, type Sport } from '../../../lib/sportTokens'
import type { AgeGroup } from '../../../types'
import { SmallLoadingMark } from '../../loading'
import {
  ActionButton,
  Body,
  Supporting,
  SystemSheet,
  SystemThemeProvider,
  TextAction,
  focusOn,
  useSystemRoles,
} from '../../system'
import { PlanAcceptance } from './PlanAcceptance'
import {
  CODE_LENGTH,
  ErrorLine,
  SheetField,
  SignInWayButton,
  StepIn,
  VerificationCode,
  type SignInWay,
} from './SavePlanParts'

export type { SavePlanStep }

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function validateEmail(raw: string): string | null {
  const trimmed = raw.trim()
  if (!trimmed) return 'Enter your email address.'
  if (!EMAIL_PATTERN.test(trimmed)) return 'Enter a valid email address.'
  return null
}

const TITLES: Record<SavePlanStep, string> = {
  choose: 'Save your plan',
  email: "What's your email?",
  name: 'What should we call you?',
  account: 'Create your account',
  code: 'Check your email',
  saving: 'Save your plan',
}

/** The tallest the sheet gets, as a percent of the screen. */
const TALLEST = 92
/** Its height before the content is measured. A little short, so it only ever goes up. */
const FIRST_GUESS = [30]
/** A native screen reader needs the new step on screen before it can move to its title. */
const TITLE_FOCUS_MS = 100

export interface SavePlanFieldErrors {
  email?: string
  name?: string
  password?: string
}

export interface SavePlanSheetProps {
  ageGroup?: AgeGroup
  /** A new number when the sheet is for someone else: what was typed or agreed to goes. */
  person?: number
  open: boolean
  onOpenChange: (open: boolean) => void
  sport?: Sport | string
  scheme?: Scheme
  initialEmail?: string
  /** A general error, shown on whichever step is open. */
  initialError?: string
  /** Good news for the open step, such as a code sent again. */
  notice?: string
  isSubmitting?: boolean
  /** Default `choose`. */
  step?: SavePlanStep
  /** Shows Apple. Default true; off until Sign in with Apple is enabled. */
  showApple?: boolean
  /** Already signed in (a sign-up whose save failed): save to that account instead. */
  signedInAs?: string | null
  /** The address the code went to. */
  codeSentTo?: string
  fieldErrors?: SavePlanFieldErrors
  /** The email already has an account: offer sign-in. */
  accountExists?: boolean
  onContinueWithGoogle?: () => void
  onContinueWithApple?: () => void
  /** Continue with email: on to the email step. Nothing is sent yet. */
  onChooseEmail?: () => void
  onSubmitEmail?: (email: string) => void
  /** Passwordless sign-up: the first name, collected before the code is sent. */
  onSubmitName?: (name: string) => void
  onCreateAccount?: (fields: { name: string; password: string }) => void
  onSubmitCode?: (code: string) => void
  onResendCode?: () => void
  onChangeEmail?: () => void
  /** To the step before (`stepBefore`), from the header or Android's Back. */
  onBack?: () => void
  onSaveSignedIn?: () => void
  onSwitchAccount?: () => void
  onSignInInstead?: () => void
  testID?: string
}

/**
 * The box: checked, or asked for because a button was tapped first (`asks` times). Kept with who
 * agreed and to which wording, so no render can show one person's agreement as the next one's.
 */
type Agreement = { by: string; checked: true } | { by: string; checked: false; asks: number }

function SavePlanSheetInner({
  ageGroup,
  person = 0,
  open,
  onOpenChange,
  sport,
  scheme,
  initialEmail = '',
  initialError = '',
  notice = '',
  isSubmitting = false,
  step = 'choose',
  showApple = true,
  signedInAs = null,
  codeSentTo,
  fieldErrors = {},
  accountExists = false,
  onContinueWithGoogle,
  onContinueWithApple,
  onChooseEmail,
  onSubmitEmail,
  onSubmitName,
  onCreateAccount,
  onSubmitCode,
  onResendCode,
  onChangeEmail,
  onBack,
  onSaveSignedIn,
  onSwitchAccount,
  onSignInInstead,
  testID,
}: Required<Pick<SavePlanSheetProps, 'open' | 'onOpenChange' | 'sport' | 'scheme' | 'testID'>> &
  Omit<SavePlanSheetProps, 'open' | 'onOpenChange' | 'sport' | 'scheme' | 'testID'>) {
  const roles = useSystemRoles()

  const by = `${person} ${ageGroup}`
  const [latest, setAgreement] = useState<Agreement | null>(null)
  const agreement = latest?.by === by ? latest : null
  const accepted = agreement?.checked === true
  const asks = agreement?.checked === false ? agreement.asks : 0
  const [disclaimer, setDisclaimer] = useState(false)
  useEffect(() => {
    setAgreement(null)
    setDisclaimer(false)
  }, [open, by])

  /** Which button is working, while `isSubmitting`. */
  const [started, setStarted] = useState<SignInWay | null>(null)
  /** Everything that starts an account or a save goes through here: never without the box. */
  const ifAgreed = (start: (() => void) | undefined, way: SignInWay | null = null) => {
    if (isSubmitting) return
    if (!accepted) {
      setAgreement({ by, checked: false, asks: asks + 1 })
      return
    }
    setStarted(way)
    start?.()
  }

  const [email, setEmail] = useState(initialEmail)
  const [error, setError] = useState(initialError)
  /** What this sheet found wrong with the open step's one field, before sending anything. */
  const [typo, setTypo] = useState('')
  const [code, setCode] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  // Name and password stay uncontrolled: re-rendering the sheet on every
  // keystroke dropped characters on iOS.
  const account = useRef({ name: '', password: '' })
  const emailRef = useRef<TextInputInstance>(null)
  const nameRef = useRef<TextInputInstance>(null)
  const passwordRef = useRef<TextInputInstance>(null)
  const codeRef = useRef<TextInputInstance>(null)
  /** The open step's button, kept above the keyboard with the field (#457). */
  const submitRef = useRef<ViewInstance>(null)
  const typedBy = useRef(person)
  useLayoutEffect(() => {
    if (typedBy.current === person) return
    typedBy.current = person
    account.current = { name: '', password: '' }
    setEmail('')
    setCode('')
    setShowPassword(false)
  }, [person])

  useEffect(() => {
    setEmail(initialEmail)
  }, [initialEmail])

  useEffect(() => {
    setError(initialError)
  }, [initialError])

  useEffect(() => {
    setTypo('')
  }, [open, step])

  // A fresh code box each time the code step opens, or a code is rejected.
  useEffect(() => {
    if (step !== 'code' || initialError) setCode('')
  }, [step, initialError])

  // A field's error goes once the athlete types in it. The next answer brings a new object.
  const [fixed, setFixed] = useState<{ of: SavePlanFieldErrors; fields: string[] } | null>(null)
  const wrong = (field: keyof SavePlanFieldErrors) =>
    fixed?.of === fieldErrors && fixed.fields.includes(field) ? undefined : fieldErrors[field]
  const typedIn = (field: keyof SavePlanFieldErrors) => {
    if (!wrong(field)) return
    setFixed((now) => ({
      of: fieldErrors,
      fields: [...(now?.of === fieldErrors ? now.fields : []), field],
    }))
  }
  const emailError = typo || wrong('email')
  /** The address they sent has an account. Not once they change it. */
  const hasAccount = accountExists && email.trim() === initialEmail
  /** No field of its own on these two steps for a problem with the address. */
  const problem = error || (step === 'name' || step === 'account' ? fieldErrors.email : undefined)

  // To the field that is wrong, once it can be typed in again. When the address has an account
  // the way on is the button, so the keyboard stays down.
  const wrongField = isSubmitting
    ? null
    : step === 'email' && emailError && !hasAccount
      ? emailRef
      : (step === 'name' || step === 'account') && wrong('name')
        ? nameRef
        : step === 'account' && wrong('password')
          ? passwordRef
          : step === 'code' && (typo || error)
            ? codeRef
            : null
  useEffect(() => {
    if (open) wrongField?.current?.focus()
  }, [open, wrongField])

  const submitEmail = () => {
    if (isSubmitting) return
    if (hasAccount) {
      onSignInInstead?.()
      return
    }
    const mistake = validateEmail(email)
    setTypo(mistake ?? '')
    if (mistake) emailRef.current?.focus()
    else onSubmitEmail?.(email.trim())
  }
  const submitName = () => {
    if (!isSubmitting) onSubmitName?.(account.current.name)
  }
  const createAccount = () => {
    if (!isSubmitting) onCreateAccount?.({ ...account.current })
  }
  const submitCode = () => {
    if (isSubmitting) return
    if (code.length < CODE_LENGTH) {
      setTypo(`Enter all ${CODE_LENGTH} digits.`)
      codeRef.current?.focus()
    } else onSubmitCode?.(code)
  }

  // Which side the open step came in from. None when the sheet itself has just opened.
  const [shown, setShown] = useState({ open, step, from: null as 'left' | 'right' | null })
  if (shown.open !== open || shown.step !== step) {
    const from = !open || !shown.open ? null : isForward(shown.step, step) ? 'right' : 'left'
    setShown({ open, step, from })
  }

  // iOS has no live regions, so it is told; Android and web hear the status line.
  useEffect(() => {
    if (open && notice && Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(notice)
  }, [open, notice])

  // A new step reads its title first, wherever focus was.
  const titleRef = useRef<ViewInstance>(null)
  const face = disclaimer ? 'disclaimer' : step
  const lastFace = useRef<string>(face)
  useEffect(() => {
    if (lastFace.current === face) return
    lastFace.current = face
    if (!open) return
    if (Platform.OS === 'web') {
      focusOn(titleRef.current)
      return
    }
    const timer = setTimeout(() => focusOn(titleRef.current), TITLE_FOCUS_MS)
    return () => clearTimeout(timer)
  }, [open, face])

  if (disclaimer) {
    const back = () => setDisclaimer(false)
    return (
      <SystemSheet
        open={open}
        onOpenChange={back}
        sport={sport}
        scheme={scheme}
        title={HEALTH_DISCLAIMER.title}
        titleRole="display"
        titleRef={titleRef}
        snapPoints={[88]}
        // This page only goes back to the plan. A swipe would hide the sheet both share
        dismissOnSnapToBottom={false}
        testID={`${testID}-disclaimer`}
        headerAction={
          <TextAction testID={`${testID}-disclaimer-back`} label="Back" onPress={back} />
        }
      >
        <YStack gap="$4">
          <Supporting opacity={1}>{HEALTH_DISCLAIMER.notice}</Supporting>
          {HEALTH_DISCLAIMER.sections.map(({ heading, body }) => (
            <YStack key={heading} gap="$1">
              <Supporting fontWeight="600" opacity={1}>
                {heading}
              </Supporting>
              <Supporting>{body}</Supporting>
            </YStack>
          ))}
        </YStack>
      </SystemSheet>
    )
  }

  const goesBack = stepBefore(step) !== null
  const errorLine = problem ? <ErrorLine testID={`${testID}-error`}>{problem}</ErrorLine> : null
  const acceptance = (
    // Its last line has room under it for the thumb, on top of the sheet's own padding.
    <YStack mb="$-2">
      <PlanAcceptance
        testID={testID}
        ageGroup={ageGroup}
        checked={accepted}
        asks={asks}
        onToggle={() => {
          if (!isSubmitting) setAgreement(accepted ? null : { by, checked: true })
        }}
        onDisclaimer={() => setDisclaimer(true)}
      />
    </YStack>
  )
  const nameField = (
    <SheetField
      ref={nameRef as never}
      testID={`${testID}-name`}
      label="First name"
      error={wrong('name')}
      defaultValue={account.current.name}
      onChangeText={(next) => {
        account.current.name = next
        typedIn('name')
      }}
      autoComplete="given-name"
      textContentType="givenName"
      {...(step === 'account'
        ? {
            returnKeyType: 'next' as const,
            submitBehavior: 'submit' as const,
            onSubmitEditing: () => passwordRef.current?.focus(),
          }
        : { returnKeyType: 'done' as const, onSubmitEditing: submitName })}
    />
  )

  return (
    <SystemSheet
      open={open}
      onOpenChange={onOpenChange}
      onBack={goesBack ? onBack : undefined}
      sport={sport}
      scheme={scheme}
      title={TITLES[step]}
      titleRole="display"
      titleRef={titleRef}
      snapPoints={FIRST_GUESS}
      fitContentUpTo={TALLEST}
      keyboardSnapPoints={[88]}
      revealFocusedInput
      revealThroughRef={submitRef}
      dismissOnSnapToBottom={step !== 'saving'}
      testID={testID}
      headerAction={
        step === 'saving' ? undefined : goesBack ? (
          <TextAction
            testID={`${testID}-back`}
            label="Back"
            onPress={onBack}
            disabled={isSubmitting}
          />
        ) : (
          <TextAction
            testID={`${testID}-close`}
            label="Close"
            onPress={() => onOpenChange(false)}
            accessibilityLabel="Close save plan sheet"
          />
        )
      }
    >
      <StepIn key={step} from={shown.from}>
        {step === 'choose' && signedInAs ? (
          <YStack gap="$2">
            <YStack gap="$3">
              <YStack>
                <Supporting>Signed in as</Supporting>
                <Body
                  fontWeight="600"
                  numberOfLines={1}
                  ellipsizeMode="middle"
                  testID={`${testID}-signed-in-as`}
                >
                  {signedInAs}
                </Body>
              </YStack>
              {errorLine}
              <ActionButton
                testID={`${testID}-signed-in`}
                label={error ? 'Try again' : 'Save to this account'}
                onPress={() => ifAgreed(onSaveSignedIn)}
                loading={isSubmitting}
              />
              <TextAction
                testID={`${testID}-switch-account`}
                label="Use a different account"
                onPress={onSwitchAccount}
              />
            </YStack>
            {acceptance}
          </YStack>
        ) : null}

        {step === 'choose' && !signedInAs ? (
          <YStack gap="$2">
            <YStack gap="$3">
              {errorLine}
              {(
                [
                  ['google', `${testID}-google`, onContinueWithGoogle],
                  ['apple', `${testID}-apple`, onContinueWithApple],
                  ['email', `${testID}-email`, onChooseEmail],
                ] as const
              ).map(([way, id, start]) =>
                way === 'apple' && !showApple ? null : (
                  <SignInWayButton
                    key={way}
                    way={way}
                    testID={id}
                    onPress={() => ifAgreed(start, way)}
                    busy={isSubmitting && started === way}
                    blocked={isSubmitting}
                  />
                )
              )}
            </YStack>
            {acceptance}
          </YStack>
        ) : null}

        {step === 'email' ? (
          <YStack gap="$4">
            {errorLine}
            <SheetField
              ref={emailRef as never}
              testID={`${testID}-email-input`}
              errorTestID={`${testID}-email-error`}
              label="Email address"
              error={emailError}
              placeholder="you@example.com"
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="email"
              textContentType="emailAddress"
              returnKeyType="done"
              submitBehavior="submit"
              editable={!isSubmitting}
              value={email}
              onChangeText={(next) => {
                if (isSubmitting) return
                setEmail(next)
                if (error) setError('')
                if (typo) setTypo('')
                typedIn('email')
              }}
              onSubmitEditing={submitEmail}
            />
            <View ref={submitRef} collapsable={false}>
              {/* The same button throughout: with an account already, signing in is the way on. */}
              <ActionButton
                testID={hasAccount ? `${testID}-sign-in` : `${testID}-submit`}
                label={hasAccount ? 'Sign in instead' : 'Continue'}
                onPress={submitEmail}
                loading={isSubmitting}
              />
            </View>
          </YStack>
        ) : null}

        {step === 'name' ? (
          <YStack gap="$4">
            {errorLine}
            {nameField}
            <View ref={submitRef} collapsable={false}>
              <ActionButton
                testID={`${testID}-name-continue`}
                label="Send code"
                loading={isSubmitting}
                onPress={submitName}
              />
            </View>
          </YStack>
        ) : null}

        {step === 'account' ? (
          <YStack gap="$4">
            <Supporting testID={`${testID}-supporting`} opacity={1}>
              {`For ${codeSentTo ?? email}`}
            </Supporting>
            {errorLine}
            {nameField}
            <SheetField
              ref={passwordRef as never}
              testID={`${testID}-password`}
              label="Password, 8 characters or more"
              error={wrong('password')}
              defaultValue={account.current.password}
              onChangeText={(next) => {
                account.current.password = next
                typedIn('password')
              }}
              secureTextEntry={!showPassword}
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="new-password"
              textContentType="newPassword"
              returnKeyType="done"
              onSubmitEditing={createAccount}
              trailing={
                <TextAction
                  testID={`${testID}-show-password`}
                  label={showPassword ? 'Hide' : 'Show'}
                  accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
                  onPress={() => setShowPassword((now) => !now)}
                />
              }
            />
            <View ref={submitRef} collapsable={false}>
              <ActionButton
                testID={accountExists ? `${testID}-sign-in` : `${testID}-create`}
                label={accountExists ? 'Sign in instead' : 'Create account'}
                loading={isSubmitting}
                onPress={accountExists ? onSignInInstead : createAccount}
              />
            </View>
          </YStack>
        ) : null}

        {step === 'code' ? (
          <YStack gap="$4">
            <Supporting testID={`${testID}-supporting`} opacity={1}>
              {'Enter the 6-digit code we sent to '}
              <Supporting opacity={1} fontWeight="600">
                {codeSentTo ?? email}
              </Supporting>
              .
            </Supporting>
            <YStack gap="$2">
              <VerificationCode
                ref={codeRef}
                testID={`${testID}-code`}
                value={code}
                disabled={isSubmitting}
                failed={!!(typo || error)}
                onChange={(digits) => {
                  setCode(digits)
                  if (error) setError('')
                  if (typo) setTypo('')
                  if (digits.length === CODE_LENGTH) onSubmitCode?.(digits)
                }}
              />
              {typo || error ? (
                <ErrorLine testID={`${testID}-error`}>{typo || error}</ErrorLine>
              ) : notice ? (
                <Supporting
                  testID={`${testID}-notice`}
                  opacity={1}
                  accessibilityLiveRegion="polite"
                  role="status"
                >
                  {notice}
                </Supporting>
              ) : null}
            </YStack>
            <View ref={submitRef} collapsable={false}>
              <ActionButton
                testID={`${testID}-verify`}
                label="Save my plan"
                loading={isSubmitting}
                onPress={submitCode}
              />
            </View>
            <XStack flexWrap="wrap" justify="space-between" columnGap="$6">
              <TextAction
                testID={`${testID}-resend`}
                label="Resend code"
                disabled={isSubmitting}
                onPress={() => {
                  setCode('')
                  setTypo('')
                  onResendCode?.()
                }}
              />
              {/* Hidden while the code is checked, so a late success can't save to the old address. */}
              {isSubmitting ? null : (
                <TextAction
                  testID={`${testID}-change-email`}
                  label="Change email"
                  onPress={onChangeEmail}
                />
              )}
            </XStack>
          </YStack>
        ) : null}

        {step === 'saving' ? (
          <YStack gap="$3" items="center" pb="$4" testID={`${testID}-saving`}>
            <SmallLoadingMark sport={sport} scheme={roles.scheme} />
            <Supporting opacity={1}>Saving your plan…</Supporting>
          </YStack>
        ) : null}
      </StepIn>
    </SystemSheet>
  )
}

/**
 * Save Plan sheet (Instrument sheet via `<SystemSheet>`).
 * Inherits modal dialog semantics, Tab focus containment, Escape dismissal + focus
 * restore, native keyboard snap elevation, and reduced-motion direct animation.
 */
export function SavePlanSheet({
  sport = DEFAULT_SPORT,
  scheme = 'chalkboard',
  testID = 'save-plan-sheet',
  ...rest
}: SavePlanSheetProps) {
  return (
    <SystemThemeProvider sport={sport} scheme={scheme}>
      <SavePlanSheetInner sport={sport} scheme={scheme} testID={testID} {...rest} />
    </SystemThemeProvider>
  )
}
