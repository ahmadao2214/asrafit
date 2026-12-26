import type { Sound } from '../toySound/sounds'
import type { Camera } from './stage'

/** What a scene may ask of the screen it is on. */
export interface ToyHost {
  /** Reduce Motion is on: nothing moves by itself, and a payoff happens without flying about. */
  readonly calm: boolean
  /** The scene's own clock, in milliseconds. It stops while nobody can see the scene. */
  now(): number
  /**
   * The clock of what moves by itself, in milliseconds: breathing, wind, a flag. It slows to a
   * stop while nobody plays, so the motion comes to rest instead of being cut off.
   */
  idle(): number
  /** How fast that clock runs, from 0 (stopped, and always under Reduce Motion) to 1. */
  idlePace(): number
  /** Runs something later, on the scene's clock. */
  after(milliseconds: number, run: () => void): void
  /**
   * Two things met. `sound` is what they are made of, `speed` how fast they met in metres a second,
   * and `size` how big the thing is next to a usual one. A scene says so whenever its physics does,
   * even for a speed of 0: whether it is heard is decided in one place, lib/toySound/hearing.ts.
   */
  hit(sound: Sound, speed: number, size?: number): void
  /** The joke has landed: one buzz, and its own line. */
  payoff(): void
  /** The scene has put itself back, so its opening line is right again. */
  rest(): void
}

/** One sport's joke. Points are in points from the top left of the canvas. */
export interface Toy {
  camera: Camera
  down(x: number, y: number): void
  move(x: number, y: number): void
  up(): void
  /** Moves everything on by `dt` seconds. */
  step(dt: number, now: number): void
  draw(now: number): void
}
