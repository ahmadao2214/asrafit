import React, { useSyncExternalStore } from 'react'
import { Dimensions, PixelRatio, Platform } from 'react-native'
import { Text, type ColorTokens, type GetProps, type TamaguiTextElement } from 'tamagui'
import type { Scheme, Sport } from '../../lib/sportTokens'
import { MAX_FONT_SCALE, MIN_FONT_SIZE, TYPE_SCALE } from '../../lib/typeScale'
import { useTextScalePreview } from './textScale'
import { MUTED_OPACITY, useSystemRoles, type SystemColorRoles } from './tokens'

export { MAX_FONT_SCALE, MIN_FONT_SIZE, TYPE_SCALE }

/*
 * Every role takes a default `maxFontSizeMultiplier` from MAX_FONT_SCALE
 * (lib/typeScale.ts, DESIGN.md "Text size"): text follows the phone's text
 * size up to that multiple. A caller's own `maxFontSizeMultiplier` wins.
 */

/** Fixed-width digits for values the athlete counts (scorebug, loads, reps, sets). */
export const numeric = { fontVariant: ['tabular-nums' as const] }

/** Tracking for uppercase Overline / LabelCaption (`0.08em` at 12pt). */
export const OVERLINE_LETTER_SPACING = 0.96

export type SystemTextColor = 'words' | 'marker' | 'buttonLabel' | ColorTokens

export type SystemTextProps = Omit<GetProps<typeof Text>, 'color'> & {
  /** The text itself, for moving focus to it. */
  ref?: React.Ref<TamaguiTextElement>
  /** Apply tabular figures (`fontVariant: ['tabular-nums']`). */
  numeric?: boolean
  /** Semantic role alias (`'words' | 'marker' | 'buttonLabel'`) or explicit colour token. */
  color?: SystemTextColor
  /** Optional sport override when outside or overriding `SystemThemeProvider`. */
  sport?: Sport | string
  /** Optional scheme override when outside or overriding `SystemThemeProvider`. */
  scheme?: Scheme
}

function resolveTextColor(
  color: SystemTextColor | undefined,
  roles: SystemColorRoles
): ColorTokens {
  if (!color || color === 'words') return roles.words
  if (color === 'marker') return roles.marker
  if (color === 'buttonLabel') return roles.buttonLabel
  return color
}

function mergeNumericStyle(
  isNumeric: boolean | undefined,
  style: SystemTextProps['style']
): SystemTextProps['style'] {
  if (!isNumeric) return style
  if (!style) return numeric
  return (Array.isArray(style) ? [numeric, ...style] : [numeric, style]) as SystemTextProps['style']
}

type TypeRole = keyof typeof TYPE_SCALE

/*
 * Android 14 and later scale large sizes less than small ones, so a line grows
 * less than the letters on it: at 1.5x, 18/24 draws at 24/28dp. React Native
 * takes the missing room off the bottom of the line, which cuts the tails off
 * "y" and "g" (#458). These are Android's own curves, from FontScaleConverterFactory
 * in AOSP 16: how many dp each sp size draws at. Below 12sp they are straight
 * lines, and above 2x Android scales every size alike.
 */
const ANDROID_SP = [12, 14, 18, 20, 24, 30, 100]
const ANDROID_DP: readonly (readonly [scale: number, dp: readonly number[]])[] = [
  [1, ANDROID_SP],
  [1.05, [12.6, 14.8, 18.6, 20.6, 24.4, 30, 100]],
  [1.1, [13.2, 15.6, 19.2, 21.2, 24.8, 30, 100]],
  [1.15, [13.8, 16.4, 19.8, 21.8, 25.2, 30, 100]],
  [1.2, [14.4, 17.2, 20.4, 22.4, 25.6, 30, 100]],
  [1.3, [15.6, 18.8, 21.6, 23.6, 26.4, 30, 100]],
  [1.5, [18, 22, 24, 26, 28, 30, 100]],
  [1.8, [21.6, 24.4, 27.6, 30.8, 32.8, 34.8, 100]],
  [2, [24, 26, 30, 34, 36, 38, 100]],
]

/**
 * The shortest line, as a multiple of the letters' size, that holds a whole
 * "y" or "g": the font's own line, 1.26 for Plus Jakarta Sans and 1.2 for Barlow
 * Condensed (display), plus 0.09. Android rounds each part to whole pixels, and
 * with only 0.04 to spare that could still cost a pixel.
 */
const minAndroidLeading = (role: TypeRole) => (role === 'display' ? 1.29 : 1.35)

/** Reads `x` off the line through the points (`from`, `to`). */
function interpolate(x: number, from: readonly number[], to: readonly number[]): number {
  if (x <= from[0]) return (x * to[0]) / from[0]
  const next = from.findIndex((point) => x <= point)
  if (next === -1) return x
  const share = (x - from[next - 1]) / (from[next] - from[next - 1])
  return to[next - 1] + share * (to[next] - to[next - 1])
}

