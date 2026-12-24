/** On hold: the athlete sits down beside a small campfire, with the sport's ball next to them. */
import { clamp, lerp, rgba, type Pen, type Point } from '../boardInk'
import { seeded } from '../finish/shapes'
import type { SportSlug } from '../sportTokens'
import { drawBall, hasBall } from './ball'
import { drawFloor, type Circle, type PictureBox } from './fire'
import type { MoveFigure, Stand } from './figure'
import { REDRAWS, drawSparks, strokeInk, type StreakColors } from './ink'
import type { Moment } from './play'

/** A ball that lies flat or long sits lower than a round one, in its own radii. */
const BALL_REST: Partial<Record<SportSlug, number>> = {
  football: 0.66,
  rugby: 0.66,
  'ultimate-frisbee': 0.45,
  'ice-hockey': 0.45,
}

interface Tongue {
  /** Across the fire, -1 to 1. */
  at: number
  width: number
  height: number
  lean: number
}

/** A small fire on the ground: three layers of tongues, each rising on its own clock. */
function drawFlame(
  pen: Pen,
  [x, y]: Point,
  width: number,
  height: number,
  t: number,
  colors: StreakColors
): void {
  const seed = 7
  const redraw = Math.floor(t * REDRAWS)
  const tongues = clamp(Math.round(width / 17), 2, 7)
  for (let layer = 0; layer < 3; layer++) {
    const w = width * [1, 0.74, 0.45][layer]
    const h = height * [1, 0.7, 0.4][layer]
    const count = tongues + (layer === 1 ? 1 : 0)
    const lay = Array.from({ length: count }, (_, k): Tongue => {
      const random = seeded(seed + layer * 97 + k * 13)
      const pace = 2.2 + 2.4 * random()
      const phase = random() * 6.28
      const at = lerp(-0.72, 0.72, k / (count - 1)) + (random() - 0.5) * 0.14
      const flicker =
        Math.sin(t * pace + phase) * (0.5 + 0.5 * Math.sin(t * pace * 0.43 + phase * 2))
      return {
        at,
        width: 1.5 / count + 0.1,
        height: (1 - 0.62 * at * at) * (0.66 + 0.34 * flicker),
        lean: Math.sin(t * pace * 0.8 + phase) * 0.5 - at * 0.35,
      }
    })
    const jitter = seeded(seed + redraw * 7 + layer)
    const depth = 3
    pen.fillStyle = rgba(colors.fire[layer])
    pen.beginPath()
    pen.moveTo(x - w * 0.8, y + depth * 0.4)
    pen.quadraticCurveTo(
      x - w * 1.12,
      y - h * 0.08,
      x + w * (lay[0].at - lay[0].width * 0.5),
      y - h * lay[0].height * 0.34
    )
    lay.forEach((tongue, k) => {
      const top = h * tongue.height
      const left = x + w * (tongue.at - tongue.width * 0.5)
      const right = x + w * (tongue.at + tongue.width * 0.5)
      const tipX = x + w * (tongue.at + tongue.lean * 0.32) + (jitter() - 0.5) * 3
      const tipY = y - top
      const next = lay[k + 1]
      const foot =
        y - h * (next ? Math.min(tongue.height, next.height) * 0.46 : tongue.height * 0.34)
      pen.bezierCurveTo(
        left - w * 0.02,
        y - top * 0.62,
        tipX - w * tongue.lean * 0.22,
        y - top * 0.74,
        tipX,
        tipY
      )
      pen.bezierCurveTo(
        tipX - w * tongue.lean * 0.1 + w * 0.03,
        y - top * 0.72,
        right + w * 0.05,
        y - top * 0.66,
        right,
        foot
      )
    })
    pen.quadraticCurveTo(x + w * 1.12, y - h * 0.08, x + w * 0.8, y + depth * 0.4)
    pen.quadraticCurveTo(x, y + depth * 1.5, x - w * 0.8, y + depth * 0.4)
    pen.fill()
    if (layer === 2) continue
    // A few dry strokes along each tongue
    lay.forEach((tongue, k) => {
      for (let j = 0; j < 3; j++) {
        const random = seeded(seed + k * 31 + j * 7 + layer * 3 + redraw * (j + 1))
        const from = tongue.at + (random() - 0.5) * tongue.width * 0.7
        const low = y - h * tongue.height * (0.12 + 0.2 * random())
        const high = y - h * tongue.height * (0.6 + 0.3 * random())
        const tip = tongue.at + tongue.lean * 0.32
        strokeInk(
          pen,
          [
            [x + w * from, low],
            [x + w * lerp(from, tip, 0.4), (low + high) / 2],
            [x + w * lerp(from, tip, 0.8), high],
          ],
          1.5 + random() * 1.6,
          seed + k * 9 + j + redraw,
          colors.fire[layer ? 2 : 1],
          colors,
          { alpha: 0.55, taper: 8 }
        )
      }
    })
  }
}

/** The athlete is null when there is no figure to draw: the fire and the ball stay. */
export function campfirePicture({
  sport,
  figure,
  box,
  colors,
}: {
  sport: SportSlug
  figure: Pick<MoveFigure, 'pose'> | null
  box: PictureBox
  colors: StreakColors
}) {
  const { width, height } = box
  const floor = height - 26
  const ball = hasBall(sport)
  /** Points for one metre. */
  const metre = Math.min((height - 64) / 1.12, width / 2.35, 150)
  const x = width * (ball ? 0.44 : 0.4)
  const fire = x + metre
  const radius = 0.14 * metre
  const beside: Point = [x - 0.68 * metre, floor - radius * (BALL_REST[sport] ?? 1)]
  const seat = figure ? figure.pose(0).pelvis[0] : 0

  return {
    back(pen: Pen, { t }: Moment) {
      if (!box.small) drawFloor(pen, box, colors)
      drawFlame(pen, [fire, floor - 4], 0.17 * metre, 0.62 * metre, t, colors)
      const sparks = { x: fire, y: floor - 6, width: 0.3 * metre, height: 0.7 * metre }
      if (!box.small) drawSparks(pen, sparks, 7, t, colors)
      const [low, high] = [floor + 1, floor - 0.085 * metre]
      const log = (from: Point, to: Point, seed: number) =>
        strokeInk(pen, [from, to], 6, seed, colors.words, colors)
      log([fire - 0.24 * metre, low], [fire + 0.2 * metre, high], 3)
      log([fire - 0.2 * metre, high], [fire + 0.24 * metre, low], 5)
      if (ball) drawBall(pen, sport, beside, radius, 0.35, colors)
    },
    front: null,
    stand:
      figure &&
      (({ frame, clock, distance }: Moment): Stand => ({
        frame,
        clock,
        distance,
        view: {
          center: [(width / 2 - x) / metre + seat, (floor - height / 2) / metre],
          width: width / metre,
        },
      })),
    covers: (): Circle[] => [
      [x, floor - 0.5 * metre, 0.55 * metre],
      [fire, floor - 0.3 * metre, 0.32 * metre],
    ],
  }
}
