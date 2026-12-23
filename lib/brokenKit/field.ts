/** What stands on the field, the track or the course: a tree, a wicket, a hurdle, a sign, a lane rope. */
import type { Point } from '../boardInk/geometry'
import { TAU, clamp, easeInOut, easeOut, lerp, lineThrough, pointAt } from '../boardInk/geometry'
import type { Pen } from '../boardInk/pen'
import { rgba } from '../boardInk/pen'
import { SPORT_MARKS } from '../sportMarks'
import { drawDust, drawPath, drawPoints, fillCircle, fillPath, outlinePath } from './drawing'
import type { Kit, KitMoment } from './kit'
import { sceneKit } from './kit'
import { brokenShare, easeOutBack, falling, rattle, shareOf, sway } from './motion'
import { ballOf, drawProp } from './prop'

const TREE_TRUNK = 'M-12 0C-4 -24 -6 -52 -8 -88M16 0C8 -24 8 -50 10 -88M8 -58L34 -84M-6 -48L-32 -76'
const LEAVES =
  'M-46 22C-66 18 -66 -8 -46 -10C-48 -34 -18 -42 -6 -26C8 -44 42 -36 38 -10C62 -8 60 20 40 22C28 34 8 32 0 24C-12 34 -34 34 -46 22Z'
/** Where the disc is stuck. */
const STUCK_X = 22
const STUCK_Y = -128
const STUCK_TURN = 0.42

/** Ultimate: it's in the tree. Again. Try again shakes it loose. */
export const discInTreeKit = sceneKit(300, 214, ({ pen, moment, ink, mark, ground }) => {
  const { ms, fixing, still } = moment
  const shake = treeShake(moment)
  const drawLeaves = (x: number, y: number, size: number, facing: 1 | -1 = 1): void => {
    pen.save()
    pen.translate(x + shake, y)
    pen.scale(size * facing, size)
    drawPath(pen, LEAVES, ink, 3 / size, ground)
    pen.restore()
  }
  drawPath(pen, TREE_TRUNK, ink, 3)
  drawLeaves(-40, -112, 1)
  drawLeaves(44, -116, 1, -1)
  drawLeaves(0, -160, 1.12)

  const { x, y, turn } = discAt(moment)
  drawProp(pen, SPORT_MARKS['ultimate-frisbee'], {
    size: 1.12,
    x: x + shake * 0.8,
    y,
    turn: turn - 0.03,
    color: mark,
    ground,
    outline: 3.2,
  })
  // a few leaves in front hold the disc, until it falls
  const held = still ? !fixing : fixing ? ms <= 520 : ms > 400
  if (held) drawLeaves(50, -101, 0.62)
})

function treeShake({ ms, fixing, still }: KitMoment): number {
  if (still) return 0
  if (fixing) return ms < 900 ? Math.sin(ms / 42) * 3.2 * (1 - ms / 900) : 0
  const since = ms - 420
  return since > 0 && since < 680 ? Math.sin(since / 45) * 3.4 * (1 - since / 680) : 0
}

function discAt({ ms, fixing, still }: KitMoment): { x: number; y: number; turn: number } {
  if (fixing) {
    const share = still ? 1 : shareOf(ms, 520, 950)
    const glide = share * share * (3 - 2 * share) * 0.35 + share * share * 0.65
    return {
      x: lerp(STUCK_X, 96, easeInOut(share)),
      y: lerp(STUCK_Y, -25, glide),
      turn: lerp(STUCK_TURN, 0, easeOut(share)) - Math.sin(share * Math.PI) * 0.3,
    }
  }
  // it flies in from the left
  const share = still ? 1 : clamp(ms / 460)
  return {
    x: lerp(-230, STUCK_X, share),
    y: lerp(-92, STUCK_Y, easeOut(share)),
    turn: lerp(-0.2, STUCK_TURN, share),
  }
}

