/**
 * Chalk mesh: the sculpted body, built once from lofted rings.
 *
 * Ported from the approved Round 3D prototype (`engine/pipeline/sculpt.mjs`). Every number and
 * every operation follows the prototype, so the buffers match it byte for byte.
 *
 * Vertex layout, 52 bytes (13 x f32), the hybrid shader's `skin` input:
 *   0  f32x4  position (metres, bind space), material
 *   16 f32x4  normal, ambient occlusion
 *   32 u8x4   bone a, bone b, weight of b (0..255), part id
 *   36 u8x16  MUSCLE_REGIONS weights, normalised to sum <= 1 (fingers: byte 36 is the finger's
 *             lateral offset, 128 + mm)
 * Bones 0..54 are JOINT_NAMES; 55, 56 and 57 are the prop, the second prop and the environment.
 */
import { CHALK_MUSCLE_REGIONS as MUSCLE_REGIONS } from './muscles'
import { JOINT_NAMES } from '../motion'
import type { Vec3 } from '../types'
import { FINGERS, HEIGHTS, REST, SPINE, add, cross, mul, sat, smooth, sub, unit } from './pose'

/** Muscle regions, in vertex-mask byte order. */
export { MUSCLE_REGIONS }
export type MuscleRegion = (typeof MUSCLE_REGIONS)[number]

export const VERTEX_BYTES = 52
export const VERTEX_FLOATS = 13

export interface MeshBuffers {
  /** VERTEX_FLOATS floats per vertex (the u8 fields live in the last 5 floats' bytes). */
  v: Float32Array
  i: Uint16Array
}
/** A built mesh. The buffers are shared and must be treated as read-only. */
export interface ChalkMesh {
  buffers(): MeshBuffers
}

type Bone = string | number
export type BoneRef = [Bone, Bone, number]
type Mask = Partial<Record<MuscleRegion, number>>
export interface RingVertex {
  p: Vec3
  b: BoneRef
  mat?: number
  mask?: Mask
  ao?: number
}
interface Vertex {
  p: Vec3
  n: Vec3
  b: [number, number, number]
  mat: number
  mask: number[]
  ao: number
  part: string
}

/** A mesh under construction. Scratch: build it, take buffers(), drop it. */
export interface Geometry {
  V: Vertex[]
  I: number[]
  vertex(
    p: Vec3,
    n: Vec3,
    b: BoneRef,
    mat?: number,
    mask?: Mask,
    ao?: number,
    part?: string
  ): number
  loft<R>(
    part: string,
    N: number,
    rows: readonly R[],
    fn: (row: R, x: number, y: number, i: number, t: number) => RingVertex,
    reverse?: boolean
  ): void
  buffers(): MeshBuffers
}

const ZERO: Vec3 = [0, 0, 0]

function partId(part: string): number {
  if (part.startsWith('palm')) return 1
  if (part.startsWith('finger')) return 2
  if (part === 'trunk') return 3
  if (part.startsWith('leg')) return 4
  if (part === 'head') return 5
  if (part.startsWith('shoulder')) return 6
  if (part.startsWith('arm')) return 7
  return 0
}

