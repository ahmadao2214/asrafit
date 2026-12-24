/** What every finish is drawn with: flat cut shapes with hard edges, in a few colors. */
import { BOARD_INK, rgba, type Pen } from '../boardInk'
import { DEFAULT_SPORT, sportTheme, type Scheme } from '../sportTokens'

export type Point = readonly [number, number]

export interface FinishColors {
  /** Ember in three strengths, dark to light. */
  ember: readonly [string, string, string]
  /** Chalk in the air: the light grains and the shaded ones. Chalk on both boards. */
  dust: readonly [string, string]
  /** The words' color and two steps toward the ground, for parts that aren't Ember. */
  ink: readonly [string, string, string]
  /** The screen behind the drawing, for gaps and holes. */
  ground: string
  /** A shadow on that ground. */
  shadow: string
  /** Sports drink. The words turn to the other scheme's on it, so it has to carry them. */
  drink: string
}

const ground = (scheme: Scheme) => sportTheme(DEFAULT_SPORT, scheme).instrumentBackground.hex

export const FINISH_COLORS: Readonly<Record<Scheme, FinishColors>> = {
  chalkboard: {
    ember: ['#c5360f', rgba(BOARD_INK.chalkboard.mark), '#fca48d'],
    dust: [rgba(BOARD_INK.chalkboard.ink), '#b9b0a5'],
    ink: [rgba(BOARD_INK.chalkboard.ink), '#b9b0a5', '#7d746a'],
    ground: ground('chalkboard'),
    shadow: '#1f1913',
    drink: rgba(BOARD_INK.chalkboard.mark),
  },
  whiteboard: {
    ember: ['#a02a0a', '#cf3d14', '#f59a78'],
    // Shaded enough to show on the whiteboard
    dust: ['#d9cdbf', '#a89b8d'],
    ink: [rgba(BOARD_INK.whiteboard.ink), '#5b534b', '#8f867c'],
    ground: ground('whiteboard'),
    shadow: '#ebe3da',
    drink: '#c0360f',
  },
}

/** The same numbers every time for the same seed, each from 0 up to 1. */
export function seeded(seed: number): () => number {
  let s = Math.imul(seed ^ 2654435769, 2654435761) >>> 0
  const next = () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0
    return s / 4294967296
  }
  next()
  next()
  return next
}

export const TURN = Math.PI * 2
export const clamp = (v: number, low: number, high: number) => Math.max(low, Math.min(high, v))
export const mix = (from: number, to: number, share: number) => from + (to - from) * share
const unit = (t: number) => clamp(t, 0, 1)
export const easeOut = (t: number) => 1 - (1 - unit(t)) ** 3
export const easeIn = (t: number) => unit(t) ** 2
export const easeInOut = (t: number) =>
  unit(t) < 0.5 ? 2 * unit(t) ** 2 : 1 - (2 - 2 * unit(t)) ** 2 / 2
/** How far `t` is from one moment to another: 0 before, 1 after. */
export const between = (t: number, from: number, to: number) => unit((t - from) / (to - from))

export function polygon(pen: Pen, points: readonly Point[], color: string) {
  pen.fillStyle = color
  pen.beginPath()
  points.forEach(([x, y], i) => (i ? pen.lineTo(x, y) : pen.moveTo(x, y)))
  pen.closePath()
  pen.fill()
}

/** A closed shape that rounds every corner it is given. */
export function blob(pen: Pen, points: readonly Point[], color: string) {
  const middle = (a: Point, b: Point): Point => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
  pen.fillStyle = color
  pen.beginPath()
  pen.moveTo(...middle(points[points.length - 1], points[0]))
  points.forEach((point, i) =>
    pen.quadraticCurveTo(...point, ...middle(point, points[(i + 1) % points.length]))
  )
  pen.closePath()
  pen.fill()
}

export function line(pen: Pen, points: readonly Point[], width: number, color: string) {
  pen.strokeStyle = color
  pen.lineWidth = width
  pen.beginPath()
  points.forEach(([x, y], i) => (i ? pen.lineTo(x, y) : pen.moveTo(x, y)))
  pen.stroke()
}

export function oval(pen: Pen, x: number, y: number, rx: number, ry: number, color: string) {
  pen.fillStyle = color
  pen.beginPath()
  pen.ellipse(x, y, rx, ry, 0, 0, TURN)
  pen.fill()
}

/** The outline a rubber band around the points would take. */
export function hull(points: readonly Point[]): Point[] {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1])
  const half = (list: readonly Point[]) => {
    const out: Point[] = []
    for (const p of list) {
      while (out.length > 1) {
        const [a, b] = [out[out.length - 2], out[out.length - 1]]
        if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 0) break
        out.pop()
      }
      out.push(p)
    }
    out.pop()
    return out
  }
  return [...half(sorted), ...half(sorted.reverse())]
}
