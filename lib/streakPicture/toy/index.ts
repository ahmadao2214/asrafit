import type { SportSlug } from '../../sportTokens'
import { athletePicture } from '../athlete'
import { hasBall } from '../ball'
import type { PictureBox } from '../fire'
import type { MoveFigure } from '../figure'
import type { StreakColors } from '../ink'
import type { StreakLook } from '../look'
import { moveOf } from '../moves'
import type { Moment, StreakPlay } from '../play'
import { BallToy } from './ballToy'
import { LapToy } from './lapToy'
import { StrikeToy } from './strikeToy'
import { STREAK_SOUNDS, type HitHeard } from './sounds'
import type { Toy } from './toy'
import { TuckToy } from './tuckToy'

export { NO_BODY, NO_NUDGE } from './toy'
export type { Body, Nudge, Reach, Room, Toy } from './toy'

/** What there is to play with. On hold, and in the small picture, there is nothing. */
export function streakToy({
  sport,
  look,
  box,
  colors,
  figure,
  felt,
  heard = () => {},
}: {
  sport: SportSlug
  look: StreakLook
  box: PictureBox
  colors: StreakColors
  /** The athlete, for a sport that has one. */
  figure: Pick<MoveFigure, 'pose'> | null
  /** Something hit something. */
  felt: (strong: boolean) => void
  /** How it sounds. */
  heard?: HitHeard
}): Toy | null {
  if (box.small || look.fire === 'held') return null
  if (hasBall(sport)) return new BallToy(sport, look, box, colors, felt, heard)
  const move = moveOf(sport)
  if (!move || !figure) return null
  const [sound, size] = STREAK_SOUNDS[sport]
  const setting = {
    picture: athletePicture({ move, figure, look, box, colors }),
    look,
    box,
    colors,
    felt,
    hit: heard,
    sound,
    size,
  }
  if (move.kind === 'strike') return new StrikeToy(setting, move)
  return move.kind === 'cycle' ? new LapToy(setting, move) : new TuckToy(setting)
}

/** The picture's move, then whatever a finger does with it. */
export class Playable {
  /** Seconds it has been played with. The hair's clock never goes back. */
  private played = 0

  constructor(
    private readonly play: StreakPlay,
    readonly toy: Toy | null
  ) {}

  get still(): boolean {
    return this.play.still && !this.toy?.on
  }

  get moment(): Moment {
    const { toy, play } = this
    const { clock } = play.moment
    const moment = (toy?.on && toy.moment) || play.moment
    return { ...moment, clock: clock + this.played }
  }

  advance(seconds: number): void {
    if (this.toy?.on) {
      this.toy.advance(seconds)
      this.played += seconds
    } else this.play.advance(seconds)
  }

  /** The move is over, though its fire may still die down: a finger may have the toy. */
  get ready(): boolean {
    return this.toy !== null && !this.play.moving
  }

  /** The toy, once a finger may have it: the move is over, though its fire may still die down. */
  take(): Toy | null {
    if (!this.ready) return null
    this.play.finish()
    return this.toy
  }

  cancel(): void {
    this.toy?.cancel()
  }
}
