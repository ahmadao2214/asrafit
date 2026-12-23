/** Balls that break some other way than going flat: split, cracked, unstitched, off the tee. */
import type { Line, Point } from '../boardInk/geometry'
import {
  TAU,
  clamp,
  easeInOut,
  easeOut,
  flattenPath,
  lerp,
  mapLine,
  pointAt,
  svgPath,
} from '../boardInk/geometry'
import { rgba } from '../boardInk/pen'
import { SPORT_MARKS } from '../sportMarks'
import { curveThrough, drawPath, drawPoints, outlinePath } from './drawing'
import { sceneKit } from './kit'
import { brokenShare, easeOutBack, rattle, shareOf, sway } from './motion'
import { ballOf, drawProp, pathsOf } from './prop'

/** The racquetball mark without its last layer, the ball: the ball is what broke. */
const RACQUET = SPORT_MARKS.racquetball.slice(0, -1)

/** Racquetball: the ball has split in half. Try again claps it shut. */
export const splitBallKit = sceneKit(290, 214, ({ pen, moment, ink, mark, ground }) => {
  const radius = 56
  const broken = brokenShare(moment, { breakMs: 560, breakEase: easeOut, fixMs: 900 })
  const apart = clamp(broken, -0.05, 1.1)
  const open = clamp(apart)
  const rock = apart > 0.5 ? rattle(moment, 560, 420, 120) * 0.24 : 0

  drawProp(pen, RACQUET, { size: 2.1, x: -4, y: -90, color: ink, ground, outline: 2.6 })
  for (const side of [-1, 1]) {
    pen.save()
    pen.translate(side * apart * (radius + 16), -radius)
    pen.rotate(side * ((Math.PI / 2) * (1 - apart) + rock))
    // the bowl of the half
    pen.beginPath()
    pen.arc(0, 0, radius, 0, Math.PI)
    outlinePath(pen, mark, 3.4, ground)
    // its rim, a line until the half tips open
    pen.beginPath()
    pen.ellipse(0, 0, radius, Math.max(0.01, 15 * open), 0, 0, TAU)
    outlinePath(pen, mark, open < 0.05 ? 2.3 : 3.2, ground)
    // the wall's inner edge
    if (open > 0.2) {
      pen.beginPath()
      pen.ellipse(0, 2, radius - 7, 10 * open, 0, 0, TAU)
      outlinePath(pen, mark, 1.8)
    }
    pen.restore()
  }
})

/** The crack through the pickleball, top to bottom, on the mark's grid. */
const CRACK: readonly Point[] = [
  [50, 12.4],
  [45, 20],
  [54, 30],
  [44, 41],
  [53, 52],
  [46, 62],
  [51, 72],
  [50, 87.4],
]
const CRACK_PATH = svgPath(CRACK)
/** Everything to the left and to the right of the crack. */
const CRACK_SIDES = ([-1, 1] as const).map((side) => ({
  side,
  area: svgPath([...CRACK, [50, 95], [50 + side * 60, 95], [50 + side * 60, 5], [50, 5]], true),
}))
/** The halves hang together at the bottom of the ball. */
const CRACK_HINGE: Point = [50, 88]

