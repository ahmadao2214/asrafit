/**
 * The sport loading mark (#238): the motion math, kept free of React so Jest
 * can check every pose. The drawing is the sport's picker mark from
 * lib/sportMarks.ts; the hop borrows the First Run icon beats
 * (scripts/lottie/motion.mjs): a squash, three hops that get lower, a rest.
 */
import { getSportSlug } from './intakeUI'
import { SPORT_MARK_GRID, type SportMarkLayer } from './sportMarks'
import { isSportSlug, type SportSlug } from './sportTokens'

/**
 * The marks on the comparison page, and Azhar's pick: `draw-hop` draws the
 * mark in once, then hops it in a loop ("I like the draw into the bounce").
 * The lab route keeps the other three for side-by-side recordings.
 */
export const LOADING_MARK_VARIANTS = ['draw-hop', 'hop', 'draw', 'lap'] as const
export type LoadingMarkVariant = (typeof LOADING_MARK_VARIANTS)[number]

/** The variant the app ships. */
export const DEFAULT_LOADING_MARK: LoadingMarkVariant = 'draw-hop'

/**
 * How long a wait runs before anything shows. Measured on web (#238): opening
 * a workout, the in-workout screen and a History review mostly finish inside
 * it, so a fast load paints the ground and then the content, never a flash
 * of the mark.
 */
export const LOADING_MARK_DELAY_MS = 450

/** The mark and its words fade in together, as a control already on screen. */
export const LOADING_MARK_FADE_MS = 180

/** One loop of each variant, in milliseconds. Draw → Hop loops the hop after its draw-in. */
export const LOADING_LOOP_MS: Readonly<Record<LoadingMarkVariant, number>> = {
  'draw-hop': 1600,
  hop: 1600,
  draw: 2200,
  lap: 1300,
}

/**
 * A known sport's slug, or null for the AsraFit logo. The default theme
 * may use basketball before the athlete chooses a sport.
 */
export function loadingSport(input: string | null | undefined): SportSlug | null {
  if (!input) return null
  const slug = getSportSlug(input)
  if (isSportSlug(slug)) return slug
  return slug === 'track' ? 'track-sprints-jumps' : null
}

/**
 * The athlete's sport, as the last screen that read their program saw it. A
 * loading screen reads it without a query of its own, so a wait after Today
 * or Program shows the athlete's sport, and a cold deep link, before any
 * program has loaded, shows the AsraFit logo. Signing out forgets it.
 */
let rememberedOwner: string | null = null
let rememberedSport: SportSlug | null = null
const rememberedListeners = new Set<() => void>()

export function rememberAthleteSport(
  sportName: string | null | undefined,
  owner: string | null = null
): void {
  const next = loadingSport(sportName)
  if (next === rememberedSport && owner === rememberedOwner) return
  rememberedOwner = owner
  rememberedSport = next
  rememberedListeners.forEach((listener) => listener())
}

/** For useSyncExternalStore: a loading screen already showing redraws when the sport becomes known. */
export function subscribeRememberedSport(listener: () => void): () => void {
  rememberedListeners.add(listener)
  return () => {
    rememberedListeners.delete(listener)
  }
}

export function rememberedAthleteSport(owner: string | null = null): SportSlug | null {
  return owner === rememberedOwner ? rememberedSport : null
}

/**
 * One wait can cross screens: the launch route or the sign-in check hands over
 * to a tab that is still loading its own data. The next loading screen carries
 * the mark on instead of going blank for the delay and drawing it again.
 * The gap covers a redirect, which leaves a few frames between the two.
 */
const LOADING_MARK_HANDOVER_MS = 400
let marksShowing = 0
let markLeftAt = -Infinity

/** Call when a loading screen's mark shows; the returned function says it has gone. */
export function loadingMarkShows(): () => void {
  marksShowing += 1
  return () => {
    marksShowing -= 1
    markLeftAt = Date.now()
  }
}

