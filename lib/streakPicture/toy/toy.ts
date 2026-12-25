/**
 * The hidden toy (docs/streak/SPEC.md, step 4): once the picture is still it can be played with.
 * It draws and nothing else. It is given what the streak looks like and has no way to change it.
 */
import type { Pen, Point } from '../../boardInk'
import type { Moment } from '../play'

/** The solid things round the picture, in its own points. The picture starts at 0, 0. */
export interface Room {
  top: number
  bottom: number
  /** The number under the picture, which a ball bounces off. */
  number: { right: number; top: number; bottom: number } | null
}

/** Where a finger takes hold. */
export interface Reach {
  x: number
  y: number
  halfWidth: number
  halfHeight: number
}

/** The number was hit, or the whole screen was: how far it is from its place. */
export interface Nudge {
  x: number
  y: number
  /** Degrees. */
  turn: number
}

/** How the athlete's own view is moved, turned and scaled about its middle. */
export interface Body {
  x: number
  y: number
  scaleX: number
  scaleY: number
  /** Radians, clockwise. */
  turn: number
}

export const NO_BODY: Body = { x: 0, y: 0, scaleX: 1, scaleY: 1, turn: 0 }

export interface Toy {
  /** Somebody is playing, or it isn't back in its place yet. */
  readonly on: boolean
  /** A finger is on it. */
  readonly held: boolean
  readonly reach: Reach
  /** The whole picture is shaken this far. */
  readonly shake: Point
  readonly nudge: Nudge
  /** What the athlete is doing. A ball has none. */
  readonly moment: Moment | null
  readonly body: Body
  /** They face the other way, and stay so: the picture is drawn as in a mirror. */
  readonly flipped: boolean
  /** Its fire goes behind the athlete and the words. A ball flies in front of them. */
  readonly behind: boolean
  /** What there is to bounce off. It can come after the finger does. */
  enter(room: Room): void
  /** `at` is in seconds; places are in the picture's points. */
  down(x: number, y: number, at: number): void
  move(x: number, y: number, at: number): void
  up(at: number): void
  /** The finger was taken away: not a tap, not a throw. */
  cancel(): void
  advance(seconds: number): void
  /** In the picture's own box. */
  back(pen: Pen): void
  /** Anywhere in the room. */
  over(pen: Pen): void
}

/** A touch shorter than this that hardly moved is a tap. */
export const TAP_SECONDS = 0.23
export const TAP_POINTS = 9

/** The longest step anything takes at once. */
export const STEP = 0.034

export const NO_NUDGE: Nudge = { x: 0, y: 0, turn: 0 }

/** A shake that dies away. A new one doesn't start while one just did. */
export class Shake {
  private power = 0
  private age = 0

  start(power: number): void {
    if (power < 1.2 || (this.power && this.age < 0.09)) return
    this.power = power
    this.age = 0
  }

  advance(seconds: number): void {
    this.age += seconds
    if (this.age > 0.17 + 0.014 * this.power) this.power = 0
  }

  get at(): Point {
    const { power } = this
    if (!power) return [0, 0]
    const share = this.age / (0.17 + 0.014 * power)
    const angle = Math.floor(share * 5) * 2.4 + power
    const far = power * (1 - share)
    return [Math.cos(angle) * far, Math.sin(angle) * far]
  }
}
