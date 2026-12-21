/**
 * Geometry for keeping a focused field above the Android software keyboard
 * inside a scrolling sheet (#388). All values are window coordinates in dp.
 */

/** Room left between a revealed field and the keyboard's top edge. */
export const REVEAL_MARGIN = 16

/**
 * How far the keyboard covers the bottom of a view. Zero when the window was
 * already resized above the keyboard, so the inset is never counted twice.
 */
export function keyboardOverlap(viewBottom: number, keyboardTop: number): number {
  if (!Number.isFinite(viewBottom) || !Number.isFinite(keyboardTop)) return 0
  return Math.max(0, Math.round(viewBottom - keyboardTop))
}

export interface RevealInput {
  /** The focused field's top and bottom. */
  fieldTop: number
  fieldBottom: number
  /** The scroll view's visible top and bottom. */
  viewTop: number
  viewBottom: number
  /** The keyboard's top edge. */
  keyboardTop: number
  /** The scroll view's current offset. */
  offset: number
  margin?: number
}

/**
 * The scroll offset that brings the focused field into the part of the scroll
 * view the keyboard leaves visible, or null when it is already in view (so a
 * manual scroll is never undone). A field taller than that space keeps its top
 * in view, where the caret starts.
 */
export function revealScrollOffset({
  fieldTop,
  fieldBottom,
  viewTop,
  viewBottom,
  keyboardTop,
  offset,
  margin = REVEAL_MARGIN,
}: RevealInput): number | null {
  const visibleTop = viewTop
  const visibleBottom = Math.min(viewBottom, keyboardTop) - margin
  if (visibleBottom <= visibleTop) return null

  let delta = 0
  if (fieldTop < visibleTop) {
    delta = fieldTop - visibleTop
  } else if (fieldBottom > visibleBottom) {
    delta = Math.min(fieldBottom - visibleBottom, fieldTop - visibleTop)
  }
  if (Math.abs(delta) < 1) return null
  return Math.max(0, Math.round(offset + delta))
}
