/**
 * Lines for the drawings a pen makes on the board: the loading marks
 * (lib/loadingLanes.ts) and the broken kit on a screen that failed to load.
 * Plain math, so web and native draw the same points and tests can read them.
 */
export type Point = readonly [number, number]

/** A polyline and the distance along it at each of its points. */
export interface Line {
  points: readonly Point[]
  /** Distance from the first point to each point. */
  at: readonly number[]
  length: number
}

export const TAU = Math.PI * 2

export function clamp(value: number, low = 0, high = 1): number {
  'worklet'
  return value < low ? low : value > high ? high : value
}

export function lerp(from: number, to: number, share: number): number {
  'worklet'
  return from + (to - from) * share
}

/** Starts and stops gently. */
export function smooth(share: number): number {
  'worklet'
  const k = clamp(share)
  return k * k * (3 - 2 * k)
}

export function easeInOut(share: number): number {
  'worklet'
  return share < 0.5 ? 4 * share ** 3 : 1 - (-2 * share + 2) ** 3 / 2
}

export function easeOut(share: number): number {
  'worklet'
  return 1 - (1 - share) ** 3
}

export function distance(a: Point, b: Point): number {
  return Math.hypot(b[0] - a[0], b[1] - a[1])
}

export function lineThrough(points: readonly Point[]): Line {
  const at = [0]
  for (let i = 1; i < points.length; i++) at.push(at[i - 1] + distance(points[i - 1], points[i]))
  return { points, at, length: at[at.length - 1] }
}

export interface PlaceOnLine {
  x: number
  y: number
  /** Which way the line runs here, in radians. */
  angle: number
}

export function pointAt(line: Line, along: number): PlaceOnLine {
  const s = clamp(along, 0, line.length)
  let low = 0
  let high = line.at.length - 1
  while (high - low > 1) {
    const middle = (low + high) >> 1
    if (line.at[middle] <= s) low = middle
    else high = middle
  }
  const a = line.points[low]
  const b = line.points[high]
  const share = (s - line.at[low]) / (line.at[high] - line.at[low] || 1)
  return {
    x: lerp(a[0], b[0], share),
    y: lerp(a[1], b[1], share),
    angle: Math.atan2(b[1] - a[1], b[0] - a[0]),
  }
}

export function mapLine(line: Line, move: (x: number, y: number) => Point): Line {
  return lineThrough(line.points.map(([x, y]) => move(x, y)))
}

export function reversed(line: Line): Line {
  return lineThrough([...line.points].reverse())
}

/** The same line with its points an even `step` apart, so it can bend or trail smoothly. */
export function resample(line: Line, step: number): Line {
  const count = Math.max(1, Math.ceil(line.length / step))
  const points: Point[] = []
  let i = 1
  for (let n = 0; n <= count; n++) {
    const s = (line.length * n) / count
    while (i < line.at.length - 1 && line.at[i] < s) i++
    const share = clamp((s - line.at[i - 1]) / (line.at[i] - line.at[i - 1] || 1))
    const a = line.points[i - 1]
    const b = line.points[i]
    points.push([lerp(a[0], b[0], share), lerp(a[1], b[1], share)])
  }
  return lineThrough(points)
}

/** Twice the signed area: its sign says which way round a closed line runs. */
export function turning(points: readonly Point[]): number {
  let sum = 0
  for (let i = 0; i < points.length; i++) {
    const [x, y] = points[i]
    const [nextX, nextY] = points[(i + 1) % points.length]
    sum += x * nextY - nextX * y
  }
  return sum
}

export function isClosed(line: Line, gap = 1.5): boolean {
  return distance(line.points[0], line.points[line.points.length - 1]) < gap
}

/** Whether a place is inside a closed line. */
function isInside(points: readonly Point[], [x, y]: Point): boolean {
  let inside = false
  for (let i = 0; i < points.length; i++) {
    const [fromX, fromY] = points[i]
    const [toX, toY] = points[(i + 1) % points.length]
    if (fromY > y !== toY > y && x < fromX + ((y - fromY) / (toY - fromY)) * (toX - fromX))
      inside = !inside
  }
  return inside
}

/** Whether a closed line bends inwards or doubles back anywhere. `side` is the way round it runs. */
function hasNotch(points: readonly Point[], side: number): boolean {
  const count = points.length
  return points.some(([x, y], i) => {
    const [beforeX, beforeY] = points[(i + count - 1) % count]
    const [afterX, afterY] = points[(i + 1) % count]
    const bend = (x - beforeX) * (afterY - y) - (y - beforeY) * (afterX - x)
    const onward = (x - beforeX) * (afterX - x) + (y - beforeY) * (afterY - y)
    return bend * side < -1e-6 || onward < 0
  })
}

