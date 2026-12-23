/** Bats and sticks: snapped in two, the head off, the grip unwound. */
import type { Point } from '../boardInk/geometry'
import { clamp, easeInOut, flattenPath, lerp, mapLine } from '../boardInk/geometry'
import type { Pen } from '../boardInk/pen'
import { drawShape } from '../boardInk/pen'
import { SPORT_MARKS } from '../sportMarks'
import {
  curveThrough,
  drawCircle,
  drawDust,
  drawPath,
  drawPoints,
  drawStrip,
  fillPath,
} from './drawing'
import { sceneKit } from './kit'
import { brokenShare, rattle, sway } from './motion'
import { ballOf, drawProp } from './prop'

/** The top half of something long that snapped goes over; Try again swings it back on. */
function drawFallen(
  pen: Pen,
  broken: number,
  { from, to, turn }: { from: Point; to: Point; turn: number },
  draw: () => void
): void {
  const share = clamp(broken)
  pen.save()
  pen.translate(
    lerp(from[0], to[0], clamp(broken, -0.1, 1)),
    lerp(from[1], to[1], share ** 1.4) - Math.sin(Math.PI * share) * 26
  )
  pen.rotate(turn * broken)
  draw()
  pen.restore()
}

/** Close enough to whole for the tape to go round the break. */
const MENDED = 0.02

const BAT_BARREL =
  'M-19 -10C-19 -2 19 -2 19 -10C22 -52 13 -76 10 -109L6 -103L3 -115L-2 -101L-6 -113L-10 -104C-13 -76 -22 -52 -19 -10Z'
const BAT_SHINE = 'M-11 -30C-13 -48 -10 -62 -7 -76'
const BAT_HANDLE =
  'M-10 50L-6 41L-2 53L3 39L6 51L10 45C8 26 6 10 6 -34C6 -37 11 -37 11 -41C11 -46 -11 -46 -11 -41C-11 -37 -6 -37 -6 -34C-6 10 -8 26 -10 50Z'
const BAT_GRIP = 'M-6 -26L6 -31M-6 -17L6 -22M-6 -8L6 -13M-6 1L6 -4M-6 10L6 5'
const BAT_TAPE = 'M-32 -96L-4 -96L-6 -120L-30 -120Z'
const BAT_TAPE_TURNS = 'M-31 -102L-5 -106M-30 -110L-6 -114'

/** Baseball: the bat snapped. Try again tapes it. */
export const snappedBatKit = sceneKit(290, 212, ({ pen, moment, colors, ink, mark, ground }) => {
  const broken = brokenShare(moment, { breakMs: 700, fixMs: 900 })
  drawProp(pen, ballOf('baseball'), {
    size: 0.72,
    x: -88,
    y: -28,
    turn: -(1 - clamp(broken)) * 2,
    color: mark,
    ground,
    outline: 3,
  })
  // the bat stands on its barrel, with the handle at the top
  pen.save()
  pen.translate(-18, 0)
  drawPath(pen, BAT_BARREL, mark, 3.4, ground)
  drawPath(pen, BAT_SHINE, mark, 2)
  pen.restore()
  const turn = 1.72 + rattle(moment, 850, 150, 55) * 0.05
  drawFallen(pen, broken, { from: [-18, -154], to: [84, -14], turn }, () => {
    drawPath(pen, BAT_HANDLE, mark, 3.4, ground)
    drawPath(pen, BAT_GRIP, mark, 1.8)
  })
  if (Math.abs(broken) < MENDED) {
    drawPath(pen, BAT_TAPE, ink, 2.6, ground)
    drawPath(pen, BAT_TAPE_TURNS, ink, 1.8)
  }
  if (!moment.fixing && !moment.still) {
    drawDust(pen, colors.ink, 140, -8, 1, (moment.ms - 850) / 420)
  }
})

const STICK_BLADE =
  'M-78 -8C-79 -16 -74 -22 -66 -22L-20 -23L25 -92L28 -101L31 -94L37 -99L36 -88L-6 -6C-8 -2 -12 -1 -17 -1H-70C-75 -1 -78 -3 -78 -8Z'
