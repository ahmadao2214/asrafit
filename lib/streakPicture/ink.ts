/**
 * What the streak is drawn with: a chalk stroke, a fire that trails along a
 * path, sparks and smoke. Everything is flat shapes on the app's `Pen`, so the
 * phone and the browser draw the same picture.
 *
 * The same numbers always draw the same picture. `t` is the fire's own clock in
 * seconds: hold it still and the fire holds still.
 */
import {
  BOARD_INK,
  clamp,
  lerp,
  lineThrough,
  pointAt,
  rgba,
  type InkColor,
  type Pen,
  type Point,
} from '../boardInk'
import { seeded } from '../finish/shapes'
import type { Scheme } from '../sportTokens'

export interface StreakColors {
  scheme: Scheme
  /** Chalk or ink: the ball, the floor and the water. */
  words: InkColor
  /** The fire, outside to inside. */
  fire: readonly [InkColor, InkColor, InkColor]
  /** What the picture sits on, for the lines cut out of a ball. */
  ground: InkColor
}

const FIRE: Readonly<Record<Scheme, StreakColors['fire']>> = {
  chalkboard: ['231,68,22', BOARD_INK.chalkboard.mark, '252,164,141'],
  whiteboard: [BOARD_INK.whiteboard.mark, '224,73,31', '245,154,120'],
}

/** `ground` is the hex the picture is drawn over. */
export function streakColors(scheme: Scheme, ground: string): StreakColors {
  const channel = (at: number) => parseInt(ground.slice(at, at + 2), 16)
  return {
    scheme,
    words: BOARD_INK[scheme].ink,
    fire: FIRE[scheme],
    ground: `${channel(1)},${channel(3)},${channel(5)}`,
  }
}

/** The fire is redrawn by hand this many times a second. */
export const REDRAWS = 11

/** A smooth curve through the points, one every 2.5. */
export function curve(points: readonly Point[]): Point[] {
  const out: Point[] = []
  for (let i = 0; i < points.length - 1; i++) {
    const b = points[i]
    const c = points[i + 1]
    const a = points[i - 1] ?? b
    const d = points[i + 2] ?? c
    const steps = Math.max(2, Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) / 2.5))
    for (let step = 0; step < steps; step++) {
      const t = step / steps
      const along = (axis: 0 | 1) =>
        0.5 *
        (2 * b[axis] +
          (c[axis] - a[axis]) * t +
          (2 * a[axis] - 5 * b[axis] + 4 * c[axis] - d[axis]) * t * t +
          (3 * b[axis] - a[axis] - 3 * c[axis] + d[axis]) * t * t * t)
      out.push([along(0), along(1)])
    }
  }
  out.push(points[points.length - 1])
  return out
}

/** One stroke by hand. Chalk presses unevenly and skips; the marker has a chisel tip. */
export function strokeInk(
  pen: Pen,
  points: readonly Point[],
  width: number,
  seed: number,
  color: InkColor,
  colors: StreakColors,
  { alpha = 1, taper = 4 }: { alpha?: number; taper?: number } = {}
): void {
  if (points.length < 2) return
  const line = curve(points)
  const chalk = colors.scheme === 'chalkboard'
  const random = seeded(seed)
  const last = line.length - 1
  const slow = random() * 6
  const quick = random() * 6
  const back: Point[] = []
  const skips: number[] = []
  const rough = (chalk ? 0.55 : 0.16) * Math.min(1, width / 3)
  pen.fillStyle = rgba(color, alpha)
  pen.beginPath()
  line.forEach(([x, y], i) => {
    const before = line[Math.max(0, i - 1)]
    const after = line[Math.min(last, i + 1)]
    const dx = after[0] - before[0]
    const dy = after[1] - before[1]
    const length = Math.hypot(dx, dy) || 1
    const nx = -dy / length
    const ny = dx / length
    const half =
      (width / 2) *
      (chalk
        ? 1 + 0.15 * Math.sin(i * 0.11 + slow) + 0.09 * Math.sin(i * 0.37 + quick)
        : 0.8 +
          0.36 * Math.abs(Math.sin(Math.atan2(dy, dx) - 0.55)) +
          0.05 * Math.sin(i * 0.09 + slow)) *
      Math.min(1, 0.4 + i / taper) *
      Math.min(1, 0.4 + (last - i) / taper)
    const outer = half + (random() - 0.5) * rough
    const inner = half + (random() - 0.5) * rough
    if (i) pen.lineTo(x + nx * outer, y + ny * outer)
    else pen.moveTo(x + nx * outer, y + ny * outer)
    back.push([x - nx * inner, y - ny * inner])
    if (chalk && random() < 0.08 + 0.42 * Math.max(0, Math.sin(i * 0.13 + quick))) {
      const off = (random() < 0.5 ? -1 : 1) * half * (0.25 + 0.75 * random())
      const reach = 1 + random() * 3.4
      skips.push(x + nx * off, y + ny * off, (dx / length) * reach, (dy / length) * reach)
    }
  })
  for (let i = back.length - 1; i >= 0; i--) pen.lineTo(back[i][0], back[i][1])
  pen.closePath()
  pen.fill()
  if (!skips.length) return
  pen.strokeStyle = rgba(colors.ground, alpha)
  pen.lineWidth = 0.65
  pen.beginPath()
  for (let i = 0; i < skips.length; i += 4) {
    pen.moveTo(skips[i], skips[i + 1])
    pen.lineTo(skips[i] + skips[i + 2], skips[i + 1] + skips[i + 3])
  }
  pen.stroke()
}