const STUMP = 'M-6 0V-134C-6 -141 -2 -136 0 -136C2 -136 6 -141 6 -134V0'
const STUMP_BANDS = 'M-6 -120H6M-6 -112H6'
const STUMPS = [
  { x: -30, lean: -0.36, shift: -10 },
  { x: 0, lean: 0.12, shift: 0 },
  { x: 30, lean: 0.4, shift: 8 },
]
const BAIL =
  'M-15 0C-13 -4 -9 -3 -7 -4C-3 -6 3 -6 7 -4C9 -3 13 -4 15 0C13 4 9 3 7 4C3 6 -3 6 -7 4C-9 3 -13 4 -15 0Z'
/** Each spins once in the air, so it lands flat. */
const BAILS = [
  { x: -15, fallenX: -112, spin: -TAU },
  { x: 15, fallenX: 114, spin: TAU },
]
/** When the ball gets to the stumps. */
const BOWLED_MS = 330

/** Cricket: bowled. Try again stands the wicket up. */
export const brokenWicketKit = sceneKit(300, 204, ({ pen, moment, ink, mark, ground }) => {
  const { ms, fixing, still } = moment
  const broken = brokenShare(moment, { breakAt: BOWLED_MS, breakMs: 380, breakEase: easeOut })
  const tremble = rattle(moment, BOWLED_MS, 200, 45) * 0.05
  for (const { x, lean, shift } of STUMPS) {
    pen.save()
    pen.translate(x + shift * broken, 0)
    pen.rotate(lean * broken + tremble)
    drawPath(pen, STUMP, mark, 3.2, ground)
    drawPath(pen, STUMP_BANDS, mark, 1.8)
    pen.restore()
  }
  const flown = still || fixing ? clamp(broken, -0.1, 1) : shareOf(ms, BOWLED_MS, 900)
  for (const { x, fallenX, spin } of BAILS) {
    pen.save()
    pen.translate(
      lerp(x, fallenX, flown),
      lerp(-141, -5, flown * flown) - Math.sin(Math.PI * clamp(flown)) * 46
    )
    pen.rotate(flown * spin)
    drawPath(pen, BAIL, mark, 2.8, ground)
    pen.restore()
  }
  const [x, y] = cricketBallAt(moment)
  drawProp(pen, ballOf('cricket'), {
    size: 0.5,
    x,
    y,
    turn: x / 22,
    color: ink,
    ground,
    outline: 2.8,
  })
})

function cricketBallAt({ ms, fixing, still }: KitMoment): Point {
  const restX = 64
  const restY = -20
  if (fixing || still) return [restX, restY]
  if (ms < BOWLED_MS) {
    const share = ms / BOWLED_MS
    return [lerp(-190, -8, share), -34 - Math.sin(share * Math.PI) * 14]
  }
  const since = ms - BOWLED_MS
  return [
    lerp(-8, restX, easeOut(clamp(since / 700))),
    lerp(-34, restY, falling(clamp(since / 260))),
  ]
}

/** The hurdle from the side, standing on its right foot at 0,0. */
const HURDLE_LEFT_FOOT = -80
const HURDLE_LEGS = ['M0 -1V-56', 'M-80 -1V-56']
const HURDLE_RAIL = 'M-80 -20H0'
const HURDLE_STRIPES = [-84, -46, -8]
  .map((x) => `M${x - 3} -57L${x + 4} -75H${x + 15}L${x + 8} -57Z`)
  .join('')
/** Lying on its bar. */
const HURDLE_DOWN = (78.3 * Math.PI) / 180

function hurdleTilt({ ms, fixing, still }: KitMoment): number {
  if (still) return fixing ? 0 : HURDLE_DOWN
  if (fixing) return HURDLE_DOWN * (1 - easeOutBack(shareOf(ms, 150, 760)))
  const since = ms - 770
  const bounce = since > 0 ? Math.exp(-since / 170) * Math.abs(Math.sin(since / 85)) * 0.11 : 0
  return HURDLE_DOWN * falling(shareOf(ms, 150, 620)) - bounce
}

