/** The strokes and shapes the broken kits share. Colors are CSS colors. */
import type { Line, Point } from '../boardInk/geometry'
import { clamp, lerp, lineThrough } from '../boardInk/geometry'
import type { InkColor, Pen } from '../boardInk/pen'
import { drawShape, rgba } from '../boardInk/pen'

/** Outlines whatever path the pen holds, over a fill if there is one. */
export function outlinePath(pen: Pen, color: string, width: number, fill?: string): void {
  if (fill) {
    pen.fillStyle = fill
    pen.fill()
  }
  pen.strokeStyle = color
  pen.lineWidth = width
  pen.stroke()
}

export function drawPath(pen: Pen, d: string, color: string, width: number, fill?: string): void {
  pen.svgPath(d)
  outlinePath(pen, color, width, fill)
}

export function fillPath(pen: Pen, d: string, fill: string): void {
  pen.svgPath(d)
  pen.fillStyle = fill
  pen.fill()
}

export function drawCircle(
  pen: Pen,
  x: number,
  y: number,
  radius: number,
  color: string,
  width: number,
  fill?: string
): void {
  pen.beginPath()
  pen.arc(x, y, radius, 0, Math.PI * 2)
  outlinePath(pen, color, width, fill)
}

export function fillCircle(pen: Pen, x: number, y: number, radius: number, fill: string): void {
  pen.beginPath()
  pen.arc(x, y, radius, 0, Math.PI * 2)
  pen.fillStyle = fill
  pen.fill()
}

/** Adds an open line to the path the pen holds. */
export function tracePoints(pen: Pen, points: readonly Point[]): void {
  for (let i = 0; i < points.length; i++) {
    if (i) pen.lineTo(points[i][0], points[i][1])
    else pen.moveTo(points[i][0], points[i][1])
  }
}

export function drawPoints(pen: Pen, points: readonly Point[], color: string, width: number): void {
  pen.beginPath()
  tracePoints(pen, points)
  pen.strokeStyle = color
  pen.lineWidth = width
  pen.stroke()
}

/** A smooth curve through a few points (Catmull-Rom). */
export function curveThrough(points: readonly Point[], steps = 9): Line {
  const curve: Point[] = []
  const last = points.length - 1
  for (let i = 0; i < last; i++) {
    const before = points[Math.max(0, i - 1)]
    const from = points[i]
    const to = points[i + 1]
    const after = points[Math.min(last, i + 2)]
    for (let step = 0; step < steps; step++) {
      const share = step / steps
      curve.push([
        curveValue(before[0], from[0], to[0], after[0], share),
        curveValue(before[1], from[1], to[1], after[1], share),
      ])
    }
  }
  curve.push(points[last])
  return lineThrough(curve)
}

function curveValue(
  before: number,
  from: number,
  to: number,
  after: number,
  share: number
): number {
  return (
    0.5 *
    (2 * from +
      (to - before) * share +
      (2 * before - 5 * from + 4 * to - after) * share * share +
      (3 * from - before - 3 * to + after) * share ** 3)
  )
}

/**
 * The points part of the way from one pose to another. `along` is 0 at the first
 * point and 1 at the last; `halfway` is 0 at either pose and 1 between them.
 */
export function blendPoses(
  from: readonly Point[],
  to: readonly Point[],
  share: number,
  detour?: (along: number, halfway: number) => Point
): Point[] {
  const halfway = Math.sin(Math.PI * clamp(share))
  return from.map(([x, y], i): Point => {
    const [aside, down] = detour ? detour(i / (from.length - 1), halfway) : [0, 0]
    return [lerp(x, to[i][0], share) + aside, lerp(y, to[i][1], share) + down]
  })
}

/** The line moved `by` to one side of itself. */
function sideOf({ points }: Line, by: number): Point[] {
  return points.map(([x, y], i): Point => {
    const before = points[Math.max(0, i - 1)]
    const after = points[Math.min(points.length - 1, i + 1)]
    const dx = after[0] - before[0]
    const dy = after[1] - before[1]
    const length = Math.hypot(dx, dy) || 1
    return [x - (dy / length) * by, y + (dx / length) * by]
  })
}

/** A flat strip of cloth or board along a line. The last `tip` of it is colored in. */
export function drawStrip(
  pen: Pen,
  line: Line,
  {
    width,
    color,
    ground,
    outline = 3,
    tip = 0,
  }: { width: number; color: string; ground: string; outline?: number; tip?: number }
): void {
  const near = sideOf(line, width / 2)
  const far = sideOf(line, -width / 2)
  drawShape(pen, [...near, ...far.slice().reverse()], {
    fill: ground,
    stroke: color,
    width: outline,
  })
  if (!tip) return
  const start = line.at.findIndex((along) => along > line.length - tip)
  drawShape(pen, [...near.slice(start), ...far.slice(start).reverse()], {
    fill: color,
    stroke: color,
    width: outline,
  })
}

/** A little curl of dust that drifts off and fades. `direction` is 1 right, -1 left. */
export function drawDust(
  pen: Pen,
  ink: InkColor,
  x: number,
  y: number,
  direction: 1 | -1,
  share: number
): void {
  if (share <= 0 || share >= 1) return
  const fromX = x + direction * share * 16
  const fromY = y - share * 8
  pen.beginPath()
  pen.moveTo(fromX, fromY)
  pen.quadraticCurveTo(fromX + direction * 8, fromY - 7, fromX + direction * 17, fromY - 1)
  pen.strokeStyle = rgba(ink, (1 - share) * 0.9)
  pen.lineWidth = 2.2
  pen.stroke()
}
