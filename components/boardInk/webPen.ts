/** The board's pen for the browser's canvas. Native's is in skiaPen.ts. */
import type { Pen } from '../../lib/boardInk'
import type { Scheme } from '../../lib/sportTokens'
import { canvasDensity, strokeWithNib } from './webInk'

interface WebPenOptions {
  scheme: Scheme
  /** 1 for a full-screen drawing; smaller for a small one. */
  detail: number
  /** Points this pass of the chalk adds to a line (see `createInk`). */
  extra: number
}

/** The canvas itself, except that a line is chalk's or the chisel tip's width. */
export function webPen(
  context: CanvasRenderingContext2D,
  { scheme, detail, extra }: WebPenOptions
): Pen {
  let path = new Path2D()
  return {
    get strokeStyle() {
      return String(context.strokeStyle)
    },
    set strokeStyle(color) {
      context.strokeStyle = color
    },
    get fillStyle() {
      return String(context.fillStyle)
    },
    set fillStyle(color) {
      context.fillStyle = color
    },
    get lineWidth() {
      return context.lineWidth
    },
    set lineWidth(width) {
      context.lineWidth = width
    },
    save: () => context.save(),
    restore: () => context.restore(),
    translate: (x, y) => context.translate(x, y),
    rotate: (angle) => context.rotate(angle),
    scale: (x, y) => context.scale(x, y),
    beginPath: () => {
      path = new Path2D()
    },
    moveTo: (x, y) => path.moveTo(x, y),
    lineTo: (x, y) => path.lineTo(x, y),
    quadraticCurveTo: (cx, cy, x, y) => path.quadraticCurveTo(cx, cy, x, y),
    bezierCurveTo: (ax, ay, bx, by, x, y) => path.bezierCurveTo(ax, ay, bx, by, x, y),
    arc: (x, y, radius, from, to, anticlockwise) => path.arc(x, y, radius, from, to, anticlockwise),
    ellipse: (x, y, rx, ry, turn, from, to) => path.ellipse(x, y, rx, ry, turn, from, to),
    // Not `path.roundRect`, which browsers before 2022–23 lack
    roundRect: (x, y, width, height, radius) => {
      const r = Math.min(radius, width / 2, height / 2)
      path.moveTo(x + r, y)
      path.arcTo(x + width, y, x + width, y + height, r)
      path.arcTo(x + width, y + height, x, y + height, r)
      path.arcTo(x, y + height, x, y, r)
      path.arcTo(x, y, x + width, y, r)
      path.closePath()
    },
    closePath: () => path.closePath(),
    svgPath: (d) => {
      path = new Path2D(d)
    },
    fill: (rule) => context.fill(path, rule),
    clip: () => context.clip(path),
    setLineDash: (pattern) => context.setLineDash([...pattern]),
    stroke: () => {
      const width = context.lineWidth
      if (scheme === 'whiteboard') {
        strokeWithNib(context, width, detail, () => context.stroke(path))
      } else {
        const m = context.getTransform()
        context.lineWidth = width + (extra * canvasDensity()) / (Math.hypot(m.a, m.b) || 1)
        context.stroke(path)
      }
      context.lineWidth = width
    },
  }
}