export function geometry(names: readonly string[] = JOINT_NAMES): Geometry {
  const V: Vertex[] = []
  const I: number[] = []
  function vertex(
    p: Vec3,
    n: Vec3,
    b: BoneRef,
    mat = 0,
    mask: Mask = {},
    ao = 1,
    part = ''
  ): number {
    const weights = MUSCLE_REGIONS.map((k) => sat(mask[k] || 0))
    const den = Math.max(
      1,
      weights.reduce((a, w) => a + w, 0)
    )
    V.push({
      p,
      n,
      b: b.map((x, i) => (i === 2 || typeof x === 'number' ? x : names.indexOf(x))) as [
        number,
        number,
        number,
      ],
      mat,
      mask: weights.map((v) => v / den),
      ao,
      part,
    })
    return V.length - 1
  }
  function loft<R>(
    part: string,
    N: number,
    rows: readonly R[],
    fn: (row: R, x: number, y: number, i: number, t: number) => RingVertex,
    reverse = false
  ): void {
    const start = V.length
    rows.forEach((row, i) => {
      for (let a = 0; a < N; a++) {
        const t = (a * 2 * Math.PI) / N
        const r = fn(row, Math.cos(t), Math.sin(t), i, t)
        vertex(mul(r.p, 0.001), ZERO, r.b, r.mat, r.mask, r.ao, part)
      }
    })
    const ix = (a: number, i: number) => start + i * N + ((a + N) % N)
    for (let i = 0; i < rows.length; i++)
      for (let a = 0; a < N; a++) {
        const get = (da: number, di: number) =>
          V[ix(a + da, Math.max(0, Math.min(rows.length - 1, i + di)))].p
        const tangent = sub(get(1, 0), get(-1, 0))
        const h = sub(get(0, 1), get(0, -1))
        V[ix(a, i)].n = mul(unit(cross(tangent, h)), reverse ? -1 : 1)
        if (i) {
          const A = ix(a, i - 1)
          const B = ix(a + 1, i - 1)
          const C = ix(a + 1, i)
          const D = ix(a, i)
          I.push(...(reverse ? [A, C, B, A, D, C] : [A, B, C, A, C, D]))
        }
      }
    for (const i of [0, rows.length - 1])
      for (let j = 1; j < N - 1; j++) {
        const t = [ix(0, i), ix(j, i), ix(j + 1, i)]
        I.push(...((i === 0) !== reverse ? t.reverse() : t))
      }
  }
  function buffers(): MeshBuffers {
    const data = new Float32Array(V.length * VERTEX_FLOATS)
    const bytes = new Uint8Array(data.buffer)
    V.forEach(({ p, n, b, mat, mask, ao, part }, i) => {
      if (b[0] < 0 || b[1] < 0 || !isFinite(p[0] + n[0] + ao + mat)) throw Error('Bad vertex ' + i)
      data.set([p[0], p[1], p[2], mat, n[0], n[1], n[2], ao], VERTEX_FLOATS * i)
      const o = i * VERTEX_BYTES + 32
      bytes[o] = b[0]
      bytes[o + 1] = b[1]
      bytes[o + 2] = Math.round(b[2] * 255)
      bytes[o + 3] = partId(part)
      for (let k = 0; k < mask.length; k++) bytes[o + 4 + k] = Math.round(mask[k] * 255)
      if (part.startsWith('finger'))
        bytes[o + 4] = 128 + Math.round(1000 * (REST[names[b[0]]][0] - 0.191 * Math.sign(p[0])))
    })
    if (V.length > 0x10000) throw Error('Mesh too large for 16-bit indices: ' + V.length)
    return { v: data, i: new Uint16Array(I) }
  }
  return { V, I, vertex, loft, buffers }
}

const abs = Math.abs
const sq = (x: number) => x * x
const G = (x: number, c: number, w: number) => Math.exp(-sq((x - c) / w))
const rise = (x: number, a: number, b: number, c: number, d: number) =>
  smooth(a, b, x) * smooth(d, c, x)
const fixed = (n: string): BoneRef => [n, n, 0]

function trunk(z: number): BoneRef {
  let i = 0
  while (i < HEIGHTS.length - 2 && z > HEIGHTS[i + 1]) i++
  return [SPINE[i], SPINE[i + 1], sat((z - HEIGHTS[i]) / (HEIGHTS[i + 1] - HEIGHTS[i]))]
}

type Row3 = readonly [number, number, number]
type Row4 = readonly [number, number, number, number]