/** Track sprints: somebody clipped the hurdle. Try again stands it back up. */
export const fallenHurdleKit: Kit = (pen, { width, floor, colors, ground }, moment) => {
  const scale = Math.min(2.05, (width - 60) / 150, (floor - 20) / 100)
  const mark = rgba(colors.mark)
  const ink = rgba(colors.ink, 0.95)
  const tilt = hurdleTilt(moment)
  const upright = 1 - clamp(tilt / HURDLE_DOWN)

  pen.save()
  pen.translate(width / 2 + lerp(-22, 42, upright) * scale, floor - 1)
  pen.scale(scale, scale)
  // it falls over its right foot, and rocks back on its left when it swings past upright
  if (tilt < 0) {
    pen.translate(HURDLE_LEFT_FOOT, 0)
    pen.rotate(tilt)
    pen.translate(-HURDLE_LEFT_FOOT, 0)
  } else {
    pen.rotate(tilt)
  }
  for (const leg of HURDLE_LEGS) drawPath(pen, leg, ink, 3.2)
  drawPath(pen, HURDLE_RAIL, ink, 2.2)
  pen.beginPath()
  pen.roundRect(-92, -76, 104, 20, 3)
  outlinePath(pen, mark, 2.4, ground)
  fillPath(pen, HURDLE_STRIPES, mark)
  pen.restore()

  if (moment.fixing || moment.still) return
  const share = (moment.ms - 770) / 420
  const reach = scale / 2.05
  drawDust(pen, colors.ink, width / 2 - 112 * reach, floor - 6, -1, share)
  drawDust(pen, colors.ink, width / 2 + 98 * reach, floor - 6, 1, share)
}

const SIGN_POST = 'M-7 0V-204H7V0'
/** Tufts of grass at the foot of the post. */
const GRASS = [
  { x: -64, size: 1 },
  { x: -46, size: 0.7 },
  { x: 58, size: 0.85 },
  { x: 92, size: 1.1 },
]
  .map(
    ({ x, size }) =>
      `M${x - 7 * size} 0L${x - 10 * size} ${-12 * size}M${x} 0V${-18 * size}M${x + 7 * size} 0L${x + 11 * size} ${-11 * size}`
  )
  .join('')
const ARROW = 'M-44 -25H76L108 0L76 25H-44Z'
/** "5K", lettered by hand on the arrow. */
const FIVE_K =
  'M36.9 -9.6H26.6V2.6C28 1 30 0.9 31.5 0.9C35.5 0.9 37.1 4 37.1 8C37.1 12.3 35 14.6 31.7 14.6C28.5 14.6 26.7 12.6 26.6 9.6M45.7 -9.6V14.2M57.6 -9.6L47 8M51.6 0.4L57.6 14.2'
/** How far round the sign has swung once it hangs from one nail. */
const SIGN_DOWN = 1.45

function signTurn({ ms, fixing, still }: KitMoment): number {
  if (still) return fixing ? 0 : SIGN_DOWN
  if (fixing) return SIGN_DOWN * (1 - easeOutBack(shareOf(ms, 120, 900)))
  const since = ms - 150
  if (since < 0) return 0
  return SIGN_DOWN * (1 - Math.exp(-since / 520) * Math.cos(since / 150))
}

/** Cross country: the arrow is hanging off its nail. Try again straightens it. */
export const fallenSignKit = sceneKit(260, 212, ({ pen, moment, ink, mark, ground }) => {
  drawPath(pen, SIGN_POST, ink, 3.2, ground)
  drawPath(pen, GRASS, ink, 2.2)
  pen.save()
  pen.translate(0, -166)
  pen.rotate(signTurn(moment))
  drawPath(pen, ARROW, mark, 3.4, ground)
  drawPath(pen, FIVE_K, mark, 5.6)
  fillCircle(pen, 0, 0, 4.5, ink)
  pen.restore()
})

/** How many straight pieces the lane rope is made of. */
const ROPE_PIECES = 60
const FLOATS = 17
/** Lines of water behind the rope, from the top down. */
const POOL_WATER = [0.5, 0.24, 0.14]

