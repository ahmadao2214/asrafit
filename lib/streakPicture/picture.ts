/** The whole streak picture for any sport, at the size it is shown. */
import type { Pen } from '../boardInk'
import type { SportSlug } from '../sportTokens'
import { athletePicture } from './athlete'
import { ballCovers, drawBallPicture } from './ball'
import { boundsOf, withCircles } from './bounds'
import { campfirePicture } from './campfire'
import type { Circle, PictureBox } from './fire'
import type { MoveFigure, Stand } from './figure'
import type { StreakColors } from './ink'
import type { StreakLook } from './look'
import { moveOf } from './moves'
import { StreakPlay, type Moment } from './play'

export interface StreakPicture {
  /** Behind the athlete; everything, for a ball. */
  back(pen: Pen, moment: Moment): void
  /** In front of the athlete. */
  front: ((pen: Pen, moment: Moment) => void) | null
  /** What the athlete is doing, and what the camera shows of it. Null for a ball. */
  stand: ((moment: Moment) => Stand) | null
  /** Points left empty on the left of a small picture, where nothing trails. */
  spare: number
}

type Whole = Omit<StreakPicture, 'spare'> & { covers(moment: Moment): readonly Circle[] }

export interface PictureInput {
  sport: SportSlug
  look: StreakLook
  width: number
  height: number
  /** Beside a line of words: only what matters, as large as it fits. */
  small: boolean
  colors: StreakColors
  /**
   * The athlete (`createMoveFigure`): doing the sport's move, for a sport that has
   * one, or `SITTING` on hold.
   */
  figure: Pick<MoveFigure, 'pose'> | null
}

/** A small picture is drawn at this size, then cropped to what is in it. */
const SMALL_BOX: PictureBox = { width: 360, height: 240, small: true }

function wholePicture({ sport, look, colors, figure }: PictureInput, box: PictureBox): Whole {
  if (look.fire === 'held') return campfirePicture({ sport, figure, box, colors })
  const move = moveOf(sport)
  if (move && figure) return athletePicture({ move, figure, look, box, colors })
  return {
    back: (pen, moment) => drawBallPicture(pen, sport, look, moment, box, colors),
    front: null,
    stand: null,
    covers: () => [ballCovers(look, box)],
  }
}

export function streakPicture(input: PictureInput): StreakPicture {
  const { width, height, small, colors } = input
  if (!small) return { ...wholePicture(input, { width, height, small }), spare: 0 }

  const whole = wholePicture(input, SMALL_BOX)
  const { sport, look } = input
  const rest = new StreakPlay(look.fire === 'held' ? null : moveOf(sport), false).moment
  const { left, top, right, bottom } = withCircles(
    boundsOf((pen) => {
      whole.back(pen, rest)
      whole.front?.(pen, rest)
    }, colors.ground),
    whole.covers(rest)
  )
  // Against the right edge, where the words are
  const zoom = Math.min(width / (right - left), height / (bottom - top))
  const x = width - right * zoom
  const y = height / 2 - ((top + bottom) / 2) * zoom
  const cropped = (draw: (pen: Pen, moment: Moment) => void) => (pen: Pen, moment: Moment) => {
    pen.save()
    pen.translate(x, y)
    pen.scale(zoom, zoom)
    draw(pen, moment)
    pen.restore()
  }
  const { stand } = whole
  return {
    spare: Math.max(0, width - (right - left) * zoom),
    back: cropped(whole.back),
    front: whole.front && cropped(whole.front),
    stand:
      stand &&
      ((moment) => {
        const { view, ...rest } = stand(moment)
        const metre = SMALL_BOX.width / view.width
        return {
          ...rest,
          view: {
            center: [
              view.center[0] + ((width / 2 - x) / zoom - SMALL_BOX.width / 2) / metre,
              view.center[1] - ((height / 2 - y) / zoom - SMALL_BOX.height / 2) / metre,
            ],
            width: width / zoom / metre,
          },
        }
      }),
  }
}