/** True when a loading screen mounts straight after, or over, another one's mark. */
export function continuesLoadingMark(): boolean {
  return marksShowing > 0 || Date.now() - markLeftAt < LOADING_MARK_HANDOVER_MS
}

/** Tests only: forget the last mark between cases. */
export function resetLoadingMarkHandover(): void {
  marksShowing = 0
  markLeftAt = -Infinity
}

/**
 * How the mark turns while it hops, after the First Run families: a ball
 * spins its seams, an oval flips end over end, anything else rocks.
 */
export type HopFamily = 'spin' | 'tumble' | 'tilt'

const ROUND: ReadonlySet<SportSlug> = new Set([
  'basketball',
  'soccer',
  'baseball',
  'softball',
  'volleyball',
  'tennis',
  'pickleball',
  'cricket',
])
const OVAL: ReadonlySet<SportSlug> = new Set(['football', 'rugby'])

export function hopFamily(sport: SportSlug): HopFamily {
  if (ROUND.has(sport)) return 'spin'
  if (OVAL.has(sport)) return 'tumble'
  return 'tilt'
}

export interface HopPose {
  /** Lift above the ground, as a share of the mark's size (0 on the ground). */
  lift: number
  scaleX: number
  scaleY: number
  /** Degrees. */
  rotate: number
}

function lerp(a: number, b: number, k: number) {
  'worklet'
  return a + (b - a) * k
}

function easeOutQuad(k: number) {
  'worklet'
  return 1 - (1 - k) * (1 - k)
}

function easeInQuad(k: number) {
  'worklet'
  return k * k
}

function easeInOut(k: number) {
  'worklet'
  return k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2
}

function clamp01(k: number) {
  'worklet'
  return k < 0 ? 0 : k > 1 ? 1 : k
}

/**
 * The beats, as shares of one loop. Each hop: [leave, peak, land, height].
 * Heights are shares of the mark's size; a real ball's hops fall off about
 * this fast.
 */
const SQUASH_AT = 0.07
const TAKEOFF = 0.12
const HOPS: readonly (readonly [number, number, number, number])[] = [
  [0.12, 0.3, 0.46, 0.42],
  [0.5, 0.6, 0.69, 0.18],
  [0.71, 0.76, 0.81, 0.07],
]
const SETTLED = 0.81

/** Squash and stretch around the bottom edge, as [x, y]. */
function squash(t: number): [number, number] {
  'worklet'
  if (t < SQUASH_AT * 0.5) return [1, 1]
  if (t < SQUASH_AT) {
    const k = easeInOut((t - SQUASH_AT * 0.5) / (SQUASH_AT * 0.5))
    return [lerp(1, 1.08, k), lerp(1, 0.9, k)]
  }
  if (t < TAKEOFF) {
    const k = easeInOut((t - SQUASH_AT) / (TAKEOFF - SQUASH_AT))
    return [lerp(1.08, 0.97, k), lerp(0.9, 1.05, k)]
  }
  if (t < TAKEOFF + 0.05) {
    const k = easeInOut((t - TAKEOFF) / 0.05)
    return [lerp(0.97, 1, k), lerp(1.05, 1, k)]
  }
  // the first landing gives a little
  const land = HOPS[0][2]
  const leave = HOPS[1][0]
  if (t >= land && t < leave) {
    const mid = (land + leave) / 2
    const k =
      t < mid ? easeInOut((t - land) / (mid - land)) : easeInOut((leave - t) / (leave - mid))
    return [lerp(1, 1.05, k), lerp(1, 0.94, k)]
  }
  return [1, 1]
}

function lift(t: number): number {
  'worklet'
  for (let i = 0; i < HOPS.length; i++) {
    const [leave, peak, land, height] = HOPS[i]
    if (t >= leave && t < peak) return height * easeOutQuad((t - leave) / (peak - leave))
    if (t >= peak && t < land) return height * (1 - easeInQuad((t - peak) / (land - peak)))
  }
  return 0
}