// Sculpted rib cage and pelvis. Profile is [height, half-width, anterior, posterior].
// prettier-ignore
const TRUNK_ROWS: readonly Row4[] = [
  [-102, 65, 52, 72], [-85, 109, 70, 113], [-55, 152, 82, 134], [-25, 173, 94, 141], [6, 178, 95, 139],
  [39, 171, 96, 128], [63, 162, 95, 115], [82, 153, 94, 104], [94, 146, 93, 98], [111, 142, 92, 95],
  [115, 140, 91, 94], [143, 134, 90, 92], [179, 131, 92, 94], [210, 132, 95, 96], [239, 137, 98, 98],
  [271, 149, 103, 102], [298, 159, 109, 106], [317, 166, 111, 107], [333, 171, 111, 110], [344, 174, 116, 111],
  [358, 182, 121, 113], [383, 192, 127, 115], [414, 201, 125, 111], [433, 202, 121, 110], [456, 199, 115, 108],
  [472, 193, 110, 105], [489, 185, 97, 99], [501, 179, 91, 94], [514, 166, 79, 86], [528, 127, 67, 79],
  [551, 86, 57, 68], [576, 61, 53, 59], [611, 55, 51, 54], [650, 52, 49, 54], [684, 48, 48, 49],
  [700, 35, 37, 44],
]
// Asymmetrical sagittal profile, a cut jaw plane and a domed crown. [z, half-width, depth, offset].
// prettier-ignore
const HEAD_ROWS: readonly Row4[] = [
  [-51, 25, 32, -65], [-42, 42, 50, -51], [-23, 59, 66, -36], [-7, 68, 78, -25], [16, 73, 91, -19],
  [36, 81, 96, -16], [49, 84, 95, -16], [61, 85, 95, -15], [70, 86, 101, -16], [86, 87, 102, -14],
  [109, 85, 100, -10], [137, 76, 92, -6], [158, 60, 75, -3], [174, 39, 48, -3], [181, 14, 17, -3],
]
// prettier-ignore
const LEG_ROWS: readonly Row4[] = [
  [-899, 34, 35, 0], [-873, 39, 41, 0], [-831, 38, 42, 2], [-810, 39, 43, 2], [-806, 37, 41, 2],
  [-762, 37, 44, 4], [-723, 44, 51, 6], [-687, 52, 59, 10], [-644, 63, 68, 13], [-612, 69, 72, 16],
  [-577, 68, 71, 14], [-550, 63, 65, 11], [-526, 57, 58, 7], [-504, 55, 54, 3], [-486, 55, 55, 0],
  [-471, 58, 58, -3], [-455, 61, 60, -4], [-437, 61, 62, -3], [-413, 62, 63, 1], [-392, 66, 67, 2],
  [-360, 73, 76, 0], [-331, 80, 84, 0], [-305, 86, 89, 0], [-283, 90, 93, -1], [-246, 90, 94, -1],
  [-228, 91, 97, 0], [-222, 95, 100, 0], [-190, 99, 105, 0], [-154, 103, 106, 0], [-124, 105, 109, 0],
  [-95, 106, 111, 0], [-74, 106, 112, 0], [-52, 104, 112, 3], [-21, 101, 109, 5], [13, 94, 100, 5],
  [42, 84, 86, 6], [64, 62, 68, 6], [83, 25, 27, 3],
]
// prettier-ignore
const ARM_ROWS: readonly Row3[] = [
  [-89, 23, 24], [-70, 30, 31], [-42, 31, 33], [4, 35, 37], [54, 43, 43], [102, 50, 51], [136, 50, 51],
  [172, 43, 45], [201, 40, 43], [220, 42, 44], [254, 49, 52], [287, 55, 61], [311, 59, 66], [334, 61, 69],
  [361, 60, 68], [382, 59, 66], [398, 59, 65], [414, 63, 68], [428, 70, 71], [445, 75, 77], [462, 80, 80],
  [479, 81, 81], [496, 78, 76], [513, 68, 67], [527, 53, 54], [539, 33, 36], [545, 13, 15],
]
// prettier-ignore
const SHOULDER_ROWS: readonly Row3[] = [
  [0, 50, 52], [35, 59, 58], [65, 69, 59], [94, 75, 56], [117, 76, 54], [138, 76, 54], [159, 75, 55],
  [177, 73, 55], [194, 70, 53], [213, 60, 47], [229, 42, 36], [239, 14, 12],
]
// prettier-ignore
const PALM_ROWS: readonly Row3[] = [
  [-164, 26, 10], [-156, 40, 15], [-147, 45, 17], [-135, 45, 19], [-122, 42, 20], [-109, 38, 21],
  [-95, 35, 22], [-82, 32, 24], [-72, 30, 26], [-54, 23, 21],
]
// prettier-ignore
const FINGER_ROWS: readonly (readonly [number, number])[] = [
  [-22, 0.48], [-16, 0.84], [-8, 0.91], [0, 0.94], [10, 0.98], [20, 1], [30, 1], [40, 1], [50, 1.03],
  [60, 1.08], [69, 0.67],
]
// prettier-ignore
const SHOE_ROWS: readonly Row4[] = [
  [-84, 25, 13, 40], [-78, 46, 7, 56], [-62, 59, 2, 65], [-42, 63, 0, 69], [-16, 65, 0, 74], [0, 65, 0, 78],
  [33, 62, 1, 89], [69, 56, 3, 110], [94, 52, 2, 135], [113, 52, 0, 140], [129, 53, 0, 130], [147, 54, 0, 119],
  [174, 55, 0, 121], [202, 54, 0, 126], [219, 44, 3, 110], [225, 24, 9, 87],
]

