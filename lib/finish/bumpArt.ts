/**
 * The Bump: the athlete's wrapped fist meets the coach's fist, drawn in chalk.
 * Flat cut shapes with hard edges. Each part is drawn once around its own zero
 * point; `bump.ts` says where the parts are at any moment.
 */
import type { Pen } from '../boardInk'
import { skinToneHexes, type SkinTone } from '../exerciseFigure/skinTone'
import type { Scheme } from '../sportTokens'
import { FINISH_COLORS, TURN, blob, polygon, seeded, type Point } from './shapes'

interface BumpColors {
  /** The coach's fist: its shade and its light. Chalk on both boards. */
  coach: readonly [string, string]
  /** The lines between the coach's fingers. */
  coachLine: string
  /** Chalk left on the athlete's knuckles. */
  knuckleChalk: string
}

/** The lines on the athlete's fist: a brown dark enough for every skin tone. */
const SKIN_LINE = '#1b0f0a'

export const BUMP_COLORS: Readonly<Record<Scheme, BumpColors>> = {
  chalkboard: {
    coach: [FINISH_COLORS.chalkboard.ink[1], FINISH_COLORS.chalkboard.ink[0]],
    coachLine: FINISH_COLORS.chalkboard.ground,
    knuckleChalk: FINISH_COLORS.chalkboard.ink[0],
  },
  // Chalk stays chalk on the whiteboard, shaded enough to show on it
  whiteboard: {
    coach: ['#b3a698', '#ddd2c5'],
    coachLine: FINISH_COLORS.whiteboard.ink[0],
    knuckleChalk: '#ffffff',
  },
}

/** How the arms lie: up from the bottom left, down from the top right. */
export const ARM_ANGLE = -0.74

/** Three ragged stars behind the fists, widest across the arms so it isn't hidden by them. */
export function drawBurst(pen: Pen, scheme: Scheme) {
  const star = (
    count: number,
    inner: number,
    outer: number,
    seed: number,
    color: string,
    turn: number
  ) => {
    const random = seeded(seed)
    const points: Point[] = []
    const wedge = TURN / count
    for (let i = 0; i < count; i++) {
      const angle = turn + i * wedge
      const along = Math.abs(Math.cos(angle - ARM_ANGLE))
      const reach = outer * (1 - 0.38 * along) * (0.72 + 0.45 * random())
      const tip = angle + (random() - 0.5) * wedge * 0.4
      points.push(
        [Math.cos(angle - wedge / 2) * inner, Math.sin(angle - wedge / 2) * inner],
        [Math.cos(tip) * reach, Math.sin(tip) * reach]
      )
    }
    polygon(pen, points, color)
  }
  const { ember } = FINISH_COLORS[scheme]
  star(17, 96, 262, 3, ember[0], 0.1)
  star(15, 82, 212, 8, ember[1], 0.3)
  star(13, 66, 158, 14, ember[2], 0)
}

/** A fist from the palm side: four fingers folded in, and the thumb closed over the first two. */
// The forearm runs far past the screen, so a wide window never shows its end.
const ARM: readonly Point[] = [
  [-1500, -96],
  [-360, -78],
  [-200, -60],
  [-110, -46],
  [-60, -50],
  [-40, 0],
  [-60, 52],
  [-110, 46],
  [-200, 62],
  [-360, 82],
  [-1500, 100],
]
const ARM_SHADE: readonly Point[] = [
  [-1500, 44],
  [-340, 36],
  [-190, 26],
  [-110, 20],
  [-50, 20],
  [-60, 50],
  [-110, 46],
  [-200, 62],
  [-360, 82],
  [-1500, 100],
]
const HAND =
  'M -112 -46 C -80 -54 -56 -76 -20 -80 C 0 -82 20 -80 34 -78 L 34 74 C 10 78 -30 76 -54 66 C -76 58 -90 50 -112 46 Z'
const HAND_SHADE = 'M -112 21 C -80 22 -50 50 40 50 L 40 90 L -112 90 Z'
const THUMB =
  'M -112 -46 C -84 -52 -62 -64 -40 -66 C -14 -68 6 -54 26 -40 C 46 -27 56 -10 47 5 C 38 18 20 15 6 7 C -8 0 -20 -8 -32 -8 C -50 -6 -60 14 -112 20 Z'
const THUMB_SHADE = 'M -34 -2 C -18 -16 2 -2 18 2 C 32 5 44 0 54 -12 L 62 30 L -34 30 Z'
/** Open at the wrist, so the thumb runs into the arm without a line across it. */
const THUMB_EDGE =
  'M -46 -66 C -14 -68 6 -54 26 -40 C 46 -27 56 -10 47 5 C 38 18 20 15 6 7 C -8 0 -20 -8 -32 -8 C -42 -7 -48 -2 -54 4'
const WRAP =
  'M -176 -66 C -140 -58 -108 -57 -82 -61 C -74 -30 -74 30 -82 62 C -108 55 -140 58 -176 68 C -168 24 -168 -24 -176 -66 Z'
const WRAP_SHADE = 'M -190 24 C -130 20 -100 20 -60 22 L -60 90 L -190 90 Z'
const WRAP_TURNS = [-150, -126, -102]
/** Little finger first: top edge, height, and how far the knuckle reaches. */
const FINGERS = [
  [38, 36, 80],
  [0, 40, 89],
  [-40, 41, 93],
  [-81, 42, 87],
] as const

