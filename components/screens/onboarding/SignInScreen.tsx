import React, { useEffect, useRef, useState } from 'react'
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  TextInput,
  View,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useKeyboardOffset } from '../../../hooks/useWindowInsets'
import { Input, Text, XStack, YStack } from 'tamagui'
import { RADIUS_ROLES, SPACE } from '../../../lib/spaceScale'
import { DEFAULT_SPORT, type Scheme, type Sport } from '../../../lib/sportTokens'
import { TYPE_SCALE } from '../../../lib/typeScale'
import { GoogleIcon } from '../../GoogleIcon'
import {
  ActionButton,
  Display,
  Divider,
  MUTED_OPACITY,
  Supporting,
  SystemThemeProvider,
  TextAction,
  hexWithAlpha,
  useSystemRoles,
} from '../../system'
import { ACTION_BUTTON_HEIGHT, ACTION_BUTTON_RADIUS } from '../../system/Button'

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const CODE_PATTERN = /^\d{6}$/
const CODE_LENGTH = 6

function validateEmail(raw: string): string | null {
  const trimmed = raw.trim()
  if (!trimmed) return 'Enter your email address to continue.'
  if (!EMAIL_PATTERN.test(trimmed)) return 'Enter a valid email address.'
  return null
}

function CodeCells({
  value,
  onChange,
  onSubmit,
  disabled = false,
  testID,
  borderColor,
  color,
  background,
}: {
  value: string
  onChange: (next: string) => void
  onSubmit?: () => void
  disabled?: boolean
  testID: string
  borderColor: string
  color: string
  background: string
}) {
  const inputs = useRef<Array<React.ElementRef<typeof TextInput> | null>>([])
  // The athlete came back to a filled first cell. Without this, two keys typed
  // before the focus moves on would look the same as one typed over a digit.
  const cameBackToFirst = useRef(false)
  // The cursor sat before the first cell's digit, so new text went in front of it
  const cursorBeforeFirst = useRef(false)

  const write = (index: number, text: string) => {
    if (disabled) return
    let digits = text.replace(/\D/g, '')
    if (!digits) return
    // The first cell has room for a whole code, so one digit typed there, or a
    // whole code pasted, joins the digit it holds
    const held = value[0]
    const added = digits.length === 2 || digits.length === CODE_LENGTH + 1
    if (index === 0 && held && cameBackToFirst.current && added) {
      const heldIsLast = digits.endsWith(held) && cursorBeforeFirst.current
      digits = digits.startsWith(held) && !heldIsLast ? digits.slice(1) : digits.slice(0, -1)
    }
    cameBackToFirst.current = false
    cursorBeforeFirst.current = false
    const prefix = value.slice(0, index)
    const suffix = value.slice(index + digits.length)
    const next = (prefix + digits + suffix).slice(0, CODE_LENGTH)
    onChange(next)
    const focusAt = Math.min(index + digits.length, CODE_LENGTH - 1)
    inputs.current[focusAt]?.focus()
  }

  const erase = (index: number) => {
    if (disabled) return
    if (value[index]) {
      onChange(value.slice(0, index) + value.slice(index + 1))
      return
    }
    if (index === 0) return
    onChange(value.slice(0, index - 1) + value.slice(index))
    inputs.current[index - 1]?.focus()
  }

  return (
    <View
      testID={testID}
      accessibilityLabel="Verification code"
      style={{ flexDirection: 'row', gap: 8 }}
    >
      {Array.from({ length: CODE_LENGTH }, (_, index) => (
        <TextInput
          key={index}
          ref={(node) => {
            inputs.current[index] = node
          }}
          nativeID={`${testID}-digit-${index}`}
          testID={`${testID}-digit-${index}`}
          value={value[index] ?? ''}
          editable={!disabled}
          onFocus={() => {
            if (index === 0) cameBackToFirst.current = Boolean(value[0])
          }}
          onSelectionChange={({ nativeEvent: { selection } }) => {
            // Past 1 is where the cursor landed after a paste, not where it was
            if (index === 0 && selection.end <= 1) cursorBeforeFirst.current = selection.end === 0
          }}
          onChangeText={(text) => write(index, text)}
          onSubmitEditing={disabled ? undefined : onSubmit}
          onKeyPress={({ nativeEvent }) => {
            if (nativeEvent.key === 'Backspace') erase(index)
          }}
          keyboardType="number-pad"
          maxLength={index === 0 ? CODE_LENGTH + (value[0] ? 1 : 0) : 1}
          textAlign="center"
          accessibilityLabel={`Digit ${index + 1} of ${CODE_LENGTH}`}
          style={{
            width: 44,
            height: 52,
            borderWidth: 1,
            borderColor,
            borderRadius: 12,
            backgroundColor: background,
            color,
            fontSize: 22,
            fontVariant: ['tabular-nums'],
          }}
        />
      ))}
    </View>
  )
}

