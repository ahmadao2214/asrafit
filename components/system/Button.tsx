import React, { useState } from 'react'
import { Platform, Pressable, type GestureResponderEvent, type HostInstance } from 'react-native'
import { Text, XStack, YStack, type ColorTokens } from 'tamagui'
import { useReducedMotion } from '../../hooks/useReducedMotion'
import { DEFAULT_SPORT, type Scheme, type Sport } from '../../lib/sportTokens'
import { MAX_FONT_SCALE, TYPE_SCALE } from '../../lib/typeScale'
import { InlineLoadingMark } from '../loading/InlineLoadingMark'
import { useScaledType } from './textScale'
import { useSystemRoles } from './tokens'
import { Body } from './Typography'

export const ACTION_BUTTON_HEIGHT = 48
export const ACTION_BUTTON_RADIUS = 14
export const TEXT_ACTION_MIN_HEIGHT = 44

export interface ActionButtonProps {
  ref?: React.Ref<HostInstance>
  /** Button label (also used as default accessibilityLabel). */
  label: string
  onPress?: () => void
  disabled?: boolean
  /** Shows the loading mark (or static loading text under reduced motion, at full width) and blocks interaction while pending. */
  loading?: boolean
  /** Static label shown while loading under reduced motion. Default `"Loading…"`. */
  loadingLabel?: string
  /** Stretches to container width by default. */
  fullWidth?: boolean
  sport?: Sport | string
  /** The athlete's own sport, for the loading mark, where the button's screen knows it before the app does. */
  markSport?: string
  scheme?: Scheme
  testID?: string
  accessibilityLabel?: string
}

/**
 * The ONE filled neutral primary button on a screen (DESIGN.md §Button).
 * Face = `theme.button` (chalk on chalkboard, ink on whiteboard); label = opposite neutral.
 * Never painted with `marker` or any brand blue.
 */
export function ActionButton({
  ref,
  label,
  onPress,
  disabled = false,
  loading = false,
  loadingLabel = 'Loading…',
  fullWidth = true,
  sport,
  markSport,
  scheme,
  testID,
  accessibilityLabel,
}: ActionButtonProps) {
  const roles = useSystemRoles({ sport, scheme })
  const reducedMotion = useReducedMotion()
  const [isPressed, setIsPressed] = useState(false)
  const isDisabled = disabled || loading
  const isReducedMotion = reducedMotion !== false
  const type = useScaledType(TYPE_SCALE.body, MAX_FONT_SCALE.control)

  return (
    <Pressable
      ref={ref}
      testID={testID}
      onPress={isDisabled ? undefined : onPress}
      onPressIn={() => {
        if (!isDisabled) setIsPressed(true)
      }}
      onPressOut={() => setIsPressed(false)}
      disabled={isDisabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      aria-disabled={isDisabled}
      aria-busy={loading}
      style={({ pressed }) => ({
        width: fullWidth ? '100%' : undefined,
        alignSelf: fullWidth ? 'stretch' : 'flex-start',
        height: ACTION_BUTTON_HEIGHT,
        minHeight: ACTION_BUTTON_HEIGHT,
        borderRadius: ACTION_BUTTON_RADIUS,
        backgroundColor: roles.buttonFace,
        overflow: 'hidden',
        opacity: disabled && !loading ? 0.5 : 1,
        transform: [
          {
            scale: (pressed || isPressed) && !isDisabled && !isReducedMotion ? 0.97 : 1,
          },
        ],
        cursor: Platform.OS === 'web' && !isDisabled ? 'pointer' : 'auto',
      })}
    >
      <XStack
        height={ACTION_BUTTON_HEIGHT}
        minH={ACTION_BUTTON_HEIGHT}
        rounded={ACTION_BUTTON_RADIUS}
        px="$4"
        justify="center"
        items="center"
        bg={roles.buttonFace}
        gap="$2"
        pointerEvents="none"
      >
        {/* The label keeps its place while loading, so the button never changes width. */}
        <Text
          fontFamily="$body"
          fontWeight="700"
          fontSize={type.fontSize}
          lineHeight={type.lineHeight}
          // The button is 48pt tall (DESIGN.md): the label stays on one line and,
          // when a long one meets a large text size, shrinks to fit rather than wrap and clip
          maxFontSizeMultiplier={MAX_FONT_SCALE.control}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.7}
          text="center"
          shrink={1}
          color={roles.buttonLabel}
          selectable={false}
          opacity={loading ? 0 : 1}
          aria-hidden={loading || undefined}
        >
          {label}
        </Text>
        {loading ? (
          <XStack
            position="absolute"
            t={0}
            b={0}
            l={0}
            r={0}
            px="$2"
            // The mark rests at the foot of its box, under the air it hops into
            pb={isReducedMotion && fullWidth ? 0 : 6}
            items="center"
            justify="center"
          >
            {isReducedMotion && fullWidth ? (
              <Text
                testID={testID ? `${testID}-loading-text` : undefined}
                fontFamily="$body"
                fontWeight="700"
                fontSize={type.fontSize}
                lineHeight={type.lineHeight}
                maxFontSizeMultiplier={MAX_FONT_SCALE.control}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.7}
                text="center"
                shrink={1}
                color={roles.buttonLabel}
                selectable={false}
              >
                {loadingLabel}
              </Text>
            ) : (
              // Also a narrow button under Reduce Motion, where the words may not fit: held still.
              <InlineLoadingMark
                // Basketball is also the theme of every screen with no sport yet,
                // so only another sport counts as the athlete's own here.
                sport={markSport ?? (roles.sport === DEFAULT_SPORT ? undefined : roles.sport)}
                color={roles.buttonLabel}
                ground={roles.buttonFace}
                testID={testID ? `${testID}-loading-mark` : undefined}
              />
            )}
          </XStack>
        ) : null}
      </XStack>
    </Pressable>
  )
}

