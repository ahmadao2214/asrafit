import React, { useEffect, useRef, useState, type ReactNode } from 'react'
import { Platform, Pressable, type TextStyle } from 'react-native'
import { Text, View, XStack, YStack, type ColorTokens } from 'tamagui'
import { useReducedMotion } from '../../hooks/useReducedMotion'
import { RADIUS_ROLES, SPACE } from '../../lib/spaceScale'
import {
  MUTED_ALPHA,
  resolveSportSlug,
  sportTheme,
  type Scheme,
  type Sport,
} from '../../lib/sportTokens'
import { MAX_FONT_SCALE, TYPE_SCALE } from '../../lib/typeScale'
import { useScaledType } from './textScale'

const TABULAR_NUMS_STYLE: TextStyle = { fontVariant: ['tabular-nums'] }

/** Convert a 6-digit hex color and opacity (0..1) into an rgba ColorTokens value. */
export function hexWithAlpha(hex: string, opacity: number): ColorTokens {
  const clean = hex.replace(/^#/, '')
  const r = parseInt(clean.slice(0, 2), 16)
  const g = parseInt(clean.slice(2, 4), 16)
  const b = parseInt(clean.slice(4, 6), 16)
  const clamped = Math.max(0, Math.min(1, opacity))
  return `rgba(${r}, ${g}, ${b}, ${clamped})` as ColorTokens
}

function resolveCardColors(sport: Sport | string, scheme: Scheme) {
  const theme = sportTheme(resolveSportSlug(sport), scheme)
  const wordsHex = scheme === 'chalkboard' ? theme.chalk.hex : theme.ink.hex
  return {
    words: wordsHex as ColorTokens,
    muted: hexWithAlpha(wordsHex, MUTED_ALPHA),
    marker: theme.marker.hex as ColorTokens,
    instrumentBackground: theme.instrumentBackground.hex as ColorTokens,
    boardSurface: theme.boardSurface.hex as ColorTokens,
  }
}

export interface DividerProps {
  sport: Sport | string
  scheme: Scheme
  /** Optional horizontal inset in points. */
  inset?: number
  testID?: string
}

/**
 * A 1px hairline in the words colour at 0.72 opacity (DESIGN.md).
 * Same line weight on a board and on an instrument; never a gray.
 */
export function Divider({ sport, scheme, inset = 0, testID }: DividerProps) {
  const colors = resolveCardColors(sport, scheme)
  return (
    <View
      testID={testID}
      height={1}
      self="stretch"
      mx={inset}
      bg={colors.muted}
      shrink={0}
      accessible={false}
      importantForAccessibility="no"
      aria-hidden
    />
  )
}

export interface SurfaceCardProps {
  sport: Sport | string
  scheme: Scheme
  /** Which ground surface paints this container. Default `'instrument'`. */
  surface?: 'instrument' | 'board'
  /** Applies standard 16pt (`$4`) interior padding when true. Default `true`. */
  padded?: boolean
  children?: ReactNode
  testID?: string
}

/**
 * Concentric flat container with a 12pt container radius and 1px hairline border
 * in the words colour at 0.72 opacity. Zero drop shadows.
 */
export function SurfaceCard({
  sport,
  scheme,
  surface = 'instrument',
  padded = true,
  children,
  testID,
}: SurfaceCardProps) {
  const colors = resolveCardColors(sport, scheme)
  const bgColor: ColorTokens =
    surface === 'board' ? colors.boardSurface : colors.instrumentBackground

  return (
    <YStack
      testID={testID}
      rounded={RADIUS_ROLES.container}
      borderWidth={1}
      borderColor={colors.muted}
      bg={bgColor}
      p={padded ? '$4' : 0}
      overflow="hidden"
    >
      {children}
    </YStack>
  )
}

export interface FactRowProps {
  label: string
  value: string
  /** Enables tabular figures (`tabular-nums`) on the value when true. */
  numericValue?: boolean
  supporting?: string
  sport: Sport | string
  scheme: Scheme
  testID?: string
}

/**
 * Horizontal key/value row with 44pt minimum height.
 * Key and supporting line sit in words at 0.72 opacity; value stays at full opacity.
 */
export function FactRow({
  label,
  value,
  numericValue = false,
  supporting,
  sport,
  scheme,
  testID,
}: FactRowProps) {
  const colors = resolveCardColors(sport, scheme)
  const small = useScaledType(TYPE_SCALE.supporting, MAX_FONT_SCALE.running)
  const body = useScaledType(TYPE_SCALE.body, MAX_FONT_SCALE.running)

  return (
    <XStack testID={testID} minH={44} items="center" justify="space-between" gap="$3" py="$2">
      <YStack flex={1} shrink={1} gap="$0.5">
        <Text
          fontFamily="$body"
          fontSize={small.fontSize}
          lineHeight={small.lineHeight}
          maxFontSizeMultiplier={MAX_FONT_SCALE.running}
          fontWeight="500"
          color={colors.muted}
        >
          {label}
        </Text>
        {supporting ? (
          <Text
            fontFamily="$body"
            fontSize={small.fontSize}
            lineHeight={small.lineHeight}
            maxFontSizeMultiplier={MAX_FONT_SCALE.running}
            fontWeight="400"
            color={colors.muted}
          >
            {supporting}
          </Text>
        ) : null}
      </YStack>
      <Text
        testID={testID ? `${testID}-value` : undefined}
        fontFamily="$body"
        fontSize={body.fontSize}
        lineHeight={body.lineHeight}
        maxFontSizeMultiplier={MAX_FONT_SCALE.running}
        fontWeight="600"
        color={colors.words}
        text="right"
        shrink={0}
        style={numericValue ? TABULAR_NUMS_STYLE : undefined}
      >
        {value}
      </Text>
    </XStack>
  )
}

export interface ChoiceRowProps {
  label: string
  supporting?: string
  selected: boolean
  onPress: () => void
  disabled?: boolean
  /** A small glyph at the row's end, such as a lock. Decorative: the supporting text says it in words. */
  trailing?: ReactNode
  sport: Sport | string
  scheme: Scheme
  testID?: string
}

/**
 * Selectable radio/option row (DESIGN.md).
 * A chosen item uses `marker` as its stroke, radio dot, and label colour — never a filled face.
 */
export function ChoiceRow({
  label,
  supporting,
  selected,
  onPress,
  disabled = false,
  trailing,
  sport,
  scheme,
  testID,
}: ChoiceRowProps) {
  const colors = resolveCardColors(sport, scheme)
  const small = useScaledType(TYPE_SCALE.supporting, MAX_FONT_SCALE.running)
  const body = useScaledType(TYPE_SCALE.body, MAX_FONT_SCALE.running)
  const reducedMotion = useReducedMotion()
  const [isPressed, setIsPressed] = useState(false)
  const rowRef = useRef<unknown>(null)

  const borderColor: ColorTokens = selected ? colors.marker : colors.muted
  const labelColor: ColorTokens = selected ? colors.marker : colors.words

  // On web, keep roving tabIndex across sibling radios inside a [role="radiogroup"]:
  // only the checked radio (or first enabled radio when none is checked) has tabIndex=0.
  // A row outside any group is its own tab stop, checked or not.
  useEffect(() => {
    if (Platform.OS !== 'web') return
    const node = rowRef.current
    if (!(node instanceof HTMLElement)) return
    const group = node.closest('[role="radiogroup"]')
    if (!group) {
      node.tabIndex = disabled ? -1 : 0
      return
    }
    const radios = Array.from(group.querySelectorAll<HTMLElement>('[role="radio"]'))
    const enabled = radios.filter((el) => el.getAttribute('aria-disabled') !== 'true')
    const active = enabled.find((el) => el.getAttribute('aria-checked') === 'true') ?? enabled[0]
    for (const el of radios) {
      el.tabIndex = el === active ? 0 : -1
    }
  }, [selected, disabled])

  const webProps =
    Platform.OS === 'web'
      ? ({
          tabIndex: disabled ? -1 : selected ? 0 : -1,
          onKeyDown: (event: {
            key: string
            repeat?: boolean
            preventDefault: () => void
            currentTarget: unknown
          }) => {
            if (disabled) return
            if (event.key === ' ') {
              event.preventDefault()
              if (!event.repeat) onPress()
              return
            }
            const isNext = event.key === 'ArrowDown' || event.key === 'ArrowRight'
            const isPrev = event.key === 'ArrowUp' || event.key === 'ArrowLeft'
            if (!isNext && !isPrev) return

            const current =
              event.currentTarget instanceof HTMLElement
                ? event.currentTarget
                : rowRef.current instanceof HTMLElement
                  ? rowRef.current
                  : null
            const group = current?.closest('[role="radiogroup"]')
            if (!current || !group) return

            const enabled = Array.from(
              group.querySelectorAll<HTMLElement>('[role="radio"]:not([aria-disabled="true"])')
            )
            const index = enabled.indexOf(current)
            if (index === -1 || enabled.length === 0) return

            event.preventDefault()
            const target = enabled[(index + (isNext ? 1 : -1) + enabled.length) % enabled.length]
            target.focus()
            target.click()
          },
        } as Record<string, unknown>)
      : null

  return (
    <Pressable
      ref={rowRef as never}
      testID={testID}
      disabled={disabled}
      role="radio"
      accessibilityRole="radio"
      accessibilityState={{ selected, disabled }}
      aria-checked={selected}
      aria-disabled={disabled || undefined}
      {...webProps}
      onPress={() => {
        if (!disabled) onPress()
      }}
      onPressIn={() => {
        if (!disabled && reducedMotion === false) setIsPressed(true)
      }}
      onPressOut={() => setIsPressed(false)}
      style={{
        minHeight: 48,
        paddingHorizontal: SPACE[4],
        paddingVertical: SPACE[3],
        borderRadius: RADIUS_ROLES.container,
        borderWidth: selected ? 2 : 1,
        borderColor: String(borderColor),
        backgroundColor: 'transparent',
        opacity: disabled ? 0.5 : isPressed ? 0.82 : 1,
        justifyContent: 'center',
      }}
    >
      <XStack gap="$3" items="center" pointerEvents="none">
        <YStack
          testID={testID ? `${testID}-indicator` : undefined}
          width={20}
          height={20}
          rounded={10}
          borderWidth={2}
          borderColor={borderColor}
          bg="transparent"
          items="center"
          justify="center"
          shrink={0}
          accessible={false}
          importantForAccessibility="no"
          aria-hidden
        >
          {selected ? (
            <View
              testID={testID ? `${testID}-dot` : undefined}
              width={10}
              height={10}
              rounded={5}
              bg={colors.marker}
            />
          ) : null}
        </YStack>
        <YStack flex={1} shrink={1} gap="$0.5">
          <Text
            testID={testID ? `${testID}-label` : undefined}
            fontFamily="$body"
            fontSize={body.fontSize}
            lineHeight={body.lineHeight}
            maxFontSizeMultiplier={MAX_FONT_SCALE.running}
            fontWeight={selected ? '700' : '500'}
            color={labelColor}
          >
            {label}
          </Text>
          {supporting ? (
            <Text
              fontFamily="$body"
              fontSize={small.fontSize}
              lineHeight={small.lineHeight}
              maxFontSizeMultiplier={MAX_FONT_SCALE.running}
              fontWeight="400"
              color={colors.muted}
            >
              {supporting}
            </Text>
          ) : null}
        </YStack>
        {trailing ? (
          <YStack shrink={0} accessible={false} importantForAccessibility="no" aria-hidden>
            {trailing}
          </YStack>
        ) : null}
      </XStack>
    </Pressable>
  )
}
