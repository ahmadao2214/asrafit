import { useEffect, useMemo, useRef, useState } from 'react'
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
  /** Only for the Coach Seal's whiteboard enamel sheen (no raw white). */
  instrumentBackground: string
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
    instrumentBackground: theme.instrumentBackground.hex,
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
 * Where the card on screen sits in a new deck: the same kind of card if the
 * new deck has one, else the same place (clamped). Late data that adds a week
 * or a best never moves the athlete off the card they are on.
 */
export function remapIndex(
  previous: readonly FinishClapCard[],
  next: readonly FinishClapCard[],
  index: number
): number {
  const kind = previous[index]?.kind
  const found = kind ? next.findIndex((card) => card.kind === kind) : -1
  return found >= 0 ? found : Math.min(Math.max(0, index), Math.max(0, next.length - 1))
}

/**
 * The card the board shows, for its accessibility label. `activeRef` mirrors
 * it for the engine's callbacks; `engagedRef` turns true once a finger or a
 * screen reader has used the board, after which nothing resets the card.
 */
export function useActiveCard(deck: readonly FinishClapCard[]) {
  // The card shown, as an index into the deck it was chosen from
  const [shown, setShown] = useState({ index: 0, deck })
  const activeRef = useRef(0)
  const engagedRef = useRef(false)
  // Always read the latest deck from persistent simulation callbacks (late PR/week updates)
  const deckRef = useRef(deck)
  useEffect(() => {
    deckRef.current = deck
  }, [deck])
  // A new deck before the board catches up resolves as the board will: the
  // same kind of card once it has been used, else the new first card
  const index =
    shown.deck === deck || deckKey(shown.deck) === deckKey(deck)
      ? shown.index
      : engagedRef.current
        ? remapIndex(shown.deck, deck, shown.index)
        : 0
  const card = deck[Math.min(index, deck.length - 1)] ?? deck[0]
  return useMemo(() => {
    const announce = (index: number) => {
      const next = deckRef.current[index]
      if (next) AccessibilityInfo.announceForAccessibility(next.accessibilityLabel)
    }
    /** Show this card; say it aloud only when the athlete moved to it. */
    const select = (index: number, say = false) => {
      activeRef.current = index
      setShown({ index, deck: deckRef.current })
      if (say) announce(index)
    }
    return {
      card,
      activeRef,
      engagedRef,
      select,
      /** The next card with no board behind it yet (still loading, or no Skia). */
      advance: () => {
        engagedRef.current = true
        select((activeRef.current + 1) % Math.max(1, deckRef.current.length), true)
      },
    }
  }, [card])
}

export const DISPLAY_FONT_WEB =
  '"BarlowCondensedBold", "Barlow Condensed", "Arial Narrow", Impact, sans-serif'
export const BODY_FONT_WEB =
  '"PlusJakartaSans_700Bold", "PlusJakartaSans", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
