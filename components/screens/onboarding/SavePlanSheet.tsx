import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  Platform,
  Pressable,
  StyleSheet,
  TextInput,
  View,
  type GestureResponderEvent,
  type TextInputInstance,
  type ViewInstance,
} from 'react-native'
import { Input, Text, XStack, YStack, type ColorTokens } from 'tamagui'
import { RADIUS_ROLES, SPACE } from '../../../lib/spaceScale'
import { DEFAULT_SPORT, type Scheme, type Sport } from '../../../lib/sportTokens'
import { MAX_FONT_SCALE, TYPE_SCALE } from '../../../lib/typeScale'
import { Check, ChevronDown, ChevronUp } from '@tamagui/lucide-icons'
import * as WebBrowser from 'expo-web-browser'
import { GENDER_CHOICES, GENDER_REASON, genderLabel, type GenderAnswer } from '../../../lib/gender'
import { acceptanceParts, acceptanceText, LEGAL_URLS, HEALTH_DISCLAIMER } from '../../../lib/legal'
import type { AgeGroup } from '../../../types'
import { FeedbackChoices } from '../../feedback/FeedbackParts'
import { GoogleIcon } from '../../GoogleIcon'
import { SmallLoadingMark } from '../../loading'
import {
  ActionButton,
  Body,
  Divider,
  MUTED_OPACITY,
  Supporting,
  SystemSheet,
  SystemThemeProvider,
  TextAction,
  hexWithAlpha,
  spaceActivates,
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
  /** The optional gender answer; unset means the athlete skipped it. */
  gender?: GenderAnswer
  /** The gender row shows only when this is wired. */
  onSelectGender?: (gender: GenderAnswer) => void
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

// A single native field owns editing, paste and AutoFill. The boxes only paint
// its value, so a screen reader encounters one verification code control.
function VerificationCode({
  testID,
  value,
  disabled,
  onChange,
}: {
  testID: string
  value: string
  disabled: boolean
  onChange: (digits: string) => void
}) {
  const roles = useSystemRoles()
  const [focused, setFocused] = useState(false)
  const border = hexWithAlpha(roles.words, MUTED_OPACITY)
  return (
    <YStack gap="$2">
      <Supporting fontWeight="500">Verification code</Supporting>
      <View>
        <View
          aria-hidden
          importantForAccessibility="no-hide-descendants"
          pointerEvents="none"
          style={{ flexDirection: 'row', gap: 8 }}
        >
          {Array.from({ length: CODE_LENGTH }, (_, index) => {
            const active = focused && !disabled && index === Math.min(value.length, CODE_LENGTH - 1)
            return (
              <YStack
                key={index}
                testID={`${testID}-digit-${index}`}
                flex={1}
                minW={0}
                minH={52}
                items="center"
                justify="center"
                borderWidth={active ? 2 : 1}
                borderColor={active ? roles.marker : border}
                rounded={RADIUS_ROLES.control}
              >
                <Text
                  color={roles.words}
                  fontFamily="$body"
                  fontSize={22}
                  fontVariant={['tabular-nums']}
                  maxFontSizeMultiplier={MAX_FONT_SCALE.running}
                >
                  {value[index] ?? ''}
                </Text>
              </YStack>
            )
          })}
        </View>
        <TextInput
          testID={testID}
          nativeID={testID}
          accessibilityLabel="Verification code"
          editable={!disabled}
          value={value}
          keyboardType="number-pad"
          autoComplete="one-time-code"
          textContentType="oneTimeCode"
          caretHidden
          selection={{ start: value.length, end: value.length }}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onChangeText={(text) => {
            if (disabled) return
            // Normalize before limiting length so a pasted "123 456" stays complete.
            const digits = text.replace(/\D/g, '').slice(-CODE_LENGTH)
            if (digits !== value) onChange(digits)
          }}
          style={[
            StyleSheet.absoluteFill,
            {
              width: '100%',
              height: '100%',
              // Not 'transparent': Android reads that as no color and draws the text.
              color: 'rgba(255, 255, 255, 0)',
              backgroundColor: 'transparent',
            },
          ]}
        />
      </View>
    </YStack>
  )
}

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
        nativeID={testID}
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

/**
 * Web only: Enter follows a link. The legal links are text inside a sentence,
 * which the browser focuses (role="link") but never clicks on Enter.
 */
function enterActivates(follow: () => void): Record<string, unknown> {
  if (Platform.OS !== 'web') return {}
  return {
    onKeyDown: (event: { key?: string; repeat?: boolean; preventDefault: () => void }) => {
      if (event.key !== 'Enter') return
      event.preventDefault()
      if (!event.repeat) follow()
    },
  }
}

function PlanAcceptance({
  ageGroup,
  checked,
  onToggle,
  onDisclaimer,
  testID,
}: {
  ageGroup?: AgeGroup
  checked: boolean
  onToggle: () => void
  onDisclaimer: () => void
  testID: string
}) {
  const roles = useSystemRoles()
  return (
    <XStack gap="$3" items="flex-start">
      <Pressable
        testID={`${testID}-accept`}
        accessibilityRole="checkbox"
        accessibilityLabel={acceptanceText(ageGroup)}
        accessibilityState={{ checked }}
        aria-checked={checked}
        onPress={onToggle}
        {...spaceActivates(onToggle)}
        hitSlop={10}
      >
        <XStack
          width={24}
          height={24}
          rounded={6}
          borderWidth={1.5}
          borderColor={roles.words}
          items="center"
          justify="center"
        >
          {checked ? <Check size={18} color={roles.words} /> : null}
        </XStack>
      </Pressable>
      <Text
        flex={1}
        fontFamily="$body"
        fontSize={14}
        lineHeight={20}
        color={roles.words}
        onPress={onToggle}
      >
        {acceptanceParts(ageGroup).map((part) => {
          if (typeof part === 'string') return part
          const openLink = () => {
            if (part.link === 'disclaimer') onDisclaimer()
            else void WebBrowser.openBrowserAsync(LEGAL_URLS[part.link])
          }
          return (
            <Text
              key={part.link}
              testID={`${testID}-link-${part.link}`}
              accessibilityRole="link"
              textDecorationLine="underline"
              color={roles.words}
              onPress={(event: GestureResponderEvent) => {
                event?.stopPropagation?.()
                openLink()
              }}
              {...enterActivates(openLink)}
            >
              {part.text}
            </Text>
          )
        })}
      </Text>
    </XStack>
  )
}

/**
 * The optional gender question: one closed row, so an athlete who skips it
 * taps nothing. It opens in place, after the agreement is accepted.
 */
function GenderField({
  value,
  onSelect,
  disabled,
  testID,
}: {
  value?: GenderAnswer
  onSelect: (gender: GenderAnswer) => void
  disabled: boolean
  testID: string
}) {
  const roles = useSystemRoles()
  const [expanded, setExpanded] = useState(false)
  const open = expanded && !disabled
  const Chevron = open ? ChevronUp : ChevronDown
  const label = 'Gender (optional)'
  return (
    <YStack gap="$2">
      <Pressable
        testID={testID}
        onPress={() => setExpanded(!open)}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={value ? `${label}, ${genderLabel(value)}` : label}
        accessibilityState={{ expanded: open, disabled }}
        aria-expanded={open}
        aria-disabled={disabled}
        style={({ pressed }) => ({
          minHeight: 44,
          justifyContent: 'center',
          opacity: disabled ? 0.5 : pressed ? MUTED_OPACITY : 1,
          cursor: Platform.OS === 'web' && !disabled ? 'pointer' : 'auto',
        })}
      >
        <XStack items="center" gap="$2" pointerEvents="none">
          <XStack flex={1} flexWrap="wrap" columnGap="$3" items="center">
            <Body grow={1} text="left">
              {label}
            </Body>
            {value && !open ? (
              <Body opacity={MUTED_OPACITY} testID={`${testID}-value`}>
                {genderLabel(value)}
              </Body>
            ) : null}
          </XStack>
          <Chevron size={18} color={roles.words} />
        </XStack>
      </Pressable>
      {open ? (
        <YStack gap="$3">
          <Supporting>{GENDER_REASON}</Supporting>
          <FeedbackChoices
            label="Gender"
            hideLabel
            options={GENDER_CHOICES}
            value={value}
            onChange={onSelect}
            testIDPrefix={testID}
          />
        </YStack>
      ) : null}
    </YStack>
  )
}

function SavePlanSheetInner({
  ageGroup,
  person = 0,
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
  gender,
  onSelectGender,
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
  // The tick is kept with who agreed and to which wording, so no render can
  // show one person's agreement as the next one's.
  const agreement = `${person} ${ageGroup}`
  const [acceptedFor, setAcceptedFor] = useState<string | null>(null)
  const accepted = acceptedFor === agreement
  const [disclaimer, setDisclaimer] = useState(false)
  useEffect(() => {
    setAcceptedFor(null)
    setDisclaimer(false)
  }, [open, agreement])
  const [email, setEmail] = useState(initialEmail)
  const [error, setError] = useState(initialError)
  const [code, setCode] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  // Name and password stay uncontrolled: re-rendering the sheet on every
  // keystroke dropped characters on iOS.
  const account = useRef({ name: '', password: '' })
  const passwordRef = useRef<TextInputInstance>(null)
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

  // A fresh code box each time the code step opens, or a code is rejected.
  useEffect(() => {
    if (step !== 'code' || initialError) setCode('')
  }, [step, initialError])

  const handleSubmit = () => {
    if (!accepted || isSubmitting) return
    const validationError = validateEmail(email)
    if (validationError) {
      setError(validationError)
      return
    }
    setError('')
    onSubmitEmail?.(email.trim())
  }
  const submitName = () => {
    if (!isSubmitting) onSubmitName?.(account.current.name)
  }
  const createAccount = () => {
    if (!isSubmitting) onCreateAccount?.({ ...account.current })
  }

  if (disclaimer) {
    const back = () => setDisclaimer(false)
    return (
      <SystemSheet
        open={open}
        onOpenChange={back}
        sport={sport}
        scheme={scheme}
        title={HEALTH_DISCLAIMER.title}
        snapPoints={[88]}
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

  return (
    <SystemSheet
      open={open}
      onOpenChange={onOpenChange}
      sport={sport}
      scheme={scheme}
      title={step === 'code' ? 'Check your email' : 'Save your plan'}
      snapPoints={step === 'choose' && signedInAs ? [75] : [88]}
      keyboardSnapPoints={[88]}
      revealFocusedInput
      revealThroughRef={submitRef}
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
        {step === 'code' || step === 'name' || step === 'account' ? (
          <Supporting testID={`${testID}-supporting`}>
            {step === 'code'
              ? `Enter the 6-digit code we sent to ${codeSentTo ?? email}.`
              : step === 'name'
                ? 'What should we call you?'
                : `Create your account for ${codeSentTo ?? email}.`}
          </Supporting>
        ) : null}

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
          <YStack gap="$3" items="center" py="$4" testID={`${testID}-saving`}>
            <SmallLoadingMark sport={sport} scheme={roles.scheme} />
            <Supporting opacity={1}>Saving your plan…</Supporting>
          </YStack>
        ) : null}

        {step === 'choose' ? (
          <PlanAcceptance
            testID={testID}
            ageGroup={ageGroup}
            checked={accepted}
            onToggle={() => {
              if (!isSubmitting) setAcceptedFor(accepted ? null : agreement)
            }}
            onDisclaimer={() => setDisclaimer(true)}
          />
        ) : null}
        {step === 'choose' && onSelectGender ? (
          <GenderField
            key={person}
            value={gender}
            onSelect={onSelectGender}
            disabled={!accepted || isSubmitting}
            testID={`${testID}-gender`}
          />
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
              disabled={!accepted}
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
                disabled={!accepted || isSubmitting}
              />
              {showApple ? (
                <HairlineAuthButton
                  testID={`${testID}-apple`}
                  brand="apple"
                  onPress={onContinueWithApple}
                  disabled={!accepted || isSubmitting}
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

              <View ref={submitRef} collapsable={false}>
                <ActionButton
                  testID={`${testID}-submit`}
                  label="Send code"
                  disabled={!accepted}
                  onPress={handleSubmit}
                  loading={isSubmitting}
                />
              </View>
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
              onSubmitEditing={submitName}
            />
            <View ref={submitRef} collapsable={false}>
              <ActionButton
                testID={`${testID}-name-continue`}
                label="Send code"
                loading={isSubmitting}
                onPress={submitName}
              />
            </View>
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
              submitBehavior="submit"
              onSubmitEditing={() => passwordRef.current?.focus()}
            />
            <SheetField
              ref={passwordRef as never}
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
              onSubmitEditing={createAccount}
            />
            <TextAction
              testID={`${testID}-show-password`}
              label={showPassword ? 'Hide password' : 'Show password'}
              onPress={() => setShowPassword((shown) => !shown)}
            />
            <View ref={submitRef} collapsable={false}>
              <ActionButton
                testID={`${testID}-create`}
                label="Create account"
                loading={isSubmitting}
                onPress={createAccount}
              />
            </View>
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
            <VerificationCode
              testID={`${testID}-code`}
              value={code}
              disabled={isSubmitting}
              onChange={(digits) => {
                setCode(digits)
                if (error) setError('')
                if (digits.length === CODE_LENGTH) onSubmitCode?.(digits)
              }}
            />
            <View ref={submitRef} collapsable={false}>
              <ActionButton
                testID={`${testID}-verify`}
                label="Verify and save"
                loading={isSubmitting}
                disabled={code.length < CODE_LENGTH}
                onPress={() => {
                  if (!isSubmitting) onSubmitCode?.(code)
                }}
              />
            </View>
            <TextAction
              testID={`${testID}-resend`}
              label="Resend code"
              disabled={isSubmitting}
              onPress={() => {
                setCode('')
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