/** Swimming: the lane rope came off its hook and sank. Try again reels it tight. */
export const sunkenRopeKit: Kit = (pen, { width, floor, colors }, moment) => {
  const surface = floor - 150
  const tight = ropeTightness(moment)
  const points: Point[] = []
  for (let i = 0; i <= ROPE_PIECES; i++) {
    const along = i / ROPE_PIECES
    const [sunkX, sunkY] = sunkenRope(along, width, surface, floor)
    const bob = sway(moment, 800, along * 4) * 1.6 * (along < 0.5 ? 1 : 0.4)
    // pulled past tight, it lifts in the middle
    const lift = Math.max(0, tight - 1) * 60 * Math.sin(along * Math.PI)
    const tightY = surface + sway(moment, 420, along * 7) * 2.4 - lift
    const share = clamp(tight)
    points.push([lerp(sunkX, lerp(40, width - 40, along), share), lerp(sunkY + bob, tightY, share)])
  }

  drawPoolWater(pen, colors.ink, width, surface, moment)
  drawLaneHook(pen, rgba(colors.ink, 0.95), 24, 1, floor, surface)
  drawLaneHook(pen, rgba(colors.ink, 0.95), width - 24, -1, floor, surface)

  const rope = lineThrough(points)
  drawPoints(pen, points, rgba(colors.ink, 0.9), 2)
  for (let i = 0; i < FLOATS; i++) {
    const { x, y, angle } = pointAt(rope, (rope.length * (i + 0.7)) / (FLOATS + 0.4))
    const plain = i < 3 || i > FLOATS - 4 || i % 4 === 1
    pen.save()
    pen.translate(x, y)
    pen.rotate(angle)
    pen.beginPath()
    pen.roundRect(-5.4, -8.5, 10.8, 17, 4)
    pen.fillStyle = rgba(plain ? colors.ink : colors.mark)
    pen.fill()
    pen.restore()
  }
}

/** 0 is sunk, 1 is tight across the lane, a little more while it is being pulled. */
function ropeTightness({ ms, fixing, still }: KitMoment): number {
  if (still) return fixing ? 1 : 0
  return fixing ? easeOutBack(shareOf(ms, 100, 1100)) : 1 - easeInOut(shareOf(ms, 100, 900))
}

/** The sunk rope: still on the left hook, down to the bottom, a loose curl at its right end. */
function sunkenRope(along: number, width: number, surface: number, floor: number): Point {
  const bottom = floor - 13
  const x = 40 + (width - 112) * (along < 0.62 ? along * 1.02 : 0.632 + (along - 0.62) * 0.86)
  const y =
    along < 0.5
      ? lerp(surface, bottom, Math.sin(along * Math.PI) ** 1.25)
      : bottom - Math.sin((along - 0.5) * 2 * Math.PI * 1.35) * 13 * (along - 0.4)
  return [x, y]
}

function drawPoolWater(
  pen: Pen,
  ink: string,
  width: number,
  surface: number,
  moment: KitMoment
): void {
  for (const [i, alpha] of POOL_WATER.entries()) {
    pen.beginPath()
    for (let x = 24; x <= width - 24; x += 6) {
      const drift = moment.still ? 0 : moment.clock / (620 + i * 160)
      const y = surface + 7 + i * 30 + Math.sin(x / 19 + drift + i * 2) * 2.6
      if (x === 24) pen.moveTo(x, y)
      else pen.lineTo(x, y)
    }
    pen.strokeStyle = rgba(ink, alpha)
    pen.lineWidth = 1.8
    pen.stroke()
  }
}

/** The end of the lane: a post, and the hook the rope clips onto. */
function drawLaneHook(
  pen: Pen,
  color: string,
  x: number,
  direction: 1 | -1,
  floor: number,
  surface: number
): void {
  drawPoints(
    pen,
    [
      [x, floor - 1],
      [x, surface - 26],
    ],
    color,
    3.4
  )
  pen.beginPath()
  pen.moveTo(x, surface - 2)
  pen.lineTo(x + direction * 9, surface - 2)
  pen.arc(x + direction * 11, surface + 2, 4.6, -Math.PI / 2, Math.PI * 0.55, direction < 0)
  pen.lineWidth = 2.6
  pen.stroke()
}