function turn(t: number, family: HopFamily): number {
  'worklet'
  if (family === 'tilt') {
    // lean back on the way up, rock level on each landing
    const [first, second, third] = HOPS
    if (t < TAKEOFF || t >= SETTLED) return 0
    if (t < first[1]) return lerp(0, -9, easeInOut((t - TAKEOFF) / (first[1] - TAKEOFF)))
    if (t < second[0]) return lerp(-9, 5, easeInOut((t - first[1]) / (second[0] - first[1])))
    if (t < third[0]) return lerp(5, -2, easeInOut((t - second[0]) / (third[0] - second[0])))
    return lerp(-2, 0, easeInOut((t - third[0]) / (SETTLED - third[0])))
  }
  // a ball turns once across its hops; an oval turns once across the first two
  const end = family === 'tumble' ? HOPS[1][2] : SETTLED
  const k = clamp01((t - TAKEOFF) / (end - TAKEOFF))
  return -360 * easeOutQuad(k)
}

/** The mark's pose at `t`, a share of one loop in [0, 1). Starts and ends at rest. */
export function hopPose(t: number, family: HopFamily): HopPose {
  'worklet'
  const [scaleX, scaleY] = squash(t)
  const rotate = turn(t, family)
  // a full turn is the rest pose: report 0 so the loop joins without a jump
  return { lift: lift(t), scaleX, scaleY, rotate: rotate <= -360 || rotate === 0 ? 0 : rotate }
}

/**
 * The draw-on: the outline writes in at the app's draw-on speed
 * (MOTION.drawOnMs, 480 ms), the seams follow, it holds, then wipes away in
 * the direction it was drawn. Returns the drawn share of a layer at `t`.
 * `start` and `end` are a layer's draw window, as shares of the loop.
 */
export const DRAW_HOLD_UNTIL = 0.72
export const DRAW_WIPE_UNTIL = 0.88

export function drawWindow(index: number, layers: number): [number, number] {
  // outline 0 → 0.22 (≈ 480 ms of a 2200 ms loop); the rest share 0.12 → 0.4
  if (index === 0 || layers <= 1) return [0, 0.22]
  const step = 0.16 / Math.max(1, layers - 1)
  const start = 0.12 + (index - 1) * step
  return [start, Math.min(0.4, start + 0.2)]
}

/** [drawn head, erased tail] as shares of the layer's length at `t`. */
export function drawProgress(t: number, start: number, end: number): [number, number] {
  'worklet'
  const head = easeInOut(clamp01((t - start) / (end - start)))
  const tail =
    t < DRAW_HOLD_UNTIL
      ? 0
      : easeInOut(clamp01((t - DRAW_HOLD_UNTIL) / (DRAW_WIPE_UNTIL - DRAW_HOLD_UNTIL)))
  return [head, tail]
}

// ---------------------------------------------------------------------------
// Draw → Hop: the mark draws itself in once, in the same place and at the same
// size and line weight as the hop's resting mark, then the hop loop starts.
// The last drawn frame is the resting mark (hopPose(0) is the rest pose), so
// the hand-off has no jump in position, scale or weight.

/**
 * The draw-in, in milliseconds: the outline writes in at the app's draw-on
 * speed (MOTION.drawOnMs, 480 ms), the seams follow on the pen's stagger and
 * the tint fills in over an instrument beat (180 ms) as the outline closes.
 * Under a second, so a wait long enough to show the mark sees it bounce.
 */
export const DRAW_IN_MS = 840
const DRAW_IN_OUTLINE_MS = 480
const DRAW_IN_SEAM_FROM_MS = 240
const DRAW_IN_SEAM_MS = 360
const DRAW_IN_FILL: readonly [number, number] = [360, 540]

/**
 * A layer's draw-in window, as shares of DRAW_IN_MS. The first layer is the
 * outline; the rest start one after another and all finish by the end.
 */
