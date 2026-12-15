/**
 * The Coach Seal engine behind the finish strip (Coach Seal A, the Drawn
 * Coach Seal).
 *
 * Framework-free and deterministic: the renderers
 * (`components/board/CoachSealBoard.tsx` on Skia, `.web.tsx` on two canvases)
 * feed pointer events in, step it from frame timestamps and paint what
 * `state()` holds. The engine never draws. Geometry lives in a 340 × 236
 * reference space centred on the seal; a renderer scales it by
 * `sealScale(width, height)`.
 *
 * - The board opens with a `marker` wash blooming from the top, the hero
 *   rolling into place like an odometer, and a hand-drawn 15-lobe seal
 *   sweeping closed from 12 o'clock. The seal locks at `LOCK_MS` (one haptic).
 * - A tap flips the seal 180° to the next card; a horizontal drag turns it,
 *   and letting go commits a flip (forward or back) or springs it home.
 * - Once nothing moves, `settled` turns true so the renderer stops its frame
 *   loop until the next touch.
 */

/** One simulation step, at 60 Hz. */
export const STEP_MS = 1000 / 60

export type Point = readonly [number, number]
export type PointerType = 'down' | 'move' | 'up' | 'cancel'

/** The opening, start to finish. */
export const ENTRANCE_MS = 860
/** The seal closes, and the board buzzes once. */
export const LOCK_MS = 660
/** A flip's landing: rebound, wash pulse and ticks. */
export const LANDING_MS = 200
/** A finger moving further than this (reference units) is a drag, not a tap. */
export const DRAG_SLOP = 5
/** How far the seal's stroke runs past 12 o'clock as it closes (radians). */
export const SEAL_OVERLAP = 0.19
export const SEAL_REFERENCE_WIDTH = 340
export const SEAL_REFERENCE_HEIGHT = 236
/** The face's perspective, in points (CSS `perspective(760px)`). */
export const FLIP_PERSPECTIVE = 760
/** How far the face slides sideways at a quarter turn (reference units). */
export const FLIP_SHIFT = 12
/** The wedge that reveals the seal as it is drawn. */
export const REVEAL_RADIUS = 112
/** Lettering stays inside this radius: the seal's stroke starts just outside it. */
export const SEAL_INNER_RADIUS = 82
/** The hero's widest run at the seal's waist (reference units). */
export const HERO_MAX_WIDTH = 150
/** Each label's baseline (reference units, the seal's centre at 0). */
export const EYEBROW_BASELINE = -45
/** A wrapped eyebrow's lower line sits a little closer to the hero. */
export const EYEBROW_WRAPPED_BASELINE = -41
export const UNIT_BASELINE = 47
export const LABEL_SIZE = 11
export const LABEL_MIN_SIZE = 8.5
export const EYEBROW_SPACING = 2.05
export const UNIT_SPACING = 1.55
/** The understroke's baseline under the unit. */
export const UNDERSTROKE_Y = 60
export const TICK_COUNT = 12

const TURN = Math.PI * 2
const SEAL_TURN = TURN + SEAL_OVERLAP

export const clamp = (value: number, low = 0, high = 1) => Math.max(low, Math.min(high, value))
export const easeOutCubic = (value: number) => 1 - (1 - clamp(value)) ** 3
export const smoothstep = (value: number) => {
  const v = clamp(value)
  return v * v * (3 - 2 * v)
}
/** A point at `radius` from the centre, `angle` clockwise from 12 o'clock. */
export const polar = (angle: number, radius: number): Point => [
  Math.sin(angle) * radius,
  -Math.cos(angle) * radius,
]
/** `index` wrapped into `0..count-1` (a deck of one or none stays at 0). */
export const wrapIndex = (index: number, count: number) => {
  const n = Math.max(1, Math.floor(count))
  return ((index % n) + n) % n
}

/** The prototype's seeded LCG (`1664525 · seed + 1013904223`), for stable textures. */
export function lcg(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0
    return s / 4294967296
  }
}

/** The texture seed every board draws from, so a seal looks the same on every visit. */
export const SEAL_SEED = 5484

