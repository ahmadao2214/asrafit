/**
 * The Bump: the athlete's wrapped fist meets the coach's fist, drawn in chalk.
 * Flat cut shapes with hard edges. Each part is drawn once around its own zero
 * point; `lib/bump/play.ts` says where the parts are at any moment.
 */
import { BOARD_INK, rgba, type Pen } from '../boardInk'
import { skinToneHexes, type SkinTone } from '../exerciseFigure/skinTone'
import { sportTheme, DEFAULT_SPORT, type Scheme } from '../sportTokens'

type Point = readonly [number, number]

interface BumpColors {
  /** Ember in three strengths, dark to light. The middle one is the wrap. */
  ember: readonly [string, string, string]
  /** The coach's fist: its shade and its light. Chalk on both boards. */
  coach: readonly [string, string]
  /** The lines between the coach's fingers. */
  coachLine: string
  /** Chalk left on the athlete's knuckles. */
  knuckleChalk: string
  /** Chalk in the air: the light grains and the shaded ones. */
  dust: readonly [string, string]
}

/** The lines on the athlete's fist: a brown dark enough for every skin tone. */
const SKIN_LINE = '#1b0f0a'

export const BUMP_COLORS: Readonly<Record<Scheme, BumpColors>> = {
  chalkboard: {
    ember: ['#c5360f', rgba(BOARD_INK.chalkboard.mark), '#fca48d'],
    coach: ['#b9b0a5', rgba(BOARD_INK.chalkboard.ink)],
    coachLine: sportTheme(DEFAULT_SPORT, 'chalkboard').instrumentBackground.hex,
    knuckleChalk: rgba(BOARD_INK.chalkboard.ink),
    dust: [rgba(BOARD_INK.chalkboard.ink), '#b9b0a5'],
  },
  // Chalk stays chalk on the whiteboard, shaded enough to show on it
  whiteboard: {
    ember: ['#a02a0a', '#cf3d14', '#f59a78'],
    coach: ['#b3a698', '#ddd2c5'],
    coachLine: rgba(BOARD_INK.whiteboard.ink),
    knuckleChalk: '#ffffff',
    dust: ['#d9cdbf', '#a89b8d'],
  },
}

/** The same numbers every time for the same seed, each from 0 up to 1. */
export function seeded(seed: number): () => number {
  let s = Math.imul(seed ^ 2654435769, 2654435761) >>> 0
  const next = () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0
    return s / 4294967296
  }
  next()
  next()
  return next
}

/** How the arms lie: up from the bottom left, down from the top right. */
export const ARM_ANGLE = -0.74

const TURN = Math.PI * 2

function polygon(pen: Pen, points: readonly Point[], color: string) {
  pen.fillStyle = color
  pen.beginPath()
  points.forEach(([x, y], i) => (i ? pen.lineTo(x, y) : pen.moveTo(x, y)))
  pen.closePath()
  pen.fill()
}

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

function line(pen: Pen, points: readonly Point[], width: number, color: string) {
  pen.strokeStyle = color
  pen.lineWidth = width
  pen.beginPath()
  points.forEach(([x, y], i) => (i ? pen.lineTo(x, y) : pen.moveTo(x, y)))
  pen.stroke()
}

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
  const { ember } = BUMP_COLORS[scheme]
  star(17, 96, 262, 3, ember[0], 0.1)
  star(15, 82, 212, 8, ember[1], 0.3)
  star(13, 66, 158, 14, ember[2], 0)
}

/** The four fingers, little one last: top edge, height, and how far the knuckle reaches. */
const FINGERS = [
  [-78, 40, 84],
  [-38, 41, 92],
  [3, 39, 89],
  [42, 34, 78],
] as const

function fingerPath(pen: Pen, [top, height, reach]: (typeof FINGERS)[number]) {
  const [left, bottom, r] = [-10, top + height, 17]
  pen.moveTo(left + 4, top)
  pen.lineTo(reach - r, top)
  pen.quadraticCurveTo(reach, top, reach, top + r)
  pen.lineTo(reach, bottom - r)
  pen.quadraticCurveTo(reach, bottom, reach - r, bottom)
  pen.lineTo(left + 4, bottom)
  pen.quadraticCurveTo(left, bottom, left, bottom - 4)
  pen.lineTo(left, top + 4)
  pen.quadraticCurveTo(left, top, left + 4, top)
  pen.closePath()
}

interface FistPaint {
  light: string
  shade: string
  line: string
  /** The hand wrap, light then shaded. The coach wears none. */
  wrap?: readonly [string, string]
}