function validateCode(raw: string): string | null {
  const digits = raw.replace(/\D/g, '')
  if (!CODE_PATTERN.test(digits)) return 'Enter the 6-digit code sent to your email.'
  return null
}

/**
 * A hairline outline button for Google or Apple, as on the First Run's save
 * sheet: the filled button stays "Send code".
 */
function SsoButton({
  brand,
  onPress,
  disabled = false,
  testID,
}: {
  brand: 'google' | 'apple'
  onPress: () => void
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
      accessibilityState={{ disabled }}
      aria-disabled={disabled}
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
      <XStack items="center" gap="$2.5">
        {brand === 'google' ? <GoogleIcon size={18} /> : null}
        <Text
          fontFamily="$body"
          fontSize={TYPE_SCALE.body.size}
          fontWeight="600"
          color={roles.words}
        >
          {label}
        </Text>
      </XStack>
    </Pressable>
  )
}

export type SignInStep = 'email' | 'code'

export interface SignInScreenProps {
  sport?: Sport | string
  scheme?: Scheme
  initialStep?: SignInStep
  initialEmail?: string
  initialCode?: string
  /**
   * An error from outside the screen, such as "no account found". It shows
   * until the athlete edits a field, and again after each submit, so the same
   * error coming back twice still shows.
   */
  initialError?: string
  isSubmitting?: boolean
  /**
   * Called with the trimmed email. The screen moves to the code step unless
   * this returns `false`, or a promise that resolves `false` (the code was not
   * sent; show the error through `initialError`).
   */
  onSendCode?: (email: string) => void | boolean | Promise<void | boolean>
  onVerifyCode?: (payload: { email: string; code: string }) => void
  onResendCode?: (email: string) => void | Promise<void>
  onContinueWithGoogle?: () => void
  /** Shows "Continue with Apple". Pass it only when Sign in with Apple is enabled. */
  onContinueWithApple?: () => void
  onBuildPlanInstead?: () => void
  testID?: string
}

