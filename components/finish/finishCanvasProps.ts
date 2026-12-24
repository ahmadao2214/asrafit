import type { MutableRefObject } from 'react'
import type { FinishPaint, FinishPlay } from '../../lib/finish'

export interface FinishCanvasProps extends FinishPaint {
  width: number
  height: number
  /** The canvas puts its "draw this moment" here, for the frame loop to call. */
  drawRef: MutableRefObject<((play: FinishPlay) => void) | null>
}
