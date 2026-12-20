/**
 * Chalk mesh pose: the per-frame bone matrices that skin the sculpted body (sculpt.ts).
 *
 * Ported from the approved Round 3D prototype (`engine/pipeline/pose.mjs`). World metres,
 * z up. Bind columns point to anatomical left, posterior and superior. The arithmetic follows
 * the prototype operation for operation so the matrices match it bit for bit.
 */
import { createFrameInputs, JOINT_NAMES, sampleMotion, type Motion } from '../motion'
import type { FrameInputs, Vec3 } from '../types'

/** Three axes (x, y, z), each a unit vector. */
export type Basis = [Vec3, Vec3, Vec3]

export const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
export const mul = (a: Vec3, t: number): Vec3 => [a[0] * t, a[1] * t, a[2] * t]
export const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
]
export const len = (a: Vec3): number => Math.hypot(a[0], a[1], a[2])
export function unit(a: Vec3, fallback: Vec3 = [1, 0, 0]): Vec3 {
  const length = len(a)
  return length > 1e-8 ? mul(a, 1 / length) : fallback
}
export const mix = (a: Vec3, b: Vec3, t: number): Vec3 => add(mul(a, 1 - t), mul(b, t))
export const sat = (x: number): number => Math.max(0, Math.min(x, 1))
export const smooth = (a: number, b: number, x: number): number => {
  const t = sat((x - a) / (b - a))
  return t * t * (3 - 2 * t)
}
export const proj = (a: Vec3, z: Vec3): Vec3 => sub(a, mul(z, dot(a, z)))

const Y: Vec3 = [0, 1, 0]
const Z: Vec3 = [0, 0, 1]

/** An orthonormal basis whose z is `up` and whose x is `side` made perpendicular to it. */
export function basis(up: Vec3, side: Vec3): Basis {
  const z = unit(up, Z)
  const projected = proj(side, z)
  const length = len(projected)
  const x =
    length > 1e-8 ? mul(projected, 1 / length) : unit(cross(z, Math.abs(z[1]) < 0.9 ? Y : Z))
  return [x, cross(z, x), z]
}

/** Column `i` of a row-major 3x3 (or the top 3 rows of a 4x4). */
const axis = (m: readonly (readonly number[])[], i: number): Vec3 => [m[0][i], m[1][i], m[2][i]]

export const SPINE = [
  'pelvis',
  'spine_01',
  'spine_02',
  'spine_03',
  'spine_04',
  'spine_05',
  'neck_01',
  'neck_02',
  'head',
] as const
/** Bind heights of SPINE, millimetres. */
export const HEIGHTS = [0, 37, 105, 177, 262, 457, 575, 627, 678] as const
export const FINGERS = ['index', 'middle', 'ring', 'pinky', 'thumb'] as const

/** The bind pose: every joint's rest position, metres. */
function bindPose(): Record<string, Vec3> {
  const rest: Record<string, Vec3> = {}
  SPINE.forEach((n, i) => (rest[n] = [0, 0, HEIGHTS[i] * 0.001]))
  for (const side of ['l', 'r'] as const) {
    const s = side === 'l' ? 1 : -1
    const put = (name: string, x: number, y: number, z: number) =>
      (rest[name + '_' + side] = mul([x, y, z], 0.001))
    put('clavicle', s * 17, 0, 507)
    put('upperarm', s * 191, 0, 480)
    put('lowerarm', s * 191, 0, 202)
    put('hand', s * 191, 0, -70)
    put('thigh', s * 100, 0, -24)
    put('calf', s * 100, 0, -457)
    put('foot', s * 100, 0, -878)
    put('ball', s * 100, -150, -953)
    FINGERS.forEach((name, j) => {
      for (let k = 1; k <= 3; k++)
        put(name + '_0' + k, s * 191 + (1.5 - j) * 22, 0, -150 - (k - 1) * 30)
    })
  }
  return rest
}

/** Rest positions, metres. Read-only. */
export const REST: Readonly<Record<string, Vec3>> = bindPose()

