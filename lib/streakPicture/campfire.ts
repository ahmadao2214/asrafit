/** On hold: the athlete sits down beside a small campfire, with the sport's ball next to them. */
import type { Pen, Point } from '../boardInk'
import type { SportSlug } from '../sportTokens'
import { drawBall, hasBall } from './ball'
import { drawFloor, type Circle, type PictureBox } from './fire'
import type { MoveFigure, Stand } from './figure'
import { drawFlame, drawSparks, strokeInk, type StreakColors } from './ink'
import type { Moment } from './play'

/** A ball that lies flat or long sits lower than a round one, in its own radii. */
const BALL_REST: Partial<Record<SportSlug, number>> = {
  football: 0.66,
  rugby: 0.66,
  'ultimate-frisbee': 0.45,
  'ice-hockey': 0.45,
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
