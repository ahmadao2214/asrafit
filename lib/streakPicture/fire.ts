import { lerp, type Pen, type Point } from '../boardInk'
import { seeded } from '../finish/shapes'
import { drawSmoke, drawSparks, drawTrail, strokeInk, type StreakColors } from './ink'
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

/** Where a move ends, and which way what it strikes flies off. */
export interface Strike {
  at: Point
  /** Radians. */
  way: number
}

/** Seconds it takes. */
export const FLINT = 0.38
const FLINT_REACH = 30

/**
 * Before the first week is kept nothing burns, but a move that ends strikes one spark: flint, not
 * a flame. `age` is the seconds since then. The marks alone, and the small picture, have none.
 */
export function drawFlint(
  pen: Pen,
  strikes: readonly Strike[],
  age: number | undefined,
  look: StreakLook,
  box: PictureBox,
  colors: StreakColors
): void {
  if (age === undefined || age < 0 || age >= FLINT || box.small || !look.marks) return
  const share = age / FLINT
  const flown = 1 - (1 - share) ** 3
  strikes.forEach(({ at: [x, y], way }, n) => {
    for (let i = 0; i < 6; i++) {
      const random = seeded(i * 13 + n * 5 + 2)
      const angle = way + ((i + 0.5) / 6 - 0.5) * 2.5 + (random() - 0.5) * 0.3
      const reach = FLINT_REACH * (0.55 + 0.45 * random())
      const far = 3 + reach * flown
      const long = Math.min(far, 12 * (1 - share) + 2)
      const put = (at: number): Point => [
        x + Math.cos(angle) * at,
        y + Math.sin(angle) * at + 9 * share * share,
      ]
      strokeInk(
        pen,
        [put(far - long), put(far)],
        3.4 * (1 - share) + 0.8,
        i + 3,
        colors.fire[i % 3 === 1 ? 1 : 0],
        colors,
        { alpha: Math.min(1, (1 - share) * 2), taper: 3 }
      )
    }
  })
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