/** A lucide icon drawn before a TextAction's label. */
export type TextActionIcon = React.ComponentType<{ size?: number; color?: ColorTokens }>

export interface TextActionProps {
  /** Secondary action label in the words colour. */
  label: string
  /** Optional leading icon, 18pt in the words colour. Decorative: the label says it. */
  icon?: TextActionIcon
  /** Gets the press event, so a caller can tell a keyboard press from a touch. */
  onPress?: (e: GestureResponderEvent) => void
  disabled?: boolean
  sport?: Sport | string
  scheme?: Scheme
  testID?: string
  accessibilityLabel?: string
  /**
   * The label's ink, in place of the words. Only for a way back that names a
   * phase, such as Program's "Back to this week" in the live phase marker.
   */
  color?: ColorTokens
}

/**
 * Secondary action per DESIGN.md: text in the words colour with no fill and no stroke.
 * Flush-left by default with a 44pt minimum touch target.
 */
export function TextAction({
  label,
  icon: Icon,
  onPress,
  disabled = false,
  sport,
  scheme,
  testID,
  accessibilityLabel,
  color,
}: TextActionProps) {
  const roles = useSystemRoles({ sport, scheme })
  const labelInk = color ?? roles.words

  return (
    <Pressable
      testID={testID}
      onPress={disabled ? undefined : onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled }}
      aria-disabled={disabled}
      // A short label ("Close", "Exit") is narrower than 44pt; widen its touch area
      hitSlop={{ left: 6, right: 6 }}
      style={({ pressed }) => ({
        alignSelf: 'flex-start',
        minHeight: TEXT_ACTION_MIN_HEIGHT,
        backgroundColor: 'transparent',
        borderWidth: 0,
        justifyContent: 'center',
        alignItems: 'flex-start',
        opacity: disabled ? 0.5 : pressed ? 0.72 : 1,
        cursor: Platform.OS === 'web' && !disabled ? 'pointer' : 'auto',
      })}
    >
      <YStack
        minH={TEXT_ACTION_MIN_HEIGHT}
        px={0}
        py="$2"
        items="flex-start"
        justify="center"
        bg="transparent"
        borderWidth={0}
        pointerEvents="none"
      >
        <XStack items="center" gap="$2">
          {Icon ? (
            <YStack
              testID={testID ? `${testID}-icon` : undefined}
              accessible={false}
              importantForAccessibility="no-hide-descendants"
              aria-hidden
            >
              <Icon size={18} color={labelInk} />
            </YStack>
          ) : null}
          <Body
            fontWeight="600"
            color={labelInk}
            maxFontSizeMultiplier={MAX_FONT_SCALE.control}
            selectable={false}
            shrink={1}
          >
            {label}
          </Body>
        </XStack>
      </YStack>
    </Pressable>
  )
}
