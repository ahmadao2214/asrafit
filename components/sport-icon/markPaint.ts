import type { PathProps } from 'react-native-svg'
import type { MoveLayer } from '../../lib/moveProps'
import { SPORT_MARK_GRID } from '../../lib/sportMarks'

/**
 * - `line`: the outline alone. Use it for a sport that is not picked.
 * - `tint`: the outline over the same colour at 18%.
 * - `solid`: the shape filled, with its seams cut out in `ground`. Use it for
 *   the sport that is picked.
 */
export type SportMarkFinish = 'line' | 'tint' | 'solid'

export interface MarkWeights {
  outline: number
  seam: number
  fine: number
}

/**
 * Line weights on the 100-unit grid: outline 2, seam 1.4, fine seam 1. Below
 * 60pt each keeps a floor on screen (1pt, 0.7pt, 0.6pt), so a small mark does
 * not thin to a hairline.
 */
export function sportMarkWeights(size: number): MarkWeights {
  const point = SPORT_MARK_GRID / size
  return {
    outline: Math.max(2, point),
    seam: Math.max(1.4, 0.7 * point),
    fine: Math.max(1, 0.6 * point),
  }
}

/** A picked mark that moves is drawn heavier, so its seams still read as it turns. */
export const MOVING_WEIGHTS: MarkWeights = { outline: 4, seam: 3, fine: 3 }

export interface MarkPaint {
  finish: SportMarkFinish
  /** The line colour, and the fill's. */
  color: string
  /** The surface behind it, which cuts are made in. */
  ground: string
  /** The words colour, for what a hit leaves in the air. */
  words?: string
  weights: MarkWeights
}

const ROUND = { strokeLinecap: 'round', strokeLinejoin: 'round' } as const

/** How one layer of a mark is drawn. */
export function layerPaint(
  layer: MoveLayer,
  { finish, color, ground, words = color, weights }: MarkPaint
): PathProps {
  const solid = finish === 'solid'
  const detail = solid ? ground : color
  if (layer.kind === 'patch') return { d: layer.d, fill: detail }
  if (layer.kind === 'cut') return { d: layer.d, fill: ground }
  if (layer.kind === 'spark') {
    return { d: layer.d, fill: 'none', stroke: words, strokeWidth: 4.5, ...ROUND }
  }
  if (layer.kind === 'seam') {
    return {
      d: layer.d,
      stroke: detail,
      strokeWidth: layer.fine ? weights.fine : weights.seam,
      strokeDasharray: layer.dash ? layer.dash.join(' ') : undefined,
      fill: 'none',
      ...ROUND,
    }
  }
  return {
    d: layer.d,
    stroke: color,
    strokeWidth: weights.outline,
    fill: layer.kind === 'body' && finish !== 'line' ? color : 'none',
    fillOpacity: solid ? 1 : 0.18,
    fillRule: layer.evenOdd ? 'evenodd' : 'nonzero',
    ...ROUND,
  }
}
