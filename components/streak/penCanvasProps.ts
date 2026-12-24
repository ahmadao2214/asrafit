import type { RefObject } from 'react'
import type { Pen } from '../../lib/boardInk'

export interface PenCanvasProps {
  width: number
  height: number
  /** Set once the canvas can draw. Each call replaces what was there. */
  drawRef: RefObject<((paint: (pen: Pen) => void) => void) | null>
}
