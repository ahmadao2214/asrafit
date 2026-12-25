import { lerp, type Pen, type Point } from '../boardInk'
import { drawFlame, drawSmoke, drawSparks, drawTrail, strokeInk, type StreakColors } from './ink'
import type { StreakLook } from './look'

/** The size of one picture, and how much of it there is room for. */
export interface PictureBox {
  width: number
  height: number
  /** Beside a line of text: no floor, no sparks, no smoke, no ash. */
  small: boolean
}

/** [x, y, radius] */
export type Circle = readonly [number, number, number]

/** Chalk lines along a path, side by side, one for each day trained. */
export function drawMarks(
  pen: Pen,
  path: readonly Point[],
  marks: number,
  width: number,
  apart: number,
  colors: StreakColors
): void {
  for (let k = 0; k < marks; k++) {
    const off = (k - (marks - 1) / 2) * apart
    const beside = path.map(([x, y], i): Point => {
      const a = path[Math.max(0, i - 1)]
      const b = path[Math.min(path.length - 1, i + 1)]
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
      return [x - ((b[1] - a[1]) / length) * off, y + ((b[0] - a[0]) / length) * off]
    })
    strokeInk(pen, beside, width, k * 5 + 3, colors.words, colors, { alpha: 0.75, taper: 16 })
  }
}

/**
 * A day trained before the first week is kept: a spark at the end of the marks, far smaller than
 * the first week's fire. Beside a line of words the whole picture shrinks, so it is drawn larger.
 */
export function drawSpark(
  pen: Pen,
  at: Point,
  t: number,
  power: number,
  { small }: PictureBox,
  colors: StreakColors
): void {
  const size = (small ? 1.3 : 1) * power
  drawFlame(pen, at, 7 * size, 24 * size, t, colors)
}

/** The last place on a path that is at least `far` from its end. */
export function beforeEnd(path: readonly Point[], far: number): Point {
  const [x, y] = path[path.length - 1]
  return path.findLast((point) => Math.hypot(point[0] - x, point[1] - y) >= far) ?? path[0]
}

/** Where the fire was: five faint strokes, `spread` apart. */
export function drawAsh(
  pen: Pen,
  path: readonly Point[],
  width: number,
  move: (point: Point, k: number, i: number) => Point,
  colors: StreakColors
): void {
  for (let k = 0; k < 5; k++) {
    strokeInk(
      pen,
      path.map((point, i) => move(point, k - 2, i)),
      width,
      k * 5 + 3,
      colors.words,
      colors,
      { alpha: 0.075, taper: 20 }
    )
  }
}

export interface Burn {
  width: number
  reach: number
  /** Where along the path a fire of size 0 and of size 1 starts. */
  from: readonly [number, number]
  /** How many times longer the path was before a small picture cut its tail off. */
  cut?: number
  keepClear?: readonly Circle[]
}

/** The fire itself, or the thin one that is about to go out. */
export function drawFire(
  pen: Pen,
  path: readonly Point[],
  look: StreakLook,
  burn: Burn,
  t: number,
  box: PictureBox,
  colors: StreakColors
): void {
  if (path.length < 3) return
  const low = look.fire === 'low'
  const from = low ? 0.62 : lerp(burn.from[0], burn.from[1], look.size)
  drawTrail(pen, path, colors, {
    width: burn.width,
    reach: burn.reach,
    t,
    from: Math.max(0, 1 - (1 - from) * (burn.cut ?? 1)),
    gaps: low ? 0.45 : 0,
    keepClear: burn.keepClear,
  })
  if (box.small) return
  const head = path[path.length - 1]
  const middle = path[Math.floor(path.length * 0.6)]
  if (low) {
    drawSmoke(pen, [middle[0], middle[1] - 4], Math.min(70, middle[1] - 10), t, colors, 0.5)
    return
  }
  drawSparks(
    pen,
    { x: (head[0] + middle[0]) / 2, y: (head[1] + middle[1]) / 2 + 10, width: 60, height: 70 },
    Math.round(3 + 13 * look.size),
    t,
    colors
  )
}

/** The chalk line everything stands on. */
export function drawFloor(pen: Pen, { width, height }: PictureBox, colors: StreakColors): void {
  const y = height - 26
  strokeInk(
    pen,
    [
      [24, y + 2],
      [width * 0.3, y + 1],
      [width * 0.7, y + 3],
      [width - 24, y + 1],
    ],
    2.2,
    9,
    colors.words,
    colors,
    { alpha: 0.7, taper: 20 }
  )
}