export function drawInWindow(index: number, layers: number): [number, number] {
  if (index === 0 || layers <= 1) return [0, DRAW_IN_OUTLINE_MS / DRAW_IN_MS]
  const span = DRAW_IN_MS - DRAW_IN_SEAM_MS - DRAW_IN_SEAM_FROM_MS
  const start = DRAW_IN_SEAM_FROM_MS + (span * (index - 1)) / Math.max(1, layers - 2)
  return [start / DRAW_IN_MS, (start + DRAW_IN_SEAM_MS) / DRAW_IN_MS]
}

/** The body tint's fade-in window, as shares of DRAW_IN_MS. */
export function drawInFillWindow(): [number, number] {
  return [DRAW_IN_FILL[0] / DRAW_IN_MS, DRAW_IN_FILL[1] / DRAW_IN_MS]
}

/** The ground line draws out from the centre with the outline. */
export function drawInGroundWindow(): [number, number] {
  return [0, DRAW_IN_OUTLINE_MS / DRAW_IN_MS]
}

/**
 * The app's pen curve, cubic-bezier(0.45, 0, 0.25, 1) (MOTION.easeOut,
 * decision 21: draw-on eases out), solved for y at x.
 */
function penCurve(x: number): number {
  'worklet'
  const x1 = 0.45
  const y1 = 0
  const x2 = 0.25
  const y2 = 1
  const bx = (s: number) => 3 * (1 - s) * (1 - s) * s * x1 + 3 * (1 - s) * s * s * x2 + s * s * s
  const by = (s: number) => 3 * (1 - s) * (1 - s) * s * y1 + 3 * (1 - s) * s * s * y2 + s * s * s
  // x(s) is increasing on [0, 1]: bisect to well under a pixel
  let lo = 0
  let hi = 1
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2
    if (bx(mid) < x) lo = mid
    else hi = mid
  }
  return by((lo + hi) / 2)
}

/** How much of something whose window is [start, end] is in at intro share `k`, on the pen curve. */
export function drawInProgress(k: number, start: number, end: number): number {
  'worklet'
  if (k <= start) return 0
  if (k >= end) return 1
  return penCurve((k - start) / (end - start))
}

/** The lap: one turn per loop, easing in and out like a lap of a track. */
export function lapAngle(t: number): number {
  'worklet'
  return 360 * easeInOut(clamp01(t))
}

// ---------------------------------------------------------------------------
// Path length, for the draw-on's dash. The marks use absolute M L H V Q T A Z.

type Point = [number, number]

function arcPoints(
  from: Point,
  rx: number,
  ry: number,
  phiDeg: number,
  largeArc: number,
  sweep: number,
  to: Point,
  steps = 48
): Point[] {
  // SVG arc endpoint → centre parametrisation (SVG 1.1 F.6.5)
  const phi = (phiDeg * Math.PI) / 180
  const cos = Math.cos(phi)
  const sin = Math.sin(phi)
  const dx = (from[0] - to[0]) / 2
  const dy = (from[1] - to[1]) / 2
  const x1 = cos * dx + sin * dy
  const y1 = -sin * dx + cos * dy
  let rxa = Math.abs(rx)
  let rya = Math.abs(ry)
  const lambda = (x1 * x1) / (rxa * rxa) + (y1 * y1) / (rya * rya)
  if (lambda > 1) {
    rxa *= Math.sqrt(lambda)
    rya *= Math.sqrt(lambda)
  }
  const num = rxa * rxa * rya * rya - rxa * rxa * y1 * y1 - rya * rya * x1 * x1
  const den = rxa * rxa * y1 * y1 + rya * rya * x1 * x1
  const coef = (largeArc === sweep ? -1 : 1) * Math.sqrt(Math.max(0, num / den))
  const cx1 = (coef * rxa * y1) / rya
  const cy1 = (-coef * rya * x1) / rxa
  const cx = cos * cx1 - sin * cy1 + (from[0] + to[0]) / 2
  const cy = sin * cx1 + cos * cy1 + (from[1] + to[1]) / 2
  const angle = (ux: number, uy: number, vx: number, vy: number) => {
    const a = Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy)
    return a
  }
  const theta1 = angle(1, 0, (x1 - cx1) / rxa, (y1 - cy1) / rya)
  let delta = angle((x1 - cx1) / rxa, (y1 - cy1) / rya, (-x1 - cx1) / rxa, (-y1 - cy1) / rya)
  if (!sweep && delta > 0) delta -= 2 * Math.PI
  if (sweep && delta < 0) delta += 2 * Math.PI
  const points: Point[] = []
  for (let i = 1; i <= steps; i++) {
    const a = theta1 + (delta * i) / steps
    const x = rxa * Math.cos(a)
    const y = rya * Math.sin(a)
    points.push([cos * x - sin * y + cx, sin * x + cos * y + cy])
  }
  return points
}

