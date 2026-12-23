/** Gym and pool-deck gear: the diving board, the rings, a pom, a barbell, a kettlebell. */
import type { Point } from '../boardInk/geometry'
import { TAU, clamp, easeInOut, easeOut, lerp, lineThrough } from '../boardInk/geometry'
import type { Pen } from '../boardInk/pen'
import { rgba } from '../boardInk/pen'
import { SPORT_MARKS } from '../sportMarks'
import {
  blendPoses,
  curveThrough,
  drawCircle,
  drawDust,
  drawPath,
  drawPoints,
  drawStrip,
  outlinePath,
} from './drawing'
import type { KitMoment } from './kit'
import { sceneKit } from './kit'
import { brokenShare, easeOutBack, falling, rattle, shareOf, sway } from './motion'
import { bodyPoints, drawProp, reachBelow } from './prop'

/** Two legs with a brace between them, and a foot under each. */
const DIVING_STAND = 'M-112 0V-116M-44 0V-116M-112 -58H-44M-122 0H-102M-54 0H-34'
/** The board is this many short pieces, stiff up to the stand's front leg. */
const BOARD_PIECES = 46
const BOARD_PIECE = 5.7
const BOARD_STIFF = 16

function boardDroop(moment: KitMoment): number {
  const { ms, fixing, still } = moment
  const droop = brokenShare(moment, {
    breakMs: 900,
    breakEase: easeInOut,
    fixMs: 420,
    fixEase: easeOut,
  })
  const since = ms - (fixing ? 380 : 950)
  if (still || since <= 0) return droop
  return fixing
    ? droop - Math.exp(-since / 480) * Math.sin(since / 62) * 0.2
    : droop + Math.exp(-since / 300) * Math.sin(since / 80) * 0.04
}

/** Diving: no spring left in the board. Try again snaps it straight. */
export const limpBoardKit = sceneKit(300, 160, ({ pen, moment, colors, ink, mark, ground }) => {
  const droop = boardDroop(moment)
  const points: Point[] = [[-134, -124]]
  for (let i = 0; i < BOARD_PIECES; i++) {
    const [x, y] = points[i]
    const angle = droop * 1.5 * clamp((i - BOARD_STIFF) / 30) ** 0.8
    points.push([x + BOARD_PIECE * Math.cos(angle), y + BOARD_PIECE * Math.sin(angle)])
  }
  drawPath(pen, DIVING_STAND, ink, 3.4)
  drawDivingWater(pen, colors.ink, moment)
  drawStrip(pen, lineThrough(points), { width: 12, color: mark, ground, outline: 3.4 })
  // the roller it bends over
  drawCircle(pen, -44, -111, 7, ink, 3, ground)
})

function drawDivingWater(pen: Pen, ink: string, { clock, still }: KitMoment): void {
  for (const [i, alpha] of [0.55, 0.28].entries()) {
    const drift = still ? 0 : (clock / 900) * (i ? 1 : -1)
    const start = -8 + i * 14
    pen.beginPath()
    for (let x = start; x <= 144; x += 5) {
      const y = -24 + i * 13 + Math.sin(x / 11 + drift) * 3
      if (x === start) pen.moveTo(x, y)
      else pen.lineTo(x, y)
    }
    pen.strokeStyle = rgba(ink, alpha)
    pen.lineWidth = 2
    pen.stroke()
  }
}

/** The frame the rings hang from. */
const RINGS_FRAME = 'M-124 0V-206H124V0M-136 0H-112M112 0H136'
const FRAME_TOP = -206
/** How far down the right strap is torn. */
const TEAR_Y = -150
/** The strap below the tear: hanging with its ring, or lying on the floor. The ring end comes last. */
const STRAP_HUNG: readonly Point[] = [
  [46, TEAR_Y],
  [46, -140],
  [46, -130],
  [46, -120],
  [46, -108],
  [46, -97],
]
const STRAP_ON_FLOOR: readonly Point[] = [
  [-28, -4],
  [-14, -15],
  [4, -6],
  [20, -20],
  [38, -33],
]

