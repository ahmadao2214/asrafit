import type { SportBoard, SurfaceArchetype } from '../drawingSlots'
import type { SportSlug } from '../sportTokens'

/** Every board shares this portrait coordinate system (DESIGN.md, Decision 1B). */
export const BOARD_VIEWBOX = { x: 0, y: 0, w: 340, h: 700 } as const
export const BOARD_VIEWBOX_STRING = '0 0 340 700'

/**
 * The nine places a board is drawn, all from one spec per sport.
 * - stage1–stage4 and reveal: the First Run trip (370×360 frame).
 * - program: the play already drawn, no entry animation (Program, History empty).
 * - paywallStill: a still of the play (192×187).
 * - finishStrip: leg 1, a chalk X and Done (370×124). No confetti.
 * - nextLeg: the next leg drawing on (Reassessment, 370×240).
 */
export const BOARD_VARIANTS = [
  'stage1',
  'stage2',
  'stage3',
  'stage4',
  'reveal',
  'program',
  'paywallStill',
  'finishStrip',
  'nextLeg',
] as const
export type BoardVariant = (typeof BOARD_VARIANTS)[number]

/** The pixel frames a variant is laid into. The checker frames every spec in each. */
export const BOARD_FRAMES = {
  stage: { w: 370, h: 360 },
  paywall: { w: 192, h: 187 },
  strip: { w: 370, h: 124 },
  nextLeg: { w: 370, h: 240 },
} as const
export type BoardFrameName = keyof typeof BOARD_FRAMES

export const VARIANT_FRAME: Readonly<Record<BoardVariant, BoardFrameName | 'board'>> = {
  stage1: 'stage',
  stage2: 'stage',
  stage3: 'stage',
  stage4: 'stage',
  reveal: 'stage',
  program: 'board',
  paywallStill: 'paywall',
  finishStrip: 'strip',
  nextLeg: 'nextLeg',
}

export type Pt = { x: number; y: number }
export type Box = { x0: number; y0: number; x1: number; y1: number }

/**
 * Paint is a role, never a colour. The component maps each role onto
 * sportTheme(sport, scheme). `words` is chalk on a chalkboard and ink on a
 * whiteboard. The ball takes roles too: words, with seams in boardSurface.
 */
export type Paint = 'words' | 'marker' | 'boardSurface'

/** Chalk tones: a line at 0.72, a dim line at 0.32, the ghost under-stroke at 0.32 and width 1. */
export type ChalkTone = 'line' | 'dim' | 'ghost'
export const CHALK_TONE = {
  line: { opacity: 0.72, width: 1.6 },
  dim: { opacity: 0.32, width: 1.6 },
  ghost: { opacity: 0.32, width: 1 },
} as const

/** A field marking, as an SVG path in board space (absolute M L H V Q C A Z). */
export type FieldLine = {
  d: string
  tone?: ChalkTone
  /** Wobble amplitude in board units (default 0.7). 0 draws it ruler-straight. */
  amp?: number
  /** Overshoot past each open end, like a chalk stroke (default 2.5). */
  over?: number
  /** Draw a second, fainter ghost stroke (default true for `line`). */
  ghost?: boolean
  /** Dash pattern in board units, e.g. a dashed free-throw circle. */
  dash?: readonly [number, number]
  width?: number
}

/** A marker tint zone under the lines (court, key, lanes, stripes). */
export type TintZone = { d: string; opacity: number; evenOdd?: boolean }

/** A small solid chalk dot (penalty spot, centre spot). */
export type ChalkDot = { x: number; y: number; r: number; tone?: ChalkTone }

/** A word written on the field itself (e.g. Finish). Gets an opaque boardSurface halo. */
export type FieldLabel = { text: string; x: number; y: number; anchor?: 'start' | 'middle' | 'end' }

export type LegStyle = 'cut' | 'dribble'
export type LegEnd = 'arrow' | 'screen' | 'split'

