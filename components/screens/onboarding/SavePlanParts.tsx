import React, { useEffect, useState, type ReactNode } from 'react'
import {
  Platform,
  Pressable,
  StyleSheet,
  Text as SystemText,
  TextInput,
  View,
  type TextInputInstance,
} from 'react-native'
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated'
import { CircleAlert, Mail } from '@tamagui/lucide-icons'
import { Input, Text, XStack, YStack, type ColorTokens } from 'tamagui'
import { useReducedMotion } from '../../../hooks/useReducedMotion'
import { RADIUS_ROLES, SPACE } from '../../../lib/spaceScale'
import { MAX_FONT_SCALE, TYPE_SCALE } from '../../../lib/typeScale'
import { BRAND_BUTTON } from '../../brandColors'
import { GoogleIcon } from '../../GoogleIcon'
import { WaitBar } from '../../loading/WaitBar'
import {
  MUTED_OPACITY,
  Supporting,
  hexWithAlpha,
  useDrawnLine,
  useScaledType,
  useSystemRoles,
} from '../../system'
import { ACTION_BUTTON_HEIGHT, ACTION_BUTTON_RADIUS } from '../../system/Button'

const ALERT_ICON = 18

/** What went wrong: an icon and the words at full strength. Never red (DESIGN.md). */
export function ErrorLine({ children, testID }: { children: string; testID: string }) {
  const roles = useSystemRoles()
  const line = useDrawnLine(TYPE_SCALE.supporting, MAX_FONT_SCALE.running)
  return (
    <XStack gap="$2" items="flex-start">
      <YStack
        mt={(line - ALERT_ICON) / 2}
        accessible={false}
        importantForAccessibility="no-hide-descendants"
        aria-hidden
        pointerEvents="none"
      >
        <CircleAlert size={ALERT_ICON} color={roles.words} />
      </YStack>
      <Supporting
        testID={testID}
        flex={1}
        opacity={1}
        fontWeight="500"
        accessibilityLiveRegion="polite"
        role="alert"
      >
        {children}
      </Supporting>
    </XStack>
  )
}

const STEP_SHIFT = 16
const FORWARD_MS = 200
const BACK_MS = 180

/**
 * A step's content, coming in from the right, or from the left on the way back. Give each step
 * its own `key`. `from: null` and Reduce Motion show it in place.
 */
export function StepIn({ from, children }: { from: 'left' | 'right' | null; children: ReactNode }) {
  const still = useReducedMotion() !== false || from === null
  const away = useSharedValue(still ? 0 : 1)
  useEffect(() => {
    away.value = still
      ? 0
      : withTiming(0, {
          duration: from === 'right' ? FORWARD_MS : BACK_MS,
          easing: Easing.bezier(0.32, 0.72, 0, 1),
          // Reanimated keeps the setting it read at startup; `still` is the current one.
          reduceMotion: ReduceMotion.Never,
        })
  }, [away, from, still])
  const entering = useAnimatedStyle(() => ({
    opacity: 1 - away.value,
    transform: [{ translateX: away.value * (from === 'left' ? -STEP_SHIFT : STEP_SHIFT) }],
  }))
  return <Animated.View style={entering}>{children}</Animated.View>
}

export type SignInWay = 'google' | 'apple' | 'email'

const WAYS: Record<SignInWay, { label: string; waiting: string }> = {
  google: { label: 'Continue with Google', waiting: 'Opening Google…' },
  apple: { label: 'Continue with Apple', waiting: 'Opening Apple…' },
  email: { label: 'Continue with email', waiting: 'Continue with email' },
}

const MARK = 20

function WayMark({ way, words }: { way: SignInWay; words: string }) {
  if (way === 'google') return <GoogleIcon size={MARK} />
  if (way === 'email') return <Mail size={MARK} color={words as ColorTokens} />
  // Apple's own logo, from the iPhone's system font. No other device has it, and this button
  // only shows on an iPhone.
  return (
    <SystemText
      allowFontScaling={false}
      style={{ color: words, fontSize: 21, lineHeight: 24, marginTop: -2 }}
    >
      {'\uF8FF'}
    </SystemText>
  )
}