const STICK_BLADE_TAPE = 'M-64 -21L-68 -2M-53 -22L-57 -2M-42 -22L-46 -2M-31 -22L-35 -2'
const STICK_SHAFT = 'M-34 58L-31 49L-28 56L-22 51L-23 62L41 -40L30 -47Z'
const STICK_GRIP = 'M35 -31L24 -38M29 -21L18 -28M23 -11L12 -18'
const STICK_TAPE = 'M16 -80L30 -71L46 -96L31 -106Z'
const STICK_TAPE_TURNS = 'M21 -88L35 -79M26 -97L40 -87'

/** Ice hockey: the stick snapped. Try again tapes it. */
export const snappedStickKit = sceneKit(300, 210, ({ pen, moment, colors, ink, mark, ground }) => {
  const broken = brokenShare(moment, { breakMs: 700, fixMs: 900 })
  // the puck
  drawProp(pen, SPORT_MARKS['ice-hockey'], {
    size: 0.52,
    x: -116,
    y: -19,
    color: mark,
    ground,
    outline: 3,
  })
  drawPath(pen, STICK_BLADE, mark, 3.4, ground)
  drawPath(pen, STICK_BLADE_TAPE, mark, 1.9)
  const turn = 1.02 + rattle(moment, 850, 150, 55) * 0.04
  drawFallen(pen, broken, { from: [62, -150], to: [74, -10], turn }, () => {
    drawPath(pen, STICK_SHAFT, mark, 3.4, ground)
    drawPath(pen, STICK_GRIP, mark, 1.8)
  })
  if (Math.abs(broken) < MENDED) {
    drawPath(pen, STICK_TAPE, ink, 2.6, ground)
    drawPath(pen, STICK_TAPE_TURNS, ink, 1.8)
  }
  if (!moment.fixing && !moment.still) {
    drawDust(pen, colors.ink, 138, -8, 1, (moment.ms - 850) / 420)
  }
})

const LACROSSE_SHAFT = 'M-49 -1V-92H-35V-1Z'
const LACROSSE_TAPE = 'M-49 -14L-35 -19M-49 -24L-35 -29M-49 -34L-35 -39M-49 -44L-35 -49'
const LACROSSE_HEAD = 'M-10 52V36C-14 20 -42 6 -44 -24C-45 -62 45 -62 44 -24C42 6 14 20 10 36V52Z'
/** The mesh in the head: lines both ways, 15 apart. The head cuts them to shape. */
const LACROSSE_MESH = Array.from({ length: 15 }, (_, i) => {
  const x = (i - 7) * 15
  return `M${x - 60} -60L${x + 60} 60M${x + 60} -60L${x - 60} 60`
}).join('')
/** Below the mesh, where the head narrows to its socket. */
const LACROSSE_SOCKET = 'M-20 36H20V60H-20Z'
const LACROSSE_THROAT = 'M-14 34H14'

/** Lacrosse: the head came off the shaft. Try again puts it back. */
export const headOffKit = sceneKit(290, 212, ({ pen, moment, colors, ink, mark, ground }) => {
  const broken = brokenShare(moment, { breakMs: 760, fixMs: 950 })
  drawPath(pen, LACROSSE_SHAFT, ink, 3.2, ground)
  drawPath(pen, LACROSSE_TAPE, ink, 1.8)
  const turn = 1.86 + rattle(moment, 910, 190, 60) * 0.07
  drawFallen(pen, broken, { from: [-42, -140], to: [52, -50], turn }, () => {
    fillPath(pen, LACROSSE_HEAD, ground)
    pen.save()
    pen.svgPath(LACROSSE_HEAD)
    pen.clip()
    drawPath(pen, LACROSSE_MESH, ink, 1.6)
    fillPath(pen, LACROSSE_SOCKET, ground)
    pen.restore()
    drawPath(pen, LACROSSE_HEAD, mark, 3.4)
    drawPath(pen, LACROSSE_THROAT, mark, 2.4)
  })
  // the ball
  drawCircle(pen, -104, -14, 13, mark, 3.2, ground)
  if (!moment.fixing && !moment.still) {
    drawDust(pen, colors.ink, 108, -8, 1, (moment.ms - 910) / 420)
  }
})

