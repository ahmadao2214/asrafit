/**
 * The two fists of the Bump, seen from the palm side: four fingers folded in and the thumb closed
 * over the first two. Azhar approved this drawing on December 24, 2026. The app still draws its
 * first version (lib/bump/art.ts); once it takes this one, import it from there and delete this.
 */
import { BOARD_INK, rgba, type Pen } from '../../lib/boardInk'
import { BUMP_COLORS } from '../../lib/bump'
import { skinToneHexes, type SkinTone } from '../../lib/exerciseFigure/skinTone'
import { DEFAULT_SPORT, sportTheme, type Scheme } from '../../lib/sportTokens'

/** The lines on the athlete's fist: a brown dark enough for every skin tone. */
const SKIN_LINE = '#1b0f0a'

type Point = readonly [number, number]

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

/** A closed shape that rounds every corner it is given. */
function blob(pen: Pen, points: readonly Point[], color: string) {
  const middle = (a: Point, b: Point): Point => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
  pen.fillStyle = color
  pen.beginPath()
  pen.moveTo(...middle(points[points.length - 1], points[0]))
  points.forEach((point, i) =>
    pen.quadraticCurveTo(...point, ...middle(point, points[(i + 1) % points.length]))
  )
  pen.closePath()
  pen.fill()
}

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

/** The same hand. The caller flips it top to bottom, or the coach's thumb is on the wrong side. */
export function drawCoachFist(pen: Pen, scheme: Scheme) {
  const { coach, coachLine } = BUMP_COLORS[scheme]
  drawFist(pen, { light: coach[1], shade: coach[0], line: coachLine })
}

export function drawAthleteFist(pen: Pen, scheme: Scheme, tone: SkinTone) {
  const [shade, light] = skinToneHexes(tone)
  const { ember } = BUMP_COLORS[scheme]
  drawFist(pen, { light, shade, line: SKIN_LINE, wrap: [ember[1], ember[0]] })
}