function buildBody(): MeshBuffers {
  const mesh = geometry(JOINT_NAMES)
  const { loft } = mesh
  loft('trunk', 32, TRUNK_ROWS, ([z, w, front, back], x, y) => {
    const a = abs(x)
    const f = -y
    const pec = G(a, 0.48, 0.365) * G(z, 401, 62)
    const serr = G(a, 0.8, 0.16) * G(z, 325, 80)
    const absForm =
      G(a, 0.23, 0.18) * (G(z, 299, 24) + G(z, 237, 25) + G(z, 181, 26) + G(z, 128, 31))
    const pit = G(a, 0, 0.09) * rise(z, 125, 180, 452, 485)
    const lat = G(a, 0.75, 0.24) * G(z, 393, 99)
    const trap = G(a, 0.34, 0.22) * G(z, 458, 88)
    const r =
      y < 0
        ? front +
          pec * 25 +
          absForm * 12 +
          serr * 8 -
          pit * 7 +
          G(z, 486 + 18 * a, 10) * G(a, 0.46, 0.41) * 9
        : back + lat * 16 + trap * 15 - pit * 11 + G(a, 0.42, 0.32) * G(z, 7, 71) * 6
    const m: Mask = {
      chest:
        rise(z, 317 + 32 * a, 355 + 18 * a, 459, 516 - 32 * a) *
        rise(a, 0.01, 0.1, 0.77, 0.97) *
        smooth(0.2, 0.53, f),
      core: rise(z, 120 + 50 * a, 153 + 32 * a, 270, 368 - 68 * a) * smooth(0.43, 0.86, f),
      lower_back: rise(z, 94, 154, 247, 337) * smooth(0.26, 0.68, y),
      lats:
        rise(z, 140 + 122 * a, 230 + 89 * a, 445, 503) *
        smooth(0.04, 0.44, a) *
        smooth(-0.47, 0.26, y),
      upper_back: rise(z, 365 + 95 * a, 400 + 76 * a, 510, 564) * smooth(0.04, 0.54, y),
      glutes: rise(z, -62, -28, 44, 94) * smooth(0.13, 0.62, y) * smooth(0.03, 0.25, a),
      hip_flexors: rise(z, -45, 7, 82, 123) * smooth(0.16, 0.54, a) * smooth(0.2, 0.62, f),
    }
    // The outer chest follows the clavicle. Keep midline and neck on the spine.
    const lift = smooth(285, 490, z) * smooth(62, 175, a * w)
    const b: BoneRef =
      lift > 0 ? ['spine_05', x > 0 ? 'clavicle_l' : 'clavicle_r', lift * 0.94] : trunk(z)
    return {
      p: [w * x, r * y * (1 + 0.19 * a * a), z],
      b,
      mat: z <= 111 ? 1 : 0,
      mask: m,
      ao:
        1 -
        0.09 * pit -
        0.1 * G(z, 330, 12) * smooth(0.2, 0.72, f) -
        0.08 * G(z, 545, 28) -
        0.05 * G(z, 115, 11),
    }
  })
  loft('head', 24, HEAD_ROWS, ([z, w, d, off], x, y) => {
    const lower = smooth(31, -48, z)
    const front = Math.max(0, -y)
    const bevel = 1 + 0.28 * front * front * abs(x) * smooth(152, 70, z)
    return {
      p: [
        w * x * bevel,
        off + d * y * (1 + 0.31 * x * x * front * smooth(155, 92, z)),
        663 + z + lower * 28 * (y + 1) * 0.5,
      ],
      b: fixed('head'),
      ao: 1 - 0.12 * lower,
    }
  })
  for (const side of ['l', 'r'] as const) {
    const s = side === 'l' ? 1 : -1
    const key = (a: string) => a + '_' + side
    const fix = (a: string) => fixed(key(a))
    const hip = 100 * s
    const ax = 191 * s
    // Quadriceps sweep, medial teardrop, high hamstring and full seat. A single
    // ring strip continues from the ankle all the way through the knee.
    loft('leg_' + side, 20, LEG_ROWS, ([z, w, d, off], x, y) => {
      const outer = x * s
      const front = -y
      const quad = G(z, -235, 117)
      const calf = G(z, -602, 74)
      const bulge =
        1 +
        0.109 * quad * G(outer, 0.6, 0.31) +
        0.12 * G(z, -356, 51) * G(outer, -0.51, 0.32) +
        0.09 * calf * G(outer, -0.38, 0.32)
      const r =
        d * bulge +
        G(z, -455, 31) * smooth(0.5, 0.94, front) * 13 +
        G(z, -619, 115) * G(outer, 0.18, 0.19) * smooth(0.4, 0.8, front) * 8 +
        quad * G(outer, 0, 0.26) * smooth(0.4, 0.85, front) * 17 +
        G(z, -35, 79) * smooth(0.25, 0.94, y) * 8
      let b: BoneRef = [key('calf'), key('thigh'), smooth(-518, -395, z)]
      if (z > -141) b = [key('thigh'), 'pelvis', smooth(-137 - 22 * y, 56 - 42 * y, z)]
      const mask: Mask = {
        quads:
          rise(z, -405 + 40 * outer, -326 + 47 * outer, -148 + 22 * outer, -55 + 36 * outer) *
          smooth(-0.14, 0.36, front + 0.07 * outer - 0.14 * G(z, -320, 85)),
        hamstrings: rise(z, -450, -344, -137, -52) * smooth(-0.07, 0.39, y - 0.14 * outer),
        calves: rise(z, -796, -680, -554, -477) * smooth(0.05, 0.56, y),
        glutes:
          rise(z, -130 + 38 * outer, -86 + 27 * outer, 28, 90) *
          smooth(0.0, 0.54, y + 0.24 * outer),
        hip_flexors: rise(z, -207, -124, -20, 40) * smooth(0.36, 0.77, front),
      }
      return {
        p: [hip + (z > -230 ? -s * smooth(-230, 66, z) * 14 : 0) + x * w * bulge, y * r + off, z],
        b,
        mask,
        mat: z <= -810 ? 2 : z >= -222 ? 1 : 0,
        ao: 1 - 0.12 * G(z, -489, 22) - 0.1 * G(z, -222, 9) - 0.14 * G(z, -865, 35),
      }
    })
    // Shoulder cap, bicipital furrow and brachioradialis, continuous at the elbow.
    loft('arm_' + side, 16, ARM_ROWS, ([z, w, d], x, y) => {
      const outer = x * s
      const front = -y
      const belly = G(z, 337, 66)
      const delt = G(z, 470, 61)
      let b: BoneRef = [key('lowerarm'), key('upperarm'), smooth(156, 247, z)]
      if (z > 400)
        b = [
          key('upperarm'),
          key('clavicle'),
          0.18 * smooth(413, 522, z) * smooth(0.8, -0.6, outer),
        ]
      const mask: Mask = {
        front_delts:
          rise(z, 378, 435, 498, 553) * smooth(0.1, 0.73, front) * smooth(-0.81, -0.25, outer),
        side_delts: rise(z, 366, 438, 503, 565) * smooth(0.51, 0.94, outer),
        rear_delts:
          rise(z, 380, 432, 492, 549) * smooth(0.19, 0.64, y) * smooth(-0.85, -0.2, outer),
        biceps: rise(z, 228, 279, 366, 431) * smooth(-0.05, 0.51, front),
        triceps: rise(z, 212, 280, 376, 447) * smooth(-0.08, 0.47, y),
        forearms: rise(z, -58, 39, 137, 192),
      }
      return {
        p: [
          ax + x * w + s * (delt * 9 - 23 * smooth(500, 560, z)),
          y * (d + 13 * belly * G(x, 0, 0.48)) - 3 * belly,
          z,
        ],
        b,
        mask,
        ao: 1 - 0.12 * G(z, 202, 24) - 0.07 * G(z, 399, 17),
      }
    })
    // Bridge clavicle into cap with an independently skin-weighted trapezius.
    loft(
      'shoulder_' + side,
      14,
      SHOULDER_ROWS,
      ([t, w, h], x, y) => ({
        p: [s * t, x * w, 503 - (12 * t) / 224 + y * h * (y < 0 ? 1.65 : 1.15)],
        b: ['spine_05', key('clavicle'), smooth(18, 163, t)],
        mask: {
          upper_back: smooth(0.1, 0.7, x) * smooth(205, 120, t),
          chest: smooth(-0.2, -0.7, x) * 0.55 * smooth(187, 120, t),
          front_delts: smooth(108, 180, t) * smooth(0.15, -0.54, x),
          side_delts: smooth(130, 191, t) * smooth(-0.25, 0.54, y),
          rear_delts: smooth(120, 178, t) * smooth(0.3, 0.77, x),
        },
        ao: 0.96,
      }),
      s < 0
    )
    loft('palm_' + side, 14, PALM_ROWS, ([z, w, d], x, y) => ({
      p: [ax + x * w, y * d, z],
      b: [key('hand'), key('lowerarm'), smooth(-81, -45, z) * 0.65],
      ao: 0.95,
    }))
    for (const finger of FINGERS) {
      const [a, b, c] = [1, 2, 3].map((i) => key(finger + '_0' + i))
      const r = finger === 'thumb' ? 15 : finger === 'pinky' ? 10 : 12
      loft('finger_' + side, 8, FINGER_ROWS, ([z, u], x, y) => ({
        p: add(mul(REST[c], 1000), [x * r * u, y * r * u, z]),
        b: z > 30 ? [b, a, sat((z - 30) / 30)] : [c, b, sat(z / 30)],
        ao: 0.97,
      }))
    }
    // Rockered outsole with a cinched arch, high heel counter, low toe and a
    // recessed graphite band. Mesh anchored at the ball, local +Y points back.
    loft(
      'shoe_' + side,
      18,
      SHOE_ROWS,
      ([t, w, low, top], x, y) => {
        const h = (Math.sign(y) * Math.pow(abs(y), 0.48) + 1) * 0.5
        const z = low + h * (top - low)
        const width = Math.sign(x) * Math.pow(abs(x), 0.55) * w * (1 - 0.17 * h)
        const mat = z - low <= 20 ? 3 : t > 173 || (t > 45 && t < 105 && h > 0.45) ? 5 : 4
        return {
          p: [hip + width, -150 + t, -960.5 + z],
          b: fix('ball'),
          mat,
          ao: 0.97 - 0.14 * smooth(65, 120, t) * h,
        }
      },
      true
    )
  }
  return mesh.buffers()
}

let body: MeshBuffers | null = null

/**
 * The sculpted body. Built on first use and cached (only the packed buffers are kept);
 * every call returns the same read-only buffers.
 */
export function sculpt(): ChalkMesh {
  return {
    buffers: () => (body ??= buildBody()),
  }
}
