import React, { useEffect, useRef, useState } from 'react'
import { Platform, Pressable } from 'react-native'
import { Input, Spinner, Text, XStack, YStack, type ColorTokens } from 'tamagui'
import { RADIUS_ROLES, SPACE } from '../../../lib/spaceScale'
import { DEFAULT_SPORT, type Scheme, type Sport } from '../../../lib/sportTokens'
import { TYPE_SCALE } from '../../../lib/typeScale'
import { GoogleIcon } from '../../GoogleIcon'
import {
  ActionButton,
  Divider,
  MUTED_OPACITY,
  Supporting,
  SystemSheet,
  SystemThemeProvider,
  TextAction,
  hexWithAlpha,
  useSystemRoles,
} from '../../system'
import { ACTION_BUTTON_HEIGHT, ACTION_BUTTON_RADIUS } from '../../system/Button'

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function BrandLabel({ brand, words }: { brand: 'google' | 'apple'; words: ColorTokens }) {
  return (
    <XStack items="center" gap="$2.5">
      {brand === 'google' ? <GoogleIcon size={18} /> : null}
      <Text fontFamily="$body" fontSize={TYPE_SCALE.body.size} fontWeight="600" color={words}>
        {brand === 'google' ? 'Continue with Google' : 'Continue with Apple'}
      </Text>
    </XStack>
  )
}

function validateEmail(raw: string): string | null {
  const trimmed = raw.trim()
  if (!trimmed) return 'Enter your email address to save your plan.'
  if (!EMAIL_PATTERN.test(trimmed)) return 'Enter a valid email address.'
  return null
}

/**
 * Where the sheet is. `choose` is the designed face (Google, Apple, email).
 * An email sign-up asks for a first name (`name`) before the code. A Clerk
 * instance that still requires a password uses `account` (name and password)
 * instead. `saving` holds while the program saves.
 */
export type SavePlanStep = 'choose' | 'name' | 'account' | 'code' | 'saving'

export interface SavePlanFieldErrors {
  email?: string
  name?: string
  password?: string
}

export interface SavePlanSheetProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  sport?: Sport | string
  scheme?: Scheme
  initialEmail?: string
  /** A general error, shown on whichever step is open. */
  initialError?: string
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
  onSubmitEmail?: (email: string) => void
  /** Passwordless sign-up: the first name, collected before the code is sent. */
  onSubmitName?: (name: string) => void
  onCreateAccount?: (fields: { name: string; password: string }) => void
  onSubmitCode?: (code: string) => void
  onResendCode?: () => void
  onChangeEmail?: () => void
  onSaveSignedIn?: () => void
  onSwitchAccount?: () => void
  onSignInInstead?: () => void
  testID?: string
}

const CODE_LENGTH = 6

/** A labelled sheet field in the instrument style; the label sits above it. */
function SheetField({
  label,
  error,
  testID,
  ...input
}: {
  label: string
  error?: string
  testID: string
} & React.ComponentProps<typeof Input>) {
  const roles = useSystemRoles()
  const hairlineColor = hexWithAlpha(roles.words, MUTED_OPACITY)
  return (
    <YStack gap="$2">
      <Supporting fontWeight="500">{label}</Supporting>
      <Input
        testID={testID}
        minH={48}
        px="$3"
        rounded={RADIUS_ROLES.control}
        borderWidth={1}
        borderColor={hairlineColor}
        bg={roles.instrumentBackground}
        color={roles.words}
        placeholderTextColor={hairlineColor}
        accessibilityLabel={label}
        fontFamily="$body"
        fontSize={TYPE_SCALE.body.size}
        focusStyle={{ borderColor: roles.marker, borderWidth: 2 }}
        {...input}
      />
      {error ? (
        <Supporting
          testID={`${testID}-error`}
          opacity={1}
          color="words"
          accessibilityLiveRegion="polite"
          role="alert"
        >
          {error}
        </Supporting>
      ) : null}
    </YStack>
  )
}

function HairlineAuthButton({
  brand,
  onPress,
  disabled,
  testID,
}: {
  brand: 'google' | 'apple'
  onPress?: () => void
  disabled?: boolean
  testID: string
}) {
  const roles = useSystemRoles()
  const borderColor = hexWithAlpha(roles.words, MUTED_OPACITY)
  const label = brand === 'google' ? 'Continue with Google' : 'Continue with Apple'

  return (
    <Pressable
      testID={testID}
      onPress={disabled ? undefined : onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: Boolean(disabled) }}
      aria-disabled={Boolean(disabled)}
      style={({ pressed }) => ({
        width: '100%',
        minHeight: ACTION_BUTTON_HEIGHT,
        borderRadius: ACTION_BUTTON_RADIUS,
        borderWidth: 1,
        borderColor: String(borderColor),
        backgroundColor: 'transparent',
        paddingHorizontal: SPACE[4],
        justifyContent: 'center',
        alignItems: 'center',
        opacity: disabled ? 0.5 : pressed ? MUTED_OPACITY : 1,
        cursor: Platform.OS === 'web' && !disabled ? 'pointer' : 'auto',
      })}
    >
      <BrandLabel brand={brand} words={roles.words} />
    </Pressable>
  )
}

