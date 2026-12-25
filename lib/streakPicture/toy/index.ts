import type { SportSlug } from '../../sportTokens'
import { hasBall } from '../ball'
import type { PictureBox } from '../fire'
import type { StreakColors } from '../ink'
import type { StreakLook } from '../look'
import type { Moment, StreakPlay } from '../play'
import { BallToy } from './ballToy'
import type { Toy } from './toy'

export type { Nudge, Reach, Room, Toy } from './toy'

/** What there is to play with. On hold, and in the small picture, there is nothing. */
export function streakToy({
  sport,
  look,
  box,
  colors,
  felt,
}: {
  sport: SportSlug
  look: StreakLook
  box: PictureBox
  colors: StreakColors
  /** Something hit something. */
  felt: (strong: boolean) => void
}): Toy | null {
  if (box.small || look.fire === 'held') return null
  return hasBall(sport) ? new BallToy(sport, look, box, colors, felt) : null
}

/** The picture's move, then whatever a finger does with it. */
export class Playable {
  constructor(
    private readonly play: StreakPlay,
    readonly toy: Toy | null
  ) {}

  get still(): boolean {
    return this.play.still && !this.toy?.on
  }

  get moment(): Moment {
    const { toy, play } = this
    return (toy?.on && toy.moment) || play.moment
  }

  advance(seconds: number): void {
    if (this.toy?.on) this.toy.advance(seconds)
    else this.play.advance(seconds)
  }

  /** The toy, once a finger may have it: the move is over, though its fire may still die down. */
  take(): Toy | null {
    if (!this.toy || this.play.moving) return null
    this.play.finish()
    return this.toy
  }

  cancel(): void {
    this.toy?.cancel()
  }
}
