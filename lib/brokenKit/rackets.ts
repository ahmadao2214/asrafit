/** Tennis and badminton: popped strings, and a shuttlecock that lost its feathers. */
import type { Point } from '../boardInk/geometry'
import { TAU, clamp, easeOut, lerp } from '../boardInk/geometry'
import type { Pen } from '../boardInk/pen'
import { rgba } from '../boardInk/pen'
import { drawPath, drawPoints, outlinePath } from './drawing'
import type { KitMoment } from './kit'
import { sceneKit } from './kit'
import { brokenShare, rattle, shareOf, sway } from './motion'
import { ballOf, drawProp } from './prop'

/** Half the width and half the height of the strung part of the racket. */
const HEAD_X = 54
const HEAD_Y = 68
const RACKET_THROAT = 'M-14 65L-7 84V124H7V84L14 65'
const RACKET_GRIP = 'M-7 92L7 88M-7 101L7 97M-7 110L7 106M-7 119L7 115'

interface RacketString {
  /** Its place among the strings that run the same way, 0 to 7. */
  order: number
  upright: boolean
  /** How far from the middle of the racket it runs. */
  offset: number
  halfLength: number
  /** Whether the ball broke it: only the strings near the middle. */
  popped: boolean
  /** How far back a popped end springs, as a share of half the string. */
  recoil: number
  /** Which way, and how far, popped ends curl. */
  curl: number
}

const STRINGS: readonly RacketString[] = [true, false].flatMap((upright) =>
  Array.from({ length: 8 }, (_, order): RacketString => {
    const offset = (order - 3.5) * (upright ? 13 : 15.5)
    const [across, along] = upright ? [HEAD_X, HEAD_Y] : [HEAD_Y, HEAD_X]
    const seed = upright ? order : order + 8
    return {
      order,
      upright,
      offset,
      halfLength: along * Math.sqrt(1 - (offset / across) ** 2),
      popped: Math.abs(order - 3.5) < 2,
      recoil: 0.5 + 0.12 * ((seed * 7) % 3),
      curl: (((seed * 5) % 3) - 1) * 9,
    }
  })
)

/** When the ball gets to the racket. */
const HIT_MS = 330

/** Tennis: the ball went through the strings. Try again strings it, one at a time. */
export const poppedStringsKit = sceneKit(290, 214, ({ pen, moment, colors, mark, ground }) => {
  const popped = brokenShare(moment, { breakAt: HIT_MS, breakMs: 260 })
  pen.save()
  pen.translate(-24, -125)
  pen.rotate(0.2 + rattle(moment, HIT_MS, 240, 50) * 0.05)
  drawPath(pen, RACKET_THROAT, mark, 3, ground)
  drawPath(pen, RACKET_GRIP, mark, 1.7)
  pen.beginPath()
  pen.ellipse(0, 0, HEAD_X, HEAD_Y, 0, 0, TAU)
  pen.fillStyle = ground
  pen.fill()
  pen.strokeStyle = rgba(colors.ink, 0.9)
  pen.lineWidth = 1.7
  for (const string of STRINGS) {
    const startsAt = 160 + string.order * 110 + (string.upright ? 0 : 55)
    const loose =
      moment.fixing && !moment.still ? 1 - easeOut(shareOf(moment.ms, startsAt, 300)) : popped
    drawString(pen, string, string.popped ? loose : 0)
  }
  for (const rim of [0, 7]) {
    pen.beginPath()
    pen.ellipse(0, 0, HEAD_X + rim, HEAD_Y + rim, 0, 0, TAU)
    outlinePath(pen, mark, 3.4)
  }
  pen.restore()

  const [x, y] = tennisBallAt(moment)
  drawProp(pen, ballOf('tennis'), {
    size: 0.46,
    x,
    y,
    turn: x / 18,
    color: mark,
    ground,
    outline: 3,
  })
})

