import { legDelayMs, MOTION } from '../motion'
import {
  BOARD_FRAMES,
  BOARD_VIEWBOX,
  CHALK_TONE,
  VARIANT_FRAME,
  type BoardCrop,
  type BoardGeometry,
  type BoardVariant,
  type Box,
  type FieldLine,
  type LabelNode,
  type LegEnd,
  type Paint,
  type Pt,
  type SportBoardSpec,
  type StrokeNode,
  type Timing,
} from './types'
import {
  boundsOf,
  dribble,
  pathPoints,
  polylineLength,
  sample,
  seededRandom,
  toD,
  wobble,
  type SamplePt,
} from './wobble'

export const PHASE_WORDS = ['Build', 'Train', 'Sharpen'] as const

/** Chalk lettering on a board: the phase words and the finish are written in capitals. */
export function boardLettering(text: string): string {
  return text.toUpperCase()
}
export const DAY_TICKS = 7
export const ATHLETE_R = 10
export const ROUTE_WIDTH = 2.8
/** Glyph advance for a 14-unit uppercase Barlow Condensed label, with its tracking. */
export const LABEL_SIZE = 14
const CHAR_W = 8.2
const HALO_PAD = 3
const LABEL_INSET = 14

export type BuildOptions = {
  /** nextLeg only: the leg that draws on (0–2). Default 1. */
  nextLeg?: 0 | 1 | 2
  /**
   * Weekday indexes, 0 = Sunday. When set on the Days stage, About, or the
   * reveal, only those days are marker crosses on the route. Omit it and the
   * Days stage keeps its seven neutral ticks.
   */
  dayMarks?: readonly number[]
  /** Extra rings around the athlete. 0 keeps the plain dot. */
  rings?: number
  /** Reveal only. False withholds the shot to the finish. Default draws it. */
  shot?: boolean
}

/** Monday-first slots along the route. Matches WEEK_ORDER in lib/firstRunStory.ts. */
export const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0] as const

type Leg = { pts: SamplePt[]; L: number }

const fade = (delayMs: number, durationMs: number): Timing => ({ delayMs, durationMs })

export function labelBox(
  text: string,
  x: number,
  y: number,
  anchor: 'start' | 'middle' | 'end'
): Box {
  const w = text.length * CHAR_W
  const x0 = anchor === 'start' ? x : anchor === 'end' ? x - w : x - w / 2
  return {
    x0: x0 - HALO_PAD,
    x1: x0 + w + HALO_PAD,
    y0: y - LABEL_SIZE * 0.78 - HALO_PAD,
    y1: y + LABEL_SIZE * 0.22 + HALO_PAD,
  }
}

const overlaps = (a: Box, b: Box, gap = 0) =>
  a.x0 < b.x1 + gap && a.x1 > b.x0 - gap && a.y0 < b.y1 + gap && a.y1 > b.y0 - gap
const padBox = (b: Box, p: number): Box => ({
  x0: b.x0 - p,
  y0: b.y0 - p,
  x1: b.x1 + p,
  y1: b.y1 + p,
})
const merge = (a: Box, b: Box): Box => ({
  x0: Math.min(a.x0, b.x0),
  y0: Math.min(a.y0, b.y0),
  x1: Math.max(a.x1, b.x1),
  y1: Math.max(a.y1, b.y1),
})

function chalkStroke(
  id: string,
  line: FieldLine,
  rnd: () => number,
  paint: Paint,
  opacityScale = 1
): StrokeNode[] {
  const sampled = sample(line.d, 3)
  const tone = line.tone ?? 'line'
  const amp = line.amp ?? 0.7
  const over = sampled.closed ? 0 : (line.over ?? 2.5)
  const base = amp > 0 ? wobble(sampled.pts, amp, rnd, over) : sampled.pts
  const toneSpec = CHALK_TONE[tone]
  const out: StrokeNode[] = [
    {
      id,
      d: toD(base),
      paint,
      opacity: paint === 'words' ? toneSpec.opacity * opacityScale : 1,
      width: line.width ?? (paint === 'marker' ? 2 : toneSpec.width),
      length: polylineLength(base),
      dash: line.dash,
      draw: null,
    },
  ]
  const ghost = line.ghost ?? tone === 'line'
  if (ghost && amp > 0) {
    const pts = wobble(sampled.pts, amp * 1.4, rnd, over * 0.6)
    out.push({
      id: `${id}-ghost`,
      d: toD(pts),
      paint,
      opacity: paint === 'words' ? CHALK_TONE.ghost.opacity : 0.4,
      width: CHALK_TONE.ghost.width,
      length: polylineLength(pts),
      draw: null,
    })
  }
  return out
}