function SavePlanSheetInner({
  open,
  onOpenChange,
  sport,
  scheme,
  initialEmail = '',
  initialError = '',
  isSubmitting = false,
  step = 'choose',
  showApple = true,
  signedInAs = null,
  codeSentTo,
  fieldErrors = {},
  accountExists = false,
  onContinueWithGoogle,
  onContinueWithApple,
  onSubmitEmail,
  onSubmitName,
  onCreateAccount,
  onSubmitCode,
  onResendCode,
  onChangeEmail,
  onSaveSignedIn,
  onSwitchAccount,
  onSignInInstead,
  testID,
}: Required<Pick<SavePlanSheetProps, 'open' | 'onOpenChange' | 'sport' | 'scheme' | 'testID'>> &
  Omit<SavePlanSheetProps, 'open' | 'onOpenChange' | 'sport' | 'scheme' | 'testID'>) {
  const roles = useSystemRoles()
  const hairlineColor = hexWithAlpha(roles.words, MUTED_OPACITY)
  const [email, setEmail] = useState(initialEmail)
  const [error, setError] = useState(initialError)
  const [code, setCode] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  // Name and password stay uncontrolled: re-rendering the sheet on every
  // keystroke dropped characters on iOS.
  const account = useRef({ name: '', password: '' })

  useEffect(() => {
    setEmail(initialEmail)
  }, [initialEmail])

  useEffect(() => {
    setError(initialError)
  }, [initialError])

  // A fresh code box each time the code step opens, or a code is rejected.
  useEffect(() => {
    if (step !== 'code' || initialError) setCode('')
  }, [step, initialError])

  const handleSubmit = () => {
    if (isSubmitting) return
    const validationError = validateEmail(email)
    if (validationError) {
      setError(validationError)
      return
    }
    setError('')
    onSubmitEmail?.(email.trim())
  }

  return (
    <SystemSheet
      open={open}
      onOpenChange={onOpenChange}
      sport={sport}
      scheme={scheme}
      title={step === 'code' ? 'Check your email' : 'Save your plan'}
      snapPoints={step === 'choose' ? [65] : [88]}
      keyboardSnapPoints={[88]}
      dismissOnSnapToBottom={step !== 'saving'}
      testID={testID}
      headerAction={
        <TextAction
          testID={`${testID}-close`}
          label="Close"
          onPress={() => onOpenChange(false)}
          disabled={step === 'saving'}
          accessibilityLabel="Close save plan sheet"
        />
      }
    >
      <YStack gap="$4">
        <Supporting testID={`${testID}-supporting`}>
          {step === 'code'
            ? `Enter the 6-digit code we sent to ${codeSentTo ?? email}.`
            : step === 'name'
              ? 'What should we call you?'
              : step === 'account'
                ? `Create your account for ${codeSentTo ?? email}.`
                : 'Keep your training play synced across devices.'}
        </Supporting>

        {error && step !== 'choose' ? (
          <Supporting
            testID={`${testID}-error`}
            opacity={1}
            color="words"
            accessibilityLiveRegion="polite"
            role="alert"
          >
            {error}
          </Supporting>
        ) : null}

        {step === 'saving' ? (
          <XStack gap="$3" items="center" py="$4" testID={`${testID}-saving`}>
            <Spinner color={roles.words} />
            <Supporting opacity={1}>Saving your plan…</Supporting>
          </XStack>
        ) : null}

        {step === 'choose' && signedInAs ? (
          <YStack gap="$3">
            {error ? (
              <Supporting
                testID={`${testID}-error`}
                opacity={1}
                color="words"
                accessibilityLiveRegion="polite"
                role="alert"
              >
                {error}
              </Supporting>
            ) : null}
            <Supporting numberOfLines={1} ellipsizeMode="middle" testID={`${testID}-signed-in-as`}>
              {`Signed in as ${signedInAs}`}
            </Supporting>
            <ActionButton
              testID={`${testID}-signed-in`}
              label="Save to this account"
              onPress={onSaveSignedIn}
              loading={isSubmitting}
            />
            <TextAction
              testID={`${testID}-switch-account`}
              label="Use a different account"
              onPress={onSwitchAccount}
            />
          </YStack>
        ) : null}

        {step === 'choose' && !signedInAs ? (
          <>
            {/* Hairline outline auth choices — never a second filled button */}
            <YStack gap="$3">
              <HairlineAuthButton
                testID={`${testID}-google`}
                brand="google"
                onPress={onContinueWithGoogle}
                disabled={isSubmitting}
              />
              {showApple ? (
                <HairlineAuthButton
                  testID={`${testID}-apple`}
                  brand="apple"
                  onPress={onContinueWithApple}
                  disabled={isSubmitting}
                />
              ) : null}
            </YStack>

            <Divider sport={sport} scheme={scheme} testID={`${testID}-divider`} />

            <YStack gap="$3">
              <YStack gap="$2">
                <Supporting fontWeight="500">Email address</Supporting>
                <Input
                  testID={`${testID}-email-input`}
                  minH={48}
                  px="$3"
                  rounded={RADIUS_ROLES.control}
                  borderWidth={1}
                  borderColor={hairlineColor}
                  bg={roles.instrumentBackground}
                  color={roles.words}
                  placeholderTextColor={hairlineColor}
                  placeholder="you@example.com"
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="email"
                  returnKeyType="done"
                  editable={!isSubmitting}
                  accessibilityLabel="Email address"
                  fontFamily="$body"
                  fontSize={TYPE_SCALE.body.size}
                  value={email}
                  onChangeText={(next) => {
                    if (isSubmitting) return
                    setEmail(next)
                    if (error) setError('')
                  }}
                  onSubmitEditing={handleSubmit}
                  focusStyle={{ borderColor: roles.marker, borderWidth: 2 }}
                />
                {error || fieldErrors.email ? (
                  <Supporting
                    testID={`${testID}-email-error`}
                    opacity={1}
                    color="words"
                    accessibilityLiveRegion="polite"
                    role="alert"
                  >
                    {error || fieldErrors.email}
                  </Supporting>
                ) : null}
              </YStack>

              <ActionButton
                testID={`${testID}-submit`}
                label="Send code"
                onPress={handleSubmit}
                loading={isSubmitting}
              />
              {accountExists ? (
                <TextAction
                  testID={`${testID}-sign-in`}
                  label="Sign in instead"
                  onPress={onSignInInstead}
                />
              ) : null}
            </YStack>
          </>
        ) : null}

        {step === 'name' ? (
          <YStack gap="$3">
            <SheetField
              testID={`${testID}-name`}
              label="First name"
              error={fieldErrors.name}
              defaultValue={account.current.name}
              onChangeText={(next) => {
                account.current.name = next
              }}
              autoComplete="given-name"
              textContentType="givenName"
              returnKeyType="done"
            />
            <ActionButton
              testID={`${testID}-name-continue`}
              label="Send code"
              loading={isSubmitting}
              onPress={() => {
                if (!isSubmitting) onSubmitName?.(account.current.name)
              }}
            />
            <TextAction
              testID={`${testID}-change-email`}
              label="Change email"
              disabled={isSubmitting}
              onPress={onChangeEmail}
            />
          </YStack>
        ) : null}

        {step === 'account' ? (
          <YStack gap="$3">
            <SheetField
              testID={`${testID}-name`}
              label="First name"
              error={fieldErrors.name}
              defaultValue={account.current.name}
              onChangeText={(next) => {
                account.current.name = next
              }}
              autoComplete="given-name"
              textContentType="givenName"
              returnKeyType="next"
            />
            <SheetField
              testID={`${testID}-password`}
              label="Password"
              error={fieldErrors.password ?? fieldErrors.email}
              defaultValue={account.current.password}
              onChangeText={(next) => {
                account.current.password = next
              }}
              secureTextEntry={!showPassword}
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="new-password"
              textContentType="newPassword"
              returnKeyType="done"
            />
            <TextAction
              testID={`${testID}-show-password`}
              label={showPassword ? 'Hide password' : 'Show password'}
              onPress={() => setShowPassword((shown) => !shown)}
            />
            <ActionButton
              testID={`${testID}-create`}
              label="Create account"
              loading={isSubmitting}
              onPress={() => {
                if (!isSubmitting) onCreateAccount?.({ ...account.current })
              }}
            />
            {accountExists ? (
              <TextAction
                testID={`${testID}-sign-in`}
                label="Sign in instead"
                onPress={onSignInInstead}
              />
            ) : null}
            <TextAction
              testID={`${testID}-change-email`}
              label="Change email"
              disabled={isSubmitting}
              onPress={onChangeEmail}
            />
          </YStack>
        ) : null}

        {step === 'code' ? (
          <YStack gap="$3">
            <SheetField
              testID={`${testID}-code`}
              label="Verification code"
              value={code}
              editable={!isSubmitting}
              onChangeText={(next) => {
                if (isSubmitting) return
                const digits = next.replace(/\D/g, '').slice(0, CODE_LENGTH)
                setCode(digits)
                if (error) setError('')
                // The code submits itself at six digits.
                if (digits.length === CODE_LENGTH) onSubmitCode?.(digits)
              }}
              keyboardType="number-pad"
              maxLength={CODE_LENGTH}
              autoComplete="one-time-code"
              textContentType="oneTimeCode"
            />
            <ActionButton
              testID={`${testID}-verify`}
              label="Verify and save"
              loading={isSubmitting}
              disabled={code.length < CODE_LENGTH}
              onPress={() => {
                if (!isSubmitting) onSubmitCode?.(code)
              }}
            />
            <TextAction
              testID={`${testID}-resend`}
              label="Resend code"
              disabled={isSubmitting}
              onPress={onResendCode}
            />
            {/* Hidden while the code is checked, so a late success can't save to the old address. */}
            {isSubmitting ? null : (
              <TextAction
                testID={`${testID}-change-email`}
                label="Change email"
                onPress={onChangeEmail}
              />
            )}
          </YStack>
        ) : null}
      </YStack>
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
