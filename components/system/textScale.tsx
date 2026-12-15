import React, { createContext, useContext, type ReactNode } from 'react'
import { useWindowDimensions } from 'react-native'

/**
 * A text size to draw at, for Storybook only. React Native Web ignores the
 * phone's text size, so a story wraps a screen in this provider to see it at
 * a large size: the system type components multiply their size and leading
 * by `min(scale, their cap)`, as iOS does, and the layouts that choose by
 * text size read it too. The app never mounts it.
 */
const TextScalePreviewContext = createContext<number | null>(null)

export function TextScalePreview({ scale, children }: { scale: number; children: ReactNode }) {
  return (
    <TextScalePreviewContext.Provider value={scale}>{children}</TextScalePreviewContext.Provider>
  )
}

/** The preview scale, or null in the app (the OS scales the text there). */
export function useTextScalePreview(): number | null {
  return useContext(TextScalePreviewContext)
}

/**
 * The text size the phone draws at (1 is the default), or the story's preview
 * scale. For a layout that changes shape at large text; text itself is scaled
 * by the OS and capped per role (MAX_FONT_SCALE).
 */
export function useFontScale(): number {
  const preview = useTextScalePreview()
  const { fontScale } = useWindowDimensions()
  return preview ?? fontScale ?? 1
}

/**
 * A size and leading for a role with this cap: the role's own numbers in the
 * app, and the capped multiple of them under a TextScalePreview.
 */
export function useScaledType(
  type: { size: number; lineHeight: number },
  /** The role's `maxFontSizeMultiplier`. Null or 0 means no cap, as in React Native. */
  cap: number | null | undefined
): { fontSize: number; lineHeight: number } {
  const preview = useTextScalePreview()
  if (preview === null) return { fontSize: type.size, lineHeight: type.lineHeight }
  const factor = cap ? Math.min(preview, cap) : preview
  return { fontSize: type.size * factor, lineHeight: Math.round(type.lineHeight * factor) }
}
