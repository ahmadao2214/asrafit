/**
 * The pen every board drawing is made with. A drawing asks for lines and fills;
 * the pen makes them look like chalk on the chalkboard and like a chisel-tip
 * marker on the whiteboard. Web draws on a canvas (components/boardInk/
 * webPen.ts), native in Skia (components/boardInk/skiaPen.ts).
 */
import type { Scheme } from '../sportTokens'
import type { Line, Point } from './geometry'
import { clamp, lerp, pointAt } from './geometry'

/** "r,g,b", so a drawing can add its own alpha. */
export type InkColor = string

export interface BoardInk {
  /** Chalk on the chalkboard, ink on the whiteboard: the words color. */
  ink: InkColor
  /** The one accent, Ember. */
  mark: InkColor
  /** Ember pressed into the board, for the first pass of the loading mark. */
  deep: InkColor
}

/** `ink` and `mark` are the words and marker tokens (a test holds them to it). */
export const BOARD_INK: Readonly<Record<Scheme, BoardInk>> = {
  chalkboard: { ink: '237,231,223', mark: '251,93,53', deep: '150,58,34' },
  whiteboard: { ink: '37,33,29', mark: '169,47,13', deep: '214,128,98' },
}

export function rgba(color: InkColor, alpha = 1): string {
  'worklet'
  return `rgba(${color},${alpha})`
}

/**
 * What a pen can do: the parts of the browser's canvas the drawings use, with
 * the same names and the same meaning. Angles are in radians. Lines have round
 * ends and corners.
 */
export interface Pen {
  strokeStyle: string
  fillStyle: string
  lineWidth: number
  save(): void
  restore(): void
  translate(x: number, y: number): void
  rotate(angle: number): void
  scale(x: number, y: number): void
  beginPath(): void
  moveTo(x: number, y: number): void
  lineTo(x: number, y: number): void
  quadraticCurveTo(cx: number, cy: number, x: number, y: number): void
  bezierCurveTo(c1x: number, c1y: number, c2x: number, c2y: number, x: number, y: number): void
  arc(x: number, y: number, radius: number, from: number, to: number, anticlockwise?: boolean): void
  ellipse(
    x: number,
    y: number,
    radiusX: number,
    radiusY: number,
    rotation: number,
    from: number,
    to: number
  ): void
  roundRect(x: number, y: number, width: number, height: number, radius: number): void
  closePath(): void
  /** Starts a new path from SVG path data. */
  svgPath(d: string): void
  stroke(): void
  fill(rule?: 'nonzero' | 'evenodd'): void
  clip(): void
  setLineDash(pattern: readonly number[]): void
}

/** Draws the stretch of `line` between two distances along it. */
export function strokeStretch(
  pen: Pen,
  line: Line,
  from: number,
  to: number,
  color: string,
  width: number
): void {
  const start = clamp(from, 0, line.length)
  const end = clamp(to, 0, line.length)
  if (end - start < 0.05) return
  pen.strokeStyle = color
  pen.lineWidth = width
  pen.beginPath()
  const first = pointAt(line, start)
  pen.moveTo(first.x, first.y)
  for (let i = 0; i < line.points.length && line.at[i] < end; i++) {
    if (line.at[i] > start) pen.lineTo(line.points[i][0], line.points[i][1])
  }
  const last = pointAt(line, end)
  pen.lineTo(last.x, last.y)
  pen.stroke()
}

/** Fills and outlines a shape. */
export function drawShape(
  pen: Pen,
  points: readonly Point[],
  { fill, stroke, width = 0 }: { fill?: string; stroke?: string; width?: number }
): void {
  pen.beginPath()
  points.forEach(([x, y], i) => (i ? pen.lineTo(x, y) : pen.moveTo(x, y)))
  pen.closePath()
  if (fill) {
    pen.fillStyle = fill
    pen.fill()
  }
  if (stroke && width > 0) {
    pen.strokeStyle = stroke
    pen.lineWidth = width
    pen.stroke()
  }
}

/** Which way the chisel tip is held: a stroke along this line is thin, across it thick. */
export const NIB_ANGLE = -0.72

/** Chalk is drawn twice: its body, then loose grains along both edges. Points added to a line. */
export const CHALK_PASSES = [
  { grain: 'body', extra: 1.05, alpha: 1 },
  { grain: 'edge', extra: 2.7, alpha: 0.72 },
] as const
export type ChalkGrain = (typeof CHALK_PASSES)[number]['grain']

/**
 * The slate's tooth, as three sizes of noise mixed together, on a square tile
 * that repeats. A stroke keeps chalk where the mix is above `threshold`,
 * fading over `softness`. `cells` is how many patches of noise fit the tile.
 */
export const GRAIN_TILE = 256
/** Points of board one tile covers. */
export const GRAIN_TILE_POINTS = 128
export const GRAIN_LAYERS = [
  { cells: 206, share: 0.42 },
  { cells: 102, share: 0.4 },
  { cells: 21, share: 0.18 },
] as const
export const GRAINS: Readonly<
  Record<ChalkGrain, { seed: number; threshold: number; softness: number }>
> = {
  body: { seed: 17, threshold: 0.425, softness: 0.25 },
  edge: { seed: 91, threshold: 0.585, softness: 0.2 },
}

/**
 * The chisel tip as a few thin strokes side by side: how far apart across the
 * tip, and how wide each is. `points` is the line's width on screen.
 */
export function nibStrokes(points: number): { count: number; spread: number } {
  'worklet'
  return { count: Math.max(3, Math.ceil(points * 1.3)), spread: points * 1.25 }
}
/** Small drawings get finer grain, though not as much finer as they are small. */
export function grainSize(detail: number): number {
  return lerp(1, detail, 0.75)
}

export const NIB_STROKE_SHARE = 0.42
export const NIB_STROKE_EXTRA = 0.15