export interface TrailOptions {
  width: number
  /** How far the licks reach. */
  reach: number
  t: number
  /** Where along the path the fire starts, 0 the tail and 1 the head. */
  from: number
  /** The share of licks left out, for a fire that is going out. */
  gaps?: number
  /** Circles [x, y, radius] the licks stay short of: the athlete's head and body. */
  keepClear?: readonly (readonly [number, number, number])[]
}

/** Fire along a path, tail to head. One filled shape per colour. */
export function drawTrail(
  pen: Pen,
  path: readonly Point[],
  colors: StreakColors,
  { width, reach, t, from, gaps = 0, keepClear = [] }: TrailOptions
): void {
  if (path.length < 2) return
  const line = lineThrough(path)
  if (line.length < 8) return
  const at = (along: number) => pointAt(line, clamp(along) * line.length)
  const beat = Math.floor(t * REDRAWS)
  for (let layer = 0; layer < 3; layer++) {
    const start = lerp(from, 1, [0, 0.3, 0.58][layer])
    const wide = width * [1, 0.66, 0.34][layer]
    const lick = reach * [1, 0.68, 0.4][layer]
    const steps = Math.max(4, Math.round(((1 - start) * line.length) / 12))
    const jitter = seeded(7 + beat * 7 + layer)
    const spine = Array.from({ length: steps + 1 }, (_, i) => {
      const k = i / steps
      const u = lerp(start, 1, k)
      const { x, y } = at(u)
      const ahead = at(u + 0.03)
      const behind = at(u - 0.03)
      const dx = ahead.x - behind.x
      const dy = ahead.y - behind.y
      const length = Math.hypot(dx, dy) || 1
      const half =
        wide *
        0.5 *
        (0.12 + 0.88 * Math.sin(Math.PI * 0.5 * Math.min(1, k * 1.25))) *
        (k > 0.86 ? Math.sqrt(Math.max(0.05, 1 - ((k - 0.86) / 0.14) ** 2)) : 1)
      return { x, y, tx: dx / length, ty: dy / length, half, k }
    })
    pen.fillStyle = rgba(colors.fire[layer])
    pen.beginPath()
    spine.forEach(({ x, y, tx, ty, half }, i) =>
      i ? pen.lineTo(x - ty * half, y + tx * half) : pen.moveTo(x - ty * half, y + tx * half)
    )
    for (let i = steps; i >= 0; i--) {
      const { x, y, tx, ty, half } = spine[i]
      pen.lineTo(x + ty * half, y - tx * half)
    }
    pen.closePath()
    // Licks peel off backwards and up, wound the way the band is so they join it
    spine.forEach(({ x, y, tx, ty, half, k }, i) => {
      const random = seeded(7 + layer * 97 + i * 13)
      const phase = random() * 6.28
      const speed = 2.4 + 2.6 * random()
      const big = i % 3 === 1
      const breath = 0.7 + 0.3 * Math.sin(t * speed + phase)
      const clear = keepClear.map(([cx, cy, radius]) =>
        clamp((Math.hypot(x - cx, y - cy) - radius * 0.55) / (radius * 1.3), 0.12, 1)
      )
      const size =
        lick *
        (0.3 + 0.7 * k) *
        (0.6 + 0.5 * random()) *
        breath *
        (big ? 1.25 : 0.55) *
        Math.min(1, ...clear)
      if (gaps && random() < gaps) return
      const side = i % 2 || big ? 1 : -0.7
      // The side of the path that faces up, or for some of the small ones, down
      const nx = (tx > 0 ? ty : -ty) * side
      const ny = -Math.abs(tx) * side
      const rootX = x + nx * half * 0.25
      const rootY = y + ny * half * 0.25
      const leanX = -tx * 0.9 + nx * 0.35
      const leanY = -ty * 0.9 + ny * 0.35 - 0.5
      const lean = Math.hypot(leanX, leanY) || 1
      const vx = leanX / lean
      const vy = leanY / lean
      const foot = Math.max(2.6, Math.min(half * 1.05, size * 0.42))
      const cx = vy * foot
      const cy = -vx * foot
      const curl = Math.sin(t * speed * 0.7 + phase) * size * 0.16 - size * 0.1
      const tipX = rootX + vx * size + (jitter() - 0.5) * 3
      const tipY = rootY + vy * size - Math.abs(curl) + (jitter() - 0.5) * 3
      pen.moveTo(rootX - cx, rootY - cy)
      pen.bezierCurveTo(
        rootX - cx * 1.15 + vx * size * 0.35,
        rootY - cy * 1.15 + vy * size * 0.35,
        rootX - cx * 0.2 + vx * size * 0.7,
        rootY - cy * 0.2 + vy * size * 0.7,
        tipX,
        tipY
      )
      pen.bezierCurveTo(
        rootX + cx * 0.55 + vx * size * 0.6,
        rootY + cy * 0.55 + vy * size * 0.6,
        rootX + cx * 1.2 + vx * size * 0.3,
        rootY + cy * 1.2 + vy * size * 0.3,
        rootX + cx,
        rootY + cy
      )
      pen.closePath()
    })
    pen.fill()
    if (layer) continue
    // A few dry strokes along the outside, where chalk drags
    for (let j = 0; j < Math.round(steps * 0.7); j++) {
      const random = seeded(7 + j * 31 + beat)
      const u = lerp(start, 1, random())
      const { x, y } = at(u)
      const { x: bx, y: by } = at(u - 0.12)
      const off = (random() - 0.5) * wide * 0.7
      strokeInk(
        pen,
        [
          [x, y + off],
          [(x + bx) / 2, (y + by) / 2 + off * 0.8],
          [bx, by + off * 0.5],
        ],
        1.1 + random() * 1.2,
        7 + j,
        colors.fire[1],
        colors,
        { alpha: 0.6, taper: 8 }
      )
    }
  }
}

