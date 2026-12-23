/** What ties, laces or rolls: the martial arts belt, the running shoe's lace, the wrestling mat. */
import type { Point } from '../boardInk/geometry'
import { TAU, clamp, easeInOut, flattenPath, lerp, pointAt } from '../boardInk/geometry'
import type { Pen } from '../boardInk/pen'
import { drawShape, rgba } from '../boardInk/pen'
import { SPORT_MARKS } from '../sportMarks'
import {
  blendPoses,
  curveThrough,
  drawCircle,
  drawPath,
  drawPoints,
  drawStrip,
  fillCircle,
  tracePoints,
} from './drawing'
import type { Kit, KitMoment } from './kit'
import { sceneKit } from './kit'
import { brokenShare, easeOutBack, rattle, shareOf, sway } from './motion'
import { bodyPoints, drawProp } from './prop'

/** Two posts with feet, and the rail the jacket hangs on. */
const JACKET_RAIL = ['M-138 0V-190M-151 0H-125', 'M138 0V-190M125 0H151', 'M-146 -182H146'].join('')
const JACKET = 'M-120 -187H120L122 -134L60 -127L66 -14H-66L-60 -127L-122 -134Z'
const JACKET_CUFFS = 'M-111 -186L-113 -135M111 -186L113 -135'
const JACKET_COLLAR = 'M-15 -187Q0 -178 15 -187'
const KNOT = 'M-12 -11H12V11H-12Z'
const KNOT_FOLD = 'M-12 2L12 -5'

/** The left end of the belt, from the hip: tied at the middle, or hanging loose. */
const BELT_TIED: readonly Point[] = [
  [-62, -85],
  [-32, -81],
  [-2, -80],
  [8, -62],
  [17, -43],
  [25, -22],
]
const BELT_TIED_RIGHT = BELT_TIED.map(([x, y]): Point => [-x, y])
const BELT_LOOSE_LEFT: readonly Point[] = [
  [-62, -85],
  [-46, -78],
  [-33, -69],
  [-29, -46],
  [-34, -26],
  [-27, -7],
]
const BELT_LOOSE_RIGHT: readonly Point[] = [
  [62, -85],
  [45, -77],
  [31, -66],
  [25, -50],
  [28, -38],
  [24, -24],
]

/** Martial arts: the belt has come untied and the jacket hangs open. Try again ties it. */
export const untiedBeltKit = sceneKit(306, 206, ({ pen, moment, ink, mark, ground }) => {
  const untied = brokenShare(moment, { breakMs: 760, fixMs: 1150, fixEase: easeInOut })
  const open = clamp(
    brokenShare(moment, {
      breakAt: 420,
      breakMs: 700,
      breakEase: easeInOut,
      fixAt: 520,
      fixMs: 700,
    }),
    -0.1,
    1
  )
  const swing = sway(moment, 760) * untied

  drawPath(pen, JACKET_RAIL, ink, 3.4)
  drawPath(pen, JACKET, ink, 3, ground)
  drawPath(pen, JACKET_CUFFS, ink, 1.7)
  drawLapel(pen, 1, open, ink, ground)
  drawLapel(pen, -1, open, ink, ground)
  drawPath(pen, JACKET_COLLAR, ink, 2.4)

  // the ends swing out and up on their way between tied and loose
  const loose = clamp(untied)
  const detour =
    (side: 1 | -1) =>
    (along: number, halfway: number): Point => [
      side * halfway * along * 26,
      -halfway * along * along * 64,
    ]
  const left = blendPoses(BELT_TIED, BELT_LOOSE_LEFT, loose, detour(1)).map(([x, y], i): Point => [
    x + swing * i * 0.8,
    y,
  ])
  const right = blendPoses(BELT_TIED_RIGHT, BELT_LOOSE_RIGHT, loose, detour(-1)).map(
    ([x, y], i): Point => [x + (i < 4 ? swing * i * 0.7 : 0), y]
  )
  for (const end of [right, left]) {
    drawStrip(pen, curveThrough(end), { width: 13, color: mark, ground, tip: 12 })
  }

  if (untied >= 0.2) return
  const size = Math.max(0.01, easeOutBack(clamp(1 - untied * 5)))
  pen.save()
  pen.translate(0, -80)
  pen.rotate(-0.1)
  pen.scale(size, size)
  drawPath(pen, KNOT, mark, 3, ground)
  drawPath(pen, KNOT_FOLD, mark, 2)
  pen.restore()
})

