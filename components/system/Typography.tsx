import React from 'react'
import { Text, type ColorTokens, type GetProps } from 'tamagui'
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

/**
 * The size, leading and cap a role draws with. In the app these are the
 * role's own numbers (the OS scales them, up to the cap). Under a story's
 * TextScalePreview they are multiplied as iOS would, a caller's own
 * fontSize or lineHeight included, so a story can show the capped size.
 */
function useRoleType(
  role: TypeRole,
  cap: SystemTextProps['maxFontSizeMultiplier'],
  fontSize: SystemTextProps['fontSize'],
  lineHeight: SystemTextProps['lineHeight']
) {
  const preview = useTextScalePreview()
  const size = fontSize ?? TYPE_SCALE[role].size
  const leading = lineHeight ?? TYPE_SCALE[role].lineHeight
  if (preview === null) return { fontSize: size, lineHeight: leading }
  const factor = cap ? Math.min(preview, cap) : preview
  return {
    fontSize: typeof size === 'number' ? size * factor : size,
    lineHeight: typeof leading === 'number' ? Math.round(leading * factor) : leading,
  }
}

/**
 * Display — Barlow Condensed (`$display`), 28/34, Bold, full opacity.
 * Used for the one screen title and the scorebug week number.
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
