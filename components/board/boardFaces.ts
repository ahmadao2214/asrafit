import { useEffect, useState } from 'react'
import {
  FontSlant,
  FontWeight,
  Skia,
  useTypeface,
  type SkTypeface,
} from '@shopify/react-native-skia'

/** Barlow Condensed Bold: the boards' numbers. */
export const DISPLAY_TTF = require('@expo-google-fonts/barlow-condensed/700Bold/BarlowCondensed_700Bold.ttf')
/** Plus Jakarta Sans Bold: the boards' small lettering. */
export const BODY_TTF = require('@expo-google-fonts/plus-jakarta-sans/700Bold/PlusJakartaSans_700Bold.ttf')

export type BoardFonts = { display: SkTypeface; body: SkTypeface }
type FontSlot = keyof BoardFonts

/**
 * The boards' faces, kept once loaded. A typeface loads from its asset on
 * every mount otherwise; in a dev build that asset comes from Metro, so a
 * second board mounted after Metro went away never got its face and never
 * drew (a retried workout's finish strip stayed blank).
 */
const loadedFaces: Partial<BoardFonts> = {}

/** Tests only: forget the kept faces, as a fresh app launch would. */
export function forgetBoardFaces() {
  delete loadedFaces.display
  delete loadedFaces.body
}

/** How long a board waits for its own face before it draws in the system's bold. */
export const FONT_WAIT_MS = 1200

/**
 * The one face every board uses for a slot: the first to load. Each mount loads
 * the asset again and gets a new object for the same font, and a new face
 * rebuilds the board, which replayed the opening on every finish after the
 * first. Kept while rendering, not in an effect, so two boards whose fonts
 * land in the same commit also agree from their first frame.
 */
function keepFace(slot: FontSlot, loaded: SkTypeface | null): SkTypeface | null {
  if (loaded && !loadedFaces[slot]) loadedFaces[slot] = loaded
  return loadedFaces[slot] ?? null
}

/** A bold system face, so a board still draws when its own font can't load. */
function systemBold(): SkTypeface | null {
  try {
    return Skia.FontMgr.System().matchFamilyStyle('System', {
      weight: FontWeight.Bold,
      width: 5,
      slant: FontSlant.Upright,
    })
  } catch {
    return null
  }
}

/**
 * The face for one slot: the kept one if an earlier board loaded it, else the
 * asset as it arrives, else (after `FONT_WAIT_MS`) the system's bold.
 */
export function useBoardFace(source: number, slot: FontSlot): SkTypeface | null {
  const kept = keepFace(slot, useTypeface(source))
  const [fallback, setFallback] = useState<SkTypeface | null>(null)
  useEffect(() => {
    if (kept) return
    const timer = setTimeout(() => setFallback(systemBold()), FONT_WAIT_MS)
    return () => clearTimeout(timer)
  }, [kept])
  return kept ?? fallback
}
