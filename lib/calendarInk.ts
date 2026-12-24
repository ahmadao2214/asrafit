/**
 * The hand that marks History's weeks and Program's month: a cross for a
 * finished workout, its first stroke alone for one not finished, a ring on
 * today, and the line of a lift.
 *
 * Each stroke is a filled outline, so its width can change along the way.
 * Chalk presses unevenly, tapers at the ends and skips; the whiteboard's pen
 * has a chisel tip and blunt ends. A mark is drawn from its workout's id, so
 * no two look the same and one never changes between visits.
 */
import type { Scheme } from './sportTokens'

type Point = readonly [number, number]

export interface InkStroke {
  /** The stroke's outline, to fill. */
  outline: string
  /** Where dry chalk missed the board: hairlines in the ground's colour. Empty for the pen. */
  skips: string
}

/** A small repeatable generator. The same seed always draws the same mark. */
function hand(seed: number): () => number {
  let state = Math.imul(seed ^ 0x9e3779b9, 2654435761) >>> 0
  const next = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 4294967296
  }
  next()
  next()
  return next
}

function seedOf(id: string): number {
  let hash = 2166136261
  for (let i = 0; i < id.length; i++) hash = Math.imul(hash ^ id.charCodeAt(i), 16777619)
  return hash >>> 0
}

const fixed = (value: number) => value.toFixed(1)
const at = ([x, y]: Point) => `${fixed(x)} ${fixed(y)}`

/** A smooth curve through the points the hand aims for, a point every 2.5 px. */
function curve(points: readonly Point[]): Point[] {
  const out: Point[] = []
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i - 1] ?? points[i]
    const b = points[i]
    const c = points[i + 1]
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

function stroke(
  points: readonly Point[],
  width: number,
  random: () => number,
  chalk: boolean,
  taper: { start: number; end: number; startWidth: number; endWidth: number }
): InkStroke {
  const line = curve(points)
  const count = line.length
  const left: string[] = []
  const right: string[] = []
  const skips: string[] = []
  const slow = random() * 6
  const quick = random() * 6
  for (let i = 0; i < count; i++) {
    const before = line[Math.max(0, i - 1)]
    const after = line[Math.min(count - 1, i + 1)]
    const dx = after[0] - before[0]
    const dy = after[1] - before[1]
    const length = Math.hypot(dx, dy) || 1
    const nx = -dy / length
    const ny = dx / length
    // Chalk's pressure drifts. The pen's width follows its angle.
    let half =
      (width / 2) *
      (chalk
        ? 1 + 0.15 * Math.sin(i * 0.11 + slow) + 0.09 * Math.sin(i * 0.37 + quick)
        : 0.8 +
          0.36 * Math.abs(Math.sin(Math.atan2(dy, dx) - 0.55)) +
          0.05 * Math.sin(i * 0.09 + slow))
    half *= Math.min(1, taper.startWidth + i / taper.start)
    half *= Math.min(1, taper.endWidth + (count - 1 - i) / taper.end)
    const rough = chalk ? 0.55 : 0.16
    const [x, y] = line[i]
    const outer = half + (random() - 0.5) * rough
    const inner = half + (random() - 0.5) * rough
    left.push(at([x + nx * outer, y + ny * outer]))
    right.push(at([x - nx * inner, y - ny * inner]))
    if (chalk && random() < 0.08 + 0.42 * Math.max(0, Math.sin(i * 0.13 + quick))) {
      const off = (random() < 0.5 ? -1 : 1) * half * (0.25 + 0.75 * random())
      const reach = 1 + random() * 3.4
      skips.push(
        `M${at([x + nx * off, y + ny * off])}l${at([(dx / length) * reach, (dy / length) * reach])}`
      )
    }
  }
  return {
    outline: `M${left.join('L')}L${right.reverse().join('L')}Z`,
    skips: skips.join(''),
  }
}

/**
 * The cross for one workout, centred on `x`, `y` and reaching about `size`
 * each way: two strokes when it's finished, only the first when it isn't.
 */
export function crossInk(
  id: string,
  {
    x,
    y,
    size,
    done,
    scheme,
  }: { x: number; y: number; size: number; done: boolean; scheme: Scheme }
): InkStroke[] {
  const chalk = scheme === 'chalkboard'
  const random = hand(seedOf(id))
  const wander = (reach: number) => ((random() - 0.5) * reach * size) / 12
  const width = (chalk ? 4.1 : 3.9) * (size < 10 ? 0.8 : 1)
  const taper = {
    start: 2.2,
    end: 4.5,
    startWidth: chalk ? 0.4 : 0.72,
    endWidth: chalk ? 0.4 : 0.62,
  }
  const cx = x + wander(2.4)
  const cy = y + wander(2)
  const first = stroke(
    [
      [cx + size * 0.92 + wander(3), cy - size + wander(3)],
      [cx + wander(2) + size * 0.08, cy + wander(2)],
      [cx - size * 0.95 + wander(3), cy + size * 0.95 + wander(3)],
    ],
    width,
    random,
    chalk,
    taper
  )
  if (!done) return [first]
  const second = stroke(
    [
      [cx - size * 0.86 + wander(3), cy - size * 0.88 + wander(3)],
      [cx + wander(2) - size * 0.06, cy + wander(2) + size * 0.04],
      [cx + size + wander(4), cy + size * 0.9 + wander(4)],
    ],
    width,
    random,
    chalk,
    taper
  )
  return [first, second]
}

/** The ring around today's date. It overshoots where it closes, as a hand does. */
export function ringInk({
  x,
  y,
  scale = 1,
  scheme,
}: {
  x: number
  y: number
  /** 1 fits a 14pt date; it grows with the phone's text size. */
  scale?: number
  scheme: Scheme
}): InkStroke {
  const chalk = scheme === 'chalkboard'
  const random = hand(77)
  const points: Point[] = []
  for (let i = 0; i <= 9; i++) {
    const angle = -2 + i * 0.76
    points.push([
      x + Math.cos(angle) * (13.2 + i * 0.13 + (random() - 0.5)) * scale,
      y + Math.sin(angle) * (11.2 + i * 0.12 + (random() - 0.5)) * scale,
    ])
  }
  return stroke(points, 1.7, random, chalk, {
    start: 5,
    end: 9,
    startWidth: chalk ? 0.34 : 0.72,
    endWidth: chalk ? 0.2 : 0.62,
  })
}

/**
 * A lift over the weeks: one line through its workouts, by the same hand.
 * Empty until there are two to join.
 */
export function lineInk(
  points: readonly Point[],
  { width, scheme }: { width: number; scheme: Scheme }
): InkStroke[] {
  if (points.length < 2) return []
  return [
    stroke(points, width, hand(41), scheme === 'chalkboard', {
      start: 3,
      end: 5,
      startWidth: 0.5,
      endWidth: 0.6,
    }),
  ]
}