/**
 * The ball a board carries beside the athlete. The drawing is the sport's
 * own ball in `SPORT_BALLS` (lib/sportMarks.ts), painted in the words colour.
 * `r` is its radius in board units.
 */
export type BallProp = { name: string; r: number }

/** One declarative board per sport. Geometry is computed from this by buildBoard. */
export type SportBoardSpec = SportBoard & {
  sport: SportSlug
  name: string
  /** What the finish is called, e.g. "First game" or "First meet". */
  firstEvent: 'First game' | 'First meet'
  /** Seed for the chalk wobble, so every platform draws the same hand. */
  seed: number
  tints: readonly TintZone[]
  lines: readonly FieldLine[]
  dots?: readonly ChalkDot[]
  labels?: readonly FieldLabel[]
  /** The active finish accent, drawn in marker (rim, goal mouth, plate, finish line, touch pad). */
  finishMarks: readonly FieldLine[]
  route: {
    legs: readonly [string, string, string]
    styles: readonly [LegStyle, LegStyle, LegStyle]
    ends: readonly [LegEnd, LegEnd, LegEnd]
  }
  /** Scoring sports: where the shot lands. */
  target?: Pt
  /** How far short of the target the dotted shot stops. */
  shotStop?: number
  /** Ball sports: the prop. */
  ballProp?: BallProp
  /** Where the ball rests on the reveal (defaults to the target). */
  ballRest?: Pt
  /** Line sports: where the athlete rests after the finish. */
  runOut?: Pt
  /** Optional court/field landmark bounds that stage and paywall crops must keep inside the frame. */
  frameBounds?: Box
}

// ---------- computed geometry (what the component draws)

export type Timing = { delayMs: number; durationMs: number }

export type StrokeNode = {
  id: string
  d: string
  paint: Paint
  opacity: number
  width: number
  /** Polyline length in board units, for the draw-on dash. */
  length: number
  dash?: readonly [number, number]
  /** null: already drawn. */
  draw: Timing | null
  /** Faded in instead of drawn (dotted shot, ticks). */
  fade?: Timing | null
}

export type TintNode = {
  id: string
  d: string
  opacity: number
  evenOdd: boolean
  fade: Timing | null
}
export type DotNode = {
  id: string
  x: number
  y: number
  r: number
  paint: Paint
  opacity: number
  fade: Timing | null
}
export type LabelNode = {
  id: string
  text: string
  x: number
  y: number
  anchor: 'start' | 'middle' | 'end'
  paint: Paint
  /** The opaque boardSurface halo behind the word. */
  halo: Box
  fade: Timing | null
}
export type BallNode = { x: number; y: number; scale: number; prop: BallProp; fade: Timing | null }

/** A crop of the board, laid into a frame. `rotate` turns the board a quarter turn so a tall leg runs along a wide strip. */
export type BoardCrop = { x: number; y: number; w: number; h: number; rotate: 0 | 90 }

export type AthleteSegment = { path: Pt[]; move: Timing }

export type BoardGeometry = {
  sport: SportSlug
  variant: BoardVariant
  frame: { w: number; h: number } | null
  crop: BoardCrop
  /** viewBox in view space (after the quarter turn, when there is one). */
  viewBox: string
  /** SVG transform from board space to view space, or undefined. */
  transform?: string
  tints: TintNode[]
  field: StrokeNode[]
  dots: DotNode[]
  route: StrokeNode[]
  marks: StrokeNode[]
  labels: LabelNode[]
  /** Drawn on top of the board in view space (unrotated): the strip's X and Done. */
  overlay: { strokes: StrokeNode[]; labels: LabelNode[] }
  /** Rest position; with `segments` or `move`, slides along the active leg as it draws. */
  athlete: {
    visible: boolean
    x: number
    y: number
    r: number
    path: Pt[] | null
    move: Timing | null
    segments?: AthleteSegment[]
    fade: Timing | null
    /** Concentric rings around the dot. 0 is the plain marker. */
    rings: number
  }
  ball: BallNode | null
  /** Total entry time in ms (0 when the board is already drawn). */
  totalMs: number
}
