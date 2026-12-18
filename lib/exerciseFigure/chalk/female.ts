// The female athlete: the sculpted body reshaped in bind space, and the same recorded joints with
// the shoulders brought in. Hands, feet, hips and equipment stay where the recording put them, so
// every grip and landing carries over. Ported unchanged from the landing page (#340,
// gallery/asrafit-33/source/female.ts) so the app and the landing page draw the same woman.
import { base64ToBytes } from '../motion'
import type { Vec3 } from '../types'

type P = [number, number, number]

const sat = (x: number) => Math.max(0, Math.min(1, x))
const smooth = (a: number, b: number, x: number) => {
  const t = sat((x - a) / (b - a))
  return t * t * (3 - 2 * t)
}
const G = (x: number, c: number, w: number) => Math.exp(-(((x - c) / w) ** 2))
function keys(z: number, k: readonly (readonly number[])[]) {
  if (z <= k[0][0]) return k[0][1]
  for (let i = 1; i < k.length; i++)
    if (z <= k[i][0]) return k[i - 1][1] + (k[i][1] - k[i - 1][1]) * smooth(k[i - 1][0], k[i][0], z)
  return k[k.length - 1][1]
}

/** Hair colour, shadow and light. Reads on the whiteboard and on the chalkboard. */
export const HAIR_LOW = [0.17, 0.1, 0.075] as const
export const HAIR_HIGH = [0.36, 0.215, 0.15] as const

/** Bind-space hairline on the head, in metres: hair where this is positive. */
export const hairline = (x: number, y: number, z: number) =>
  z + 0.92 * y - 0.705 + 0.9 * Math.abs(x) * Math.max(0, -y - 0.02)

/** Shoulder joints move this far toward the spine, metres. */
export const SHOULDER = 0.034

/** Torso half-width relative to the original build, by height in mm. The kit seams divide by it. */
export const WIDTH: readonly (readonly [number, number])[] = [
  [-60, 1.03],
  [20, 1.045],
  [95, 0.95],
  [170, 0.81],
  [235, 0.805],
  [320, 0.82],
  [400, 0.835],
  [470, 0.81],
  [520, 0.79],
  [575, 0.78],
  [640, 0.7],
  [700, 0.72],
]
const DEPTH = [
  [-60, 1],
  [40, 1],
  [105, 0.93],
  [180, 0.8],
  [300, 0.82],
  [420, 0.78],
  [520, 0.76],
  [600, 0.72],
  [700, 0.72],
]
const ARM = [
  [-89, 0.76],
  [0, 0.74],
  [110, 0.73],
  [210, 0.75],
  [320, 0.72],
  [400, 0.73],
  [470, 0.7],
  [545, 0.72],
]
const LEG = [
  [-899, 0.8],
  [-810, 0.78],
  [-700, 0.82],
  [-600, 0.83],
  [-480, 0.82],
  [-380, 0.89],
  [-230, 0.98],
  [-100, 1.04],
  [0, 1.045],
  [90, 1],
]

/** Reshape one bind-space point. `p` is in millimetres; `part` is the sculpt's part id. */
export function reshape([x, y, z]: P, part: number): P {
  const s = x < 0 ? -1 : 1
  const ax = Math.abs(x)
  if (part === 3) {
    const d = keys(z, DEPTH)
    let Y = y * d
    // An athletic chest under a close tank: one soft form each side, easing into the ribs.
    if (y < 0) {
      const f = smooth(0, 70, -y)
      Y -=
        f * (31 * G(ax, 70, 46) * G(z, 374, z > 374 ? 62 : 46) - 4 * G(ax, 0, 20) * G(z, 372, 44))
    }
    // Seat: fuller and a touch higher.
    else Y += 10 * G(z, -8, 62) * G(ax, 78, 56) * smooth(0, 60, y)
    return [x * keys(z, WIDTH), Y, z]
  }
  if (part === 6) return [x * 0.8, y * 0.78, 498 + (z - 503) * 0.77]
  if (part === 5) {
    // Head in bind space: 663 is the origin of the sculpt's rings. Smaller, with a finer jaw, and
    // the hair sits a few millimetres proud of the skin behind the hairline.
    const h = z - 663
    const jaw = smooth(50, -40, h)
    const q: P = [
      x * (0.9 - 0.17 * jaw),
      -12 + (y + 12) * (0.925 - 0.07 * jaw),
      z - (h > 0 ? h * 0.035 : 0),
    ]
    const hair = smooth(-2, 10, hairline(q[0] / 1000, q[1] / 1000, q[2] / 1000) * 1000)
    const d: P = [q[0], q[1] + 12, q[2] - 735]
    const l = Math.hypot(d[0], d[1], d[2]) || 1
    return [
      q[0] + (d[0] / l) * 5 * hair,
      q[1] + (d[1] / l) * 5 * hair,
      q[2] + (d[2] / l) * 5 * hair,
    ]
  }
  if (part === 4) {
    const k = keys(z, LEG)
    const cx = 100 * s
    return [
      cx + (x - cx) * k,
      y * (k - 0.02) + (z > -160 && y > 0 ? 9 * G(z, -40, 75) * smooth(0, 70, y) : 0),
      z,
    ]
  }
  if (part === 7) {
    const k = keys(z, ARM)
    const cx = 191 * s
    return [cx + (x - cx) * k, y * k, z]
  }
  if (part === 1) {
    const cx = 191 * s
    return [cx + (x - cx) * 0.86, y * 0.84, z]
  }
  if (part === 0) {
    const cx = 100 * s
    return [cx + (x - cx) * 0.85, y, z]
  }
  return [x, y, z]
}