/** Roll precomputation only needs limb frames. Skip the spine and 30 finger bones then. */
function frames(f: FrameInputs, limbsOnly = false): Record<string, Basis> {
  const J = f.joints
  const F: Record<string, Basis> = {}
  const hips = unit(sub(J.thigh_l, J.thigh_r))
  const shoulders = unit(sub(J.upperarm_l, J.upperarm_r))
  if (!limbsOnly) {
    for (let i = 0; i < 8; i++) {
      const a = J[SPINE[Math.max(i - 2, 0)]]
      const b = J[SPINE[Math.min(8, i + 2)]]
      F[SPINE[i]] = basis(sub(b, a), mix(hips, shoulders, smooth(0, 500, HEIGHTS[i])))
    }
    F.head = [axis(f.headR, 0), axis(f.headR, 1), axis(f.headR, 2)]
  }
  for (const side of ['l', 'r'] as const) {
    const key = (n: string) => n + '_' + side
    const j = (n: string) => J[key(n)]
    const sg = side === 'l' ? 1 : -1
    const wrist = j('hand')
    const knuckles = mix(j('middle_01'), j('ring_01'), 0.5)
    const palm = (F[key('hand')] = basis(sub(wrist, knuckles), sub(j('index_01'), j('pinky_01'))))
    if (!limbsOnly) {
      for (const n of FINGERS) {
        const p = j(n + '_01')
        const q = j(n + '_02')
        const r = j(n + '_03')
        const lateral = unit(proj(palm[0], unit(sub(p, r))), palm[1])
        F[key(n + '_01')] = basis(sub(p, q), lateral)
        F[key(n + '_02')] = basis(sub(p, r), lateral)
        F[key(n + '_03')] = basis(sub(q, r), lateral)
      }
    }
    const up = sg === 1 ? f.footUpL : f.footUpR
    const forward = unit(proj(sub(j('ball'), j('foot')), up))
    const foot = (F[key('foot')] = F[key('ball')] = basis(up, cross(up, forward)))
    const cl = unit(mul(sub(j('upperarm'), j('clavicle')), sg))
    if (!limbsOnly) F[key('clavicle')] = basis(proj(F.spine_05[2], cl), cl)
    // The bend-plane normal is ill conditioned near lockout. Fade its influence
    // before normalization, carrying twist from proximal and distal landmarks.
    for (const leg of [true, false]) {
      const [a, b, c] = leg ? ['thigh', 'calf', 'foot'] : ['upperarm', 'lowerarm', 'hand']
      const u = unit(sub(j(a), j(b)))
      const v = unit(sub(j(b), j(c)))
      const h = mul(cross(u, v), leg ? 1 : -1)
      const fallback = leg ? mix(hips, foot[0], 0.62) : mix(shoulders, mul(palm[0], sg), 0.2)
      const plane = mix(fallback, unit(h, fallback), smooth(0.055, 0.34, len(h)))
      const prox = basis(u, add(plane, mul(leg ? hips : cl, 0.11)))
      const dist = basis(v, add(plane, mul(leg ? foot[0] : mul(palm[0], sg), leg ? 0.32 : 0.33)))
      F[key(a)] = prox
      F[key(b)] = dist
    }
  }
  return F
}

/** The original lateral step swings through the corner. Delay lateral travel
 * until the leading sole clears the box, then solve the knee in its bend plane
 * using the two recorded bone lengths. Both planted poses stay fixed. */
export function clearStep(frame: FrameInputs) {
  const { thigh_l: hip, calf_l: knee, foot_l: ankle, ball_l: toe } = frame.joints
  const x = ankle[0]
  if (x <= -0.342 || x >= 0.14) return
  const beside = -0.342 + 0.04 * smooth(-0.342, -0.09, x)
  const dx = (x - beside) * (1 - smooth(-0.09, 0.14, x))
  if (!dx) return
  const upper = len(sub(knee, hip))
  const lower = len(sub(ankle, knee))
  ankle[0] -= dx
  toe[0] -= dx
  const axis = unit(sub(ankle, hip))
  const bend = unit(proj(sub(knee, hip), axis))
  const reach = len(sub(ankle, hip))
  const along = (upper * upper - lower * lower + reach * reach) / (2 * reach)
  const across = Math.sqrt(Math.max(0, upper * upper - along * along))
  for (let i = 0; i < 3; i++) knee[i] = hip[i] + axis[i] * along + bend[i] * across
}