/** Reference units to points on a board of this size, and the seal's centre. */
export function sealScale(width: number, height: number) {
  const scale = Math.max(
    0.01,
    Math.min(width / SEAL_REFERENCE_WIDTH, height / SEAL_REFERENCE_HEIGHT)
  )
  return {
    scale,
    cx: width / 2,
    cy: height / 2,
    /** Half the board, in reference units: textures cover all of it. */
    halfWidth: width / 2 / scale,
    halfHeight: height / 2 / scale,
  }
}

/** The 15-lobe scallop's radius at `angle` (reference units, times `scale`). */
export function scallopRadius(angle: number, scale = 1) {
  const wave = angle * 15 + 0.16 * Math.sin(3 * angle) + 0.09 * Math.sin(7 * angle)
  const lobe = Math.sqrt(0.025 + 0.5 + 0.5 * Math.cos(wave))
  return (
    (85.7 +
      7.6 * lobe +
      0.82 * Math.sin(angle * 4) +
      0.6 * Math.cos(angle * 7) +
      0.34 * Math.sin(angle * 19)) *
    scale
  )
}

/**
 * The seal's stroke from 12 o'clock through `length` radians. The closing
 * stretch (`closing`) drifts outward, as a hand does finishing a loop; a
 * chalkboard passes `jitter` for chalk's wobble.
 */
export function sealRing(length: number, closing: boolean, jitter?: () => number): Point[] {
  const count = Math.max(1, Math.ceil(length * 175))
  const points: Point[] = []
  for (let index = 0; index <= count; index++) {
    const angle = (length * index) / count
    const radius = scallopRadius(angle) + (closing ? (index / count) * 1.7 : 0)
    points.push(polar(angle, radius + (jitter ? (jitter() - 0.5) * 0.56 : 0)))
  }
  return points
}

/** One pass of the chalk smudge inside the seal (ten passes, each a little further in). */
export function smudgeRing(pass: number, random: () => number): Point[] {
  return Array.from({ length: 360 }, (_, index) => {
    const angle = (TURN * index) / 359
    return polar(angle, scallopRadius(angle) - 2 - pass * 0.78 + random())
  })
}

/** A small rectangle of chalk (or of chalk lifted off), in reference units. */
export interface Speck {
  x: number
  y: number
  w: number
  h: number
  alpha: number
  /** Chalk rather than marker (edge grains only). */
  chalk?: boolean
}

/** Slate showing through a chalk stroke: specks to cut out along it. */
export function sealCutouts(samples: readonly Point[], random: () => number): Speck[] {
  const count = samples.length - 1
  const out: Speck[] = []
  for (let grain = 0; grain < count * 5; grain++) {
    const [left, top] = samples[Math.floor(random() * count)]
    const alpha = 0.16 + 0.78 * random()
    out.push({
      x: left + random() * 5 - 2.5,
      y: top + random() * 5 - 2.5,
      w: 0.28 + random() * 0.62,
      h: 0.28 + random() * 0.5,
      alpha,
    })
  }
  return out
}

/** Chalk and marker grains scattered either side of the stroke. */
export function sealEdgeGrains(length: number, count: number, random: () => number): Speck[] {
  const out: Speck[] = []
  for (let grain = 0; grain < count * 5; grain++) {
    const angle = random() * length
    const spread = (random() - 0.5) * (random() * 9 + 5)
    const [x, y] = polar(angle, scallopRadius(angle) + spread)
    const chalk = random() < 0.25
    const alpha = random() * 0.61
    out.push({ x, y, w: random() * 0.76 + 0.2, h: 0.48, alpha, chalk })
  }
  return out
}

/** One felt-eraser sweep: a bundle of faint strands, placed and turned. */
export interface Sweep {
  x: number
  y: number
  rotation: number
  strands: {
    from: Point
    control: Point
    to: Point
    alpha: number
    width: number
  }[]
}