/**
 * The female body from the standard one: same vertex layout, weights and part ids (13 floats per
 * vertex, part id in byte 35). Normals follow the inverse transpose of the reshape's Jacobian.
 */
export function femaleBody(v: Float32Array) {
  const out = v.slice()
  const bytes = new Uint8Array(out.buffer)
  const n = v.length / 13
  const e = 0.05
  const cr = (p: number[], q: number[]) => [
    p[1] * q[2] - p[2] * q[1],
    p[2] * q[0] - p[0] * q[2],
    p[0] * q[1] - p[1] * q[0],
  ]
  for (let i = 0; i < n; i++) {
    const o = i * 13
    const part = bytes[o * 4 + 35]
    if (part === 2) continue
    const p: P = [v[o] * 1000, v[o + 1] * 1000, v[o + 2] * 1000]
    const q = reshape(p, part)
    const J = [0, 1, 2].map((a) => {
      const u = [...p] as P
      const w = [...p] as P
      u[a] += e
      w[a] -= e
      const A = reshape(u, part)
      const B = reshape(w, part)
      return A.map((c, j) => (c - B[j]) / (2 * e))
    })
    // Rows of J are the columns of the Jacobian. Its cofactor matrix carries the normal.
    const [a, b, c] = J
    const C = [cr(b, c), cr(c, a), cr(a, b)]
    const N = [v[o + 4], v[o + 5], v[o + 6]]
    const r = [0, 1, 2].map((j) => C[0][j] * N[0] + C[1][j] * N[1] + C[2][j] * N[2])
    const l = Math.hypot(r[0], r[1], r[2]) || 1
    for (let j = 0; j < 3; j++) {
      out[o + j] = q[j] / 1000
      out[o + 4 + j] = r[j] / l
    }
  }
  return out
}

/**
 * Narrow the shoulders by `SHOULDER` and solve each elbow again so the hand stays where it was
 * recorded. Works in place on a sampled frame's joints, between `sampleMotion` and `adapt`.
 */
export function narrow(joints: Record<string, Vec3>) {
  for (const side of ['l', 'r'] as const) {
    const S = joints['upperarm_' + side]
    const E = joints['lowerarm_' + side]
    const H = joints['hand_' + side]
    const C = joints['clavicle_' + side]
    const a = Math.hypot(E[0] - S[0], E[1] - S[1], E[2] - S[2])
    const b = Math.hypot(H[0] - E[0], H[1] - E[1], H[2] - E[2])
    const dx = S[0] - C[0]
    const dy = S[1] - C[1]
    const dz = S[2] - C[2]
    const k = SHOULDER / Math.hypot(dx, dy, dz)
    const nx = S[0] - dx * k
    const ny = S[1] - dy * k
    const nz = S[2] - dz * k
    let ux = H[0] - nx
    let uy = H[1] - ny
    let uz = H[2] - nz
    const D = Math.hypot(ux, uy, uz)
    ux /= D
    uy /= D
    uz /= D
    let bx = E[0] - nx
    let by = E[1] - ny
    let bz = E[2] - nz
    const t = bx * ux + by * uy + bz * uz
    bx -= ux * t
    by -= uy * t
    bz -= uz * t
    const l = Math.hypot(bx, by, bz) || 1
    const reach = Math.min(D, (a + b) * 0.9995)
    const al = (a * a - b * b + reach * reach) / (2 * reach)
    const ac = Math.sqrt(Math.max(0, a * a - al * al))
    const f = D / reach
    S[0] = nx
    S[1] = ny
    S[2] = nz
    E[0] = nx + ux * al * f + (bx / l) * ac
    E[1] = ny + uy * al * f + (by / l) * ac
    E[2] = nz + uz * al * f + (bz / l) * ac
  }
}

/**
 * Positions and normals (6 floats per vertex) of the female body, from the standard body's
 * baked buffers. Shared by the bake script and the test that checks the bake is current.
 */
export function femaleBodyShape({ data, vertexBytes }: { data: string; vertexBytes: number }) {
  const bytes = base64ToBytes(data)
  const standard = new Float32Array(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + vertexBytes)
  )
  const female = femaleBody(standard)
  const n = female.length / 13
  const shape = new Float32Array(n * 6)
  for (let i = 0; i < n; i++) {
    shape.set(female.subarray(i * 13, i * 13 + 3), i * 6)
    shape.set(female.subarray(i * 13 + 4, i * 13 + 7), i * 6 + 3)
  }
  return shape
}