interface Tongue {
  /** Across the fire, -1 to 1. */
  at: number
  width: number
  height: number
  lean: number
}

/**
 * A fire that stands: three layers of tongues, each rising on its own clock. `round` is the
 * radius of a ball it burns behind; without one it stands on the ground.
 */
export function drawFlame(
  pen: Pen,
  [x, y]: Point,
  width: number,
  height: number,
  t: number,
  colors: StreakColors,
  { seed = 7, round = 0 }: { seed?: number; round?: number } = {}
): void {
  const redraw = Math.floor(t * REDRAWS)
  const tongues = clamp(Math.round(width / 17), 2, 7)
  for (let layer = 0; layer < 3; layer++) {
    const w = width * [1, 0.74, 0.45][layer]
    const h = height * [1, 0.7, 0.4][layer]
    const count = tongues + (layer === 1 ? 1 : 0)
    const lay = Array.from({ length: count }, (_, k): Tongue => {
      const random = seeded(seed + layer * 97 + k * 13)
      const pace = 2.2 + 2.4 * random()
      const phase = random() * 6.28
      const at = lerp(-0.72, 0.72, k / (count - 1)) + (random() - 0.5) * 0.14
      const flicker =
        Math.sin(t * pace + phase) * (0.5 + 0.5 * Math.sin(t * pace * 0.43 + phase * 2))
      return {
        at,
        width: 1.5 / count + 0.1,
        height: (1 - 0.62 * at * at) * (0.66 + 0.34 * flicker),
        lean: Math.sin(t * pace * 0.8 + phase) * 0.5 - at * 0.35,
      }
    })
    const jitter = seeded(seed + redraw * 7 + layer)
    const depth = round ? round * 0.62 * [1, 0.8, 0.6][layer] : 3
    pen.fillStyle = rgba(colors.fire[layer])
    pen.beginPath()
    pen.moveTo(x - w * 0.8, y + depth * 0.4)
    pen.quadraticCurveTo(
      x - w * 1.12,
      y - h * 0.08,
      x + w * (lay[0].at - lay[0].width * 0.5),
      y - h * lay[0].height * 0.34
    )
    lay.forEach((tongue, k) => {
      const top = h * tongue.height
      const left = x + w * (tongue.at - tongue.width * 0.5)
      const right = x + w * (tongue.at + tongue.width * 0.5)
      const tipX = x + w * (tongue.at + tongue.lean * 0.32) + (jitter() - 0.5) * 3
      const tipY = y - top
      const next = lay[k + 1]
      const foot =
        y - h * (next ? Math.min(tongue.height, next.height) * 0.46 : tongue.height * 0.34)
      pen.bezierCurveTo(
        left - w * 0.02,
        y - top * 0.62,
        tipX - w * tongue.lean * 0.22,
        y - top * 0.74,
        tipX,
        tipY
      )
      pen.bezierCurveTo(
        tipX - w * tongue.lean * 0.1 + w * 0.03,
        y - top * 0.72,
        right + w * 0.05,
        y - top * 0.66,
        right,
        foot
      )
    })
    pen.quadraticCurveTo(x + w * 1.12, y - h * 0.08, x + w * 0.8, y + depth * 0.4)
    pen.quadraticCurveTo(x, y + depth * 1.5, x - w * 0.8, y + depth * 0.4)
    pen.fill()
    if (layer === 2) continue
    // A few dry strokes along each tongue
    lay.forEach((tongue, k) => {
      for (let j = 0; j < 3; j++) {
        const random = seeded(seed + k * 31 + j * 7 + layer * 3 + redraw * (j + 1))
        const from = tongue.at + (random() - 0.5) * tongue.width * 0.7
        const low = y - h * tongue.height * (0.12 + 0.2 * random())
        const high = y - h * tongue.height * (0.6 + 0.3 * random())
        const tip = tongue.at + tongue.lean * 0.32
        strokeInk(
          pen,
          [
            [x + w * from, low],
            [x + w * lerp(from, tip, 0.4), (low + high) / 2],
            [x + w * lerp(from, tip, 0.8), high],
          ],
          1.5 + random() * 1.6,
          seed + k * 9 + j + redraw,
          colors.fire[layer ? 2 : 1],
          colors,
          { alpha: 0.55, taper: 8 }
        )
      }
    })
  }
}