/** The role's leading, or the shortest one that keeps its tails at this Android text size. */
function androidLineHeight(
  role: TypeRole,
  size: number,
  cap: number | null | undefined,
  fontScale: number
): number {
  const leading: number = TYPE_SCALE[role].lineHeight
  const scales = ANDROID_DP.map(([scale]) => scale)
  if (fontScale <= 1 || fontScale > scales[scales.length - 1]) return leading
  const dp = ANDROID_SP.map((_, i) =>
    interpolate(
      fontScale,
      scales,
      ANDROID_DP.map(([, sizes]) => sizes[i])
    )
  )
  // React Native caps the letters (a cap under 1 is no cap), never the line
  const drawn = Math.min(interpolate(size, ANDROID_SP, dp), cap && cap >= 1 ? size * cap : Infinity)
  return Math.max(leading, interpolate(drawn * minAndroidLeading(role), dp, ANDROID_SP))
}

/** Android 13 and earlier scale every size alike, so a line keeps its room there. */
const hasFontScaleCurve = () => Platform.OS === 'android' && Number(Platform.Version) >= 34

function subscribeToFontScale(onChange: () => void) {
  if (!hasFontScaleCurve()) return () => {}
  const subscription = Dimensions.addEventListener('change', onChange)
  return () => subscription.remove()
}

/** The phone's text size where Android's curve applies; 1 everywhere else. */
function useCurvedFontScale(): number {
  return useSyncExternalStore(
    subscribeToFontScale,
    () => (hasFontScaleCurve() ? PixelRatio.getFontScale() : 1),
    () => 1
  )
}

/**
 * The size, leading and cap a role draws with. In the app these are the
 * role's own numbers (the OS scales them, up to the cap), with a taller line
 * where Android would cut the tails off; a caller's own lineHeight is left
 * alone. Under a test's TextScalePreview they are multiplied as iOS would, a
 * caller's own fontSize or lineHeight included.
 */
function useRoleType(
  role: TypeRole,
  cap: SystemTextProps['maxFontSizeMultiplier'],
  fontSize: SystemTextProps['fontSize'],
  lineHeight: SystemTextProps['lineHeight']
) {
  const preview = useTextScalePreview()
  const fontScale = useCurvedFontScale()
  const size = fontSize ?? TYPE_SCALE[role].size
  const leading = lineHeight ?? TYPE_SCALE[role].lineHeight
  if (preview === null) {
    if (lineHeight !== undefined || typeof size !== 'number') {
      return { fontSize: size, lineHeight: leading }
    }
    return {
      fontSize: size,
      lineHeight: androidLineHeight(role, size, cap, fontScale),
    }
  }
  const factor = cap ? Math.min(preview, cap) : preview
  return {
    fontSize: typeof size === 'number' ? size * factor : size,
    lineHeight: typeof leading === 'number' ? Math.round(leading * factor) : leading,
  }
}

/**
 * Display — Barlow Condensed (`$display`), 28/34, Bold, full opacity.
 * Used for the one screen title.
 */
export function Display({
  numeric: isNumeric,
  color,
  sport,
  scheme,
  style,
  maxFontSizeMultiplier = MAX_FONT_SCALE.display,
  fontSize,
  lineHeight,
  accessibilityRole = 'header',
  ...props
}: SystemTextProps) {
  const roles = useSystemRoles({ sport, scheme })
  const type = useRoleType('display', maxFontSizeMultiplier, fontSize, lineHeight)
  return (
    <Text
      fontFamily="$display"
      fontWeight="700"
      color={resolveTextColor(color, roles)}
      accessibilityRole={accessibilityRole}
      maxFontSizeMultiplier={maxFontSizeMultiplier}
      style={mergeNumericStyle(isNumeric, style)}
      {...props}
      fontSize={type.fontSize}
      lineHeight={type.lineHeight}
    />
  )
}

/**
 * Title — Plus Jakarta Sans Bold (`$body`), 24/30, full opacity.
 * Used for a person's name or a detail screen's heading under Display.
 */
export function Title({
  numeric: isNumeric,
  color,
  sport,
  scheme,
  style,
  maxFontSizeMultiplier = MAX_FONT_SCALE.heading,
  fontSize,
  lineHeight,
  ...props
}: SystemTextProps) {
  const roles = useSystemRoles({ sport, scheme })
  const type = useRoleType('title', maxFontSizeMultiplier, fontSize, lineHeight)
  return (
    <Text
      fontFamily="$body"
      fontWeight="700"
      color={resolveTextColor(color, roles)}
      maxFontSizeMultiplier={maxFontSizeMultiplier}
      style={mergeNumericStyle(isNumeric, style)}
      {...props}
      fontSize={type.fontSize}
      lineHeight={type.lineHeight}
    />
  )
}

/**
 * SectionTitle — Plus Jakarta Sans SemiBold (`$body`), 18/24, full opacity.
 * Used for a group of content on a screen; announced as a heading.
 */
