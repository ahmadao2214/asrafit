/**
 * The loading animation (#238): one pen draws the athlete's sport mark. The
 * outline goes down as three lines side by side, like lanes, and the details
 * start where the pen passes them. Three passes follow each other, deep Ember,
 * chalk, then Ember, the board is rubbed clean and it draws again. With no
 * sport known it draws AsraFit's AF.
 *
 * Only the plan and its timing are here. `LanesMark` draws them: on native from
 * Reanimated's UI thread, so the pen keeps moving while the app is busy with
 * the very data it waits for.
 */
import logo from '../assets/images/brand/outline.json'
import {
  clamp,
  easeInOut,
  flattenPath,
  insetCorners,
  isClosed,
  lineThrough,
  outset,
  pointAt,
  resample,
  reversed,
  smooth,
  svgPath,
  type Line,
  type Point,
} from './boardInk'
import { SPORT_MARKS, type SportMarkLayer } from './sportMarks'
import type { SportSlug } from './sportTokens'

/** The mark is drawn on a 100-point grid inside a box this many points wide, so its outer lanes fit. */
export const LANES_BOX = 112
/** One drawing, from a clean board to a clean board. */
export const LANES_LOOP_MS = 2500
/** The passes in the order they are drawn: names of colors in BOARD_INK. */
export const LANES_PASSES = ['deep', 'ink', 'mark'] as const
/** The line's width in points, whatever size the mark is. */
export const LANES_LINE = 2.31

const PASS_GAP_MS = 210
const LANE_GAP_MS = 70
const DRAW_MS = 1050
const RUB_OUT_AFTER_MS = 900
const RUB_OUT_MS = 1080
/** Lanes sit this far apart: outside a sport's outline, inside the AF's narrow letters. */
const SPORT_LANES = [0, 3.3, 6.6]
const LOGO_LANES = [0, 2.1, 4.2]
/** A closed outline shorter than this is too small to carry three lines. */
const LANES_MIN_LENGTH = 70
/** With two large outlines, such as two rackets, lanes would run into each other. */
const LARGE_OUTLINE = 55
/** A detail this close to a drawn line starts from it. */
const TOUCHING = 3.4
/** The details never keep the pen busy for longer than this share of the outline. */
const LONGEST_SHARE = 1.5

export interface LaneStroke {
  d: string
  length: number
  /** How far the pen has travelled when this line starts. */
  from: number
  /** How fast this line is drawn next to the pen. */
  rate: number
  /** 0 is the pen's own line; 1 and 2 follow beside it. */
  lane: number
  fine: boolean
}

export interface LanesPlan {
  /** How far the pen travels. */
  travel: number
  strokes: readonly LaneStroke[]
  /** Solid details, such as a soccer ball's panels, which fill in once the lines are down. */
  fills: readonly string[]
  dust: readonly ChalkSpeck[]
}

/** A crumb of chalk that falls from the pen. Places and speeds are in points, from the mark's centre. */
export interface ChalkSpeck {
  /** When in the loop it falls, and for how long, in milliseconds. */
  at: number
  life: number
  /** Where it leaves the pen, on the mark's grid. */
  x: number
  y: number
  offsetX: number
  offsetY: number
  driftX: number
  size: number
  alpha: number
  color: 'ink' | 'mark'
}

interface PenLine {
  line: Line
  body: boolean
  kind: SportMarkLayer['kind']
  fine: boolean
  /** Straight-sided shapes keep their corners, for lanes inside them. */
  corners?: readonly Point[]
}

interface PlannedLine extends PenLine {
  from: number
  rate: number
}

const plans = new Map<SportSlug | null, LanesPlan>()

/** What the pen draws for a sport, or the AF for null. Worked out once. */
export function lanesPlan(sport: SportSlug | null): LanesPlan {
  let plan = plans.get(sport)
  if (!plan) {
    plan = sport ? planFor(sportLines(sport), patches(sport)) : planFor(logoLines(), [])
    plans.set(sport, plan)
  }
  return plan
}

function patches(sport: SportSlug): string[] {
  return SPORT_MARKS[sport]
    .filter((layer) => layer.kind === 'patch')
    .flatMap((layer) => flattenPath(layer.d).map((line) => svgPath(line.points, true)))
}

function logoLines(): PenLine[] {
  return logo.map(({ points }) => {
    const corners = points as unknown as Point[]
    return { line: evenly(lineThrough(corners)), body: true, kind: 'body', fine: false, corners }
  })
}

