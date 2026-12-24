import React, { createContext, useContext, useMemo } from 'react'
import type { ColorTokens } from 'tamagui'
import { contrastRatio } from '../../lib/contrast'
import {
  DEFAULT_SPORT,
  MUTED_ALPHA,
  resolveSportSlug,
  sportTheme,
  type Scheme,
  type Sport,
  type SportSlug,
} from '../../lib/sportTokens'

/** Secondary text opacity over board or instrument grounds (DESIGN.md). */
export const MUTED_OPACITY = MUTED_ALPHA
/** 1px divider opacity in the words colour (DESIGN.md). */
export const DIVIDER_OPACITY = MUTED_ALPHA
/** Sheet scrim opacity over the screen beneath (DESIGN.md). */
export const SCRIM_OPACITY = MUTED_ALPHA
/** Sheet grab handle opacity in the words colour (DESIGN.md). */
export const GRAB_OPACITY = 0.4

export const DEFAULT_SYSTEM_SCHEME: Scheme = 'chalkboard'

/**
 * Semantic paint roles derived strictly from `sportTheme(sport, scheme)`.
 * No paint role outside `sportTheme` exists in the system (DESIGN.md).
 */
export interface SystemColorRoles {
  readonly sport: SportSlug
  readonly scheme: Scheme
  /** The words: chalk on chalkboard, ink on whiteboard. */
  readonly words: ColorTokens
  /** The one neutral filled button face: chalk on chalkboard, ink on whiteboard. */
  readonly buttonFace: ColorTokens
  /** Label on the filled neutral button: ink on chalkboard, chalk on whiteboard. */
  readonly buttonLabel: ColorTokens
  /** The sport pen: route, athlete dot, active tab, chosen item, scorebug week number. */
  readonly marker: ColorTokens
  /** The board screen ground, play still, and finish strip surface. */
  readonly boardSurface: ColorTokens
  /** The instrument screen ground and sheet fill. */
  readonly instrumentBackground: ColorTokens
  /** Scrim base colour (paired with SCRIM_OPACITY): instrumentBackground on chalkboard, ink on whiteboard. */
  readonly scrimColor: ColorTokens
}

function asColorToken(value: string): ColorTokens {
  return value as ColorTokens
}

/**
 * Computes all system colour roles solely from `sportTheme(resolveSportSlug(sport), scheme)`.
 */
export function systemRoles(sport: Sport | string, scheme: Scheme): SystemColorRoles {
  const slug = resolveSportSlug(sport)
  const theme = sportTheme(slug, scheme)
  const isChalkboard = scheme === 'chalkboard'
  return {
    sport: slug,
    scheme,
    words: asColorToken(isChalkboard ? theme.chalk.hex : theme.ink.hex),
    buttonFace: asColorToken(theme.button.hex),
    buttonLabel: asColorToken(isChalkboard ? theme.ink.hex : theme.chalk.hex),
    marker: asColorToken(theme.marker.hex),
    boardSurface: asColorToken(theme.boardSurface.hex),
    instrumentBackground: asColorToken(theme.instrumentBackground.hex),
    scrimColor: asColorToken(isChalkboard ? theme.instrumentBackground.hex : theme.ink.hex),
  }
}

/** Chalk or ink, whichever reads best on a surface filled with the sport's marker. */
export function markerInk(sport: Sport | string, scheme: Scheme): ColorTokens {
  const { marker, chalk, ink } = sportTheme(resolveSportSlug(sport), scheme)
  const chalkWins = contrastRatio(marker.hex, chalk.hex) >= contrastRatio(marker.hex, ink.hex)
  return asColorToken(chalkWins ? chalk.hex : ink.hex)
}

/**
 * Converts a 6-digit (or 3-digit) hex role value and an alpha in `[0, 1]` to `rgba(r, g, b, opacity)`
 * so borders, dividers, and scrims stay 100% derived from `sportTheme` with zero raw hex literals.
 */
export function hexWithAlpha(hex: string, opacity: number): ColorTokens {
  const trimmed = hex.trim()
  const raw = trimmed.startsWith('#') ? trimmed.slice(1) : trimmed
  const expanded =
    raw.length === 3
      ? raw
          .split('')
          .map((ch) => ch + ch)
          .join('')
      : raw
  const r = Number.parseInt(expanded.slice(0, 2), 16)
  const g = Number.parseInt(expanded.slice(2, 4), 16)
  const b = Number.parseInt(expanded.slice(4, 6), 16)
  const alpha = Math.max(0, Math.min(1, opacity))
  return asColorToken(`rgba(${r}, ${g}, ${b}, ${alpha})`)
}

export interface SystemThemeContextValue {
  readonly sport: SportSlug
  readonly scheme: Scheme
  readonly roles: SystemColorRoles
}

export const SystemThemeContext = createContext<SystemThemeContextValue | null>(null)

export interface SystemThemeProviderProps {
  sport: Sport | string
  scheme: Scheme
  children: React.ReactNode
}

export function SystemThemeProvider({ sport, scheme, children }: SystemThemeProviderProps) {
  const slug = resolveSportSlug(sport)
  const value = useMemo<SystemThemeContextValue>(
    () => ({
      sport: slug,
      scheme,
      roles: systemRoles(slug, scheme),
    }),
    [slug, scheme]
  )
  return React.createElement(SystemThemeContext.Provider, { value }, children)
}

export interface SystemRoleOverrides {
  sport?: Sport | string
  scheme?: Scheme
}

/**
 * Reads semantic colour roles from `SystemThemeContext`, defaulting to
 * `basketball` + `chalkboard` outside a provider, with optional per-call overrides.
 */
export function useSystemRoles(overrides?: SystemRoleOverrides): SystemColorRoles {
  const ctx = useContext(SystemThemeContext)
  const hasSportOverride = overrides?.sport !== undefined
  const hasSchemeOverride = overrides?.scheme !== undefined
  const resolvedSport = hasSportOverride
    ? resolveSportSlug(overrides.sport)
    : (ctx?.sport ?? DEFAULT_SPORT)
  const resolvedScheme = hasSchemeOverride
    ? (overrides.scheme as Scheme)
    : (ctx?.scheme ?? DEFAULT_SYSTEM_SCHEME)

  return useMemo(() => {
    if (ctx && !hasSportOverride && !hasSchemeOverride) {
      return ctx.roles
    }
    return systemRoles(resolvedSport, resolvedScheme)
  }, [ctx, hasSportOverride, hasSchemeOverride, resolvedSport, resolvedScheme])
}
