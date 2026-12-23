import { LANES_BOX } from '../../lib/loadingLanes'
import type { SportSlug } from '../../lib/sportTokens'
import type { Scheme } from '../../lib/sportTokens'

export interface LanesMarkProps {
  /** Null draws AsraFit's AF. */
  sport: SportSlug | null
  scheme: Scheme
  /** The board the mark is drawn on, in points. Chalk dust falls down it. */
  width: number
  height: number
  /** The mark's own box, and how far down the board its middle is. */
  size: number
  centerY: number
  /** Where in the loop to begin, so a mark that takes over from another carries on. */
  startMs?: number
  /** Holds the finished mark, for Reduce Motion or a screen that is behind another. */
  still?: boolean
  /** 1 on a full screen. A small mark gets finer chalk, and drops no dust. */
  detail?: number
}

/** Where the drawing sits: its scale, its corner, and the square the chalk can reach. */
export function lanesLayout({
  width,
  size,
  centerY,
}: Pick<LanesMarkProps, 'width' | 'size' | 'centerY'>) {
  const scale = size / LANES_BOX
  const reach = Math.min(width, size * 1.36)
  return {
    scale,
    x: width / 2 - 50 * scale,
    y: centerY - 50 * scale,
    region: { x: (width - reach) / 2, y: centerY - reach / 2, width: reach, height: reach },
  }
}

/** The smudge of the last drawing, rubbed out: broad faint strokes laid over each other. */
export const SMUDGE_PASSES = 11
export function smudgeStroke(scheme: 'chalkboard' | 'whiteboard', pass: number) {
  return scheme === 'chalkboard'
    ? { color: 'ink' as const, width: 18 - pass * 1.5, alpha: 0.0085 }
    : { color: 'mark' as const, width: 11 - pass * 0.8, alpha: 0.0065 }
}