function sportLines(sport: SportSlug): PenLine[] {
  const lines = SPORT_MARKS[sport]
    .filter((layer) => layer.kind !== 'patch')
    .flatMap((layer) =>
      flattenPath(layer.d, 1).map((line) => ({
        line: evenly(line),
        body: layer.kind === 'body',
        kind: layer.kind,
        fine: !!layer.fine,
      }))
    )
  return joinDetails(lines)
}

/** Enough points for the pen to turn corners and for details to find the line they start from. */
function evenly(line: Line): Line {
  return line.points.length < 40 && line.length > 6 ? resample(line, line.length / 40) : line
}

/** Details drawn in pieces that meet end to end become one line, so the pen doesn't stop and start. */
function joinDetails(lines: PenLine[]): PenLine[] {
  const out = [...lines]
  for (let i = 0; i < out.length; i++) {
    for (let j = i + 1; j < out.length; j++) {
      const joined = joinPair(out[i], out[j])
      if (!joined) continue
      out[i] = { ...out[i], line: joined }
      out.splice(j, 1)
      // The longer line may now meet one it didn't before
      j = i
    }
  }
  return out
}

function joinPair(a: PenLine, b: PenLine): Line | null {
  if (a.body || b.body || a.kind !== b.kind || a.fine !== b.fine) return null
  for (const first of [a.line, reversed(a.line)]) {
    for (const second of [b.line, reversed(b.line)]) {
      if (gap(first.points[first.points.length - 1], second.points[0]) < 0.25)
        return lineThrough([...first.points, ...second.points.slice(1)])
    }
  }
  return null
}