export function SectionTitle({
  numeric: isNumeric,
  color,
  sport,
  scheme,
  style,
  maxFontSizeMultiplier = MAX_FONT_SCALE.heading,
  fontSize,
  lineHeight,
  accessibilityRole = 'header',
  ...props
}: SystemTextProps) {
  const roles = useSystemRoles({ sport, scheme })
  const type = useRoleType('section', maxFontSizeMultiplier, fontSize, lineHeight)
  return (
    <Text
      fontFamily="$body"
      fontWeight="600"
      color={resolveTextColor(color, roles)}
      accessibilityRole={accessibilityRole}
      maxFontSizeMultiplier={maxFontSizeMultiplier}
      style={mergeNumericStyle(isNumeric, style)}
      {...props}
      fontSize={type.fontSize}
      lineHeight={type.lineHeight}
    />
  )
}

/**
 * Body — Plus Jakarta Sans Regular (`$body`), 16/24, full opacity.
 * Used for values, rows, and controls.
 */
export function Body({
  numeric: isNumeric,
  color,
  sport,
  scheme,
  style,
  maxFontSizeMultiplier = MAX_FONT_SCALE.running,
  fontSize,
  lineHeight,
  ...props
}: SystemTextProps) {
  const roles = useSystemRoles({ sport, scheme })
  const type = useRoleType('body', maxFontSizeMultiplier, fontSize, lineHeight)
  return (
    <Text
      fontFamily="$body"
      fontWeight="400"
      color={resolveTextColor(color, roles)}
      maxFontSizeMultiplier={maxFontSizeMultiplier}
      style={mergeNumericStyle(isNumeric, style)}
      {...props}
      fontSize={type.fontSize}
      lineHeight={type.lineHeight}
    />
  )
}

/**
 * Supporting — Plus Jakarta Sans Regular (`$body`), 14/20, words at 0.72 opacity.
 * Used for a secondary line under a row or value.
 */
export function Supporting({
  numeric: isNumeric,
  color,
  sport,
  scheme,
  style,
  opacity = MUTED_OPACITY,
  maxFontSizeMultiplier = MAX_FONT_SCALE.running,
  fontSize,
  lineHeight,
  ...props
}: SystemTextProps) {
  const roles = useSystemRoles({ sport, scheme })
  const type = useRoleType('supporting', maxFontSizeMultiplier, fontSize, lineHeight)
  return (
    <Text
      fontFamily="$body"
      fontWeight="400"
      color={resolveTextColor(color, roles)}
      opacity={opacity}
      maxFontSizeMultiplier={maxFontSizeMultiplier}
      style={mergeNumericStyle(isNumeric, style)}
      {...props}
      fontSize={type.fontSize}
      lineHeight={type.lineHeight}
    />
  )
}

/**
 * Caption — Plus Jakarta Sans Regular (`$body`), 12/16, words at 0.72 opacity.
 * Nonessential note. Never below 12pt.
 */
export function Caption({
  numeric: isNumeric,
  color,
  sport,
  scheme,
  style,
  opacity = MUTED_OPACITY,
  maxFontSizeMultiplier = MAX_FONT_SCALE.running,
  fontSize,
  lineHeight,
  ...props
}: SystemTextProps) {
  const roles = useSystemRoles({ sport, scheme })
  const type = useRoleType('caption', maxFontSizeMultiplier, fontSize, lineHeight)
  return (
    <Text
      fontFamily="$body"
      fontWeight="400"
      color={resolveTextColor(color, roles)}
      opacity={opacity}
      maxFontSizeMultiplier={maxFontSizeMultiplier}
      style={mergeNumericStyle(isNumeric, style)}
      {...props}
      fontSize={type.fontSize}
      lineHeight={type.lineHeight}
    />
  )
}

/**
 * Overline — Uppercase Caption, Bold, 12/16, 0.08em tracking (`0.96`), words at 0.72 opacity.
 * Used for scorebug and fact labels.
 */
export function Overline({
  numeric: isNumeric,
  color,
  sport,
  scheme,
  style,
  opacity = MUTED_OPACITY,
  maxFontSizeMultiplier = MAX_FONT_SCALE.overline,
  fontSize,
  lineHeight,
  ...props
}: SystemTextProps) {
  const roles = useSystemRoles({ sport, scheme })
  const type = useRoleType('caption', maxFontSizeMultiplier, fontSize, lineHeight)
  return (
    <Text
      fontFamily="$body"
      fontWeight="700"
      letterSpacing={OVERLINE_LETTER_SPACING}
      textTransform="uppercase"
      color={resolveTextColor(color, roles)}
      opacity={opacity}
      maxFontSizeMultiplier={maxFontSizeMultiplier}
      style={mergeNumericStyle(isNumeric, style)}
      {...props}
      fontSize={type.fontSize}
      lineHeight={type.lineHeight}
    />
  )
}

/** Alias for `Overline` (uppercase scorebug / fact label caption). */
export const LabelCaption = Overline
