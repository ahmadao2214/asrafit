/** Points and moves for the History toys. Metres, z up, the floor at z = 0, y away from the camera. */
export type Vec3 = [number, number, number]
/** A 4x4 matrix, column by column, the way a shader reads it. */
export type Mat4 = number[]

export const { PI } = Math

export const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
export const mul = (a: Vec3, by: number): Vec3 => [a[0] * by, a[1] * by, a[2] * by]
export const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
]
export const lengthOf = (a: Vec3) => Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2])
export const unit = (a: Vec3): Vec3 => {
  const length = lengthOf(a) || 1
  return [a[0] / length, a[1] / length, a[2] / length]
}

export const clamp = (x: number, low = 0, high = 1) => Math.max(low, Math.min(high, x))
export const mix = (a: number, b: number, t: number) => a + (b - a) * t
/** 0 to 1, slow at both ends. */
export const ease = (t: number) => {
  const c = clamp(t)
  return c * c * (3 - 2 * c)
}
export const lerp = (a: Vec3, b: Vec3, t: number): Vec3 => [
  mix(a[0], b[0], t),
  mix(a[1], b[1], t),
  mix(a[2], b[2], t),
]

export const identity = (): Mat4 => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]
export const translate = (x: number, y: number, z: number): Mat4 => [
  1,
  0,
  0,
  0,
  0,
  1,
  0,
  0,
  0,
  0,
  1,
  0,
  x,
  y,
  z,
  1,
]
export const scale = (x: number, y = x, z = x): Mat4 => [
  x,
  0,
  0,
  0,
  0,
  y,
  0,
  0,
  0,
  0,
  z,
  0,
  0,
  0,
  0,
  1,
]
export const rotateX = (angle: number): Mat4 => {
  const c = Math.cos(angle)
  const s = Math.sin(angle)
  return [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]
}
export const rotateY = (angle: number): Mat4 => {
  const c = Math.cos(angle)
  const s = Math.sin(angle)
  return [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]
}
export const rotateZ = (angle: number): Mat4 => {
  const c = Math.cos(angle)
  const s = Math.sin(angle)
  return [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]
}
/** A turn round any axis. */
export const rotateAbout = (axis: Vec3, angle: number): Mat4 => {
  const [x, y, z] = unit(axis)
  const c = Math.cos(angle)
  const s = Math.sin(angle)
  const k = 1 - c
  return [
    c + x * x * k,
    y * x * k + z * s,
    z * x * k - y * s,
    0,
    x * y * k - z * s,
    c + y * y * k,
    z * y * k + x * s,
    0,
    x * z * k + y * s,
    y * z * k - x * s,
    c + z * z * k,
    0,
    0,
    0,
    0,
    1,
  ]
}
/** Leans whatever stands on the floor: its top moves by this much for each metre of height. */
export const shear = (x: number, y = 0): Mat4 => [1, 0, 0, 0, 0, 1, 0, 0, x, y, 1, 0, 0, 0, 0, 1]

/** The move `b`, then the move `a`. */
export const multiply = (a: Mat4, b: Mat4): Mat4 => {
  const out = [] as number[]
  for (let c = 0; c < 16; c += 4) {
    const x = b[c]
    const y = b[c + 1]
    const z = b[c + 2]
    const w = b[c + 3]
    out[c] = a[0] * x + a[4] * y + a[8] * z + a[12] * w
    out[c + 1] = a[1] * x + a[5] * y + a[9] * z + a[13] * w
    out[c + 2] = a[2] * x + a[6] * y + a[10] * z + a[14] * w
    out[c + 3] = a[3] * x + a[7] * y + a[11] * z + a[15] * w
  }
  return out
}
/** Several moves in one. The last one happens first. */
export const chain = (...moves: Mat4[]): Mat4 => moves.reduce(multiply)
/** Where a move puts a point. */
export const apply = (m: Mat4, p: Vec3): Vec3 => [
  m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12],
  m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13],
  m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14],
]
/** Where a move points a direction. */
export const applyDirection = (m: Mat4, n: Vec3): Vec3 =>
  unit([
    m[0] * n[0] + m[4] * n[1] + m[8] * n[2],
    m[1] * n[0] + m[5] * n[1] + m[9] * n[2],
    m[2] * n[0] + m[6] * n[1] + m[10] * n[2],
  ])
/** Puts a shape made between z = 0 and 1 between two points. */
export const between = (a: Vec3, b: Vec3): Mat4 => {
  const along = sub(b, a)
  const z = unit(along)
  const x = unit(cross(Math.abs(z[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], z))
  const y = cross(z, x)
  return [...x, 0, ...y, 0, ...along, 0, ...a, 1]
}