/** Squared distance: only ever compared. */
function gap(a: Point, b: Point): number {
  return (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2
}

function planFor(lines: PenLine[], fills: string[]): LanesPlan {
  const ordered = penOrder(lines)
  const largeOutlines = ordered.filter((o) => o.body && o.line.length > LARGE_OUTLINE).length
  const strokes = ordered.flatMap((o) =>
    lanesOf(o, largeOutlines).map((line, lane): LaneStroke => ({
      d: svgPath(line.points),
      length: line.length,
      from: o.from,
      // Outer lanes are longer, and still arrive with the pen
      rate: (o.rate * line.length) / o.line.length,
      lane,
      fine: o.fine,
    }))
  )
  const travel = Math.max(...ordered.map((o) => o.from + o.line.length / o.rate))
  return { travel, strokes, fills, dust: chalkDust(ordered, travel) }
}

function lanesOf({ line, body, corners }: PlannedLine, largeOutlines: number): Line[] {
  if (!body || line.length <= LANES_MIN_LENGTH || !isClosed(line)) return [line]
  if (corners) return LOGO_LANES.map((by) => lineThrough(insetCorners(corners, by)))
  if (largeOutlines > 1) return [line]
  return SPORT_LANES.map((by) => (by ? outset(line, by) : line))
}

/**
 * The longest outline first; every other line starts the moment the pen passes
 * the end nearest to it, and one that touches nothing starts a little later.
 */
function penOrder(lines: PenLine[]): PlannedLine[] {
  const rest = [...lines].sort(
    (a, b) => Number(b.body) - Number(a.body) || b.line.length - a.line.length
  )
  const main = rest.shift()!
  const placed: PlannedLine[] = [{ ...main, from: 0, rate: 1 }]
  /** For each line still to place, the earliest start any placed line gives it. */
  const starts = rest.map((item) => ({ item, touching: noStart(), apart: noStart() }))
  let newest = placed[0]
  while (starts.length) {
    for (const start of starts) findStart(start, newest)
    const touching = starts.filter((s) => s.touching.from < Infinity)
    const key = touching.length ? 'touching' : 'apart'
    const next = (touching.length ? touching : starts).reduce((a, b) =>
      b[key].from < a[key].from ? b : a
    )
    starts.splice(starts.indexOf(next), 1)
    const { from, flipped } = next[key]
    newest = {
      ...next.item,
      line: flipped ? reversed(next.item.line) : next.item.line,
      from,
      rate: 1,
    }
    placed.push(newest)
  }
  // A mark with many details would keep the pen busy too long: draw those faster
  const longest = main.line.length * LONGEST_SHARE
  const furthest = Math.max(...placed.map((o) => o.from + o.line.length))
  const squeeze = furthest > longest ? longest / furthest : 1
  return placed.map((o, i) => (i ? { ...o, from: o.from * squeeze, rate: 1 / squeeze } : o))
}

interface Start {
  from: number
  flipped: boolean
}
const noStart = (): Start => ({ from: Infinity, flipped: false })

function findStart(
  start: { item: PenLine; touching: Start; apart: Start },
  drawn: PlannedLine
): void {
  const { points } = start.item.line
  for (const flipped of [false, true]) {
    const end = points[flipped ? points.length - 1 : 0]
    for (let i = 0; i < drawn.line.points.length; i += 2) {
      const far = gap(end, drawn.line.points[i])
      const passed = drawn.from + drawn.line.at[i]
      if (far <= TOUCHING ** 2 && passed < start.touching.from)
        start.touching = { from: passed, flipped }
      const apart = passed + Math.sqrt(far) * 3
      if (apart < start.apart.from) start.apart = { from: apart, flipped }
    }
  }
}

/** The same "random" number for the same speck every loop. */
function scatter(i: number): number {
  const value = Math.sin(i * 127.1 + 11.7) * 43758.5453
  return value - Math.floor(value)
}

const DUST_FALLS = [
  { start: 210, duration: 900, count: 70, color: 'ink' },
  { start: 420, duration: 900, count: 70, color: 'mark' },
  { start: 1340, duration: 1050, count: 90, color: 'mark' },
] as const

function chalkDust(lines: PlannedLine[], travel: number): ChalkSpeck[] {
  return DUST_FALLS.flatMap(({ start, duration, count, color }, fall) =>
    Array.from({ length: count }, (_, i): ChalkSpeck | null => {
      const share = (i + scatter(i + fall * 97)) / count
      const pen = (travel + 40) * easeInOutQuad(share)
      const under = lines.filter((o) => pen > o.from && pen < o.from + o.line.length / o.rate + 30)
      if (!under.length) return null
      const o = under[Math.floor(scatter(i * 7 + fall * 13) * under.length)]
      const at = pointAt(o.line, (pen - o.from) * o.rate - 14)
      const a = scatter(i * 11 + fall)
      const b = scatter(i * 17 + fall * 5)
      return {
        at: start + share * duration,
        life: 520 + scatter(i * 3 + fall) * 620,
        x: at.x,
        y: at.y,
        offsetX: (a - 0.5) * 10,
        offsetY: (b - 0.5) * 8,
        driftX: (a - 0.5) * 34,
        size: 0.7 + b * 1.1,
        alpha: 0.35 + 0.6 * a,
        color,
      }
    }).filter((speck): speck is ChalkSpeck => speck !== null)
  )
}

function easeInOutQuad(share: number): number {
  return share < 0.5 ? 2 * share * share : 1 - (2 - 2 * share) ** 2 / 2
}

// ---------------------------------------------------------------------------
// Timing. `ms` is the time inside one loop. Native calls these from a worklet.

/** How far along `stroke` a pass has drawn, and how far it is rubbed out again. */
export function laneSpan(
  stroke: Pick<LaneStroke, 'length' | 'from' | 'rate' | 'lane'>,
  travel: number,
  pass: number,
  ms: number
): readonly [from: number, to: number] {
  'worklet'
  const since = ms - pass * PASS_GAP_MS - stroke.lane * LANE_GAP_MS
  if (since <= 0) return [0, 0]
  const pen = travel * (1 - (1 - clamp(since / DRAW_MS)) ** 2)
  const eraser = travel * easeInOut(clamp((since - RUB_OUT_AFTER_MS) / RUB_OUT_MS))
  const to = clamp((pen - stroke.from) * stroke.rate, 0, stroke.length)
  return [Math.min(to, clamp((eraser - stroke.from) * stroke.rate, 0, stroke.length)), to]
}

/** How solid the filled details are. */
export function lanesFill(ms: number): number {
  'worklet'
  return smooth((ms - 1150) / 260) * (1 - smooth((ms - 1600) / 420))
}

/** A crumb of chalk at `ms`: its offset in points from where it left the pen, or null once gone. */
export function speckAt(
  speck: ChalkSpeck,
  ms: number
): { x: number; y: number; alpha: number } | null {
  'worklet'
  const age = ms - speck.at
  if (age < 0 || age > speck.life) return null
  const s = age / 1000
  return {
    x: speck.offsetX + speck.driftX * s,
    y: speck.offsetY - 10 * s + 150 * s * s,
    alpha: (1 - age / speck.life) * speck.alpha,
  }
}