function SignInScreenInner({
  sport,
  scheme,
  initialStep = 'email',
  initialEmail = '',
  initialCode = '',
  initialError = '',
  isSubmitting = false,
  onSendCode,
  onVerifyCode,
  onResendCode,
  onContinueWithGoogle,
  onContinueWithApple,
  onBuildPlanInstead,
  testID,
}: Required<Pick<SignInScreenProps, 'sport' | 'scheme' | 'testID'>> &
  Omit<SignInScreenProps, 'sport' | 'scheme' | 'testID'>) {
  const insets = useSafeAreaInsets()
  const keyboardOffset = useKeyboardOffset()
  const roles = useSystemRoles()
  const hairlineColor = hexWithAlpha(roles.words, MUTED_OPACITY)

  const [step, setStep] = useState<SignInStep>(initialStep)
  const [email, setEmail] = useState(initialEmail)
  const [codeSentTo, setCodeSentTo] = useState(initialEmail.trim())
  const [code, setCode] = useState(initialCode)
  // `error` is the screen's own validation; `initialError` comes from the parent.
  const [error, setError] = useState('')
  const [initialErrorDismissed, setInitialErrorDismissed] = useState(false)
  const shownError = error || (initialErrorDismissed ? '' : initialError)
  const sendingRef = useRef(false)
  const pendingEmailRef = useRef<string | null>(null)

  useEffect(() => {
    setStep(initialStep)
  }, [initialStep])

  useEffect(() => {
    setEmail(initialEmail)
    if (initialStep === 'code') setCodeSentTo(initialEmail.trim())
  }, [initialEmail, initialStep])

  useEffect(() => {
    setCode(initialCode)
  }, [initialCode])

  useEffect(() => {
    setInitialErrorDismissed(false)
  }, [initialError])

  const clearErrors = () => {
    setError('')
    setInitialErrorDismissed(true)
  }

  const handleSendCode = () => {
    if (isSubmitting || sendingRef.current) return
    const validationError = validateEmail(email)
    if (validationError) {
      setError(validationError)
      return
    }
    const trimmed = email.trim()
    setEmail(trimmed)
    setError('')
    setInitialErrorDismissed(false)
    pendingEmailRef.current = trimmed
    const sent = onSendCode?.(trimmed)
    if (sent instanceof Promise) {
      sendingRef.current = true
      // A rejected promise counts as not sent: the athlete stays on the email step.
      void sent.then(
        (ok) => {
          sendingRef.current = false
          if (ok !== false && pendingEmailRef.current === trimmed) {
            setCodeSentTo(trimmed)
            setStep('code')
          }
        },
        () => {
          sendingRef.current = false
        }
      )
      return
    }
    if (sent !== false) {
      setCodeSentTo(trimmed)
      setStep('code')
    }
  }

  const handleVerifyCode = () => {
    if (isSubmitting) return
    const validationError = validateCode(code)
    if (validationError) {
      setError(validationError)
      return
    }
    const digits = code.replace(/\D/g, '')
    setError('')
    setInitialErrorDismissed(false)
    onVerifyCode?.({ email: codeSentTo || email.trim(), code: digits })
  }

  const handleResendCode = () => {
    if (isSubmitting || sendingRef.current) return
    const target = codeSentTo || email.trim()
    if (!target) return
    setError('')
    setInitialErrorDismissed(false)
    if (onResendCode) {
      void onResendCode(target)
      return
    }
    void onSendCode?.(target)
  }

  const handleUseDifferentEmail = () => {
    if (isSubmitting) return
    pendingEmailRef.current = null
    setStep('email')
    setCode('')
    clearErrors()
  }

  return (
    <YStack testID={testID} flex={1} bg={roles.instrumentBackground}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={keyboardOffset}
        style={{ flex: 1 }}
        enabled={Platform.OS === 'ios'}
      >
        <ScrollView
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ flexGrow: 1 }}
        >
          <YStack
            flex={1}
            pt={insets.top + 16}
            pb={insets.bottom + 16}
            px="$4"
            justify="center"
            gap="$5"
          >
            {step === 'email' ? (
              <YStack testID={`${testID}-email-step`} gap="$5">
                <YStack gap="$2">
                  <Display testID={`${testID}-title`}>Sign in</Display>
                  <Supporting testID={`${testID}-supporting`}>
                    Enter your email and we will send a sign-in code.
                  </Supporting>
                </YStack>

                <YStack gap="$3">
                  {onContinueWithGoogle || onContinueWithApple ? (
                    <>
                      {onContinueWithGoogle ? (
                        <SsoButton
                          testID={`${testID}-google`}
                          brand="google"
                          onPress={onContinueWithGoogle}
                          disabled={isSubmitting}
                        />
                      ) : null}
                      {onContinueWithApple ? (
                        <SsoButton
                          testID={`${testID}-apple`}
                          brand="apple"
                          onPress={onContinueWithApple}
                          disabled={isSubmitting}
                        />
                      ) : null}
                      <Divider sport={sport} scheme={scheme} testID={`${testID}-divider`} />
                    </>
                  ) : null}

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
                        if (shownError) clearErrors()
                      }}
                      onSubmitEditing={handleSendCode}
                      focusStyle={{ borderColor: roles.marker, borderWidth: 2 }}
                    />
                    {shownError ? (
                      <Supporting
                        testID={`${testID}-error`}
                        opacity={1}
                        color="words"
                        accessibilityLiveRegion="polite"
                        role="alert"
                      >
                        {shownError}
                      </Supporting>
                    ) : null}
                  </YStack>

                  <ActionButton
                    testID={`${testID}-send-code`}
                    label="Send code"
                    onPress={handleSendCode}
                    loading={isSubmitting}
                  />

                  <TextAction
                    testID={`${testID}-build-plan`}
                    label="Build your play"
                    onPress={onBuildPlanInstead}
                  />
                </YStack>
              </YStack>
            ) : (
              <YStack testID={`${testID}-code-step`} gap="$5">
                <YStack gap="$2">
                  <Display testID={`${testID}-title`}>Check your email</Display>
                  <Supporting testID={`${testID}-supporting`}>
                    {codeSentTo || email.trim()
                      ? `Enter the 6-digit code sent to ${codeSentTo || email.trim()}.`
                      : 'Enter the 6-digit code from your email.'}
                  </Supporting>
                </YStack>

                <YStack gap="$3">
                  <YStack gap="$2">
                    <Supporting fontWeight="500">Verification code</Supporting>
                    <CodeCells
                      testID={`${testID}-code-input`}
                      value={code}
                      disabled={isSubmitting}
                      onSubmit={handleVerifyCode}
                      onChange={(next) => {
                        setCode(next)
                        if (shownError) clearErrors()
                      }}
                      borderColor={String(hairlineColor)}
                      color={String(roles.words)}
                      background={String(roles.instrumentBackground)}
                    />
                    {shownError ? (
                      <Supporting
                        testID={`${testID}-error`}
                        opacity={1}
                        color="words"
                        accessibilityLiveRegion="polite"
                        role="alert"
                      >
                        {shownError}
                      </Supporting>
                    ) : null}
                  </YStack>

                  <ActionButton
                    testID={`${testID}-verify-code`}
                    label="Verify and sign in"
                    onPress={handleVerifyCode}
                    loading={isSubmitting}
                  />

                  <XStack items="center" justify="space-between" flexWrap="wrap" gap="$2">
                    <TextAction
                      testID={`${testID}-resend-code`}
                      label="Resend code"
                      onPress={handleResendCode}
                      disabled={isSubmitting}
                    />
                    <TextAction
                      testID={`${testID}-different-email`}
                      label="Use a different email"
                      onPress={handleUseDifferentEmail}
                      disabled={isSubmitting}
                    />
                  </XStack>
                </YStack>
              </YStack>
            )}
          </YStack>
        </ScrollView>
      </KeyboardAvoidingView>
    </YStack>
  )
}

/**
 * Sign In screen (an instrument screen, DESIGN.md).
 * Ground is `instrumentBackground`. Contains no `<SportBoard>`.
 * Two clean steps: `'email'` -> `'code'`.
 */
export function SignInScreen({
  sport = DEFAULT_SPORT,
  scheme = 'chalkboard',
  testID = 'sign-in-screen',
  ...rest
}: SignInScreenProps) {
  return (
    <SystemThemeProvider sport={sport} scheme={scheme}>
      <SignInScreenInner sport={sport} scheme={scheme} testID={testID} {...rest} />
    </SystemThemeProvider>
  )
}