function endMark(p: SamplePt, kind: LegEnd): string {
  const { x, y, tx, ty, nx, ny } = p
  if (kind === 'arrow') {
    const c = Math.cos(0.5)
    const s = Math.sin(0.5)
    const L = 9
    const ax = -(tx * c - ty * s)
    const ay = -(tx * s + ty * c)
    const bx = -(tx * c + ty * s)
    const by = -(-tx * s + ty * c)
    return `M${(x + ax * L).toFixed(1)} ${(y + ay * L).toFixed(1)}L${x.toFixed(1)} ${y.toFixed(1)}L${(x + bx * L).toFixed(1)} ${(y + by * L).toFixed(1)}`
  }
  const L = kind === 'split' ? 11 : 9
  return `M${(x - nx * L).toFixed(1)} ${(y - ny * L).toFixed(1)}L${(x + nx * L).toFixed(1)} ${(y + ny * L).toFixed(1)}`
}

/** Route geometry, shared by the board and the checker. */
export function routeLegs(spec: SportBoardSpec): Leg[] {
  return spec.route.legs.map((d) => {
    const s = sample(d, 2)
    return { pts: s.pts, L: s.L }
  })
}

function pointAt(legs: Leg[], u: number): SamplePt {
  let acc = 0
  for (const leg of legs) {
    if (u <= acc + leg.L) {
      const local = u - acc
      let best = leg.pts[0]
      for (const p of leg.pts) if (p.s <= local) best = p
      return best
    }
    acc += leg.L
  }
  const last = legs[legs.length - 1]
  return last.pts[last.pts.length - 1]
}

function legPath(leg: Leg, from = 0, to = 1): Pt[] {
  const a = leg.L * from
  const b = leg.L * to
  const pts = leg.pts.filter((p, i) => (p.s >= a && p.s <= b && i % 3 === 0) || p.s === a)
  const end = pointAt([leg], b)
  if (!pts.length || pts[pts.length - 1] !== end) pts.push(end)
  return pts.map((p) => ({ x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10 }))
}

/** How far along the route each of the seven day ticks sits, in board units. */
export function dayTickArcs(legs: Leg[]): number[] {
  const uFirst = legs[0].L * 0.35
  const a = uFirst + 16
  const b = legs[0].L + legs[1].L - 32
  return Array.from({ length: DAY_TICKS }, (_, i) => a + ((b - a) * i) / (DAY_TICKS - 1))
}

/** Where the seven day ticks sit, spread over legs 1 and 2 (as in the reference). */
export function dayTickPoints(legs: Leg[]): SamplePt[] {
  return dayTickArcs(legs).map((arc) => pointAt(legs, arc))
}

type Occupied = { boxes: Box[]; points: Pt[] }

function free(box: Box, occ: Occupied, bounds: Box): boolean {
  if (box.x0 < bounds.x0 || box.x1 > bounds.x1 || box.y0 < bounds.y0 || box.y1 > bounds.y1)
    return false
  for (const p of occ.points)
    if (p.x > box.x0 - 6 && p.x < box.x1 + 6 && p.y > box.y0 - 6 && p.y < box.y1 + 6) return false
  for (const o of occ.boxes) if (overlaps(o, box, 4)) return false
  return true
}

type Candidate = { x: number; y: number; anchor: 'start' | 'middle' | 'end' }