/** A fist pointing right. Its knuckles touch at x = 0. */
function drawFist(pen: Pen, { light, shade, line: ink, wrap }: FistPaint) {
  pen.save()
  pen.translate(-92, 0)
  // The forearm runs far past the screen, so a wide window never shows its end
  // prettier-ignore
  blob(pen, [[-1500, -96], [-360, -78], [-200, -60], [-110, -46], [-60, -50], [-40, 0], [-60, 52], [-110, 46], [-200, 62], [-360, 82], [-1500, 100]], light)
  // prettier-ignore
  blob(pen, [[-1500, 44], [-340, 36], [-190, 26], [-110, 20], [-50, 20], [-60, 50], [-110, 46], [-200, 62], [-360, 82], [-1500, 100]], shade)
  if (wrap) {
    // prettier-ignore
    blob(pen, [[-172, -60], [-120, -51], [-62, -54], [-54, 0], [-62, 55], [-120, 50], [-172, 62], [-164, 0]], wrap[0])
    // prettier-ignore
    blob(pen, [[-170, 24], [-120, 20], [-60, 20], [-62, 55], [-120, 50], [-172, 62]], wrap[1])
    for (const x of [-146, -119, -92]) {
      // prettier-ignore
      line(pen, [[x + 5, -51], [x - 3, 0], [x + 4, 52]], 3.2, ink)
    }
  }
  // The back of the hand, then the fingers, in one color so they read as one mass
  // prettier-ignore
  blob(pen, [[-78, -46], [-58, -66], [-20, -80], [30, -80], [50, -40], [50, 40], [34, 78], [-14, 82], [-52, 70], [-78, 48]], light)
  for (const finger of FINGERS) {
    const [top, height, reach] = finger
    pen.save()
    pen.beginPath()
    fingerPath(pen, finger)
    pen.clip()
    // Lit from above, with the knuckle side turned away
    const block = (x: number, y: number, w: number, h: number, color: string) =>
      polygon(
        pen,
        // prettier-ignore
        [[x, y], [x + w, y], [x + w, y + h], [x, y + h]],
        color
      )
    block(-12, top - 2, reach + 14, height + 4, light)
    block(6, top + height * 0.68, reach, height * 0.34, shade)
    block(reach - 15, top - 2, 20, height + 4, shade)
    pen.restore()
  }
  // prettier-ignore
  blob(pen, [[-78, 44], [-46, 46], [-14, 62], [14, 60], [34, 78], [-14, 82], [-52, 70]], shade)
  for (const i of [1, 2, 3]) {
    const [y, , reach] = FINGERS[i]
    // prettier-ignore
    line(pen, [[4, y], [Math.min(reach, FINGERS[i - 1][2]) - 5, y]], 4.2, ink)
  }
  // Fingertips tucked into the palm
  pen.strokeStyle = ink
  pen.lineWidth = 4.2
  for (const [y, height] of FINGERS) {
    pen.beginPath()
    pen.moveTo(6, y + 3)
    pen.quadraticCurveTo(-10, y + height / 2, 6, y + height - 3)
    pen.stroke()
  }
  drawThumb(pen, light, shade, ink)
  pen.restore()
}

function drawThumb(pen: Pen, light: string, shade: string, ink: string) {
  const outline = () => {
    pen.beginPath()
    pen.moveTo(-14, -30)
    pen.quadraticCurveTo(40, -34, 72, -26)
    pen.quadraticCurveTo(98, -20, 98, -1)
    pen.quadraticCurveTo(97, 20, 72, 22)
    pen.quadraticCurveTo(40, 20, -6, 34)
    pen.closePath()
  }
  pen.save()
  pen.translate(-46, 52)
  pen.rotate(-1.02)
  pen.fillStyle = light
  outline()
  pen.fill()
  pen.save()
  outline()
  pen.clip()
  pen.fillStyle = shade
  pen.beginPath()
  pen.moveTo(-20, 14)
  pen.quadraticCurveTo(40, 2, 110, 6)
  pen.lineTo(110, 50)
  pen.lineTo(-20, 50)
  pen.closePath()
  pen.fill()
  pen.restore()
  pen.strokeStyle = ink
  pen.lineWidth = 4.2
  pen.beginPath()
  pen.moveTo(2, -31)
  pen.quadraticCurveTo(44, -33, 72, -26)
  pen.quadraticCurveTo(98, -20, 98, -1)
  pen.quadraticCurveTo(97, 20, 72, 22)
  pen.quadraticCurveTo(48, 21, 22, 26)
  pen.stroke()
  // The nail
  pen.beginPath()
  pen.moveTo(42, -28)
  pen.quadraticCurveTo(49, -18, 46, -8)
  pen.stroke()
  pen.restore()
}

export function drawCoachFist(pen: Pen, scheme: Scheme) {
  const { coach, coachLine } = BUMP_COLORS[scheme]
  drawFist(pen, { light: coach[1], shade: coach[0], line: coachLine })
}

export function drawAthleteFist(pen: Pen, scheme: Scheme, tone: SkinTone) {
  const [shade, light] = skinToneHexes(tone)
  const { ember } = BUMP_COLORS[scheme]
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