/** Sparks over a box centred on `x`, rising from `y`. */
export function drawSparks(
  pen: Pen,
  { x, y, width, height }: { x: number; y: number; width: number; height: number },
  count: number,
  t: number,
  colors: StreakColors
): void {
  for (let i = 0; i < count; i++) {
    const random = seeded(5 + i * 19)
    const life = 1.1 + 1.3 * random()
    const age = ((t + random() * life) % life) / life
    const across = (random() - 0.5) * width * 1.5
    pen.fillStyle = rgba(colors.fire[i % 3], (1 - age) * 0.95)
    pen.beginPath()
    pen.arc(
      x + across * (0.4 + age) + Math.sin(age * 9 + i) * 7,
      y - height * (0.35 + age * 1.05),
      1 + 1.5 * random() * (1 - age),
      0,
      Math.PI * 2
    )
    pen.fill()
  }
}

/** Two thin lines of smoke up from a point. */
export function drawSmoke(
  pen: Pen,
  [x, y]: Point,
  height: number,
  t: number,
  colors: StreakColors,
  alpha = 0.42
): void {
  for (let j = 0; j < 2; j++) {
    strokeInk(
      pen,
      Array.from({ length: 9 }, (_, k): Point => [
        x + j * 7 + Math.sin(k * 0.85 - t * 2.2 + j) * (2 + k * 1.7),
        y - (k * height) / 8,
      ]),
      3 - j,
      31 + j,
      colors.words,
      colors,
      { alpha: alpha * (j ? 0.6 : 1), taper: 26 }
    )
  }
}