function place(
  text: string,
  cands: Candidate[],
  occ: Occupied,
  bounds: Box
): Candidate & { box: Box } {
  for (const c of cands) {
    const box = labelBox(text, c.x, c.y, c.anchor)
    if (free(box, occ, bounds)) {
      occ.boxes.push(box)
      return { ...c, box }
    }
  }
  const c = cands[0]
  const box = labelBox(text, c.x, c.y, c.anchor)
  occ.boxes.push(box)
  return { ...c, box }
}

function legCandidates(leg: Leg): Candidate[] {
  const out: Candidate[] = []
  const n = leg.pts.length
  for (const f of [0.5, 0.38, 0.62, 0.28, 0.72, 0.2, 0.8]) {
    for (const dd of [18, 26, 34, 44]) {
      for (const sg of [1, -1]) {
        const m = leg.pts[Math.floor((n - 1) * f)]
        const cx = m.x + m.nx * dd * sg
        const cy = m.y + m.ny * dd * sg
        out.push(
          { x: cx - 4, y: cy + 5, anchor: 'end' },
          { x: cx + 4, y: cy + 5, anchor: 'start' },
          { x: cx, y: cy + 5, anchor: 'middle' }
        )
      }
    }
  }
  return out
}

/** The phase words and the finish word, placed clear of the route, the athlete and each other. */
export function placeLabels(spec: SportBoardSpec, legs: Leg[]) {
  const all = legs.flatMap((l) => l.pts)
  const routeBox = boundsOf(all)
  const start = legs[0].pts[0]
  const end = all[all.length - 1]
  const bounds: Box = {
    x0: LABEL_INSET,
    x1: BOARD_VIEWBOX.w - LABEL_INSET,
    y0: Math.max(LABEL_INSET, Math.min(routeBox.y0, spec.target?.y ?? routeBox.y0) - 30),
    y1: Math.min(BOARD_VIEWBOX.h - LABEL_INSET, routeBox.y1 + 30),
  }
  const occ: Occupied = { boxes: [], points: [...all, ...dayTickPoints(legs)] }
  for (const p of [start, end, ...(spec.runOut ? [spec.runOut] : [])])
    occ.boxes.push(padBox({ x0: p.x, x1: p.x, y0: p.y, y1: p.y }, ATHLETE_R + 6))
  if (spec.target) {
    occ.boxes.push(
      padBox({ x0: spec.target.x, x1: spec.target.x, y0: spec.target.y, y1: spec.target.y }, 12)
    )
    for (let t = 0.1; t < 0.95; t += 0.1)
      occ.points.push({
        x: end.x + (spec.target.x - end.x) * t,
        y: end.y + (spec.target.y - end.y) * t,
      })
  }
  if (spec.ballRest)
    occ.boxes.push(
      padBox(
        { x0: spec.ballRest.x, x1: spec.ballRest.x, y0: spec.ballRest.y, y1: spec.ballRest.y },
        10
      )
    )
  for (const l of spec.labels ?? [])
    occ.boxes.push(labelBox(l.text.toUpperCase(), l.x, l.y, l.anchor ?? 'start'))

  const finishText = spec.firstEvent.toUpperCase()
  const anchorPt = spec.target ?? end
  const finish = place(
    finishText,
    [
      { x: anchorPt.x + 24, y: anchorPt.y + 5, anchor: 'start' },
      { x: anchorPt.x - 24, y: anchorPt.y + 5, anchor: 'end' },
      { x: end.x - 16, y: end.y + 24, anchor: 'end' },
      { x: end.x + 16, y: end.y + 24, anchor: 'start' },
      { x: anchorPt.x, y: anchorPt.y + 34, anchor: 'middle' },
      { x: end.x - 22, y: end.y + 40, anchor: 'end' },
    ],
    occ,
    bounds
  )
  const phases = legs.map((leg, i) => {
    const text = PHASE_WORDS[i].toUpperCase()
    return { text, ...place(text, legCandidates(leg), occ, bounds) }
  })
  return { finish: { text: finishText, ...finish }, phases }
}