function quadPoints(from: Point, control: Point, to: Point, steps = 16): Point[] {
  const points: Point[] = []
  for (let i = 1; i <= steps; i++) {
    const k = i / steps
    const a = (1 - k) * (1 - k)
    const b = 2 * (1 - k) * k
    const c = k * k
    points.push([
      a * from[0] + b * control[0] + c * to[0],
      a * from[1] + b * control[1] + c * to[1],
    ])
  }
  return points
}

/** The drawn length of an SVG path on the mark grid, and its lowest point. */
function measurePath(d: string): { length: number; bottom: number } {
  const tokens = d.match(/[MLHVQTAZ]|-?\d*\.?\d+(?:e-?\d+)?/gi) ?? []
  let i = 0
  let command = ''
  let current: Point = [0, 0]
  let start: Point = [0, 0]
  let control: Point | null = null
  let total = 0
  let bottom = -Infinity
  const num = () => Number(tokens[i++])
  const lineTo = (to: Point) => {
    total += Math.hypot(to[0] - current[0], to[1] - current[1])
    current = to
    bottom = Math.max(bottom, to[1])
  }
  const walk = (points: Point[]) => points.forEach(lineTo)
  while (i < tokens.length) {
    if (/[A-Z]/i.test(tokens[i])) command = tokens[i++].toUpperCase()
    switch (command) {
      case 'M':
        current = [num(), num()]
        start = current
        bottom = Math.max(bottom, current[1])
        control = null
        command = 'L'
        break
      case 'L':
        lineTo([num(), num()])
        control = null
        break
      case 'H':
        lineTo([num(), current[1]])
        control = null
        break
      case 'V':
        lineTo([current[0], num()])
        control = null
        break
      case 'Q': {
        const c: Point = [num(), num()]
        const to: Point = [num(), num()]
        walk(quadPoints(current, c, to))
        control = c
        break
      }
      case 'T': {
        const c: Point = control
          ? [2 * current[0] - control[0], 2 * current[1] - control[1]]
          : current
        const to: Point = [num(), num()]
        walk(quadPoints(current, c, to))
        control = c
        break
      }
      case 'A': {
        const rx = num()
        const ry = num()
        const phi = num()
        const large = num()
        const sweep = num()
        const to: Point = [num(), num()]
        walk(arcPoints(current, rx, ry, phi, large, sweep, to))
        control = null
        break
      }
      case 'Z':
        lineTo(start)
        control = null
        // Z takes no numbers: anything but a new command after it is malformed
        command = ''
        break
      default:
        // an unknown command: stop rather than loop forever
        return { length: total, bottom }
    }
  }
  return { length: total, bottom }
}

export function pathLength(d: string): number {
  return measurePath(d).length
}

/**
 * How far below a mark's lowest point the grid ends, as a share of the grid.
 * The hop sets each mark down on its ground line by this much, so a barbell
 * drawn high on the grid lands on the line like a ball does.
 */
export function markFootroom(layers: readonly SportMarkLayer[]): number {
  const bottom = Math.max(...layers.map((layer) => measurePath(layer.d).bottom))
  return Math.max(0, (SPORT_MARK_GRID - bottom) / SPORT_MARK_GRID)
}