/** One lapel of the jacket: crossed over the other when closed, hanging straight when open. */
function drawLapel(pen: Pen, side: 1 | -1, open: number, ink: string, ground: string): void {
  const edge: Point[] = [
    [side * -15, -187],
    [side * lerp(17, -24, open), -84],
    [side * lerp(20, -32, open), -14],
  ]
  const widths = [13, 12, 12]
  const inner = edge.map(([x, y], i): Point => [x - side * widths[i], y])
  drawShape(pen, [...edge, ...inner.reverse()], { fill: ground, stroke: ink, width: 2.6 })
}

const SHOE = SPORT_MARKS['track-distance']
const SHOE_SIZE = 2.55

interface ShoeLaces {
  /** Where the middle of the shoe goes, so its sole is on the floor. */
  y: number
  /** The top eyelet, where both ends of the lace come out. */
  eyelet: Point
  ends: readonly { tied: readonly Point[]; loose: readonly Point[] }[]
}

let shoeLaces: ShoeLaces | undefined

function lacesOfShoe(): ShoeLaces {
  if (shoeLaces) return shoeLaces
  const sole = Math.max(...bodyPoints(SHOE).map(([, y]) => y))
  const y = -(sole - 50) * SHOE_SIZE - 2
  const eyelets = SHOE.find((layer) => layer.fine)
  if (!eyelets) throw new Error('The running shoe has no laces to undo')
  const [topX, topY] = flattenPath(eyelets.d)[0].points[0]
  const eyelet: Point = [(topX - 50) * SHOE_SIZE + 4, y + (topY - 50) * SHOE_SIZE]
  /** From the eyelet down to just above the floor. */
  const drop = -eyelet[1] - 3
  const fromEyelet = (points: readonly Point[]) =>
    points.map(([dx, dy]): Point => [eyelet[0] + dx, eyelet[1] + dy])
  shoeLaces = {
    y,
    eyelet,
    ends: [
      {
        // a loop of the bow and its end
        tied: fromEyelet([
          [0, 0],
          [-14, -22],
          [-40, -28],
          [-44, -8],
          [-20, 2],
          [-6, 6],
          [-22, 24],
        ]),
        loose: fromEyelet([
          [0, 0],
          [-14, 16],
          [-22, 40],
          [-34, drop * 0.8],
          [-58, drop],
          [-86, drop - 3],
          [-104, drop - 12],
        ]),
      },
      {
        tied: fromEyelet([
          [0, 0],
          [16, -24],
          [42, -26],
          [44, -6],
          [20, 2],
          [8, 8],
          [26, 24],
        ]),
        loose: fromEyelet([
          [0, 0],
          [14, 14],
          [30, 32],
          [40, drop * 0.78],
          [62, drop - 1],
          [84, drop - 9],
          [92, drop - 1],
        ]),
      },
    ],
  }
  return shoeLaces
}

/** Track distance: the lace is undone. Try again ties a bow. */
export const untiedLaceKit = sceneKit(290, 180, ({ pen, moment, ink, mark, ground }) => {
  const untied = brokenShare(moment, {
    breakMs: 800,
    breakEase: easeInOut,
    fixMs: 1100,
    fixEase: easeInOut,
  })
  const { y, eyelet, ends } = lacesOfShoe()
  drawProp(pen, SHOE, { size: SHOE_SIZE, x: 0, y, turn: 0.045, color: mark, ground })

  const drift = sway(moment, 620) * 1.6 * untied
  for (const { tied, loose } of ends) {
    const lace = curveThrough(
      blendPoses(tied, loose, untied, (along, halfway) => [0, -halfway * along * 26]).map(
        ([x, laceY], i): Point => [x + (i > 1 && i < 5 ? drift : 0), laceY]
      )
    )
    // a gap in the shoe's own lines, so the lace reads as in front of it
    drawPoints(pen, lace.points, ground, 7)
    drawPoints(pen, lace.points, ink, 3.2)
    const beforeTip = pointAt(lace, lace.length - 8)
    const tip = pointAt(lace, lace.length)
    drawPoints(
      pen,
      [
        [beforeTip.x, beforeTip.y],
        [tip.x, tip.y],
      ],
      ink,
      5.4
    )
  }
  // the knot
  if (untied < 0.12) fillCircle(pen, eyelet[0], eyelet[1], 5 * (1 - untied * 8), ink)
})

const MAT_LENGTH = 236
const MAT_DEPTH = 112
/** The mat is seen from the front and a little above: depth runs right and up by this much. */
const DEPTH_RIGHT = 0.42
const DEPTH_UP = 0.46
/** Circles on the mat, seen almost flat. */
const MAT_RINGS = [
  { radius: 46, width: 3 },
  { radius: 13, width: 2.4 },
]

/** How much of the mat still lies flat when it has rolled up. */
const ROLLED_UP = 0.1