/** Pickleball: cracked right through. Try again closes the crack. */
export const crackedBallKit = sceneKit(290, 206, ({ pen, moment, colors, mark, ground }) => {
  const size = 2.1
  const { ms, fixing, still } = moment
  const broken = brokenShare(moment, { breakMs: 240, breakEase: easeOut, fixMs: 760 })
  const shake = rattle(moment, 150, 200, 34) * 5

  for (const { side, area } of CRACK_SIDES) {
    pen.save()
    pen.translate(shake + side * clamp(broken, -0.1, 1) * 5, -80)
    pen.scale(size, size)
    pen.translate(CRACK_HINGE[0] - 50, CRACK_HINGE[1] - 50)
    pen.rotate(side * broken * 0.13)
    pen.translate(-CRACK_HINGE[0], -CRACK_HINGE[1])
    pen.svgPath(area)
    pen.clip()
    // the ball, then its holes
    for (const { kind, d } of pathsOf(SPORT_MARKS.pickleball)) {
      if (kind === 'patch') drawPath(pen, d, mark, 2.3 / size)
      else drawPath(pen, d, mark, 3.4 / size, kind === 'body' ? ground : undefined)
    }
    if (broken > 0.03) drawPath(pen, CRACK_PATH, mark, 3.4 / size)
    pen.restore()
  }

  // three short lines off the top as it cracks
  const share = (ms - 170) / 520
  if (fixing || still || share <= 0 || share >= 1) return
  for (const [angle, speed] of [
    [-2.2, 1],
    [-1.75, 1.25],
    [-1.3, 1],
  ]) {
    const from = 90 + share * 24 * speed
    const cos = Math.cos(angle)
    const sin = Math.sin(angle)
    drawPoints(
      pen,
      [
        [cos * from, -80 + sin * from],
        [cos * (from + 12), -80 + sin * (from + 12)],
      ],
      rgba(colors.ink, 1 - share),
      2.4
    )
  }
})

const SOFTBALL_SIZE = 2.05
const SOFTBALL_X = -34
const SOFTBALL_Y = -79
const SOFTBALL = ballOf('softball')
const SOFTBALL_BODY = SOFTBALL.filter((layer) => layer.kind === 'body')
const NEEDLE = 'M0 0C4 -4 9 -3 12 -2L38 0L12 2C9 3 4 4 0 0Z'

/** The softball's long seam in the scene, with the way across it at each point. */
interface Seam {
  line: Line
  across: readonly Point[]
  stitches: readonly { along: number; at: Point; across: Point }[]
}

let softballSeam: Seam | undefined

function seamOfSoftball(): Seam {
  if (softballSeam) return softballSeam
  const seams = SOFTBALL.filter((layer) => layer.kind === 'seam' && !layer.fine).flatMap((layer) =>
    flattenPath(layer.d)
  )
  const longest = seams.reduce((best, line) => (line.length > best.length ? line : best))
  const line = mapLine(longest, (x, y) => [
    SOFTBALL_X + (x - 50) * SOFTBALL_SIZE,
    SOFTBALL_Y + (y - 50) * SOFTBALL_SIZE,
  ])
  const { points } = line
  const across = points.map((_, i): Point => {
    const before = points[Math.max(0, i - 2)]
    const after = points[Math.min(points.length - 1, i + 2)]
    const length = Math.hypot(after[0] - before[0], after[1] - before[1]) || 1
    return [-(after[1] - before[1]) / length, (after[0] - before[0]) / length]
  })
  const stitches: Seam['stitches'][number][] = []
  for (let along = 8; along < line.length - 6; along += 15) {
    const { x, y, angle } = pointAt(line, along)
    stitches.push({ along, at: [x, y], across: [-Math.sin(angle), Math.cos(angle)] })
  }
  softballSeam = { line, across, stitches }
  return softballSeam
}