/** Nine eraser sweeps across a board `halfWidth × halfHeight` (reference units) either side. */
export function eraserSweeps(
  halfWidth: number,
  halfHeight: number,
  dark: boolean,
  random: () => number
): Sweep[] {
  const sweeps: Sweep[] = []
  for (let sweep = 0; sweep < 9; sweep++) {
    const x = random() * halfWidth * 2 - halfWidth
    const y = random() * halfHeight * 2 - halfHeight
    const rotation = (random() - 0.5) * 0.94
    const strands: Sweep['strands'] = []
    for (let strand = 0; strand < 42; strand++) {
      const offset = random() * 24
      const from: Point = [-80 + 24 * random(), offset]
      const control: Point = [0, offset - 19]
      const to: Point = [50 + 48 * random(), offset - 4]
      const alpha = random() * (dark ? 0.014 : 0.009)
      const width = 0.3 + random() * 1.5
      strands.push({ from, control, to, alpha, width })
    }
    sweeps.push({ x, y, rotation, strands })
  }
  return sweeps
}

/** The slate's fine tooth: chalk specks, as many as the prototype's per area. */
export function slateTooth(halfWidth: number, halfHeight: number, random: () => number): Speck[] {
  const area = (halfWidth * 2 * halfHeight * 2) / (SEAL_REFERENCE_WIDTH * SEAL_REFERENCE_HEIGHT)
  const count = Math.round(26000 * area)
  const out: Speck[] = []
  for (let grain = 0; grain < count; grain++) {
    const alpha = 0.012 + random() * 0.067
    const x = random() * halfWidth * 2 - halfWidth
    const y = random() * halfHeight * 2 - halfHeight
    out.push({ x, y, w: 0.24 + random() * 0.54, h: 0.42, alpha })
  }
  return out
}

/** The whiteboard's enamel sheen: a diagonal from `start` to `end`, `instrumentBackground` at 0.35. */
export const ENAMEL = {
  start: [-135, -100] as Point,
  end: [125, 87] as Point,
  stops: [0, 0.35, 0.59, 1] as const,
  /** Which stop is `instrumentBackground` (the rest are `boardSurface`). */
  sheenStop: 1,
  alpha: 0.54,
}