const WRAPS = 10
const FIELD_STICK_SIZE = 2.28
const FIELD_STICK_X = -24

interface GrippedStick {
  outline: readonly Point[]
  /** One line across the handle per turn of the grip, from the bottom of the grip up. */
  wraps: readonly (readonly [Point, Point])[]
  /** Where the grip hangs from when no turn is left on the handle. */
  bottom: Point
}

let fieldStick: GrippedStick | undefined

function grippedStick(): GrippedStick {
  if (fieldStick) return fieldStick
  const [body] = flattenPath(SPORT_MARKS['field-hockey'][0].d)
  const lowest = Math.max(...body.points.map(([, y]) => y))
  const outline = mapLine(body, (x, y) => [
    FIELD_STICK_X + (x - 50) * FIELD_STICK_SIZE,
    (y - lowest) * FIELD_STICK_SIZE - 1,
  ]).points
  // the handle runs from the top of the stick down along this direction
  const top = outline.reduce((highest, point) => (point[1] < highest[1] ? point : highest))
  const down: Point = [-0.41, 0.912]
  /** Where a line straight across the handle, `along` from the top, meets the outline: left, right. */
  const edgesAt = (along: number): readonly [Point, Point] => {
    const middle: Point = [top[0] + down[0] * along, top[1] + down[1] * along]
    const beyond = ([x, y]: Point) => (x - middle[0]) * down[0] + (y - middle[1]) * down[1]
    const crossings: Point[] = []
    for (let i = 1; i < outline.length; i++) {
      const from = outline[i - 1]
      const to = outline[i]
      const before = beyond(from)
      const after = beyond(to)
      if (before * after > 0 || before === after) continue
      const share = before / (before - after)
      crossings.push([lerp(from[0], to[0], share), lerp(from[1], to[1], share)])
    }
    crossings.sort((a, b) => a[0] - b[0])
    return [crossings[0], crossings[1] ?? crossings[0]]
  }
  const wraps = Array.from({ length: WRAPS }, (_, i): readonly [Point, Point] => {
    const along = 84 - i * 7.4
    return [edgesAt(along + 4)[0], edgesAt(along - 1)[1]]
  })
  fieldStick = { outline, wraps, bottom: edgesAt(84)[1] }
  return fieldStick
}

/** Field hockey: the grip has unwound. Try again wraps it back on. */
export const looseGripKit = sceneKit(290, 212, ({ pen, moment, ink, mark, ground }) => {
  const loose = brokenShare(moment, {
    breakMs: 950,
    breakEase: easeInOut,
    fixMs: 1500,
    fixEase: easeInOut,
  })
  const { outline, wraps, bottom } = grippedStick()
  drawProp(pen, ballOf('field-hockey'), {
    size: 0.4,
    x: 86,
    y: -16,
    color: mark,
    ground,
    outline: 3,
  })
  drawShape(pen, outline, { fill: ground, stroke: mark, width: 3.4 })

  const wrapped = Math.min(WRAPS, Math.ceil((1 - loose) * WRAPS))
  for (let i = 0; i < wrapped; i++) drawPoints(pen, wraps[i], ink, 2.4)
  if (loose <= 0.02) return

  // the rest of the grip hangs from the last turn down to the floor
  const [x, y] = wrapped ? wraps[wrapped - 1][1] : bottom
  const drop = -y - 8
  const drift = sway(moment, 640) * 3 * loose
  const tail = curveThrough([
    [x, y],
    [x + 10 * loose, y + drop * 0.24 * loose],
    [x + 27 * loose + drift, y + drop * 0.5 * loose],
    [x + 12 * loose + drift, y + drop * 0.72 * loose],
    [x + 30 * loose, y + drop * 0.93 * loose],
    [x + 52 * loose, y + drop * loose],
    [x + 46 * loose, y + (drop - 15) * loose],
  ])
  drawStrip(pen, tail, {
    width: 6.5 * Math.min(1, loose * 3),
    color: ink,
    ground,
    outline: 2.2,
  })
})