/** Softball: the stitching has come undone. Try again sews it shut. */
export const openSeamKit = sceneKit(290, 196, ({ pen, moment, ink, mark, ground }) => {
  const undone = brokenShare(moment, {
    breakAt: 200,
    breakMs: 900,
    breakEase: easeInOut,
    fixAt: 150,
    fixMs: 1500,
    fixEase: easeInOut,
  })
  const { line, across, stitches } = seamOfSoftball()
  // the seam gapes between where the sewing has got to and where the thread first broke
  const openEnd = line.length * 0.8
  const sewnTo = lerp(openEnd, line.length * 0.16, undone)
  const gapAt = (along: number): number =>
    along < sewnTo || along > openEnd
      ? 0
      : 9 * Math.sin(Math.PI * clamp((along - sewnTo) / (openEnd - sewnTo + 0.01))) ** 0.7

  drawProp(pen, SOFTBALL_BODY, {
    size: SOFTBALL_SIZE,
    x: SOFTBALL_X,
    y: SOFTBALL_Y,
    color: mark,
    ground,
  })
  for (const side of [1, -1]) {
    const edge = line.points.map(([x, y], i): Point => {
      const gap = side * gapAt(line.at[i])
      return [x + across[i][0] * gap, y + across[i][1] * gap]
    })
    drawPoints(pen, edge, mark, 2.4)
  }
  // a stitch crosses a sewn seam; on an open one each edge keeps its own half
  for (const { along, at, across: stitch } of stitches) {
    const open = along > sewnTo && along < openEnd
    const reach = open ? 2.6 : 6.5
    for (const side of open ? [1, -1] : [0]) {
      const out = side * (gapAt(along) + 3.5)
      drawPoints(
        pen,
        [
          [at[0] + stitch[0] * (out - reach), at[1] + stitch[1] * (out - reach)],
          [at[0] + stitch[0] * (out + reach), at[1] + stitch[1] * (out + reach)],
        ],
        mark,
        2
      )
    }
  }
  if (undone <= 0.01) return

  // the loose thread, with its needle: up at the seam while sewing, on the floor when it is undone
  const { x, y } = pointAt(line, sewnTo)
  const slack = clamp(undone * 1.4)
  const drift = sway(moment, 600) * 2
  const needle: Point = [lerp(x + 26, 112, slack), lerp(y - 30, -12, slack)]
  const thread = curveThrough([
    [x, y],
    [lerp(x + 8, x + 30, slack), lerp(y - 14, y + 6, slack)],
    [lerp(x + 14, 66, slack) + drift, lerp(y - 20, -54, slack)],
    [lerp(x + 18, 60, slack), lerp(y - 24, -14, slack)],
    [lerp(x + 22, 84, slack), lerp(y - 27, -6, slack)],
    needle,
  ])
  drawPoints(pen, thread.points, ink, 2.2)
  pen.save()
  pen.translate(needle[0], needle[1])
  pen.rotate(lerp(-0.9, -0.42, slack))
  drawPath(pen, NEEDLE, ink, 2, ground)
  pen.restore()
})

/** The golf mark's ball and dimples, without the tee it sits on. */
const GOLF_BALL = SPORT_MARKS.golf.filter((layer) => layer.kind !== 'ink')
const TEE = 'M-20 -58H20C18 -46 8 -42 6 -34V0H-6V-34C-8 -42 -18 -46 -20 -58Z'

/** Golf: the ball fell off the tee. Try again hops it back on. */
export const offTheTeeKit = sceneKit(290, 212, ({ pen, moment, ink, mark, ground }) => {
  const { ms, fixing, still } = moment
  const size = 2
  const radius = 27 * size
  const teeX = 38
  const teeTilt = still
    ? fixing
      ? 0
      : 1
    : fixing
      ? 1 - easeOutBack(shareOf(ms, 150, 500))
      : shareOf(ms, 150, 500)
  const linear = still
    ? fixing
      ? 0
      : 1
    : fixing
      ? 1 - shareOf(ms, 150, 760)
      : shareOf(ms, 200, 760)
  const off = fixing ? easeInOut(linear) : linear
  const onTee = -58 - radius + 5
  const onFloor = -radius - 2
  const x = lerp(teeX, -66, fixing ? off : easeOut(off))
  const y = fixing
    ? lerp(onTee, onFloor, off) - Math.sin(Math.PI * off) * 34
    : lerp(onTee, onFloor, off * off) - rattle(moment, 960, 160, 60) * 4
  // it bobs once in the cup of the tee
  const sinceLanding = Math.max(0, ms - 910)
  const bob = fixing && !still ? Math.exp(-sinceLanding / 110) * Math.sin(sinceLanding / 45) * 3 : 0

  pen.save()
  pen.translate(teeX, 0)
  pen.rotate(teeTilt * 0.3)
  drawPath(pen, TEE, ink, 3.2, ground)
  pen.restore()

  pen.save()
  pen.translate(x, y + bob)
  pen.rotate((x - teeX) / radius)
  pen.scale(size, size)
  pen.translate(-50, -38)
  for (const { kind, d } of pathsOf(GOLF_BALL)) {
    if (kind === 'patch') drawPath(pen, d, mark, 1.7 / size)
    else drawPath(pen, d, mark, 3.4 / size, ground)
  }
  pen.restore()
})