/** The win wash: a `marker` radial bloom from the top edge, stretched 1.5× wide. */
export function washGeometry(bloom: number, pulse: number, dark: boolean) {
  return {
    radius: 42 + bloom * 117 + pulse * 24,
    alpha: dark ? 0.19 * bloom + 0.15 * pulse : 0.1 * bloom + 0.07 * pulse,
    stretchX: 1.5,
    /** The gradient's centre: the board's top edge, above the seal's centre. */
    top: -SEAL_REFERENCE_HEIGHT / 2,
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Lettering
// ─────────────────────────────────────────────────────────────────────────────

/** A text's advance width at a font size, in reference units. */
export type Measure = (text: string, size: number) => number

/** How wide lettering may run at a baseline without touching the seal. */
export function chordWidth(baseline: number, size: number) {
  // The glyphs' far edge from the centre: the cap line above, the baseline below
  const top = baseline - size * 0.75
  const far = Math.max(Math.abs(top), Math.abs(baseline))
  const half = Math.sqrt(Math.max(0, SEAL_INNER_RADIUS ** 2 - far ** 2))
  return Math.max(0, half * 2 - 6)
}

export interface LabelLine {
  text: string
  baseline: number
  /** The run's width at the layout's size and spacing (before `squeeze`). */
  width: number
}

export interface LabelLayout {
  size: number
  spacing: number
  /** Horizontal squeeze, only when even the smallest size runs too wide. */
  squeeze: number
  lines: LabelLine[]
}

/** A letter-spaced run's width: each letter's advance plus the spacing between. */
export function spacedWidth(text: string, measure: Measure, size: number, spacing: number) {
  const letters = Array.from(text)
  if (!letters.length) return 0
  let width = 0
  for (const letter of letters) width += measure(letter, size)
  return width + spacing * (letters.length - 1)
}

/** Two lines from one: at " · " if there is one, else at the space nearest the middle. */
export function splitLabel(text: string): [string, string] | null {
  const dot = text.indexOf(' · ')
  if (dot > 0) return [text.slice(0, dot), text.slice(dot + 3)]
  const spaces: number[] = []
  for (let i = 0; i < text.length; i++) if (text[i] === ' ') spaces.push(i)
  if (!spaces.length) return null
  const middle = text.length / 2
  const at = spaces.reduce((best, i) => (Math.abs(i - middle) < Math.abs(best - middle) ? i : best))
  return [text.slice(0, at), text.slice(at + 1)]
}

/**
 * Fits a label inside the seal: first tighter letter spacing, then (for the
 * eyebrow) two lines, then a smaller size down to `LABEL_MIN_SIZE`, and only
 * then a horizontal squeeze. Real eyebrows run long: "TOP SET · TRAP BAR
 * DEADLIFT", "NEW EST. 1RM · BACK SQUAT", a workout's whole name.
 */
export function labelLayout(
  text: string,
  measure: Measure,
  options: { baseline: number; spacing: number; wrap: boolean; size?: number }
): LabelLayout {
  const base = options.size ?? LABEL_SIZE
  const split = options.wrap ? splitLabel(text) : null
  const place = (parts: readonly string[], size: number, spacing: number): LabelLine[] => {
    const gap = size * 1.3
    const last = parts.length > 1 ? EYEBROW_WRAPPED_BASELINE : options.baseline
    return parts.map((part, i) => ({
      text: part,
      baseline: last - (parts.length - 1 - i) * gap,
      width: spacedWidth(part, measure, size, spacing),
    }))
  }
  const fits = (lines: LabelLine[], size: number) =>
    lines.every((line) => line.width <= chordWidth(line.baseline, size))
  const tight = (size: number) => Math.min(options.spacing, 0.7 * (size / base))
  for (let size = base; size >= LABEL_MIN_SIZE - 1e-9; size -= 0.25) {
    const spacing = options.spacing * (size / base)
    const tries: [readonly string[], number][] = [
      [[text], spacing],
      [[text], tight(size)],
    ]
    if (split) tries.push([split, spacing], [split, tight(size)])
    for (const [parts, gap] of tries) {
      const lines = place(parts, size, gap)
      if (fits(lines, size)) return { size, spacing: gap, squeeze: 1, lines }
    }
  }
  const size = LABEL_MIN_SIZE
  const spacing = tight(size)
  const lines = place(split ?? [text], size, spacing)
  const squeeze = Math.min(
    1,
    ...lines.map((line) => (line.width > 0 ? chordWidth(line.baseline, size) / line.width : 1))
  )
  return { size, spacing, squeeze, lines }
}

export interface HeroLayout {
  size: number
  /** Horizontal squeeze, never under 0.82: past that the hero shrinks instead. */
  squeeze: number
  /** Each character's cell: digits share the widest digit's, so they roll in place. */
  cells: number[]
  total: number
  /** The baseline that centres the digits on the seal. */
  baseline: number
  /** The odometer's window: digits roll in and out of it. */
  clipTop: number
  clipHeight: number
}

/** The hero's size by length, as in the prototype: "240" 84, "3 / 3" 80, "7,485" 75. */
export function heroBaseSize(text: string) {
  if (text.length <= 3) return 84
  if (text.includes('/')) return 80
  return 75
}

const MIN_HERO_SQUEEZE = 0.82

/**
 * Lays the hero out at the seal's waist: tabular digit cells, a squeeze when it
 * runs wide, and a smaller size when squeezing alone would distort it. `ink`
 * is the measured box of "8" (`ascent`, `descent`, both positive), if known.
 */
export function heroLayout(
  text: string,
  measure: Measure,
  ink?: { ascent: number; descent: number },
  maxWidth = HERO_MAX_WIDTH
): HeroLayout {
  const cellsAt = (size: number) => {
    const digit = Math.max(...Array.from('0123456789', (d) => measure(d, size)))
    return Array.from(text, (letter) =>
      /\d/.test(letter) ? digit : letter === ' ' ? (9 * size) / 75 : measure(letter, size)
    )
  }
  let size = heroBaseSize(text)
  let cells = cellsAt(size)
  let total = cells.reduce((sum, value) => sum + value, 0)
  let squeeze = total > 0 ? Math.min(1, maxWidth / total) : 1
  if (squeeze < MIN_HERO_SQUEEZE) {
    size *= squeeze / MIN_HERO_SQUEEZE
    cells = cellsAt(size)
    total = cells.reduce((sum, value) => sum + value, 0)
    squeeze = total > 0 ? Math.min(1, maxWidth / total) : 1
  }
  const k = size / 75
  const ascent = ink && ink.ascent > 0 ? ink.ascent * k : size * 0.7
  const descent = ink ? ink.descent * k : 0
  return {
    size,
    squeeze,
    cells,
    total,
    baseline: (ascent - descent) / 2 - 2 * k,
    // Fixed prototype bounds so rolling 80–84 pt digits never overlap the unit line below
    clipTop: -36,
    clipHeight: 73,
  }
}

/** One odometer column: the digit shown, how far it has rolled, and the one above it. */
export interface OdometerColumn {
  char: string
  isDigit: boolean
  /** How far below its resting place the shown character sits, in rows (0..1). */
  offsetY: number
  /** The digit rolling out above (shown one row higher), while `offsetY` > 0. */
  nextChar: string | null
}

/**
 * The hero as an odometer at `timeMs` into the opening: each digit rolls
 * three or four places into its value between 100 and 520 ms, 22 ms after the
 * one before it. Punctuation and spaces stay still.
 */
export function odometerColumns(hero: string, timeMs: number): OdometerColumn[] {
  let digitIndex = 0
  return Array.from(hero, (letter) => {
    if (!/\d/.test(letter)) return { char: letter, isDigit: false, offsetY: 0, nextChar: null }
    const delay = digitIndex * 22
    const progress = (timeMs - 100 - delay) / (420 - delay)
    const travel = (3 + (digitIndex % 2)) * (1 - easeOutCubic(progress))
    const remaining = Math.floor(travel)
    const fraction = travel - remaining
    const digit = (Number(letter) - remaining + 10) % 10
    digitIndex++
    return {
      char: String(digit),
      isDigit: true,
      offsetY: fraction,
      nextChar: fraction > 0 ? String((digit + 9) % 10) : null,
    }
  })
}

/**
 * The hand-drawn understroke under the unit, `length` wide, drawn to
 * `progress`. Chalk wavers a little (`dark`).
 */
export function understrokePoints(
  length: number,
  progress: number,
  dark: boolean,
  scale = 1
): Point[] {
  if (progress <= 0) return []
  const trace: Point[] = []
  for (let index = 0; index <= 64; index++) {
    const fraction = (progress * index) / 64
    trace.push([
      (fraction - 0.5) * length * scale,
      (UNDERSTROKE_Y -
        2.6 * Math.sin(2.6 * fraction) -
        fraction * 1.3 +
        (dark ? 0.19 * Math.sin(79 * fraction) : 0)) *
        scale,
    ])
  }
  return trace
}

/** The understroke's length for a unit `unitWidth` wide (reference units). */
export const understrokeLength = (unitWidth: number) => clamp(unitWidth * 1.12, 42, 118)

/** One radial tick flaring off the seal as it locks. */
export interface Tick {
  points: [Point, Point, Point]
  /** `words` (chalk or ink) for every third tick, `marker` otherwise. */
  words: boolean
  alpha: number
  width: number
}

/**
 * Twelve ticks around the seal, `tickTimeMs` into a lock: each flares out
 * (staggered 6 ms, in fours) and retracts within 182 ms. None outside 0..200.
 */
export function radialTicks(tickTimeMs: number, scale = 1): Tick[] {
  if (tickTimeMs <= 0 || tickTimeMs >= LANDING_MS) return []
  const ticks: Tick[] = []
  for (let index = 0; index < TICK_COUNT; index++) {
    const angle = (index * TURN) / TICK_COUNT + 0.04 * Math.sin(index * 14)
    const phase = clamp((tickTimeMs - (index % 4) * 6) / 182)
    const start = 97 + 11 * smoothstep((phase - 0.32) / 0.68)
    const end = 97 + (10 + (index % 3) * 1.6) * easeOutCubic(phase / 0.44)
    if (end <= start) continue
    const at = (a: number, r: number): Point => {
      const [x, y] = polar(a, r)
      return [x * scale, y * scale]
    }
    ticks.push({
      points: [at(angle, start), at(angle + 0.006, (start + end) / 2), at(angle - 0.004, end)],
      words: index % 3 === 0,
      alpha: 1 - smoothstep((phase - 0.5) * 2),
      width: 2.4 * scale,
    })
  }
  return ticks
}

// ─────────────────────────────────────────────────────────────────────────────
// The simulation
// ─────────────────────────────────────────────────────────────────────────────

export type SealPhase = 'entrance' | 'drag' | 'flip' | 'settled'
export type LockReason = 'entrance' | 'flip'

export interface CoachSealState {
  phase: SealPhase
  /** Time into the opening (`ENTRANCE_MS` once it is over). */
  elapsed: number
  /** The face's turn, −π..π: past a quarter turn it shows the other card. */
  angle: number
  /** The face's drawn rotation, folded to −π/2..π/2. */
  rotation: number
  /** The face's sideways slide, in reference units. */
  translateX: number
  /** The card the face shows. */
  displayIndex: number
  washBloom: number
  washPulse: number
  /** How much of the seal is drawn, 0..2π + overlap. */
  sealSweep: number
  /** How much of the closing overlap is drawn (≤ 0: none, ≥ 2π: all). */
  closureSweep: number
  understrokeProgress: number
  /** Time into the ticks (drawn only between 0 and `LANDING_MS`). */
  tickTime: number
  odometerTime: number
  /** The hero's opacity. */
  labelAlpha: number
}

export interface CoachSealOptions {
  /** Cards in the deck (at least one). */
  slideCount: number
  reduceMotion?: boolean
  /**
   * Start settled on this card, with no opening and no lock: a board rebuilt
   * for a new size, or one a screen reader moved on before its first layout.
   */
  startAt?: number
  /** Points per reference unit, so a drag's travel matches the seal's size. */
  unit?: number
  /** The active card changed (a flip committed, or a motionless step). */
  onSlideChange?: (index: number) => void
  /** The seal locked: the opening closed it, or a flip landed. Never under Reduce Motion. */
  onLock?: (index: number, reason: LockReason) => void
}

export interface CoachSeal {
  pointer(type: PointerType, id: string | number, x: number, y: number, timeMs?: number): void
  /** Advance to time `t` (ms). */
  step(t: number): void
  now(): number
  /** Nothing moves: the frame loop can rest until the next touch. */
  settled(): boolean
  /** The next card: a flip, or (`animate` false, or Reduce Motion) a jump. False if it can't move. */
  next(animate?: boolean): boolean
  prev(animate?: boolean): boolean
  /**
   * A new deck, mid-flight: the card shown is `activeIndex` in it (and while
   * mid-flip, `fromIndex` keeps the outgoing face mapped to its new slot).
   * Nothing locks, nothing buzzes.
   */
  updateSlides(slideCount: number, activeIndex: number, fromIndex?: number): void
  /** The outgoing slide index while a committed flip is turning, else null. */
  outgoingIndex(): number | null
  /** The opening locked, or a finger, key or screen reader has used the board. */
  engaged(): boolean
  activeIndex(): number
  slideCount(): number
  dragging(): boolean
  state(): CoachSealState
}

interface Drag {
  id: string | number
  x0: number
  y0: number
  time: number
  speed: number
  delta: number
  angle: number
  moved: boolean
}

interface Flip {
  start: number
  from: number
  initial: number
  distance: number
  direction: -1 | 0 | 1
  duration: number
  momentum: number
  locked: boolean
}

export function createCoachSeal(options: CoachSealOptions): CoachSeal {
  const reduce = Boolean(options.reduceMotion)
  const unit = options.unit && options.unit > 0 ? options.unit : 1
  let count = Math.max(1, Math.floor(options.slideCount))
  let active = options.startAt !== undefined ? wrapIndex(options.startAt, count) : 0
  let now = 0
  // The opening runs unless the board starts settled
  let entrance = !reduce && options.startAt === undefined
  // A board rebuilt on a card was already in use; under Reduce Motion only a
  // touch engages it, so late data still opens on the new deck's first card
  let lockFired = options.startAt !== undefined
  let touched = false
  let drag: Drag | null = null
  let flip: Flip | null = null
  let flipAngle = 0

  const select = (index: number) => {
    active = wrapIndex(index, count)
    options.onSlideChange?.(active)
  }
  const lock = (reason: LockReason) => {
    if (!reduce) options.onLock?.(active, reason)
  }

  /** A new touch or step cuts whatever is moving short: the opening, or a flip (which still lands). */
  const finishMotion = () => {
    entrance = false
    if (flip) {
      if (!flip.locked && flip.direction !== 0) lock('flip')
      flip = null
      flipAngle = 0
    }
  }

  const startFlip = (initial: number, direction: -1 | 0 | 1, velocity: number) => {
    const dir = count <= 1 ? 0 : direction
    const from = active
    if (dir !== 0) select(active + dir)
    if (reduce || (dir === 0 && Math.abs(initial) < 1e-6)) {
      flip = null
      flipAngle = 0
      return
    }
    const target = dir * Math.PI
    const distance = target - initial
    const speed = Math.max(0, velocity * Math.sign(distance))
    const duration = clamp((Math.abs(distance) * 152) / (1 + speed * 52), 115, dir ? 440 : 230)
    const momentum = clamp((speed * duration) / Math.max(0.01, Math.abs(distance)), 0.72, 2.75)
    flip = {
      start: now,
      from,
      initial,
      distance,
      direction: dir,
      duration,
      momentum,
      locked: dir === 0,
    }
    flipAngle = initial
  }

  const track = (d: Drag, x: number, y: number, t: number) => {
    const delta = (x - d.x0) / unit
    const elapsed = t - d.time
    if (elapsed > 0 && delta !== d.delta) {
      d.speed = d.speed * 0.3 + (0.7 * (delta - d.delta)) / elapsed
      d.time = t
    }
    if (!Number.isFinite(d.speed)) d.speed = 0
    d.delta = delta
    d.angle = Math.sign(delta) * Math.PI * 0.94 * (1 - Math.exp(-Math.abs(delta) / 122))
    d.moved ||= Math.abs(delta) > DRAG_SLOP || Math.abs(y - d.y0) > DRAG_SLOP
  }

  const step = (direction: 1 | -1, animate: boolean) => {
    if (drag || count <= 1) return false
    finishMotion()
    touched = true
    if (!animate || reduce) {
      select(active + direction)
      return true
    }
    startFlip(0, direction, 0)
    return true
  }

  return {
    pointer(type, id, x, y, timeMs) {
      const t = timeMs !== undefined && Number.isFinite(timeMs) ? timeMs : now
      if (type === 'down') {
        if (drag) return
        touched = true
        finishMotion()
        drag = { id, x0: x, y0: y, time: t, speed: 0, delta: 0, angle: 0, moved: false }
        return
      }
      const d = drag
      if (!d || d.id !== id) return
      track(d, x, y, t)
      if (type === 'move') return
      drag = null
      if (type === 'cancel') {
        startFlip(d.moved ? d.angle : 0, 0, 0)
        return
      }
      if (!d.moved) {
        startFlip(0, 1, 0)
        return
      }
      const velocity = d.speed * Math.exp(-Math.max(0, t - d.time) / 80)
      const sign = d.delta > 0 ? 1 : d.delta < 0 ? -1 : 0
      const commit = Math.abs(d.delta) > 62 || (Math.abs(d.delta) > 9 && velocity * sign > 0.38)
      startFlip(d.angle, commit ? sign : 0, (velocity * Math.PI) / 170)
    },

    step(t) {
      now = t
      if (entrance) {
        if (!lockFired && now >= LOCK_MS) {
          lockFired = true
          lock('entrance')
        }
        if (now >= ENTRANCE_MS) entrance = false
      }
      if (flip) {
        const f = flip
        const e = now - f.start
        const phase = clamp(e / f.duration)
        const progress = smoothstep(phase) + f.momentum * phase * (1 - phase) ** 2
        const landing = Math.max(0, e - f.duration)
        const rebound = f.direction * 0.074 * Math.sin(landing * 0.038) * Math.exp(-landing / 53)
        flipAngle = f.initial + f.distance * progress + rebound
        if (!f.locked && e >= f.duration) {
          f.locked = true
          lock('flip')
        }
        if (e >= f.duration + (f.direction ? LANDING_MS : 0)) {
          flip = null
          flipAngle = 0
        }
      }
    },

    now: () => now,
    settled: () => reduce || (!drag && !flip && !entrance),
    next: (animate = true) => step(1, animate),
    prev: (animate = true) => step(-1, animate),

    updateSlides(slideCount, activeIndex, fromIndex) {
      count = Math.max(1, Math.floor(slideCount))
      active = Math.min(Math.max(0, Math.floor(activeIndex)), count - 1)
      if (flip && flip.direction !== 0) {
        flip.from =
          fromIndex !== undefined
            ? Math.min(Math.max(0, Math.floor(fromIndex)), count - 1)
            : Math.min(Math.max(0, flip.from), count - 1)
      }
    },

    outgoingIndex: () => (flip && flip.direction !== 0 ? flip.from : null),

    engaged: () => touched || lockFired,
    activeIndex: () => active,
    slideCount: () => count,
    dragging: () => drag !== null,

    state() {
      const elapsed = entrance ? clamp(now, 0, ENTRANCE_MS) : ENTRANCE_MS
      let angle = 0
      if (!reduce) {
        if (drag) angle = drag.moved ? drag.angle : 0
        else if (flip) angle = flipAngle
      }
      const reverse = Math.abs(angle) > Math.PI / 2
      const side = angle > 0 ? 1 : -1
      let displayIndex = active
      if (flip && flip.direction !== 0) displayIndex = reverse ? active : flip.from
      else if (reverse) displayIndex = active + side
      const rotation = reverse ? angle - side * Math.PI : angle
      const landing =
        flip && !reduce && now - flip.start >= flip.duration
          ? now - flip.start - flip.duration
          : null
      const sealSweep = SEAL_TURN * smoothstep((elapsed - 360) / 400)
      return {
        phase: drag ? 'drag' : flip ? 'flip' : entrance ? 'entrance' : 'settled',
        elapsed,
        angle,
        rotation,
        translateX: Math.sin(angle) * FLIP_SHIFT,
        displayIndex: wrapIndex(displayIndex, count),
        washBloom: easeOutCubic(elapsed / 360),
        washPulse:
          landing !== null && landing < LANDING_MS
            ? Math.sin((Math.PI * landing) / LANDING_MS)
            : Math.sin(Math.PI * clamp(elapsed / 510)),
        sealSweep,
        closureSweep: sealSweep >= SEAL_TURN ? TURN : sealSweep - TURN,
        understrokeProgress: easeOutCubic((elapsed - LOCK_MS) / 200),
        tickTime: landing !== null ? landing : elapsed - LOCK_MS,
        odometerTime: elapsed,
        labelAlpha: easeOutCubic((elapsed - 100) / 84),
      }
    },
  }
}

/** Schedules one frame; RN and the browser both pass a `performance.now()` timestamp. */
export type FrameScheduler = {
  request: (callback: (timestamp: number) => void) => number
  cancel: (handle: number) => void
}

export interface FrameLoop {
  /** Run frames until the seal settles. Safe to call while running. */
  wake(): void
  stop(): void
  running(): boolean
  /** Simulation time, in ms. */
  time(): number
}

/**
 * The frame loop, driving a seal: fixed 60 Hz steps from frame
 * timestamps (never `Date.now()`), resting once the seal settles.
 */
export function createSealFrameLoop(input: {
  seal: CoachSeal
  draw: () => void
  scheduler: FrameScheduler
}): FrameLoop {
  const { seal, draw, scheduler } = input
  let simT = seal.now()
  let acc = 0
  let lastMs: number | null = null
  let handle: number | null = null
  let stopped = false

  // Only frame timestamps are compared with each other, and the first frame
  // after a wake advances one step, so a pause never turns into a jump.
  const frame = (nowMs: number) => {
    handle = null
    if (stopped) return
    const dt = lastMs === null ? STEP_MS : Math.max(0, Math.min(50, nowMs - lastMs))
    lastMs = nowMs
    acc += dt
    while (acc >= STEP_MS - 1e-9) {
      simT += STEP_MS
      seal.step(simT)
      acc -= STEP_MS
    }
    draw()
    // Rest once the seal settles: no frames until the next touch
    if (seal.settled()) {
      lastMs = null
      return
    }
    handle = scheduler.request(frame)
  }

  return {
    wake() {
      if (stopped || handle !== null) return
      lastMs = null
      acc = 0
      handle = scheduler.request(frame)
    },
    stop() {
      stopped = true
      if (handle !== null) scheduler.cancel(handle)
      handle = null
    },
    running: () => handle !== null,
    time: () => simT,
  }
}
