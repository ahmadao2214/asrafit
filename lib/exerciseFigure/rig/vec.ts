/**
 * Small allocation-free 3-vector helpers for the rig. Every function writes into `o` and
 * returns it; `o` may alias an input. Reads take any array-like (input joints are plain arrays).
 */
export type RV = ArrayLike<number>
export type V = Float64Array

export const vec = (): V => new Float64Array(3)

export function set(o: V, x: number, y: number, z: number): V {
  o[0] = x
  o[1] = y
  o[2] = z
  return o
}

export function copy(o: V, a: RV): V {
  return set(o, a[0], a[1], a[2])
}

/** o = a - b */
export function sub(o: V, a: RV, b: RV): V {
  return set(o, a[0] - b[0], a[1] - b[1], a[2] - b[2])
}

/** o = a + b * s */
export function madd(o: V, a: RV, b: RV, s: number): V {
  return set(o, a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s)
}

/** o = a + (b - a) * t */
export function lerp(o: V, a: RV, b: RV, t: number): V {
  return set(o, a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t)
}

export function dot(a: RV, b: RV): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

export function norm(a: RV): number {
  return Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2])
}

/** The build script's `unit`: v / (|v| + 1e-12). */
export function unit(o: V, a: RV): V {
  const d = norm(a) + 1e-12
  return set(o, a[0] / d, a[1] / d, a[2] / d)
}

/** o = a x b */
export function cross(o: V, a: RV, b: RV): V {
  return set(o, a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])
}

/** An orthonormal frame, stored as three column vectors (lateral, forward, up). */
export interface Frame {
  l: V
  f: V
  u: V
}

export const frame = (): Frame => ({ l: vec(), f: vec(), u: vec() })

const tmp = vec()

/** The build script's `frame_of(up, side)`: columns (lateral, forward, up). */
export function frameOf(F: Frame, up: RV, side: RV): Frame {
  unit(F.u, up)
  madd(tmp, side, F.u, -dot(side, F.u))
  unit(F.l, tmp)
  cross(F.f, F.l, F.u)
  return F
}

/** numpy.interp for x inside [xp[0], xp[n - 1]] (clamped outside). */
export function interp(x: number, xp: readonly number[], fp: readonly number[]): number {
  const n = xp.length
  if (x <= xp[0]) return fp[0]
  if (x >= xp[n - 1]) return fp[n - 1]
  let i = 0
  while (x >= xp[i + 1]) i++
  const slope = (fp[i + 1] - fp[i]) / (xp[i + 1] - xp[i])
  return slope * (x - xp[i]) + fp[i]
}