/** One string, or its two loose ends curling back from the hole. */
function drawString(pen: Pen, string: RacketString, loose: number): void {
  const { upright, offset, halfLength, recoil, curl } = string
  const place = (along: number): Point => (upright ? [offset, along] : [along, offset])
  if (loose <= 0.01) {
    pen.beginPath()
    pen.moveTo(...place(-halfLength))
    pen.lineTo(...place(halfLength))
    pen.stroke()
    return
  }
  for (const end of [-1, 1]) {
    const reach = lerp(2, halfLength * recoil, loose)
    const bend = curl + end * 5
    const [x, y] = place(end * reach)
    pen.beginPath()
    pen.moveTo(...place(end * halfLength))
    pen.quadraticCurveTo(
      ...place((end * (halfLength + reach)) / 2),
      x + (upright ? bend * loose : 0),
      y + (upright ? 0 : bend * loose) + loose * 3
    )
    if (loose > 0.4) {
      pen.quadraticCurveTo(
        x + (upright ? bend * 1.7 : -end * 5),
        y + (upright ? -end * 6 : bend * 1.7),
        x + (upright ? bend * 1.5 : end * 2),
        y + (upright ? end * 3 : bend * 1.5)
      )
    }
    pen.stroke()
  }
}

/** The ball flies in from the left, goes through the racket and bounces to rest. */
function tennisBallAt({ ms, fixing, still }: KitMoment): Point {
  const restX = 98
  const restY = -19
  if (fixing || still) return [restX, restY]
  if (ms < HIT_MS) {
    const share = ms / HIT_MS
    return [lerp(-190, -20, share), lerp(-196, -132, share)]
  }
  const since = ms - HIT_MS
  const x = lerp(-20, restX, easeOut(clamp(since / 900)))
  const dropMs = 430
  if (since < dropMs) return [x, lerp(-132, restY, (since / dropMs) ** 2)]
  const bouncing = since - dropMs
  const bounce = Math.abs(Math.sin((bouncing / 300) * Math.PI)) * 34 * Math.exp(-bouncing / 260)
  return [x, restY - bounce]
}

const FEATHER = 'M0 0V-108M0 -40C-13 -50 -14 -86 -5 -112C2 -118 12 -108 12 -92C12 -70 9 -50 0 -40'
const FEATHER_BARBS = 'M0 -54L7 -62M0 -68L9 -77M0 -82L8 -91M0 -60L-7 -68M0 -76L-8 -84'
const CORK = 'M-25 -44C-25 -12 -15 -2 0 -2C15 -2 25 -12 25 -44C12 -50 -12 -50 -25 -44Z'
const CORK_BAND = 'M-25 -38C-12 -44 12 -44 25 -38'

interface Feather {
  /** How far it leans when the shuttlecock is whole. */
  lean: number
  /** Seen left to right, 0 to 6. */
  order: number
  /** How much further it leans when broken, if it stays in the cork. */
  droop: number
  /** Where its middle lies on the floor, and turned how far, if it falls out. */
  fallen?: { x: number; y: number; turn: number }
}

/** In drawing order: the outer feathers are behind the middle one. */
const FEATHERS: readonly Feather[] = [
  { order: 0, droop: -0.62 },
  { order: 6, droop: 0, fallen: { x: 92, y: -30, turn: 1.36 } },
  { order: 1, droop: 0, fallen: { x: -88, y: -17, turn: -1.62 } },
  { order: 5, droop: 0.42 },
  { order: 2, droop: -0.2 },
  { order: 4, droop: 0, fallen: { x: 80, y: -17, turn: 1.6 } },
  { order: 3, droop: 0.12 },
].map((feather) => ({ ...feather, lean: (feather.order - 3) * 0.17 }))

/** Badminton: feathers everywhere. Try again puts them back in the cork. */
export const lostFeathersKit = sceneKit(290, 176, ({ pen, moment, ink, mark, ground }) => {
  const broken = clamp(brokenShare(moment, { breakMs: 700, fixMs: 950 }), -0.15, 1)
  for (const { lean, order, droop, fallen } of FEATHERS) {
    const rootX = Math.sin(lean) * 30
    pen.save()
    if (fallen) {
      // it swings from side to side on the way down
      const halfway = Math.sin(broken * Math.PI)
      const swing = halfway * (order < 3 ? -14 : 14) * Math.sin(broken * 9)
      pen.translate(
        lerp(rootX, fallen.x - Math.sin(fallen.turn) * 56, broken) + swing,
        lerp(-42, fallen.y, Math.max(0, broken)) - halfway * 30
      )
      pen.rotate(lerp(lean, fallen.turn, broken))
    } else {
      pen.translate(rootX, -42)
      pen.rotate(lean + broken * droop + sway(moment, 700, order) * 0.012)
    }
    drawPath(pen, FEATHER, mark, 2.5, ground)
    drawPath(pen, FEATHER_BARBS, mark, 1.5)
    pen.restore()
  }
  drawPath(pen, CORK, mark, 3.4, ground)
  drawPath(pen, CORK_BAND, ink, 2.6)
})
