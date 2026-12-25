/** The 16 sports with something to throw: it flies up, and the fire is behind it. */
import { clamp, lerp, rgba, type Pen, type Point } from '../boardInk'
import { SPORT_BALLS, SPORT_BALL_RADIUS, SPORT_MARK_GRID } from '../sportMarks'
import type { SportSlug } from '../sportTokens'
import {
  drawAsh,
  drawFire,
  drawFlint,
  drawFloor,
  type Circle,
  type PictureBox,
  type Strike,
} from './fire'
import { drawSmoke, type StreakColors } from './ink'
import type { StreakLook } from './look'
import type { Moment } from './play'

export function hasBall(sport: SportSlug): boolean {
  return SPORT_BALLS[sport] !== undefined
}

export function drawBall(
  pen: Pen,
  sport: SportSlug,
  [x, y]: Point,
  radius: number,
  turn: number,
  colors: StreakColors
): void {
  const layers = SPORT_BALLS[sport]
  if (!layers) return
  const body = rgba(colors.words)
  const seam = rgba(colors.ground)
  pen.save()
  pen.translate(x, y)
  pen.rotate(turn)
  pen.scale(radius / SPORT_BALL_RADIUS, radius / SPORT_BALL_RADIUS)
  pen.translate(-SPORT_MARK_GRID / 2, -SPORT_MARK_GRID / 2)
  for (const { kind, d, evenOdd, fine, dash } of layers) {
    pen.svgPath(d)
    if (kind === 'body' || kind === 'patch') {
      pen.fillStyle = kind === 'body' ? body : seam
      pen.fill(evenOdd ? 'evenodd' : 'nonzero')
      continue
    }
    pen.setLineDash(dash ?? [])
    pen.strokeStyle = kind === 'ink' ? body : seam
    pen.lineWidth = fine ? 2.4 : kind === 'ink' ? 4 : 3.4
    pen.stroke()
  }
  pen.setLineDash([])
  pen.restore()
}

/**
 * Where the ball is: in the air, or on the floor once the fire is out. In the middle before the
 * first week, when it has no fire behind it.
 */
export function placeOf({ width, height }: PictureBox, { fire }: StreakLook) {
  const floor = height - 26
  const radius = Math.min(34, height * 0.15)
  return {
    floor,
    radius,
    rest: [width * (fire === 'none' ? 0.5 : 0.68), height * 0.43] as Point,
    dropped: [width * 0.5, floor - radius] as Point,
  }
}

/** The way the ball came, and where its fire rests. */
export function flightOf(box: PictureBox, look: StreakLook): Point[] {
  const { floor, rest } = placeOf(box, look)
  return Array.from({ length: 25 }, (_, k): Point => {
    const u = k / 24
    return [lerp(box.width * 0.06, rest[0], u), lerp(floor - 10, rest[1], 1 - (1 - u) ** 2.1)]
  })
}

/** How a resting ball is turned. A shuttlecock flies cork first. */
export const restTurn = (sport: SportSlug) => (sport === 'badminton' ? -2.35 : 0.35)

/** The circle the resting ball covers. A shuttlecock's feathers reach a little past it. */
export function ballCovers(look: StreakLook, box: PictureBox): Circle {
  const { radius, rest, dropped } = placeOf(box, look)
  const [x, y] = look.fire === 'out' ? dropped : rest
  return [x, y, radius * 1.05]
}

/** It stops as if it was caught, on the side it was flying to. */
export function ballStrike(box: PictureBox, look: StreakLook): Strike {
  const { radius, rest } = placeOf(box, look)
  const way = -0.35
  const far = radius + 3
  return { at: [rest[0] + Math.cos(way) * far, rest[1] + Math.sin(way) * far], way }
}

export function drawBallPicture(
  pen: Pen,
  sport: SportSlug,
  look: StreakLook,
  { t, flown, power, struck }: Moment,
  box: PictureBox,
  colors: StreakColors
): void {
  const { height, small } = box
  const { radius, rest, dropped } = placeOf(box, look)
  const flight = flightOf(box, look)
  const path = flight.slice(0, Math.max(3, Math.ceil(flight.length * clamp(flown))))
  if (!small) drawFloor(pen, box, colors)
  if (look.fire === 'out') {
    if (!small) drawAsh(pen, flight, 9, ([x, y], k) => [x + k * 3, y + k * 5], colors)
    drawBall(pen, sport, dropped, radius, 0.5, colors)
    if (!small) drawSmoke(pen, rest, Math.min(80, rest[1] - 8), t, colors)
    return
  }
  // Before the first week there is only the ball
  if (look.fire !== 'none') {
    const low = look.fire === 'low'
    drawFire(
      pen,
      path,
      look,
      {
        width: (low ? 13 : lerp(24, 62, look.size)) * power * clamp(height / 230, 0.7, 1),
        reach: (low ? 16 : lerp(20, 88, look.size)) * power * clamp(height / 250, 0.55, 1),
        from: [0.74, 0.04],
      },
      t,
      box,
      colors
    )
  }
  const turn = restTurn(sport) + (sport === 'badminton' ? 0 : (flown - 1) * 5)
  drawBall(pen, sport, path[path.length - 1], radius, turn, colors)
  drawFlint(pen, [ballStrike(box, look)], struck, look, box, colors)
}
