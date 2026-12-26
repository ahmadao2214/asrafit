import type { ViewProps } from 'react-native'

/** From the view's top left. */
export type Point = { x: number; y: number }

/** How far a finger goes before it is a slide and not a tap. */
export const SLIDE_SLOP = 10

export interface SlideOptions {
  /** `sideways` leaves a tap to what is under the finger, and up and down to the sheet. */
  takes: 'sideways' | 'any'
  /** Where the finger came down, once this is a slide. */
  onStart: (at: Point) => void
  onMove: (at: Point) => void
  /** Only after `onStart`. */
  onEnd?: () => void
}

/**
 * For whatever in the view a finger can come down on, with its place in the view. A phone says
 * where in that thing the finger is, which holds while the sheet is still moving.
 */
export type Inside = (corner: Point) => Pick<ViewProps, 'onTouchStart'>