// ---------- crops

/**
 * How far a crop may run past the board edge, as a share of the crop. The
 * frame shows plain boardSurface there (field lines stop at the border anyway).
 */
export const MAX_BLEED = 0.08

function fit(
  content: Box,
  aspect: number,
  W: number,
  H: number
): { x: number; y: number; w: number; h: number } {
  const w = Math.max(content.x1 - content.x0, (content.y1 - content.y0) * aspect)
  const h = w / aspect
  const cx = (content.x0 + content.x1) / 2
  const cy = (content.y0 + content.y1) / 2
  const clamp = (v: number, a: number, b: number) =>
    Math.min(Math.max(v, Math.min(a, b)), Math.max(a, b))
  // Inside the board when it fits; centred on the board when it has to bleed.
  const x = w <= W ? clamp(cx - w / 2, 0, W - w) : clamp(cx - w / 2, W - w, 0)
  const y = h <= H ? clamp(cy - h / 2, 0, H - h) : clamp(cy - h / 2, H - h, 0)
  return { x, y, w, h }
}

/** The largest share of the crop, on any side, that falls outside the board (or the turned board). */
export function cropBleed(crop: BoardCrop): number {
  const W = crop.rotate ? BOARD_VIEWBOX.h : BOARD_VIEWBOX.w
  const H = crop.rotate ? BOARD_VIEWBOX.w : BOARD_VIEWBOX.h
  return Math.max(
    0,
    -crop.x / crop.w,
    (crop.x + crop.w - W) / crop.w,
    -crop.y / crop.h,
    (crop.y + crop.h - H) / crop.h
  )
}

/** Board space to view space for a quarter turn: up the board runs to the right. */
export const turn = (p: Pt): Pt => ({ x: BOARD_VIEWBOX.h - p.y, y: p.x })
export const turnBox = (b: Box): Box => ({
  x0: BOARD_VIEWBOX.h - b.y1,
  x1: BOARD_VIEWBOX.h - b.y0,
  y0: b.x0,
  y1: b.x1,
})
export const TURN_TRANSFORM = `matrix(0 1 -1 0 ${BOARD_VIEWBOX.h} 0)`

/**
 * The crop that frames `content` at `aspect`. A tall subject on a wide strip
 * may turn the board a quarter, so the leg runs along the strip.
 */
export function cropFor(content: Box, aspect: number, allowTurn: boolean): BoardCrop {
  const flat: BoardCrop = { ...fit(content, aspect, BOARD_VIEWBOX.w, BOARD_VIEWBOX.h), rotate: 0 }
  if (!allowTurn || cropBleed(flat) === 0) return flat
  const turned: BoardCrop = {
    ...fit(turnBox(content), aspect, BOARD_VIEWBOX.h, BOARD_VIEWBOX.w),
    rotate: 90,
  }
  return cropBleed(turned) < cropBleed(flat) ? turned : flat
}

/** The content each frame must show, in board space. */
export function frameContent(
  spec: SportBoardSpec,
  frame: keyof typeof BOARD_FRAMES,
  legs: Leg[],
  nextLeg = 1
): Box {
  if (frame === 'strip') return padBox(boundsOf(legs[0].pts), 16)
  if (frame === 'nextLeg') return padBox(boundsOf(legs[nextLeg].pts), 18)
  let box = boundsOf(legs.flatMap((l) => l.pts))
  if (spec.target) box = merge(box, boundsOf([spec.target]))
  if (spec.runOut) box = merge(box, boundsOf([spec.runOut]))
  box = padBox(box, ATHLETE_R + 4)
  for (const f of spec.finishMarks) box = merge(box, padBox(boundsOf(pathPoints(f.d)), 4))
  if (spec.frameBounds) box = merge(box, spec.frameBounds)
  for (const l of spec.labels ?? [])
    box = merge(box, labelBox(l.text.toUpperCase(), l.x, l.y, l.anchor ?? 'start'))
  if (frame === 'stage') {
    const labels = placeLabels(spec, legs)
    for (const l of [labels.finish, ...labels.phases]) box = merge(box, l.box)
  }
  return box
}