/** Gymnastics: one strap has gone. Try again hangs the ring back up. */
export const tornStrapKit = sceneKit(290, 214, ({ pen, moment, colors, ink, mark, ground }) => {
  const torn = clamp(brokenShare(moment, { breakMs: 560, fixMs: 1000, fixEase: easeInOut }))
  const swing = sway(moment, 800) * 0.03 + rattle(moment, 150, 900, 190) * 0.09
  drawPath(pen, RINGS_FRAME, ink, 3.4)

  // the ring that still hangs
  pen.save()
  pen.translate(-46, FRAME_TOP)
  pen.rotate(swing)
  drawPath(pen, 'M0 0V108', ink, 3)
  drawRing(pen, 0, 136, mark, ground)
  pen.restore()

  // what is left of the other strap swings from the frame
  const stub = curveThrough([
    [46, FRAME_TOP],
    [46 + torn * 2 + swing * 20 * torn, -188],
    [46 - torn * 4 + swing * 40 * torn, -168],
    [46 + torn * 9 + swing * 50 * torn, TEAR_Y - torn * 5],
  ])
  drawPoints(pen, stub.points, ink, 3)

  // the rest came down with its ring
  const ringX = lerp(46, 74, torn)
  const bounce = Math.abs(rattle(moment, 710, 150, 60)) * 12
  const ringY = lerp(-70, -28.5, torn * torn) - bounce
  const strapEnd: Point = [ringX - Math.sin(torn) * 20, ringY - 27 + torn * 8]
  const fallen = curveThrough(blendPoses(STRAP_HUNG, [...STRAP_ON_FLOOR, strapEnd], torn))
  drawPoints(pen, fallen.points, ink, 3)

  if (torn > 0.05) {
    const frayColor = rgba(colors.ink, torn)
    const [stubX, stubY] = stub.points[stub.points.length - 1]
    const [fallenX, fallenY] = fallen.points[0]
    for (const spread of [-4, 0, 4]) {
      drawPoints(
        pen,
        [
          [stubX, stubY],
          [stubX + spread, stubY + 9],
        ],
        frayColor,
        1.8
      )
      drawPoints(
        pen,
        [
          [fallenX, fallenY],
          [fallenX - 9, fallenY + spread],
        ],
        frayColor,
        1.8
      )
    }
  }
  drawRing(pen, ringX, ringY, mark, ground)
})

function drawRing(pen: Pen, x: number, y: number, mark: string, ground: string): void {
  pen.beginPath()
  pen.arc(x, y, 27, 0, TAU)
  pen.closePath()
  pen.moveTo(x + 19, y)
  pen.arc(x, y, 19, 0, TAU)
  pen.closePath()
  pen.fillStyle = ground
  pen.fill('evenodd')
  drawCircle(pen, x, y, 27, mark, 3.4)
  drawCircle(pen, x, y, 19, mark, 2.6)
}

/** One streamer of the pom, from its handle at 0,0: standing out, and lying in a heap. */
interface Streamer {
  /** The way it points. */
  x: number
  y: number
  /** Where it ends and how it bends when the pom is full. */
  fullEnd: Point
  fullBend: Point
  /** The same when the pom has gone limp. */
  limpEnd: Point
  limpBend: Point
  /** How much later than the others it goes limp. */
  lag: number
  accent: boolean
}

const STREAMERS = 70

/** The same scatter of numbers every time, 0 to 1. */
function scatter(seed: number): () => number {
  let value = seed
  return () => {
    value = (value * 16807) % 2147483647
    return value / 2147483647
  }
}

let pomStreamers: readonly Streamer[] | undefined

function streamersOfPom(): readonly Streamer[] {
  if (pomStreamers) return pomStreamers
  const next = scatter(7)
  pomStreamers = Array.from({ length: STREAMERS }, (_, i): Streamer => {
    // the golden angle, so they spread evenly
    const angle = i * 2.39996 + 0.3
    const x = Math.cos(angle)
    const y = Math.sin(angle)
    const length = 100 * (0.62 + 0.38 * Math.sqrt((i + 1) / STREAMERS)) * (0.92 + next() * 0.14)
    const curl = (next() - 0.5) * 26
    const lag = next() * 0.12
    const middle = 1 - Math.abs(x)
    const limpEnd: Point = [x * (66 + next() * 58), 59 - next() * 9 * middle]
    const limpBend: Point = [(x * 34 + curl * 0.4) * 1.5, -20 - middle * 16 - next() * 14]
    return {
      x,
      y,
      fullEnd: [x * length + curl * 0.3, y * length * 0.98],
      fullBend: [x * length * 0.55 - y * curl, y * length * 0.55 + x * curl],
      limpEnd,
      limpBend,
      lag,
      accent: i % 3 !== 1,
    }
  })
  return pomStreamers
}

/** Cheer: no bounce left in the pom. Try again fluffs it up. */
export const limpPomKit = sceneKit(290, 214, ({ pen, moment, ink, mark, ground }) => {
  const limp = brokenShare(moment, {
    breakAt: 200,
    breakMs: 800,
    breakEase: easeInOut,
    fixMs: 620,
  })
  const handleY = lerp(-104, -62, clamp(limp, -0.1, 1))
  const shimmer = sway(moment, 500)
  for (const streamer of streamersOfPom()) {
    const { x, y, fullEnd, fullBend, limpEnd, limpBend, lag, accent } = streamer
    const share = clamp(limp * (1 + lag) - lag * 0.4, -0.12, 1)
    const flutter = shimmer * (1 - share) * y
    pen.beginPath()
    pen.moveTo(x * 5, handleY + y * 4)
    pen.quadraticCurveTo(
      lerp(fullBend[0], limpBend[0], share) + flutter * 2,
      handleY + lerp(fullBend[1], limpBend[1], share),
      lerp(fullEnd[0], limpEnd[0], share) + flutter * 3,
      Math.min(-2, handleY + lerp(fullEnd[1], limpEnd[1], share))
    )
    pen.strokeStyle = accent ? mark : ink
    pen.lineWidth = 2.5
    pen.stroke()
  }
  drawCircle(pen, 0, handleY, 9, mark, 3, ground)
})

