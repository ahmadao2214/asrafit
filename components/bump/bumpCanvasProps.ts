import type { MutableRefObject } from 'react'
import type { BumpPlay } from '../../lib/bump'
import type { SkinTone } from '../../lib/exerciseFigure/skinTone'
import type { Scheme } from '../../lib/sportTokens'

export interface BumpCanvasProps {
  width: number
  height: number
  scheme: Scheme
  tone: SkinTone
  /** The canvas puts its "draw this moment" here, for the frame loop to call. */
  drawRef: MutableRefObject<((play: BumpPlay) => void) | null>
}