// ---------- the board

const STAGE_LEGS: Partial<Record<BoardVariant, number>> = {
  stage1: 0,
  stage2: 1,
  stage3: 2,
  stage4: 3,
}

export function buildBoard(
  spec: SportBoardSpec,
  variant: BoardVariant,
  options: BuildOptions = {}
): BoardGeometry {
  const rnd = seededRandom(spec.seed)
  const legs = routeLegs(spec)
  const nextLeg = options.nextLeg ?? 1
  const frameName = VARIANT_FRAME[variant]
  const frame = frameName === 'board' ? null : BOARD_FRAMES[frameName]
  const crop: BoardCrop =
    frameName === 'board'
      ? { x: 0, y: 0, w: BOARD_VIEWBOX.w, h: BOARD_VIEWBOX.h, rotate: 0 }
      : cropFor(
          frameContent(spec, frameName, legs, nextLeg),
          frame!.w / frame!.h,
          frameName === 'strip' || frameName === 'nextLeg'
        )

  const isStage = variant in STAGE_LEGS
  const drawsField = variant === 'stage1'
  const fieldDelay = (i: number) => Math.min(i * 16, 360)

  // Field: tints, chalk, dots, field words, the finish accent.
  const tints = spec.tints.map((t, i) => ({
    id: `tint-${i}`,
    d: t.d,
    opacity: t.opacity,
    evenOdd: !!t.evenOdd,
    fade: drawsField ? fade(MOTION.drawOnMs * 0.6, MOTION.drawOnMs) : null,
  }))
  const field: StrokeNode[] = []
  spec.lines.forEach((line, i) => {
    for (const s of chalkStroke(`line-${i}`, line, rnd, 'words')) {
      if (drawsField) {
        if (s.dash) s.fade = fade(fieldDelay(i), MOTION.drawOnMs)
        else
          s.draw = {
            delayMs: fieldDelay(i) + (s.id.endsWith('ghost') ? 70 : 0),
            durationMs: MOTION.drawOnMs,
          }
      }
      field.push(s)
    }
  })
  spec.finishMarks.forEach((line, i) => {
    for (const s of chalkStroke(`finish-${i}`, line, rnd, 'marker')) {
      if (drawsField)
        s.draw = { delayMs: fieldDelay(spec.lines.length), durationMs: MOTION.drawOnMs }
      field.push(s)
    }
  })
  const dots = (spec.dots ?? []).map((d, i) => ({
    id: `dot-${i}`,
    x: d.x,
    y: d.y,
    r: d.r,
    paint: 'words' as Paint,
    opacity: CHALK_TONE[d.tone ?? 'line'].opacity,
    fade: drawsField ? fade(MOTION.drawOnMs * 0.6, MOTION.drawOnMs) : null,
  }))
  const fieldEnd = drawsField ? fieldDelay(spec.lines.length) + MOTION.drawOnMs : 0

  // Which legs show, and which one draws on.
  const shown =
    variant === 'finishStrip'
      ? 1
      : variant === 'nextLeg'
        ? nextLeg + 1
        : isStage
          ? STAGE_LEGS[variant]!
          : 3
  const firstDrawn =
    variant === 'reveal'
      ? 0
      : variant === 'nextLeg'
        ? nextLeg
        : isStage && variant !== 'stage1'
          ? shown - 1
          : Infinity
  const legTiming = (i: number): Timing | null =>
    i >= firstDrawn ? { delayMs: legDelayMs(i - firstDrawn), durationMs: MOTION.drawOnMs } : null

  const route: StrokeNode[] = []
  const marks: StrokeNode[] = []
  const legRnd = seededRandom(spec.seed + 18)
  for (let i = 0; i < shown; i++) {
    const leg = legs[i]
    const pts =
      spec.route.styles[i] === 'dribble' ? dribble(leg.pts, leg.L) : wobble(leg.pts, 0.6, legRnd)
    const draw = legTiming(i)
    route.push({
      id: `leg-${i}`,
      d: toD(pts),
      paint: 'marker',
      opacity: 1,
      width: ROUTE_WIDTH,
      length: polylineLength(pts),
      draw,
    })
    const md = endMark(leg.pts[leg.pts.length - 1], spec.route.ends[i])
    marks.push({
      id: `end-${i}`,
      d: md,
      paint: 'marker',
      opacity: 1,
      width: spec.route.ends[i] === 'arrow' ? 2.4 : 3.2,
      length: 24,
      draw: draw
        ? {
            delayMs: draw.delayMs + Math.round(MOTION.drawOnMs * MOTION.drawStagger),
            durationMs: 90,
          }
        : null,
    })
  }
  const legsEnd =
    firstDrawn === Infinity ? 0 : legDelayMs(shown - 1 - firstDrawn) + MOTION.drawOnMs + 90

  // Training-day crosses sit in fixed Monday-first slots. Without a selection,
  // the Days stage still draws seven neutral ticks.
  const selectedDays = options.dayMarks
  const daysOnBoard =
    selectedDays && (variant === 'stage3' || variant === 'stage4' || variant === 'reveal')
  if (daysOnBoard) {
    const slots = dayTickPoints(legs)
    const chosen = new Set(selectedDays)
    DAY_ORDER.forEach((dow, i) => {
      if (!chosen.has(dow)) return
      const p = slots[i]
      const L = 5
      const d = `M${(p.x - L).toFixed(1)} ${(p.y - L).toFixed(1)}L${(p.x + L).toFixed(1)} ${(p.y + L).toFixed(1)}M${(p.x + L).toFixed(1)} ${(p.y - L).toFixed(1)}L${(p.x - L).toFixed(1)} ${(p.y + L).toFixed(1)}`
      marks.push({
        id: `day-${dow}`,
        d,
        paint: 'marker',
        opacity: 1,
        width: 1.8,
        length: 28,
        draw: null,
        fade: fade(legsEnd + i * 40, MOTION.instrumentMs),
      })
    })
  } else if (variant === 'stage3') {
    dayTickPoints(legs).forEach((p, i) => {
      const L = 5
      const d = `M${(p.x - L).toFixed(1)} ${(p.y - L).toFixed(1)}L${(p.x + L).toFixed(1)} ${(p.y + L).toFixed(1)}M${(p.x + L).toFixed(1)} ${(p.y - L).toFixed(1)}L${(p.x - L).toFixed(1)} ${(p.y + L).toFixed(1)}`
      marks.push({
        id: `day-${i}`,
        d,
        paint: 'words',
        opacity: CHALK_TONE.line.opacity,
        width: 1.6,
        length: 28,
        draw: null,
        fade: fade(legsEnd + i * 40, MOTION.instrumentMs),
      })
    })
  }

  const payoff = variant === 'reveal' || variant === 'program' || variant === 'paywallStill'
  const payoffAt = variant === 'reveal' ? legsEnd : 0
  const all = legs.flatMap((l) => l.pts)
  const end = all[all.length - 1]
  if (payoff && spec.target && options.shot !== false) {
    const dx = spec.target.x - end.x
    const dy = spec.target.y - end.y
    const m = Math.hypot(dx, dy) || 1
    const stop = spec.shotStop ?? 2
    const a = { x: end.x + (dx / m) * Math.min(8, m / 3), y: end.y + (dy / m) * Math.min(8, m / 3) }
    const b = { x: spec.target.x - (dx / m) * stop, y: spec.target.y - (dy / m) * stop }
    marks.push({
      id: 'shot',
      d: toD([a, b]),
      paint: 'marker',
      opacity: 0.9,
      width: 2,
      length: Math.hypot(b.x - a.x, b.y - a.y),
      dash: [3, 6],
      draw: null,
      fade: variant === 'reveal' ? fade(payoffAt, MOTION.instrumentMs) : null,
    })
  }

  // Words on the board, each with an opaque boardSurface halo.
  // In zoomed leg crops (nextLeg / finishStrip), omit field labels that sit outside or straddle the crop edge.
  const isZoomedCrop = frameName === 'nextLeg' || frameName === 'strip'
  const insideCrop = (halo: Box) => {
    const b = crop.rotate ? turnBox(halo) : halo
    return b.x0 >= crop.x && b.y0 >= crop.y && b.x1 <= crop.x + crop.w && b.y1 <= crop.y + crop.h
  }
  const labels: LabelNode[] = (spec.labels ?? [])
    .map((l, i) => {
      const text = l.text.toUpperCase()
      const anchor = l.anchor ?? 'start'
      return {
        id: `field-label-${i}`,
        text,
        x: l.x,
        y: l.y,
        anchor,
        paint: 'words' as Paint,
        halo: labelBox(text, l.x, l.y, anchor),
        fade: drawsField ? fade(fieldEnd - MOTION.drawOnMs / 2, MOTION.instrumentMs) : null,
      }
    })
    .filter((l) => !isZoomedCrop || insideCrop(l.halo))
  if (variant === 'reveal' || variant === 'program') {
    const placed = placeLabels(spec, legs)
    placed.phases.forEach((p, i) => {
      labels.push({
        id: `phase-${i}`,
        text: p.text,
        x: p.x,
        y: p.y,
        anchor: p.anchor,
        paint: 'words',
        halo: p.box,
        fade:
          variant === 'reveal'
            ? fade(legDelayMs(i) + MOTION.drawOnMs / 2, MOTION.instrumentMs)
            : null,
      })
    })
    labels.push({
      id: 'finish-label',
      text: placed.finish.text,
      x: placed.finish.x,
      y: placed.finish.y,
      anchor: placed.finish.anchor,
      paint: 'marker',
      halo: placed.finish.box,
      fade: variant === 'reveal' ? fade(payoffAt, MOTION.instrumentMs) : null,
    })
  }

  // The athlete: a plain marker dot, no number.
  const start = legs[0].pts[0]
  let athletePos: Pt = start
  let athletePath: Pt[] | null = null
  let athleteMove: Timing | null = null
  let athleteSegments: { path: Pt[]; move: Timing }[] | undefined
  const moving = (from: number, to: number, leg: Leg, timing: Timing | null) => {
    athletePos = pointAt([leg], leg.L * to)
    if (timing) {
      athletePath = legPath(leg, from, to)
      athleteMove = timing
    }
  }
  if (variant === 'stage2') moving(0, 1, legs[0], legTiming(0))
  else if (variant === 'stage3') moving(0, 1, legs[1], legTiming(1))
  else if (variant === 'stage4') moving(0, 0.85, legs[2], legTiming(2))
  else if (variant === 'nextLeg') moving(0, 1, legs[nextLeg], legTiming(nextLeg))
  else if (variant === 'finishStrip') athletePos = legs[0].pts[legs[0].pts.length - 1]
  else if (payoff) {
    if (variant === 'reveal') {
      const whole: Leg = {
        pts: legs.flatMap((l, i) => (i ? l.pts.slice(1) : l.pts)),
        L: legs.reduce((a, l) => a + l.L, 0),
      }
      athletePath = legPath(whole)
      athleteMove = { delayMs: 0, durationMs: legsEnd }
      athleteSegments = legs.map((leg, i) => ({
        path: legPath(leg),
        move: legTiming(i)!,
      }))
    }
    athletePos = end
    if (spec.runOut) {
      athletePos = spec.runOut
      if (athletePath) athletePath = [...athletePath, spec.runOut]
      if (athleteSegments) {
        athleteSegments.push({
          path: [end, spec.runOut],
          move: { delayMs: legsEnd, durationMs: MOTION.instrumentMs },
        })
      }
    }
  }

  // The ball beside the athlete, then in the target on the payoff.
  let ball: BoardGeometry['ball'] = null
  if (spec.ball === 'ball' && spec.ballProp) {
    if (payoff) {
      const rest = spec.ballRest ?? spec.target ?? end
      ball = {
        x: rest.x,
        y: rest.y,
        scale: 0.8,
        prop: spec.ballProp,
        fade: variant === 'reveal' ? fade(payoffAt, MOTION.instrumentMs) : null,
      }
    } else if (variant !== 'finishStrip') {
      const p = athletePos
      const side = p.x > BOARD_VIEWBOX.w / 2 ? -1 : 1
      ball = {
        x: p.x + side * (ATHLETE_R + spec.ballProp.r + 3),
        y: p.y - 4,
        scale: 1,
        prop: spec.ballProp,
        fade: athleteMove
          ? fade(
              (athleteMove as Timing).delayMs + (athleteMove as Timing).durationMs,
              MOTION.instrumentMs
            )
          : null,
      }
    }
  }

  // The finish strip: a chalk X in the words colour, and Done. No confetti.
  const overlay: BoardGeometry['overlay'] = { strokes: [], labels: [] }
  if (variant === 'finishStrip') {
    const tip = legs[0].pts[legs[0].pts.length - 1]
    const v = crop.rotate ? turn(tip) : tip
    const r = 7
    overlay.strokes.push({
      id: 'done-x',
      d: `M${(v.x - r).toFixed(1)} ${(v.y - r).toFixed(1)}L${(v.x + r).toFixed(1)} ${(v.y + r).toFixed(1)}M${(v.x + r).toFixed(1)} ${(v.y - r).toFixed(1)}L${(v.x - r).toFixed(1)} ${(v.y + r).toFixed(1)}`,
      paint: 'words',
      opacity: 1,
      width: 2.8,
      length: 40,
      draw: { delayMs: 0, durationMs: MOTION.drawOnMs },
    })
    const roomRight = crop.x + crop.w - (v.x + r + 8)
    const anchor = roomRight > 4 * CHAR_W + 8 ? 'start' : 'end'
    const lx = anchor === 'start' ? v.x + r + 8 : v.x - r - 8
    const ly = Math.min(Math.max(v.y + 5, crop.y + LABEL_SIZE + 4), crop.y + crop.h - 6)
    overlay.labels.push({
      id: 'done',
      text: 'DONE',
      x: lx,
      y: ly,
      anchor,
      paint: 'words',
      halo: labelBox('DONE', lx, ly, anchor),
      fade: null,
    })
  }

  const athleteFade =
    variant === 'stage1' ? fade(fieldEnd - MOTION.drawOnMs / 2, MOTION.instrumentMs) : null
  const timings: (Timing | null | undefined)[] = [
    ...tints.map((t) => t.fade),
    ...field.flatMap((s) => [s.draw, s.fade]),
    ...dots.map((d) => d.fade),
    ...route.map((s) => s.draw),
    ...marks.flatMap((s) => [s.draw, s.fade]),
    ...labels.map((l) => l.fade),
    ...overlay.strokes.map((s) => s.draw),
    athleteMove,
    ...(athleteSegments?.map((s) => s.move) ?? []),
    athleteFade,
    ball?.fade,
  ]
  const totalMs = timings.reduce<number>(
    (a, t) => (t ? Math.max(a, t.delayMs + t.durationMs) : a),
    0
  )

  return {
    sport: spec.sport,
    variant,
    frame,
    crop,
    viewBox: `${round(crop.x)} ${round(crop.y)} ${round(crop.w)} ${round(crop.h)}`,
    transform: crop.rotate ? TURN_TRANSFORM : undefined,
    tints,
    field,
    dots,
    route,
    marks,
    labels,
    overlay,
    athlete: {
      visible: variant !== 'finishStrip',
      x: athletePos.x,
      y: athletePos.y,
      r: ATHLETE_R,
      path: athletePath,
      move: athleteMove,
      segments: athleteSegments,
      fade: athleteFade,
      rings: Math.max(0, Math.min(3, options.rings ?? 0)),
    },
    ball,
    totalMs,
  }
}

const round = (n: number) => Math.round(n * 100) / 100