/** The limb bones whose roll is smoothed over the loop. */
const ROLL_KEYS = [
  'upperarm_l',
  'upperarm_r',
  'lowerarm_l',
  'lowerarm_r',
  'thigh_l',
  'thigh_r',
  'calf_l',
  'calf_r',
] as const

/** Per loop frame: each ROLL_KEYS bone's smoothed x axis. */
export type RollTable = Record<(typeof ROLL_KEYS)[number], Vec3>[]

/**
 * Cyclic roll field for singularities, computed once per clip and independent of playback
 * order. Axial aim and all 55 translations stay exact; only the limbs' twist is smoothed
 * (a 9-frame triangle window around the loop).
 */
export function rollTable(motion: Motion): RollTable {
  const N = motion.loopFrames
  const fps = motion.consts.fps
  const scratch = createFrameInputs(motion)
  const raw = Array.from({ length: N }, (_, i) => {
    sampleMotion(motion, i / fps, scratch)
    if (motion.consts.clip === 'lateral_step_up_clean') clearStep(scratch)
    return frames(scratch, true)
  })
  return raw.map((f, i) => {
    const row = {} as Record<(typeof ROLL_KEYS)[number], Vec3>
    for (const k of ROLL_KEYS) {
      const x: Vec3 = [0, 0, 0]
      for (let j = -4; j <= 4; j++) {
        const a = raw[(i + j + N) % N][k][0]
        for (let l = 0; l < 3; l++) x[l] += a[l] * (5 - Math.abs(j))
      }
      row[k] = basis(f[k][2], x)[0]
    }
    return row
  })
}

export const BONE_COUNT = JOINT_NAMES.length
/** Floats in adapt()'s output: one column-major mat4 per joint, in JOINT_NAMES order. */
export const BONE_FLOATS = BONE_COUNT * 16
/** The first prop transform follows the bones and three camera vectors in the draw block. */
export const PROP_MATRIX = BONE_FLOATS + 12

/**
 * The skinning matrices for one frame: bind space to world, one column-major mat4 per joint in
 * JOINT_NAMES order (the shader's `bone` array). `phase` is the loop position in [0, 1), used to
 * read `table`. Pass `out` to reuse a buffer of BONE_FLOATS floats.
 */
export function adapt(
  f: FrameInputs,
  table: ReturnType<typeof rollTable> | null,
  phase: number,
  out?: Float32Array
): Float32Array {
  const F = frames(f)
  const B = out ?? new Float32Array(BONE_FLOATS)
  if (table && table.length) {
    const t = (((phase % 1) + 1) % 1) * table.length
    const i = Math.floor(t) % table.length
    const a = table[i]
    const b = table[(i + 1) % table.length]
    for (const k of ROLL_KEYS) F[k] = basis(F[k][2], mix(a[k], b[k], t - Math.floor(t)))
  }
  for (let i = 0; i < BONE_COUNT; i++) {
    const name = JOINT_NAMES[i]
    const [x, y, z] = F[name]
    const p = f.joints[name]
    const r = REST[name]
    // inverse bind is a pure translation by -rest
    const T = add(p, add(mul(x, -r[0]), add(mul(y, -r[1]), mul(z, -r[2]))))
    const o = i * 16
    B[o] = x[0]
    B[o + 1] = x[1]
    B[o + 2] = x[2]
    B[o + 3] = 0
    B[o + 4] = y[0]
    B[o + 5] = y[1]
    B[o + 6] = y[2]
    B[o + 7] = 0
    B[o + 8] = z[0]
    B[o + 9] = z[1]
    B[o + 10] = z[2]
    B[o + 11] = 0
    B[o + 12] = T[0]
    B[o + 13] = T[1]
    B[o + 14] = T[2]
    B[o + 15] = 1
  }
  return B
}

/** Bone `i` of adapt()'s output applied to the bind-space point `p`. */
export function apply(B: Float32Array, i: number, p: Vec3): Vec3 {
  const a = i * 16
  const [x, y, z] = p
  return [0, 1, 2].map(
    (r) => B[a + r] * x + B[a + 4 + r] * y + B[a + 8 + r] * z + B[a + 12 + r]
  ) as Vec3
}