/**
 * Whether a place is closer than `by` to any of the points, which are at most
 * `step` apart. A far point says how many of the next ones are too far as well.
 */
function isNear(points: readonly Point[], step: number, at: Point, by: number): boolean {
  for (let i = 0; i < points.length;) {
    const spare = distance(at, points[i]) - by
    if (spare <= 0) return true
    i += Math.max(1, Math.ceil(spare / step))
  }
  return false
}

/** How much of its distance a larger line keeps from the shape. Rounded corners take a little of it. */
const CLEAR = 0.9

/**
 * A closed shape made `by` larger all round. In a notch, such as the gap between
 * two fingers, the larger line would loop back over itself, so it leaves out the
 * points that end up too close to the shape or inside it.
 */
export function outset(line: Line, by: number): Line {
  // The last point is the first one again
  const points = line.points.slice(0, -1)
  const side = turning(points) > 0 ? 1 : -1
  const count = points.length
  const moved = points.map(([x, y], i): Point => {
    const a = points[(i + count - 2) % count]
    const b = points[(i + 2) % count]
    const length = distance(a, b) || 1
    return [x + ((b[1] - a[1]) / length) * by * side, y - ((b[0] - a[0]) / length) * by * side]
  })
  const kept = hasNotch(points, side) ? outsideOf(points, moved, by) : moved
  // A shape too small for its line keeps the loops
  const ring = kept.length ? kept : moved
  return lineThrough([...ring, ring[0]])
}

/** The moved points that are clear of the shape. */
function outsideOf(points: readonly Point[], moved: readonly Point[], by: number): Point[] {
  const step = points.reduce(
    (most, point, i) => Math.max(most, distance(point, points[(i + 1) % points.length])),
    0
  )
  const kept: Point[] = []
  let last: Point | null = null
  let inside = false
  for (const at of moved) {
    if (isNear(points, step, at, by * CLEAR)) {
      last = null
      continue
    }
    // A short move between two clear places can't cross the shape, so only the first needs a look
    if (!last || distance(last, at) > by) inside = isInside(points, at)
    if (!inside) kept.push(at)
    last = at
  }
  return kept
}

/** A closed shape with straight sides made `by` smaller all round, its corners kept sharp. */
export function insetCorners(corners: readonly Point[], by: number): Point[] {
  const ring = corners.slice(0, -1)
  const side = turning(ring) > 0 ? 1 : -1
  const edges = ring.map((a, i) => {
    const b = ring[(i + 1) % ring.length]
    const length = distance(a, b)
    const dx = b[0] - a[0]
    const dy = b[1] - a[1]
    return { x: a[0] - (dy / length) * side * by, y: a[1] + (dx / length) * side * by, dx, dy }
  })
  const moved = edges.map((edge, i): Point => {
    const before = edges[(i + edges.length - 1) % edges.length]
    const cross = before.dx * edge.dy - before.dy * edge.dx
    const share = ((edge.x - before.x) * edge.dy - (edge.y - before.y) * edge.dx) / cross
    return [before.x + before.dx * share, before.y + before.dy * share]
  })
  return [...moved, moved[0]]
}

export function svgPath(points: readonly Point[], close = false): string {
  const at = (value: number) => Number(value.toFixed(2))
  return `M${points.map(([x, y]) => `${at(x)} ${at(y)}`).join('L')}${close ? 'Z' : ''}`
}

const flattened = new Map<string, readonly Line[]>()

/** One line per piece of an SVG path that uses absolute M L H V Q T A Z, its points evenly spaced. */
export function flattenPath(d: string, step = 1.5): readonly Line[] {
  const key = `${step}|${d}`
  let lines = flattened.get(key)
  if (!lines) {
    lines = pathPieces(d)
      .map((points) => lineThrough(points))
      .filter((line) => line.length > 1)
      .map((line) => resample(line, step))
    flattened.set(key, lines)
  }
  return lines
}

function pathPieces(d: string): Point[][] {
  const tokens = d.match(/[A-Za-z]|-?\d*\.?\d+(?:e-?\d+)?/g) ?? []
  const pieces: Point[][] = []
  let piece: Point[] = []
  let command = ''
  let control: Point | null = null
  let i = 0
  const num = () => Number(tokens[i++])
  const here = () => piece[piece.length - 1]
  while (i < tokens.length) {
    if (/[A-Za-z]/.test(tokens[i])) command = tokens[i++]
    const curveControl: Point | null = control
    control = null
    switch (command) {
      case 'M':
        piece = [[num(), num()]]
        pieces.push(piece)
        command = 'L'
        break
      case 'L':
        piece.push([num(), num()])
        break
      case 'H':
        piece.push([num(), here()[1]])
        break
      case 'V':
        piece.push([here()[0], num()])
        break
      case 'Q':
      case 'T': {
        const from = here()
        control =
          command === 'Q'
            ? [num(), num()]
            : curveControl
              ? [2 * from[0] - curveControl[0], 2 * from[1] - curveControl[1]]
              : from
        piece.push(...quadPoints(from, control, [num(), num()]))
        break
      }
      case 'A':
        piece.push(...arcPoints(here(), num(), num(), num(), num(), num(), [num(), num()]))
        break
      case 'Z':
        piece.push(piece[0])
        // Z takes no numbers: anything but a new command after it is malformed
        command = ''
        break
      default:
        throw new Error(`flattenPath can't read "${command || tokens[i]}" in ${d.slice(0, 40)}`)
    }
  }
  return pieces
}