/** Half the height of the big plates, and so how high the bar is. */
const PLATE_RADIUS = 66
const BAR = `M-34 -${PLATE_RADIUS}H226`
const BAR_COLLARS = `M178 -${PLATE_RADIUS + 5}V-${PLATE_RADIUS - 5}M14 -${PLATE_RADIUS + 5}V-${PLATE_RADIUS - 5}`

interface Plate {
  width: number
  height: number
}
const BIG_PLATE: Plate = { width: 19, height: PLATE_RADIUS * 2 }
const SMALL_PLATE: Plate = { width: 13, height: 94 }
/** The right end's plates: on the bar at `x`, then flat on the floor or the other plate. */
const LOOSE_PLATES = [
  { plate: BIG_PLATE, x: 96, fallenX: 84, fallenY: -10, restsOn: 0, lag: 0 },
  { plate: SMALL_PLATE, x: 114, fallenX: 86, fallenY: -27, restsOn: 19, lag: 0.1 },
]

/** Weightlifting: the plates slid off one end. Try again loads the bar. */
export const spilledPlatesKit = sceneKit(310, 150, ({ pen, moment, colors, ink, mark, ground }) => {
  const spilled = brokenShare(moment, { breakMs: 760, fixMs: 1000, fixEase: easeInOut })
  const share = clamp(spilled)
  const drawPlate = ({ width, height }: Plate): void => {
    pen.beginPath()
    pen.roundRect(-width / 2, -height / 2, width, height, 4)
    outlinePath(pen, mark, 3.4, ground)
  }

  // the bar tips down on its empty end, rolling on the plates it still has
  pen.save()
  pen.translate(-96 - share * 22, 0)
  pen.rotate(share * 0.2 + rattle(moment, 910, 160, 55) * 0.02)
  drawPath(pen, BAR, ink, 4.4)
  drawPath(pen, BAR_COLLARS, ink, 4)
  for (const [x, plate] of [
    [0, BIG_PLATE],
    [-18, SMALL_PLATE],
  ] as const) {
    pen.save()
    pen.translate(x, -PLATE_RADIUS)
    drawPlate(plate)
    pen.restore()
  }
  pen.restore()

  // each plate slides off along the bar, then lies down
  for (const { plate, x, fallenX, fallenY, restsOn, lag } of LOOSE_PLATES) {
    const progress = clamp(spilled * 1.15 - lag)
    const slide = clamp(progress / 0.45)
    const fall = clamp((progress - 0.3) / 0.7)
    const turn = (falling(fall) * Math.PI) / 2
    const halfTall = (plate.height / 2) * Math.cos(turn) + (plate.width / 2) * Math.sin(turn)
    pen.save()
    pen.translate(
      lerp(x, fallenX, fall) + Math.sin((slide * Math.PI) / 2) * 22 * (1 - fall),
      Math.min(lerp(-PLATE_RADIUS, fallenY, falling(fall)), -halfTall - restsOn * fall)
    )
    pen.rotate(turn)
    drawPlate(plate)
    pen.restore()
  }
  if (!moment.fixing && !moment.still) {
    drawDust(pen, colors.ink, 146, -8, 1, (moment.ms - 900) / 420)
  }
})

const KETTLEBELL = SPORT_MARKS['general-fitness']
const KETTLEBELL_SIZE = 2.15
/** Lying on its side. */
const KETTLEBELL_DOWN = 1.78
let kettlebellPoints: readonly Point[] | undefined

function kettlebellTurn(moment: KitMoment): number {
  const { ms, fixing, still } = moment
  if (still) return fixing ? 0 : KETTLEBELL_DOWN
  if (fixing) return KETTLEBELL_DOWN * (1 - easeOutBack(shareOf(ms, 150, 950)))
  return KETTLEBELL_DOWN * falling(shareOf(ms, 150, 700)) + rattle(moment, 850, 300, 95) * 0.1
}

/** General fitness: the kettlebell tipped over. Try again stands it up. */
export const tippedKettlebellKit = sceneKit(290, 206, ({ pen, moment, colors, mark, ground }) => {
  kettlebellPoints ??= bodyPoints(KETTLEBELL)
  const turn = kettlebellTurn(moment)
  const x = lerp(-34, 26, clamp(turn / KETTLEBELL_DOWN, -0.1, 1.1))
  drawProp(pen, KETTLEBELL, {
    size: KETTLEBELL_SIZE,
    x,
    y: -reachBelow(kettlebellPoints, turn, KETTLEBELL_SIZE) - 2,
    turn,
    color: mark,
    ground,
  })
  if (!moment.fixing && !moment.still) {
    drawDust(pen, colors.ink, x + 100, -8, 1, (moment.ms - 850) / 420)
  }
})
