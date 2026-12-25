import type { ToyHost } from './toy'
import { identity, lengthOf, multiply, rotateAbout, translate, type Mat4, type Vec3 } from './space'

/** How long a payoff stands before the scene puts itself back, in milliseconds. */
export const STAY = 6200

/** A number on a spring: where it is and how fast it goes. */
export interface Spring {
  x: number
  v: number
}
export const spring = (x = 0): Spring => ({ x, v: 0 })
/** Moves a spring toward `goal` for `seconds`. More stiffness is quicker, more drag stops sooner. */
export const springTo = (
  s: Spring,
  goal: number,
  stiffness: number,
  drag: number,
  seconds: number
) => {
  s.v += ((goal - s.x) * stiffness - s.v * drag) * seconds
  s.x += s.v * seconds
}

/** The same "random" numbers every time, from 0 to 1, so a scene always starts out looking the same. */
export const dice = (seed: number) => () => {
  seed = (seed * 16807) % 2147483647
  return seed / 2147483647
}

/** A small bit that flies off and lands: grass, soil, ice, a splinter. */
export interface Bit {
  /** Place and speed. */
  p: Vec3
  v: Vec3
  /** Angle, and how fast it turns. */
  a: number
  w: number
  /** Width and length. */
  s: number
  k: number
  /** Seconds since it came off. */
  age: number
}

/** Something loose: falls, bounces, rolls. */
export class Loose {
  /** Its speed, how it turns, and which way up it is. */
  v: Vec3 = [0, 0, 0]
  w: Vec3 = [0, 0, 0]
  M: Mat4 = identity()
  /** How hard it hit the floor in the last step. 0 for no hit. */
  thud = 0
  /** Its place and radius, how well it bounces, and how soon rolling stops. */
  constructor(
    public p: Vec3,
    public r: number,
    public bounce = 0.6,
    public roll = 1.6
  ) {}
  step(h: number, g = 7, wall = 9, floor = 0) {
    const { p, v } = this
    this.thud = 0
    v[2] -= g * h
    this.p = [p[0] + v[0] * h, p[1] + v[1] * h, p[2] + v[2] * h]
    if (Math.abs(this.p[0]) > wall) {
      this.p[0] = Math.sign(this.p[0]) * wall
      v[0] *= -0.5
    }
    if (this.p[2] <= floor + this.r) {
      this.p[2] = floor + this.r
      if (v[2] < -0.45) {
        this.thud = -v[2]
        v[2] *= -this.bounce
      } else {
        v[2] = 0
      }
      const f = Math.max(0, 1 - this.roll * h * (v[2] ? 0.4 : 1))
      v[0] *= f
      v[1] *= f
      this.w = [-v[1] / this.r, v[0] / this.r, 0]
    }
    const a = lengthOf(this.w)
    if (a > 0.02) this.M = multiply(rotateAbout(this.w, a * h), this.M)
  }
  get at(): Mat4 {
    return multiply(translate(...this.p), this.M)
  }
}

/** Follows one finger, and tells a tap from a drag. */
export const fingerTrack = (host: ToyHost) => {
  let x0 = 0
  let y0 = 0
  let t0 = 0
  let far = 0
  return {
    down(x: number, y: number) {
      x0 = x
      y0 = y
      t0 = host.now()
      far = 0
    },
    move(x: number, y: number) {
      far = Math.max(far, Math.hypot(x - x0, y - y0))
      return [x - x0, y - y0] as [number, number]
    },
    get tap() {
      return far < 9 && host.now() - t0 < 350
    },
  }
}