function quadPoints(from: Point, control: Point, to: Point, steps = 16): Point[] {
  return Array.from({ length: steps }, (_, i): Point => {
    const k = (i + 1) / steps
    const a = (1 - k) * (1 - k)
    const b = 2 * (1 - k) * k
    return [
      a * from[0] + b * control[0] + k * k * to[0],
      a * from[1] + b * control[1] + k * k * to[1],
    ]
  })
}

function arcPoints(
  from: Point,
  radiusX: number,
  radiusY: number,
  tilt: number,
  largeArc: number,
  sweep: number,
  to: Point,
  steps = 48
): Point[] {
  // SVG arc endpoint → centre parametrisation (SVG 1.1 F.6.5)
  const phi = (tilt * Math.PI) / 180
  const cos = Math.cos(phi)
  const sin = Math.sin(phi)
  const dx = (from[0] - to[0]) / 2
  const dy = (from[1] - to[1]) / 2
  const x1 = cos * dx + sin * dy
  const y1 = -sin * dx + cos * dy
  let rx = Math.abs(radiusX)
  let ry = Math.abs(radiusY)
  const tooSmall = (x1 * x1) / (rx * rx) + (y1 * y1) / (ry * ry)
  if (tooSmall > 1) {
    rx *= Math.sqrt(tooSmall)
    ry *= Math.sqrt(tooSmall)
  }
  const den = rx * rx * y1 * y1 + ry * ry * x1 * x1
  const scale =
    (largeArc === sweep ? -1 : 1) * Math.sqrt(Math.max(0, (rx * rx * ry * ry - den) / den))
  const cx1 = (scale * rx * y1) / ry
  const cy1 = (-scale * ry * x1) / rx
  const cx = cos * cx1 - sin * cy1 + (from[0] + to[0]) / 2
  const cy = sin * cx1 + cos * cy1 + (from[1] + to[1]) / 2
  const start = Math.atan2((y1 - cy1) / ry, (x1 - cx1) / rx)
  let turn = Math.atan2((-y1 - cy1) / ry, (-x1 - cx1) / rx) - start
  if (sweep && turn < 0) turn += TAU
  if (!sweep && turn > 0) turn -= TAU
  return Array.from({ length: steps }, (_, i): Point => {
    const a = start + (turn * (i + 1)) / steps
    const x = rx * Math.cos(a)
    const y = ry * Math.sin(a)
    return [cos * x - sin * y + cx, sin * x + cos * y + cy]
  })
}

/** One piece of a curve: two handles and where it ends. */
export type CurvePiece = readonly [
  c1x: number,
  c1y: number,
  c2x: number,
  c2y: number,
  x: number,
  y: number,
]

/**
 * Part of an oval as curves of at most a quarter turn each, going the way a
 * canvas's `arc` goes. For a pen that has curves but no arcs of its own.
 */
export function arcCurves(
  [cx, cy]: Point,
  [rx, ry]: readonly [number, number],
  from: number,
  to: number,
  anticlockwise = false
): { start: Point; pieces: CurvePiece[] } {
  let turn = to - from
  if (anticlockwise) turn = turn <= -TAU ? -TAU : -((((from - to) % TAU) + TAU) % TAU)
  else turn = turn >= TAU ? TAU : ((turn % TAU) + TAU) % TAU
  const count = Math.max(1, Math.ceil(Math.abs(turn) / (Math.PI / 2) - 1e-9))
  const step = turn / count
  const reach = (4 / 3) * Math.tan(step / 4)
  const pieces = Array.from({ length: count }, (_, i): CurvePiece => {
    const a = from + step * i
    const b = a + step
    return [
      cx + rx * (Math.cos(a) - reach * Math.sin(a)),
      cy + ry * (Math.sin(a) + reach * Math.cos(a)),
      cx + rx * (Math.cos(b) + reach * Math.sin(b)),
      cy + ry * (Math.sin(b) - reach * Math.cos(b)),
      cx + rx * Math.cos(b),
      cy + ry * Math.sin(b),
    ]
  })
  return { start: [cx + rx * Math.cos(from), cy + ry * Math.sin(from)], pieces }
}
