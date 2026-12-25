/** The small maths of a live scene. Metres, z up; the athlete faces -y and their left is +x. */
import { add, cross, dot, len, mix, mul, sat, smooth, sub } from '../exerciseFigure/chalk/pose'
import type { Vec3 } from '../exerciseFigure/types'

export { add, cross, dot, len, mix, mul, sat, smooth, sub, type Vec3 }

export function unit(a: Vec3, fallback: Vec3 = [0, 0, 1]): Vec3 {
  const length = len(a)
  return length > 1e-7 ? mul(a, 1 / length) : fallback
}
export const clamp = (x: number, low: number, high: number) => Math.min(high, Math.max(low, x))
export const lerp = (a: number, b: number, k: number) => a + (b - a) * k
/** 0 to 1 with a soft start and a soft end. */
export const ease = (x: number) => {
  const t = sat(x)
  return t * t * (3 - 2 * t)
}

/** Where a thing is and which way it is turned: its own x, y and z, and its zero point. */
export interface Frame {
  x: Vec3
  y: Vec3
  z: Vec3
  o: Vec3
}

/** Rows. */
export type Mat = [Vec3, Vec3, Vec3]
export const rot = (r: Mat, v: Vec3): Vec3 => [dot(r[0], v), dot(r[1], v), dot(r[2], v)]
export const mm = (a: Mat, b: Mat): Mat => {
  const columns: Mat = [
    [b[0][0], b[1][0], b[2][0]],
    [b[0][1], b[1][1], b[2][1]],
    [b[0][2], b[1][2], b[2][2]],
  ]
  const row = (r: Vec3): Vec3 => [dot(r, columns[0]), dot(r, columns[1]), dot(r, columns[2])]
  return [row(a[0]), row(a[1]), row(a[2])]
}
export const rx = (a: number): Mat => {
  const c = Math.cos(a)
  const s = Math.sin(a)
  return [
    [1, 0, 0],
    [0, c, -s],
    [0, s, c],
  ]
}
export const ry = (a: number): Mat => {
  const c = Math.cos(a)
  const s = Math.sin(a)
  return [
    [c, 0, s],
    [0, 1, 0],
    [-s, 0, c],
  ]
}
export const rz = (a: number): Mat => {
  const c = Math.cos(a)
  const s = Math.sin(a)
  return [
    [c, -s, 0],
    [s, c, 0],
    [0, 0, 1],
  ]
}

/** Turns one direction into another evenly. */
export function slerp(a: Vec3, b: Vec3, k: number): Vec3 {
  const p = unit(a)
  const q = unit(b)
  const angle = Math.acos(clamp(dot(p, q), -1, 1))
  if (angle < 1e-4) return q
  const s = Math.sin(angle)
  if (s < 1e-4) return unit(mix(p, q, k))
  return add(mul(p, Math.sin((1 - k) * angle) / s), mul(q, Math.sin(k * angle) / s))
}

/** A two-bone reach that bends towards `pole`: the middle joint, and where the end got to. */
export function ik(from: Vec3, target: Vec3, pole: Vec3, a: number, b: number): [Vec3, Vec3] {
  const way = unit(sub(target, from))
  const d = clamp(len(sub(target, from)), Math.abs(a - b) + 0.008, a + b - 0.003)
  const along = (a * a - b * b + d * d) / (2 * d)
  const bend = unit(sub(pole, mul(way, dot(pole, way))), [0, -1, 0])
  const out = Math.sqrt(Math.max(0, a * a - along * along))
  return [add(add(from, mul(way, along)), mul(bend, out)), add(from, mul(way, d))]
}

/** A number on a spring. */
export class Spring {
  v = 0
  constructor(public x = 0) {}
  /** Stiffness and damping per second, whatever the frame rate. */
  to(goal: number, stiffness: number, damping: number, dt: number) {
    this.v += ((goal - this.x) * stiffness - this.v * damping) * dt
    this.x += this.v * dt
    return this.x
  }
}