/** How much of the mat lies open, 0 to 1. */
function openMat({ ms, fixing, clock, still }: KitMoment): number {
  if (still) return fixing ? 1 : ROLLED_UP
  if (fixing) return lerp(ROLLED_UP, 1, easeInOut(clamp(ms / 1500)))
  const rolled = Math.max(ROLLED_UP, 1 - easeInOut(shareOf(ms, 120, 820)))
  const settle = rattle({ ms, fixing, clock, still }, 900, 260, 70) * 0.035
  // now and then it tries to open again
  const twitch = ms < 2200 ? 0 : Math.max(0, Math.sin(clock / 1300)) ** 8 * 0.05
  return rolled + settle + twitch
}

/** Wrestling: the mat won't lie flat, it rolls back up. Try again kicks it open. */
export const rolledMatKit: Kit = (pen, { width, floor, colors, ground }, moment) => {
  const scale = Math.min(1.12, (width - 40) / 330, (floor - 20) / 250)
  const mark = rgba(colors.mark)
  const open = openMat(moment)
  /** Where the flat part ends and the roll begins. */
  const flatEnd = open * MAT_LENGTH
  const roll = Math.sqrt(Math.max(0, 1 - open)) * 39
  const left = Math.min(0, flatEnd - roll)
  const right = flatEnd + roll + MAT_DEPTH * DEPTH_RIGHT
  const originX = width / 2 - ((left + right) / 2) * scale
  /** A point on the floor, `along` the mat and `deep` into the picture, raised by `up`. */
  const place = (along: number, deep: number, up = 0): Point => [
    originX + (along + deep * DEPTH_RIGHT) * scale,
    floor - 1 - (deep * DEPTH_UP + up) * scale,
  ]

  if (flatEnd > 4) {
    const flat = [place(0, 0), place(flatEnd, 0), place(flatEnd, MAT_DEPTH), place(0, MAT_DEPTH)]
    drawShape(pen, flat, { fill: ground, stroke: mark, width: 3.4 })
    pen.save()
    pen.beginPath()
    tracePoints(pen, flat)
    pen.closePath()
    pen.clip()
    for (const ring of MAT_RINGS) {
      const points = Array.from({ length: 49 }, (_, i) => {
        const angle = (i / 48) * TAU
        return place(
          MAT_LENGTH / 2 + Math.cos(angle) * ring.radius * 1.35,
          MAT_DEPTH / 2 + Math.sin(angle) * ring.radius
        )
      })
      drawPoints(pen, points, mark, ring.width)
    }
    pen.restore()
  }

  if (roll > 2) {
    const near = place(flatEnd, 0, roll)
    const far = place(flatEnd, MAT_DEPTH, roll)
    const radius = roll * scale
    const angle = Math.atan2(far[1] - near[1], far[0] - near[0])
    const sideX = -Math.sin(angle) * radius
    const sideY = Math.cos(angle) * radius
    // the tube, with its far end round
    pen.beginPath()
    pen.moveTo(near[0] + sideX, near[1] + sideY)
    pen.lineTo(far[0] + sideX, far[1] + sideY)
    pen.arc(far[0], far[1], radius, angle + Math.PI / 2, angle - Math.PI / 2, true)
    pen.lineTo(near[0] - sideX, near[1] - sideY)
    pen.closePath()
    pen.fillStyle = ground
    pen.fill()
    pen.strokeStyle = mark
    pen.lineWidth = 3.4
    pen.stroke()
    // its near end, and the layers wound inside
    drawCircle(pen, near[0], near[1], radius, mark, 3.4, ground)
    const turns = Math.max(1, roll / 10)
    const spiral = Array.from({ length: 91 }, (_, i): Point => {
      const inward = i / 90
      const reach = radius * (1 - inward * 0.88)
      const around = Math.PI / 2 + flatEnd / 20 + inward * turns * TAU
      return [near[0] + Math.cos(around) * reach, near[1] + Math.sin(around) * reach]
    })
    drawPoints(pen, spiral, mark, 2.6)
  }

  // the free edge slaps down and blows dust out
  if (!moment.fixing || moment.still) return
  const slap = shareOf(moment.ms, 1450, 380)
  if (slap <= 0 || slap >= 1) return
  for (const [i, deep] of [28, 46, 66].entries()) {
    const [x, y] = place(MAT_LENGTH + 10 + slap * 22, deep, 4 + i * 2)
    pen.beginPath()
    pen.moveTo(x, y)
    pen.quadraticCurveTo(x + 8, y - 7, x + 17, y - 1)
    pen.strokeStyle = rgba(colors.ink, (1 - slap) * 0.9)
    pen.lineWidth = 2.2
    pen.stroke()
  }
}
