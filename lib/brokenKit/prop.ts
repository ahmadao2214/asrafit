/** A sport's own mark or ball (lib/sportMarks.ts) used as a prop in a drawing. */
import type { Point } from '../boardInk/geometry'
import { flattenPath, svgPath } from '../boardInk/geometry'
import type { Pen } from '../boardInk/pen'
import type { SportMarkLayer } from '../sportMarks'
import { SPORT_BALLS, SPORT_MARK_GRID } from '../sportMarks'
import type { SportSlug } from '../sportTokens'

export type PropLayers = readonly SportMarkLayer[]

/** The ball a sport plays with. Not every sport has one, so asking for the wrong one fails at once. */
export function ballOf(sport: SportSlug): PropLayers {
  const ball = SPORT_BALLS[sport]
  if (!ball) throw new Error(`${sport} has no ball in lib/sportMarks.ts`)
  return ball
}

const MIDDLE = SPORT_MARK_GRID / 2

/** One path of a prop. A body hides what is behind it, piece by piece. */
interface PropPath {
  kind: SportMarkLayer['kind']
  d: string
  /** Stroke width of a seam. The other lines take the width the drawing asks for. */
  seamWidth?: number
  dash?: readonly number[]
}

const NO_DASH: readonly number[] = []
const propPaths = new Map<PropLayers, readonly PropPath[]>()

/**
 * The layers as paths, through the same points as every other line the pen draws.
 * Kept per array, so hand in one that lives as long as the drawing.
 */
export function pathsOf(layers: PropLayers): readonly PropPath[] {
  let paths = propPaths.get(layers)
  if (!paths) {
    paths = layers.flatMap(({ kind, d, fine, dash }): PropPath[] => {
      const pieces = flattenPath(d).map((line) => svgPath(line.points))
      const seamWidth = kind === 'seam' ? (fine ? 1.7 : 2.3) : undefined
      return (kind === 'body' ? pieces : [pieces.join('')]).map((piece) => ({
        kind,
        d: piece,
        seamWidth,
        dash,
      }))
    })
    propPaths.set(layers, paths)
  }
  return paths
}

export interface PropPlace {
  /** Points on the scene per unit of the mark's 100-unit grid. */
  size: number
  /** Where the middle of the grid goes. */
  x: number
  y: number
  turn?: number
  color: string
  ground: string
  /** Outline width in the scene, whatever the size. */
  outline?: number
}

export function drawProp(
  pen: Pen,
  layers: PropLayers,
  { size, x, y, turn = 0, color, ground, outline = 3.4 }: PropPlace
): void {
  pen.save()
  pen.translate(x, y)
  pen.rotate(turn)
  pen.scale(size, size)
  pen.translate(-MIDDLE, -MIDDLE)
  for (const { kind, d, seamWidth, dash } of pathsOf(layers)) {
    pen.svgPath(d)
    if (kind === 'patch') {
      pen.fillStyle = color
      pen.fill()
      continue
    }
    if (kind === 'body') {
      pen.fillStyle = ground
      pen.fill()
    }
    if (dash) pen.setLineDash(dash)
    pen.strokeStyle = color
    pen.lineWidth = (seamWidth ?? outline) / size
    pen.stroke()
    if (dash) pen.setLineDash(NO_DASH)
  }
  pen.restore()
}

/** Every point on the outline of a mark's bodies, on its 100-unit grid. */
export function bodyPoints(layers: PropLayers): Point[] {
  return layers
    .filter((layer) => layer.kind === 'body')
    .flatMap((layer) => flattenPath(layer.d))
    .flatMap((line) => line.points)
}

/** How far below its middle a turned prop reaches, so it can rest on the floor. */
export function reachBelow(points: readonly Point[], turn: number, size: number): number {
  const sin = Math.sin(turn)
  const cos = Math.cos(turn)
  let lowest = -Infinity
  for (const [x, y] of points) {
    lowest = Math.max(lowest, (x - MIDDLE) * sin + (y - MIDDLE) * cos)
  }
  return lowest * size
}