interface FistPaint {
  light: string
  shade: string
  line: string
  /** The hand wrap, light then shaded. The coach wears none. */
  wrap?: readonly [string, string]
}

/** Traces a path of M, L, C and Z with a space between everything. */
function trace(pen: Pen, d: string) {
  const parts = d.split(' ')
  pen.beginPath()
  for (let i = 0; i < parts.length;) {
    const command = parts[i++]
    if (command === 'Z') {
      pen.closePath()
      continue
    }
    const n = parts.slice(i, (i += command === 'C' ? 6 : 2)).map(Number)
    if (command === 'M') pen.moveTo(n[0], n[1])
    else if (command === 'L') pen.lineTo(n[0], n[1])
    else pen.bezierCurveTo(n[0], n[1], n[2], n[3], n[4], n[5])
  }
}

function fill(pen: Pen, d: string, color: string) {
  pen.fillStyle = color
  trace(pen, d)
  pen.fill()
}

function stroke(pen: Pen, d: string, width: number, color: string) {
  pen.strokeStyle = color
  pen.lineWidth = width
  trace(pen, d)
  pen.stroke()
}

function shadeInside(pen: Pen, shape: string, shades: readonly string[], color: string) {
  pen.save()
  trace(pen, shape)
  pen.clip()
  for (const d of shades) fill(pen, d, color)
  pen.restore()
}

/** A fist pointing right. Its knuckles touch at x = 0. */
function drawFist(pen: Pen, { light, shade, line, wrap }: FistPaint) {
  pen.save()
  pen.translate(-92, 0)
  blob(pen, ARM, light)
  blob(pen, ARM_SHADE, shade)
  fill(pen, HAND, light)
  shadeInside(pen, HAND, [HAND_SHADE], shade)
  for (const [top, height, reach] of FINGERS) {
    const [bottom, middle, r] = [top + height, top + height / 2, height * 0.3]
    const finger = `M 10 ${top} L ${reach - r} ${top} C ${reach - 3} ${top} ${reach} ${top + 3} ${reach} ${top + r} L ${reach} ${bottom - r} C ${reach} ${bottom - 3} ${reach - 3} ${bottom} ${reach - r} ${bottom} L 10 ${bottom} C -3 ${bottom} -8 ${bottom - 6} -8 ${middle} C -8 ${top + 6} -3 ${top} 10 ${top} Z`
    const knuckle = `M ${reach - 13} ${top - 4} C ${reach - 7} ${top + height * 0.4} ${reach - 7} ${top + height * 0.6} ${reach - 13} ${bottom + 4} L ${reach + 8} ${bottom + 4} L ${reach + 8} ${top - 4} Z`
    const under = `M -10 ${top + height * 0.76} L ${reach + 4} ${top + height * 0.76} L ${reach + 4} ${bottom + 4} L -10 ${bottom + 4} Z`
    fill(pen, finger, light)
    shadeInside(pen, finger, [knuckle, under], shade)
    stroke(pen, finger, 4, line)
  }
  fill(pen, THUMB, light)
  shadeInside(pen, THUMB, [THUMB_SHADE], shade)
  stroke(pen, THUMB_EDGE, 4.4, line)
  if (wrap) {
    fill(pen, WRAP, wrap[0])
    shadeInside(pen, WRAP, [WRAP_SHADE], wrap[1])
    for (const x of WRAP_TURNS) stroke(pen, `M ${x + 5} -53 L ${x - 3} 0 L ${x + 4} 53`, 3.2, line)
  }
  pen.restore()
}

/** The same hand turned over, so the thumb is on the side it would be. */
export function drawCoachFist(pen: Pen, scheme: Scheme) {
  const { coach, coachLine } = BUMP_COLORS[scheme]
  pen.save()
  pen.scale(1, -1)
  drawFist(pen, { light: coach[1], shade: coach[0], line: coachLine })
  pen.restore()
}

export function drawAthleteFist(pen: Pen, scheme: Scheme, tone: SkinTone) {
  const [shade, light] = skinToneHexes(tone)
  const { ember } = FINISH_COLORS[scheme]
  drawFist(pen, { light, shade, line: SKIN_LINE, wrap: [ember[1], ember[0]] })
}

/** Chalk rubbed onto the athlete's knuckles: `amount` is 0.6 after one bump, 1 after two. */
export function drawKnuckleChalk(pen: Pen, scheme: Scheme, amount: number) {
  if (amount <= 0) return
  const random = seeded(6)
  pen.save()
  pen.translate(-92, 0)
  for (const [top, height, reach] of FINGERS) {
    for (let k = 0; k < 17; k++) {
      const inward = random() * random()
      const size = (2.2 + 4.6 * random()) * (1 - inward * 0.6) * amount
      const x = reach - 3 - inward * 46
      const y = top + 4 + (height - 8) * random()
      if (size < 0.5) continue
      const patch: Point[] = []
      for (let j = 0; j < 5; j++) {
        const angle = j * 1.257 + random()
        const r = size * (0.6 + 0.5 * random())
        patch.push([
          Math.min(reach - 1, x + Math.cos(angle) * r),
          Math.max(top + 1, Math.min(top + height - 1, y + Math.sin(angle) * r)),
        ])
      }
      polygon(pen, patch, BUMP_COLORS[scheme].knuckleChalk)
    }
  }
  pen.restore()
}