/** Continue with Google, Apple or email: never grey, whatever is still to be done. */
export function SignInWayButton({
  way,
  onPress,
  busy,
  blocked,
  testID,
}: {
  way: SignInWay
  onPress: () => void
  /** This one was tapped and is still working. */
  busy: boolean
  /** Something is still working. Taps do nothing, and the button keeps its look. */
  blocked: boolean
  testID: string
}) {
  const roles = useSystemRoles()
  const still = useReducedMotion() !== false
  const type = useScaledType(TYPE_SCALE.body, MAX_FONT_SCALE.control)
  const { label, waiting } = WAYS[way]
  const colors =
    way === 'email'
      ? {
          face: 'transparent',
          line: String(hexWithAlpha(roles.words, MUTED_OPACITY)),
          words: String(roles.words),
        }
      : BRAND_BUTTON[way]
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={blocked}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: blocked, busy }}
      aria-disabled={blocked}
      aria-busy={busy}
      style={({ pressed }) => ({
        width: '100%',
        minHeight: ACTION_BUTTON_HEIGHT,
        borderRadius: ACTION_BUTTON_RADIUS,
        borderWidth: 1,
        borderColor: colors.line,
        backgroundColor: colors.face,
        paddingHorizontal: SPACE[4],
        justifyContent: 'center',
        overflow: 'hidden',
        transform: [{ scale: pressed && !still ? 0.97 : 1 }],
        cursor: Platform.OS === 'web' && !blocked ? 'pointer' : 'auto',
      })}
    >
      <XStack items="center" justify="center" gap="$2.5" pointerEvents="none">
        <YStack
          width={MARK}
          height={MARK}
          items="center"
          justify="center"
          accessible={false}
          importantForAccessibility="no-hide-descendants"
          aria-hidden
        >
          <WayMark way={way} words={colors.words} />
        </YStack>
        <Text
          fontFamily="$body"
          fontWeight="600"
          fontSize={type.fontSize}
          lineHeight={type.lineHeight}
          maxFontSizeMultiplier={MAX_FONT_SCALE.control}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.7}
          shrink={1}
          selectable={false}
          color={colors.words as ColorTokens}
        >
          {busy && still ? waiting : label}
        </Text>
      </XStack>
      {busy && !still ? <WaitBar color={roles.marker} testID={`${testID}-loading-bar`} /> : null}
    </Pressable>
  )
}

export const CODE_LENGTH = 6

// A single native field owns editing, paste and AutoFill. The boxes only paint
// its value, so a screen reader encounters one verification code control.
export function VerificationCode({
  ref,
  testID,
  value,
  disabled,
  failed,
  onChange,
}: {
  ref?: React.Ref<TextInputInstance>
  testID: string
  value: string
  disabled: boolean
  /** The code was wrong, or too short: the boxes are outlined until the next digit. */
  failed: boolean
  onChange: (digits: string) => void
}) {
  const roles = useSystemRoles()
  const [focused, setFocused] = useState(false)
  const digit = useScaledType({ size: 22, lineHeight: 28 }, MAX_FONT_SCALE.running)
  const border = failed ? roles.words : hexWithAlpha(roles.words, MUTED_OPACITY)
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
                borderWidth={active || failed ? 2 : 1}
                borderColor={active ? roles.marker : border}
                rounded={RADIUS_ROLES.control}
              >
                <Text
                  color={roles.words}
                  fontFamily="$body"
                  fontSize={digit.fontSize}
                  lineHeight={digit.lineHeight}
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
          ref={ref}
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
            // The outlined digit shows the focus.
            Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null,
          ]}
        />
      </View>
    </YStack>
  )
}

/** A labelled sheet field in the instrument style; the label sits above it, the error below. */
export function SheetField({
  label,
  error,
  trailing,
  testID,
  errorTestID = `${testID}-error`,
  ...input
}: {
  label: string
  error?: string
  /** A control inside the box, at its right edge. */
  trailing?: ReactNode
  testID: string
  errorTestID?: string
} & React.ComponentProps<typeof Input>) {
  const roles = useSystemRoles()
  const hairlineColor = hexWithAlpha(roles.words, MUTED_OPACITY)
  return (
    <YStack gap="$2">
      <Supporting fontWeight="500">{label}</Supporting>
      <View>
        <Input
          testID={testID}
          nativeID={testID}
          minH={48}
          pl="$3"
          pr={trailing ? 76 : '$3'}
          rounded={RADIUS_ROLES.control}
          borderWidth={error ? 2 : 1}
          borderColor={error ? roles.words : hairlineColor}
          bg={roles.instrumentBackground}
          color={roles.words}
          placeholderTextColor={hairlineColor}
          accessibilityLabel={label}
          aria-invalid={error ? true : undefined}
          fontFamily="$body"
          fontSize={TYPE_SCALE.body.size}
          maxFontSizeMultiplier={MAX_FONT_SCALE.running}
          focusStyle={{ borderColor: roles.marker, borderWidth: 2 }}
          {...(Platform.OS === 'web'
            ? {
                // The border shows the focus, and web doesn't know `submitBehavior`.
                focusVisibleStyle: { outlineWidth: 0 },
                blurOnSubmit: input.submitBehavior !== 'submit',
              }
            : null)}
          {...input}
        />
        {trailing ? (
          <XStack position="absolute" t={0} b={0} r="$3" items="center">
            {trailing}
          </XStack>
        ) : null}
      </View>
      {error ? <ErrorLine testID={errorTestID}>{error}</ErrorLine> : null}
    </YStack>
  )
}
