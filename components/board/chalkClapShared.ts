import { useEffect, useMemo, useState } from 'react'
import { AccessibilityInfo } from 'react-native'
import type { FinishClapCard } from '../../lib/workoutScreens'
import { resolveSportSlug, sportTheme, type Scheme, type Sport } from '../../lib/sportTokens'

/** The board's height on the finish strip, in points. */
export const CHALK_CLAP_HEIGHT = 232

export interface ChalkClapBoardProps {
  sport: Sport | string
  scheme: Scheme
  /** The Clap-to-Cycle deck, in clap order. Never empty. */
  deck: readonly FinishClapCard[]
  height?: number
  /** A finger went down on the board (true) or the last one lifted (false): lock the screen's scroll. */
  onTouchingChange?: (touching: boolean) => void
  testID?: string
}

/**
 * The board's paint, from the sport's roles only: `boardSurface` for the
 * ground, `words` (chalk or ink) for the dust and lettering, `marker` for dust
 * that has settled into the digits.
 */
export interface ChalkClapPalette {
  surface: string
  words: string
  marker: string
  /** Only for the whiteboard's enamel sheen. */
  chalk: string
  dark: boolean
}

export function chalkClapPalette(sport: Sport | string, scheme: Scheme): ChalkClapPalette {
  const theme = sportTheme(resolveSportSlug(sport), scheme)
  const dark = scheme === 'chalkboard'
  return {
    surface: theme.boardSurface.hex,
    words: dark ? theme.chalk.hex : theme.ink.hex,
    marker: theme.marker.hex,
    chalk: theme.chalk.hex,
    dark,
  }
}

/** `rgba(…)` from a `#rrggbb` role colour. */
export function rgba(hex: string, alpha: number): string {
  const n = parseInt(hex.replace(/^#/, '').slice(0, 6), 16)
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${alpha})`
}

/** A key that changes when the deck's dust would spell something else. */
export function deckKey(deck: readonly FinishClapCard[]): string {
  return deck
    .map((card) =>
      [card.kind, card.hero, card.eyebrow, card.unit, card.accessibilityLabel].join('\u0001')
    )
    .join('\u0002')
}

/**
 * The active card's index, kept for the accessibility label, and announced
 * when it changes (VoiceOver and TalkBack read the new summary).
 */
export function useActiveCard(deck: readonly FinishClapCard[]) {
  const [active, setActive] = useState(0)
  const key = deckKey(deck)
  // A new deck starts on its opening card
  useEffect(() => setActive(0), [key])
  const card = deck[Math.min(active, deck.length - 1)] ?? deck[0]
  return useMemo(() => {
    const announce = (index: number) => {
      const next = deck[index]
      if (next) AccessibilityInfo.announceForAccessibility(next.accessibilityLabel)
    }
    return {
      card,
      active,
      setActive,
      announce,
      /** The next card with no board behind it yet (still loading, or no Skia). */
      advance: () => {
        const index = (active + 1) % Math.max(1, deck.length)
        setActive(index)
        announce(index)
      },
    }
  }, [card, active, deck])
}

export const DISPLAY_FONT_WEB =
  '"BarlowCondensedBold", "Barlow Condensed", "Arial Narrow", Impact, sans-serif'
export const BODY_FONT_WEB =
  '"PlusJakartaSans_700Bold", "PlusJakartaSans", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
