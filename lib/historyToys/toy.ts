import type { Camera } from './stage'

/** What a scene may ask of the screen it is on. */
export interface ToyHost {
  /** Reduce Motion is on: nothing moves by itself, and a payoff happens without flying about. */
  readonly calm: boolean
  /** The scene's own clock, in milliseconds. It stops while nobody can see the scene. */
  now(): number
  /** Runs something later, on the scene's clock. */
  after(milliseconds: number, run: () => void): void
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
