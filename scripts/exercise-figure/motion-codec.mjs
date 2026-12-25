// Encoder side of the exercise-figure motion format (.wfm). The byte layout is in
// docs/exercise-figure/motion-format.md; the decoder is lib/exerciseFigure/motion/.
//
// The encoder evaluates its own curves (same formulas as the decoder) so that each
// bone's direction is fitted against the *decoded* parent joint (closed loop): errors
// then do not add up along the chain from the pelvis to the fingertips.

import fs from 'node:fs'
import path from 'node:path'

// ---------------------------------------------------------------------------
// Skeleton (skeleton id 1). Keep in sync with lib/exerciseFigure/motion/skeleton.ts.

const FINGERS = ['thumb', 'index', 'middle', 'ring', 'pinky']
const arm = (s) => [
  `clavicle_${s}`,
  `upperarm_${s}`,
  `lowerarm_${s}`,
  `hand_${s}`,
  ...FINGERS.flatMap((f) => [1, 2, 3].map((i) => `${f}_0${i}_${s}`)),
]
const leg = (s) => [`thigh_${s}`, `calf_${s}`, `foot_${s}`, `ball_${s}`]

/** Topological order: every joint comes after its parent. */
export const JOINT_ORDER = [
  'pelvis',
  'spine_01',
  'spine_02',
  'spine_03',
  'spine_04',
  'spine_05',
  'neck_01',
  'neck_02',
  'head',
  ...arm('l'),
  ...arm('r'),
  ...leg('l'),
  ...leg('r'),
]

/** Anatomical parent of each joint (null for the root). */
export const PARENT = (() => {
  const p = {
    pelvis: null,
    spine_01: 'pelvis',
    spine_02: 'spine_01',
    spine_03: 'spine_02',
    spine_04: 'spine_03',
    spine_05: 'spine_04',
    neck_01: 'spine_05',
    neck_02: 'neck_01',
    head: 'neck_02',
  }
  for (const s of ['l', 'r']) {
    p[`clavicle_${s}`] = 'spine_05'
    p[`upperarm_${s}`] = `clavicle_${s}`
    p[`lowerarm_${s}`] = `upperarm_${s}`
    p[`hand_${s}`] = `lowerarm_${s}`
    for (const f of FINGERS) {
      p[`${f}_01_${s}`] = `hand_${s}`
      p[`${f}_02_${s}`] = `${f}_01_${s}`
      p[`${f}_03_${s}`] = `${f}_02_${s}`
    }
    p[`thigh_${s}`] = 'pelvis'
    p[`calf_${s}`] = `thigh_${s}`
    p[`foot_${s}`] = `calf_${s}`
    p[`ball_${s}`] = `foot_${s}`
  }
  return p
})()

/** ClipConsts.jointNames for skeleton id 1 (the order clip.json uses). */
export const JOINT_NAMES = [...JOINT_ORDER].sort()

export const fingerJoints = (s) => FINGERS.flatMap((f) => [1, 2, 3].map((i) => `${f}_0${i}_${s}`))

// ---------------------------------------------------------------------------
// Format constants (keep in sync with lib/exerciseFigure/motion/decode.ts).

export const MAGIC = [0x57, 0x46, 0x4d] // "WFM"
export const VERSION = 2
export const VERSION_V3 = 3
export const SKELETON_ID = 1
export const LEN_EXP = 14 // bone lengths and rigid offsets in units of 2^-14 m (0.061 mm)
export const LEN_EG_K = 8 // Exp-Golomb order for lengths and offsets
export const HEADER_BYTES = 11 + 13 * 4
export const PROP_KINDS = {
  none: 0,
  kettlebell: 1,
  barbell: 2,
  dumbbell: 3,
  medball: 4,
  trapbar: 5,
  dowel: 6,
  cable_bar: 7,
  // 8: basketball (#448)
  rower_handle: 9,
  rower_seat: 10,
  ski_handle: 11,
  air_bike_arm: 12,
  rope: 13,
  d_handle: 14,
  row_handle: 15,
  pull_bar: 16,
  band: 17,
  taut_band: 18,
  knee_band: 19,
  chest_band: 20,
  foot_band: 21,
  weight_plate: 22,
}
export const ENV_KINDS = {
  none: 0,
  bench: 1,
  box: 2,
  highbar: 3,
  lowbar: 4,
  dipbars: 5,
  incline_bench: 6,
  foam_roller: 7,
  stability_ball: 8,
  wall: 9,
  lat_machine: 10,
  // 11: hoop (#448)
  rower: 12,
  ski_erg: 13,
  air_bike: 14,
  sled: 15,
  tank: 16,
  cable_station: 17,
  band_post: 18,
  ankle_bar: 19,
}
export const MODE = { POS: 0, DIR: 1, RIGID: 2 }

// ---------------------------------------------------------------------------
// Loading

export function loadClip(clipDir) {
  const consts = JSON.parse(fs.readFileSync(path.join(clipDir, 'clip.json'), 'utf8'))
  if (consts.env_M !== undefined && consts.envM === undefined) consts.envM = consts.env_M
  if (consts.env_dims !== undefined && consts.envDims === undefined)
    consts.envDims = consts.env_dims
  const raw = JSON.parse(fs.readFileSync(path.join(clipDir, 'inputs.json'), 'utf8'))
  const keys = Object.keys(raw.frames)
    .map(Number)
    .sort((a, b) => a - b)
  const frames = keys.map((k) => {
    const f = raw.frames[String(k)]
    return {
      joints: f.joints,
      footUpL: f.foot_up_l,
      footUpR: f.foot_up_r,
      headR: f.head_R,
      propM: f.prop_M ?? null,
      prop2M: f.prop2_M ?? null,
    }
  })
  const expected = consts.last - consts.first + 1
  if (frames.length !== expected)
    throw new Error(`${clipDir}: ${frames.length} frames, clip.json says ${expected}`)
  if (JSON.stringify(consts.joint_names) !== JSON.stringify(JOINT_NAMES)) {
    throw new Error(`${clipDir}: joint names differ from skeleton ${SKELETON_ID}`)
  }
  return { name: consts.clip, consts, frames }
}

// ---------------------------------------------------------------------------
// Vector and rotation math (rotation matrices are arrays of rows)

export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
export const scale = (a, s) => [a[0] * s, a[1] * s, a[2] * s]
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
]
export const norm = (a) => Math.hypot(a[0], a[1], a[2])
export const normalize = (a) => scale(a, 1 / norm(a))
export const mv = (R, v) => [dot(R[0], v), dot(R[1], v), dot(R[2], v)]
export const mtv = (R, v) => [
  R[0][0] * v[0] + R[1][0] * v[1] + R[2][0] * v[2],
  R[0][1] * v[0] + R[1][1] * v[1] + R[2][1] * v[2],
  R[0][2] * v[0] + R[1][2] * v[1] + R[2][2] * v[2],
]
export const mm = (A, B) =>
  A.map((r) => [0, 1, 2].map((c) => r[0] * B[0][c] + r[1] * B[1][c] + r[2] * B[2][c]))
export const transpose = (A) => [0, 1, 2].map((c) => [A[0][c], A[1][c], A[2][c]])
export const rot3 = (M4) => M4.slice(0, 3).map((r) => r.slice(0, 3))
export const trans3 = (M4) => [M4[0][3], M4[1][3], M4[2][3]]

export function quatToMat([w, x, y, z]) {
  return [
    [1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y)],
    [2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x)],
    [2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y)],
  ]
}

export function matToQuat(R) {
  const t = R[0][0] + R[1][1] + R[2][2]
  let q
  if (t > 0) {
    const s = Math.sqrt(t + 1) * 2
    q = [0.25 * s, (R[2][1] - R[1][2]) / s, (R[0][2] - R[2][0]) / s, (R[1][0] - R[0][1]) / s]
  } else if (R[0][0] > R[1][1] && R[0][0] > R[2][2]) {
    const s = Math.sqrt(1 + R[0][0] - R[1][1] - R[2][2]) * 2
    q = [(R[2][1] - R[1][2]) / s, 0.25 * s, (R[0][1] + R[1][0]) / s, (R[0][2] + R[2][0]) / s]
  } else if (R[1][1] > R[2][2]) {
    const s = Math.sqrt(1 + R[1][1] - R[0][0] - R[2][2]) * 2
    q = [(R[0][2] - R[2][0]) / s, (R[0][1] + R[1][0]) / s, 0.25 * s, (R[1][2] + R[2][1]) / s]
  } else {
    const s = Math.sqrt(1 + R[2][2] - R[0][0] - R[1][1]) * 2
    q = [(R[1][0] - R[0][1]) / s, (R[0][2] + R[2][0]) / s, (R[1][2] + R[2][1]) / s, 0.25 * s]
  }
  const n = Math.hypot(...q)
  return q.map((v) => v / n)
}

/** Nearest rotation (polar decomposition by Newton iteration). */
export function orthonormalize(R) {
  let X = R
  for (let i = 0; i < 20; i++) {
    const inv = invert3(transpose(X))
    X = X.map((r, a) => r.map((v, b) => 0.5 * (v + inv[a][b])))
  }
  return X
}

function invert3(A) {
  const [[a, b, c], [d, e, f], [g, h, i]] = A
  const det = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g)
  return [
    [(e * i - f * h) / det, (c * h - b * i) / det, (b * f - c * e) / det],
    [(f * g - d * i) / det, (a * i - c * g) / det, (c * d - a * f) / det],
    [(d * h - e * g) / det, (b * g - a * h) / det, (a * e - b * d) / det],
  ]
}

/** Rotation vector (axis * angle) -> matrix. Same formula as the decoder. */
export function expMap(v) {
  const th = Math.hypot(v[0], v[1], v[2])
  const half = th * 0.5
  const s = th < 1e-12 ? 0.5 : Math.sin(half) / th
  return quatToMat([Math.cos(half), v[0] * s, v[1] * s, v[2] * s])
}

/** Matrix -> rotation vector (angle < pi). */
export function logMap(R) {
  let [w, x, y, z] = matToQuat(R)
  if (w < 0) [w, x, y, z] = [-w, -x, -y, -z]
  const s = Math.hypot(x, y, z)
  if (s < 1e-12) return [2 * x, 2 * y, 2 * z]
  const th = 2 * Math.atan2(s, w)
  return [(x / s) * th, (y / s) * th, (z / s) * th]
}

/** Angle between two rotations, radians. */
function angleBetween(A, B) {
  const R = mm(transpose(A), B)
  return Math.acos(Math.max(-1, Math.min(1, (R[0][0] + R[1][1] + R[2][2] - 1) / 2)))
}

/**
 * The frame rotation nearest the middle of a track: the one whose furthest other frame is
 * closest. Rotation vectors about it stay short (under pi for any track spanning less than a
 * full turn), so they never reach the log map's wrap at pi.
 */
export function rotationCentre(Rs) {
  let best = Rs[0]
  let bestWorst = Infinity
  for (const C of Rs) {
    let worst = 0
    for (const R of Rs) {
      worst = Math.max(worst, angleBetween(C, R))
      if (worst >= bestWorst) break
    }
    if (worst < bestWorst) {
      bestWorst = worst
      best = C
    }
  }
  return best
}

/**
 * Rotation vectors of `Rs` in R0's frame, unwrapped: v and v - 2 pi v/|v| are the same
 * rotation, and each frame takes the one nearest the frame before, so every channel is
 * continuous for the curve fit.
 */
export function rotationVectors(Rs, R0) {
  const R0t = transpose(R0)
  const out = []
  for (const R of Rs) {
    let v = logMap(mm(R0t, R))
    const prev = out[out.length - 1]
    const th = norm(v)
    if (prev && th > 1e-9) {
      let best = v
      let bestD = norm(sub(v, prev))
      for (const k of [-2, -1, 1, 2]) {
        const alt = scale(v, (th + 2 * Math.PI * k) / th)
        const d = norm(sub(alt, prev))
        if (d < bestD) {
          best = alt
          bestD = d
        }
      }
      v = best
    }
    out.push(v)
  }
  return out
}

/** Rotation R minimising sum |R a_i - b_i|^2 (Horn's quaternion method). */
export function horn(A, B) {
  const S = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ]
  for (let i = 0; i < A.length; i++)
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) S[r][c] += A[i][r] * B[i][c]
  const [[xx, xy, xz], [yx, yy, yz], [zx, zy, zz]] = S
  const N = [
    [xx + yy + zz, yz - zy, zx - xz, xy - yx],
    [yz - zy, xx - yy - zz, xy + yx, zx + xz],
    [zx - xz, xy + yx, -xx + yy - zz, yz + zy],
    [xy - yx, zx + xz, yz + zy, -xx - yy + zz],
  ]
  let shift = 0
  for (const r of N) for (const v of r) shift += Math.abs(v)
  let q = [1, 0, 0, 0]
  for (let it = 0; it < 2000; it++) {
    const n = [0, 1, 2, 3].map(
      (r) => shift * q[r] + N[r][0] * q[0] + N[r][1] * q[1] + N[r][2] * q[2] + N[r][3] * q[3]
    )
    const l = Math.hypot(...n)
    q = n.map((v) => v / l)
  }
  return quatToMat(q)
}

export const rotAngle = (A, B) => {
  // angle of A^T B
  const t =
    dot([A[0][0], A[1][0], A[2][0]], [B[0][0], B[1][0], B[2][0]]) +
    dot([A[0][1], A[1][1], A[2][1]], [B[0][1], B[1][1], B[2][1]]) +
    dot([A[0][2], A[1][2], A[2][2]], [B[0][2], B[1][2], B[2][2]])
  return Math.acos(Math.max(-1, Math.min(1, (t - 1) / 2)))
}

// ---------------------------------------------------------------------------
// Unit directions: stereographic projection from the antipode of one of 26 poles.

export function poleDir(index) {
  const i = Math.floor(index / 9) - 1
  const j = (Math.floor(index / 3) % 3) - 1
  const k = (index % 3) - 1
  return normalize([i, j, k])
}

export function poleBasis(index) {
  const r = poleDir(index)
  const a = Math.abs(r[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1]
  const e1 = normalize(cross(a, r))
  const e2 = cross(r, e1)
  return { r, e1, e2 }
}

/** The pole closest to all of `dirs` (maximises the smallest cosine). */
export function choosePole(dirs) {
  let best = -1
  let bestScore = -Infinity
  for (let p = 0; p < 27; p++) {
    if (p === 13) continue
    const r = poleDir(p)
    const score = Math.min(...dirs.map((d) => dot(d, r)))
    if (score > bestScore) {
      bestScore = score
      best = p
    }
  }
  return best
}

export function stereoEncode(u, basis) {
  const d = 1 + dot(u, basis.r)
  return [dot(u, basis.e1) / d, dot(u, basis.e2) / d]
}

export function stereoDecode(a, b, { r, e1, e2 }) {
  const s = a * a + b * b
  const k = 1 / (1 + s)
  return [0, 1, 2].map((c) => ((1 - s) * r[c] + 2 * a * e1[c] + 2 * b * e2[c]) * k)
}

// ---------------------------------------------------------------------------
// Curves: one periodic uniform cubic B-spline per channel, M control points over the
// N-frame loop, control points quantised to a power of two.

export function basis(f) {
  const f2 = f * f
  const f3 = f2 * f
  return [(1 - f) ** 3 / 6, (3 * f3 - 6 * f2 + 4) / 6, (-3 * f3 + 3 * f2 + 3 * f + 1) / 6, f3 / 6]
}

/** Value of the curve at loop position s (frames, 0 <= s < N). */
export function evalCurve(ctrl, N, s) {
  const M = ctrl.length
  if (M === 1) return ctrl[0]
  const u = (s * M) / N
  const i = Math.floor(u)
  const w = basis(u - i)
  let v = 0
  for (let k = 0; k < 4; k++) v += w[k] * ctrl[(((i - 1 + k) % M) + M) % M]
  return v
}

function solve(A, b) {
  const n = b.length
  const M = A.map((r, i) => [...r, b[i]])
  for (let c = 0; c < n; c++) {
    let p = c
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r
    ;[M[c], M[p]] = [M[p], M[c]]
    for (let r = c + 1; r < n; r++) {
      const f = M[r][c] / M[c][c]
      if (f === 0) continue
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]
    }
  }
  const x = Array.from({ length: n }, () => 0)
  for (let r = n - 1; r >= 0; r--) {
    let s = M[r][n]
    for (let k = r + 1; k < n; k++) s -= M[r][k] * x[k]
    x[r] = s / M[r][r]
  }
  return x
}

/** Weighted least-squares control points for M. */
function lsFit(x, M, weights) {
  const N = x.length
  const AtA = Array.from({ length: M }, () => Array.from({ length: M }, () => 0))
  const Atb = Array.from({ length: M }, () => 0)
  for (let n = 0; n < N; n++) {
    const u = (n * M) / N
    const i = Math.floor(u)
    const w = basis(u - i)
    const idx = [0, 1, 2, 3].map((k) => (((i - 1 + k) % M) + M) % M)
    for (let a = 0; a < 4; a++) {
      Atb[idx[a]] += weights[n] * w[a] * x[n]
      for (let b = 0; b < 4; b++) AtA[idx[a]][idx[b]] += weights[n] * w[a] * w[b]
    }
  }
  return solve(AtA, Atb)
}

/**
 * Smallest M whose quantised curve stays within `tol` of every sample.
 * Returns { ints, exp, M, ctrl, maxErr } with ctrl = ints * 2^-exp.
 */
export function fitChannel(x, tol, { qRatio = 0.5, minimax = 3 } = {}) {
  const N = x.length
  const exp = Math.ceil(-Math.log2(tol * qRatio))
  const q = 2 ** -exp
  const tryM = (M) => {
    let weights = Array.from({ length: N }, () => 1)
    let best = null
    for (let pass = 0; pass <= minimax; pass++) {
      const c = M === 1 ? [x.reduce((a, b) => a + b, 0) / N] : lsFit(x, M, weights)
      if (M === 1) {
        // the midrange minimises the max error of a constant
        c[0] = (Math.min(...x) + Math.max(...x)) / 2
      }
      const ints = c.map((v) => Math.round(v / q))
      const ctrl = ints.map((k) => k * q)
      const errs = x.map((v, n) => Math.abs(evalCurve(ctrl, N, n) - v))
      const maxErr = Math.max(...errs)
      if (!best || maxErr < best.maxErr) best = { ints, ctrl, exp, M, maxErr }
      if (maxErr <= tol || M === 1) break
      // push the fit towards minimax: weight the worst frames up
      weights = weights.map((w, n) => w * (1 + (errs[n] / tol) ** 2))
    }
    return best
  }
  for (let M = 1; M <= N; M++) {
    const r = tryM(M)
    if (r.maxErr <= tol) return r
    // a constant can never fix it; skip ahead faster once far from tolerance
  }
  return tryM(N)
}

// ---------------------------------------------------------------------------
// Bit stream

export class BitWriter {
  constructor() {
    this.bytes = []
    this.cur = 0
    this.n = 0
  }
  bit(b) {
    this.cur = (this.cur << 1) | (b & 1)
    if (++this.n === 8) {
      this.bytes.push(this.cur)
      this.cur = 0
      this.n = 0
    }
  }
  bits(v, count) {
    if (v < 0 || v >= 2 ** count) throw new Error(`value ${v} does not fit ${count} bits`)
    for (let i = count - 1; i >= 0; i--) this.bit(Math.floor(v / 2 ** i) & 1)
  }
  /** Exp-Golomb, order 0, unsigned. */
  ue(v) {
    const x = v + 1
    const len = Math.floor(Math.log2(x)) + 1
    for (let i = 1; i < len; i++) this.bit(0)
    this.bits(x, len)
  }
  se(v) {
    this.ue(zigzag(v))
  }
  /** Exp-Golomb of order k: floor(v / 2^k) as order 0, then k low bits. */
  ueK(v, k) {
    this.ue(Math.floor(v / 2 ** k))
    this.bits(v % 2 ** k, k)
  }
  seK(v, k) {
    this.ueK(zigzag(v), k)
  }
  rice(v, k) {
    const qv = Math.floor(v / 2 ** k)
    for (let i = 0; i < qv; i++) this.bit(1)
    this.bit(0)
    if (k) this.bits(v % 2 ** k, k)
  }
  get bitLength() {
    return this.bytes.length * 8 + this.n
  }
  finish() {
    const out = [...this.bytes]
    if (this.n) out.push(this.cur << (8 - this.n))
    return Uint8Array.from(out)
  }
}

export const zigzag = (v) => (v >= 0 ? 2 * v : -2 * v - 1)

/**
 * One channel: M-1 (u8), exp (5 bits, + 2 bias... stored as exp + 8, so -8..23),
 * order (2 bits), the first `order` values as Exp-Golomb differences, Rice k (4 bits),
 * then the order-th differences of the rest, zigzag + Rice.
 */
export function writeChannel(bw, ch) {
  const { ints, exp } = ch
  const M = ints.length
  bw.bits(M - 1, 8)
  bw.bits(exp + 8, 5)
  if (M === 1) {
    bw.se(ints[0])
    return
  }
  let best = null
  for (let order = 0; order <= 2; order++) {
    const trial = new BitWriter()
    writeBody(trial, ints, order)
    if (!best || trial.bitLength < best.len) best = { order, len: trial.bitLength }
  }
  bw.bits(best.order, 2)
  writeBody(bw, ints, best.order)
}

/** Order-d differences: diffs[d][i] for i >= d. */
export function differences(ints, order) {
  let cur = [...ints]
  const heads = []
  for (let d = 0; d < order; d++) {
    heads.push(cur[0])
    cur = cur.slice(1).map((v, i) => v - cur[i])
  }
  return { heads, rest: cur }
}

function writeBody(bw, ints, order) {
  const { heads, rest } = differences(ints, order)
  for (const h of heads) bw.se(h)
  const zz = rest.map(zigzag)
  let bestK = 0
  let bestLen = Infinity
  for (let k = 0; k < 16; k++) {
    const len = zz.reduce((s, v) => s + Math.floor(v / 2 ** k) + 1 + k, 0)
    if (len < bestLen) {
      bestLen = len
      bestK = k
    }
  }
  bw.bits(bestK, 4)
  for (const v of zz) bw.rice(v, bestK)
}

// ---------------------------------------------------------------------------
// Smallest-three quaternion, 16 bits per component.

export function writeQuat(bw, R) {
  const q = matToQuat(R)
  let big = 0
  for (let i = 1; i < 4; i++) if (Math.abs(q[i]) > Math.abs(q[big])) big = i
  const sgn = q[big] < 0 ? -1 : 1
  bw.bits(big, 2)
  const out = []
  for (let i = 0; i < 4; i++) {
    if (i === big) continue
    const v = Math.round(((q[i] * sgn) / Math.SQRT1_2 + 1) * 32767.5)
    const k = Math.max(0, Math.min(65535, v))
    bw.bits(k, 16)
    out.push(k)
  }
  return readQuatValues(big, out)
}

/** Same reconstruction as the decoder, for the closed loop. */
export function readQuatValues(big, ks) {
  const q = [0, 0, 0, 0]
  let j = 0
  let s = 0
  for (let i = 0; i < 4; i++) {
    if (i === big) continue
    q[i] = (ks[j++] / 32767.5 - 1) * Math.SQRT1_2
    s += q[i] * q[i]
  }
  q[big] = Math.sqrt(Math.max(0, 1 - s))
  return quatToMat(q)
}

// ---------------------------------------------------------------------------
// Encoder

/**
 * Default plan for skeleton 1: every joint is a bone direction from its parent,
 * except the fingers that hold still on their hand, which ride on it rigidly (a finger
 * joint that moves on the hand keeps its own track). When the two hands keep a
 * fixed distance (a two-handed grip) the right hand and the prop join
 * the left hand's rigid group too, so they cannot drift apart. A bone whose length changes
 * over the clip by more than `lenTol` (a retargeted arm stretched to reach the floor) cannot
 * be a direction of fixed length, so its joint is stored as a position. So is a joint that
 * sits on its parent (a bone of no length).
 */
export function defaultPlan(clip, { gripTol = 0.0005, lenTol = 0.0005 } = {}) {
  const { frames } = clip
  const plan = { modes: {}, groups: [], prop: null, prop2: null }
  for (const j of JOINT_ORDER) {
    const p = PARENT[j]
    const lens = p ? frames.map((f) => norm(sub(f.joints[j], f.joints[p]))) : []
    // a direction needs a bone: one whose stored length rounds to zero has none to aim along
    const stored = Math.round(lens.reduce((s, l) => s + l, 0) / frames.length / 2 ** -LEN_EXP)
    const fixed = p && stored > 0 && Math.max(...lens) - Math.min(...lens) <= lenTol
    plan.modes[j] = fixed ? { mode: MODE.DIR } : { mode: MODE.POS }
  }
  const grip = ['l', 'r']
    .map((s) => rigidGroup(frames, `hand_${s}`, fingerJoints(s), gripTol))
    .filter(Boolean)
  // two-handed grip: one rigid group
  const pts = [...fingerJoints('l'), 'hand_r', ...fingerJoints('r')]
  const resid = rigidResidual(frames, 'hand_l', pts)
  let groups
  if (resid < gripTol) groups = [{ anchor: 'hand_l', members: pts }]
  else groups = grip
  groups.forEach((g, gi) => {
    plan.groups.push(g)
    for (const m of g.members) plan.modes[m] = { mode: MODE.RIGID, group: gi }
  })
  const bestGroupForProp = (key) => {
    let bestGi = -1
    let bestRes = Infinity
    groups.forEach((g, gi) => {
      const r = propRigidResidual(frames, g, key)
      if (r < bestRes) {
        bestRes = r
        bestGi = gi
      }
    })
    return bestGi >= 0 && bestRes < gripTol ? { mode: 'group', group: bestGi } : { mode: 'own' }
  }
  if (frames[0].propM) plan.prop = bestGroupForProp('propM')
  if (frames[0].prop2M) plan.prop2 = bestGroupForProp('prop2M')
  return plan
}

function groupRotations(frames, anchor, members) {
  const ref = members.map((m) => sub(frames[0].joints[m], frames[0].joints[anchor]))
  return frames.map((f) =>
    horn(
      ref,
      members.map((m) => sub(f.joints[m], f.joints[anchor]))
    )
  )
}

/** Per member: the furthest it gets from where the group's rotation puts it. */
function memberResiduals(frames, anchor, members) {
  const Rs = groupRotations(frames, anchor, members)
  return members.map((m) => {
    const ref = sub(frames[0].joints[m], frames[0].joints[anchor])
    return Math.max(
      ...frames.map((f, n) => norm(sub(mv(Rs[n], ref), sub(f.joints[m], f.joints[anchor]))))
    )
  })
}

function rigidResidual(frames, anchor, members) {
  return Math.max(...memberResiduals(frames, anchor, members))
}

/** Fewer points than this do not make a group worth a rotation track. */
const MIN_GROUP_MEMBERS = 3

/**
 * The members that hold still on `anchor` within `tol`, as a rigid group. The member that
 * strays furthest is dropped, one at a time, until the rest fit. Null when too few are left,
 * or when no rotation fits at all.
 */
function rigidGroup(frames, anchor, members, tol) {
  let kept = [...members]
  while (kept.length >= MIN_GROUP_MEMBERS) {
    const resid = memberResiduals(frames, anchor, kept)
    // joints that collapse onto the anchor have no rotation to fit: no group, own tracks
    if (!resid.every(Number.isFinite)) return null
    const worst = resid.indexOf(Math.max(...resid))
    if (resid[worst] < tol) return { anchor, members: kept }
    kept = kept.filter((_, i) => i !== worst)
  }
  return null
}

function propRigidResidual(frames, group, propKey = 'propM') {
  const Rs = groupRotations(frames, group.anchor, group.members)
  const P0 = frames[0][propKey]
  const t0 = sub(trans3(P0), frames[0].joints[group.anchor])
  let worst = 0
  frames.forEach((f, n) => {
    const Pm = f[propKey]
    const t = sub(trans3(Pm), f.joints[group.anchor])
    worst = Math.max(worst, norm(sub(mv(Rs[n], t0), t)))
    // rotation error at 0.2 m lever
    worst = Math.max(worst, 0.2 * rotAngle(mm(Rs[n], rot3(P0)), rot3(Pm)))
  })
  return worst
}

/**
 * Tolerances: `tol` is the error budget in metres for a joint. A bone direction gets
 * tol / length radians, a rotation gets tol / lever radians.
 */
export const DEFAULT_OPTS = {
  tol: 0.0008, // joint position, m
  rotLever: { group: 0.3, head: 0.15, prop: 0.3, footUp: 0.25 },
  qRatio: 0.5,
  minimax: 3,
}

export function encodeMotion(clip, opts = {}) {
  const o = {
    ...DEFAULT_OPTS,
    ...opts,
    rotLever: { ...DEFAULT_OPTS.rotLever, ...opts.rotLever },
  }
  const { consts } = clip
  const recorded = clip.frames

  // Validate declared prop/prop2/env kinds against ALL recorded frames before trimming the loop
  const propKind = PROP_KINDS[consts.prop ?? 'none']
  if (propKind === undefined) throw new Error(`unknown prop ${consts.prop}`)
  const prop2Kind = PROP_KINDS[consts.prop2 ?? 'none']
  if (prop2Kind === undefined) throw new Error(`unknown prop2 ${consts.prop2}`)
  const envKind = ENV_KINDS[consts.env ?? 'none']
  if (envKind === undefined) throw new Error(`unknown env ${consts.env}`)
  const hasProp1 = recorded.every((f) => Boolean(f.propM))
  const anyProp1 = recorded.some((f) => Boolean(f.propM))
  if (propKind > 0 && !hasProp1)
    throw new Error(`prop "${consts.prop}" declared but frame propM is missing`)
  if (propKind === 0 && anyProp1) throw new Error(`frame propM present without declared prop kind`)
  const hasProp2 = recorded.every((f) => Boolean(f.prop2M))
  const anyProp2 = recorded.some((f) => Boolean(f.prop2M))
  if (prop2Kind > 0 && !hasProp2)
    throw new Error(`prop2 "${consts.prop2}" declared but frame prop2M is missing`)
  if (prop2Kind === 0 && anyProp2)
    throw new Error(`frame prop2M present without declared prop2 kind`)
  if (envKind === 0) {
    if (consts.envM != null || consts.envDims != null) {
      throw new Error(`envM/envDims provided without declared env kind`)
    }
  } else {
    const M = consts.envM
    const D = consts.envDims
    if (!Array.isArray(M) || M.length < 3) {
      throw new Error(`env "${consts.env}" requires a finite 3x4/4x4 envM matrix`)
    }
    const fM = []
    for (let r = 0; r < 3; r++) {
      const row = M[r]
      if (!Array.isArray(row) || row.length !== 4) {
        throw new Error(`env "${consts.env}" requires a finite 3x4/4x4 envM matrix`)
      }
      const fRow = []
      for (let c = 0; c < 4; c++) {
        if (!(c in row) || typeof row[c] !== 'number') {
          throw new Error(`env "${consts.env}" requires a finite 3x4/4x4 envM matrix`)
        }
        const fv = Math.fround(row[c])
        if (!Number.isFinite(fv)) {
          throw new Error(`env "${consts.env}" requires a finite float32 envM matrix`)
        }
        fRow.push(fv)
      }
      fM.push(fRow)
    }
    const [[a, b, c], [d, e, g], [h, k, l]] = fM
    const det3 = a * (e * l - g * k) - b * (d * l - g * h) + c * (d * k - e * h)
    if (!Number.isFinite(det3) || Math.abs(det3) < 1e-6) {
      throw new Error(`env "${consts.env}" has a singular float32 envM matrix`)
    }
    for (let r = 0; r < 3; r++) {
      for (let col = 0; col < 3; col++) {
        const dp = fM[r][0] * fM[col][0] + fM[r][1] * fM[col][1] + fM[r][2] * fM[col][2]
        if (Math.abs(dp - (r === col ? 1 : 0)) > 1e-3) {
          throw new Error(`env "${consts.env}" requires an orthonormal rigid envM matrix`)
        }
      }
    }
    if (!Array.isArray(D) || D.length !== 4) {
      throw new Error(`env "${consts.env}" requires 4 non-negative finite envDims`)
    }
    const fD = []
    for (let i = 0; i < 4; i++) {
      if (!(i in D) || typeof D[i] !== 'number') {
        throw new Error(`env "${consts.env}" requires 4 non-negative finite envDims`)
      }
      const fv = Math.fround(D[i])
      if (!Number.isFinite(fv) || fv < 0) {
        throw new Error(`env "${consts.env}" requires 4 non-negative finite float32 envDims`)
      }
      fD.push(fv)
    }
    const [d0, d1, d2, d3] = fD
    const env = consts.env
    const dimsOk =
      env === 'bench' || env === 'highbar' || env === 'lowbar' || env === 'dipbars'
        ? d0 > 0 && d1 > 0 && d2 > 0 && d3 > 0
        : env === 'box' || env === 'wall'
          ? d0 > 0 && d1 > 0 && d2 > 0
          : env === 'incline_bench'
            ? d0 > 0 && d1 > 0 && d2 > 0 && d3 >= 0 && d3 < Math.PI / 2
            : env === 'foam_roller'
              ? d0 > 0 && d1 > 0
              : env === 'stability_ball'
                ? d0 > 0
                : env === 'lat_machine'
                  ? d0 > 0 && d1 > d0 && d2 > d1 && d3 > 0
                  : env === 'rower' || env === 'ski_erg' || env === 'air_bike'
                    ? d0 > 0 && d1 > 0 && d2 > 0 && d3 > 0
                    : env === 'sled' || env === 'tank'
                      ? d3 > 0
                      : env === 'cable_station' || env === 'band_post'
                        ? d0 > 0
                        : env === 'ankle_bar'
                          ? d0 > 0 && d1 > 0
                          : true
    if (!dimsOk) {
      throw new Error(`env "${consts.env}" has out-of-range envDims`)
    }
  }

  const plan = opts.plan ?? defaultPlan(clip)
  // When the recording repeats frame 0 as its last frame, loop over the others so the
  // loop does not stall for a frame; the repeated frame is then reproduced by frame 0.
  const loopFrames = loopLength(recorded)
  const frames = recorded.slice(0, loopFrames)
  const N = frames.length
  const stats = { channels: 0, ctrl: 0, bits: {} }
  const bw = new BitWriter()
  const tally = (key, fn) => {
    const before = bw.bitLength
    fn()
    stats.bits[key] = (stats.bits[key] ?? 0) + bw.bitLength - before
  }
  const fitWrite = (series, tol) => {
    const ch = fitChannel(series, tol, o)
    writeChannel(bw, ch)
    stats.channels++
    stats.ctrl += ch.ints.length
    return Array.from({ length: N }, (_, n) => evalCurve(ch.ctrl, N, n))
  }
  const LQ = 2 ** -LEN_EXP

  // rotation track: q0 + 3 rotation-vector channels in q0's frame. q0 sits at the middle of
  // the track's range and the vectors are unwrapped, so no channel jumps by 2 pi between frames
  // (a jump the curve fit smooths into a full spin between two frames).
  const writeRotTrack = (Rs, lever) => {
    const R0 = writeQuat(bw, rotationCentre(Rs))
    const vs = rotationVectors(Rs, R0)
    const tol = o.tol / lever / Math.sqrt(3)
    const dec = [0, 1, 2].map((c) =>
      fitWrite(
        vs.map((v) => v[c]),
        tol
      )
    )
    return frames.map((_, n) => mm(R0, expMap([dec[0][n], dec[1][n], dec[2][n]])))
  }
  // direction track: pole + 2 stereographic channels
  const writeDirTrack = (dirs, angTol) => {
    const pole = choosePole(dirs)
    bw.bits(pole, 5)
    const b = poleBasis(pole)
    const st = dirs.map((d) => stereoEncode(d, b))
    // d(angle) = 2 dp / (1 + |p|^2) <= 2 dp; per component split by sqrt 2
    const tol = angTol / 2 / Math.SQRT2
    const dec = [0, 1].map((c) =>
      fitWrite(
        st.map((p) => p[c]),
        tol
      )
    )
    return frames.map((_, n) => stereoDecode(dec[0][n], dec[1][n], b))
  }

  const decoded = {} // joint -> Vec3[] over frames
  const groupRot = [] // group -> R[] over frames
  const groupOff = [] // group -> member -> local offset

  // groups first (rotation only; anchors decode in joint order)
  tally('groups', () => {
    bw.bits(plan.groups.length, 3)
    plan.groups.forEach((g, gi) => {
      bw.bits(JOINT_ORDER.indexOf(g.anchor), 6)
      const Rs = groupRotations(frames, g.anchor, g.members)
      // lever: farthest member from the anchor
      const lever = Math.max(
        ...g.members.map((m) => norm(sub(frames[0].joints[m], frames[0].joints[g.anchor])))
      )
      groupRot[gi] = writeRotTrack(Rs, Math.max(lever, 0.05))
      groupOff[gi] = {}
    })
  })

  for (const j of JOINT_ORDER) {
    const spec = plan.modes[j]
    const key = j.includes('_0') ? 'fingers' : spec.mode === MODE.RIGID ? 'rigid' : 'joints'
    tally(key, () => {
      bw.bits(spec.mode, 2)
      if (spec.mode === MODE.POS) {
        const dec = [0, 1, 2].map((c) =>
          fitWrite(
            frames.map((f) => f.joints[j][c]),
            o.tol / Math.sqrt(3)
          )
        )
        decoded[j] = frames.map((_, n) => [dec[0][n], dec[1][n], dec[2][n]])
      } else if (spec.mode === MODE.DIR) {
        const p = PARENT[j]
        const P = decoded[p]
        if (!P) throw new Error(`parent ${p} of ${j} not decoded yet`)
        const L = frames.reduce((s, f) => s + norm(sub(f.joints[j], f.joints[p])), 0) / N
        const Lk = Math.round(L / LQ)
        bw.ueK(Lk, LEN_EG_K)
        const Lq = Lk * LQ
        // closed loop: aim from the decoded parent at the true joint
        const dirs = frames.map((f, n) => normalize(sub(f.joints[j], P[n])))
        const dec = writeDirTrack(dirs, o.tol / Lq)
        decoded[j] = frames.map((_, n) => add(P[n], scale(dec[n], Lq)))
      } else {
        const gi = spec.group
        bw.bits(gi, 3)
        const g = plan.groups[gi]
        const A = decoded[g.anchor]
        if (!A) throw new Error(`anchor ${g.anchor} of ${j} not decoded yet`)
        // best constant offset in the group frame given the decoded anchor and rotation
        const acc = [0, 0, 0]
        frames.forEach((f, n) => {
          const local = mtv(groupRot[gi][n], sub(f.joints[j], A[n]))
          for (let c = 0; c < 3; c++) acc[c] += local[c] / N
        })
        // relative to the parent's offset when the parent rides the same group
        const base = groupOff[gi][PARENT[j]] ?? [0, 0, 0]
        const ks = acc.map((v, c) => Math.round((v - base[c]) / LQ))
        ks.forEach((k) => bw.seK(k, LEN_EG_K))
        const off = ks.map((k, c) => base[c] + k * LQ)
        groupOff[gi][j] = off
        decoded[j] = frames.map((_, n) => add(A[n], mv(groupRot[gi][n], off)))
      }
    })
  }

  const extras = {}
  tally('head', () => {
    extras.headR = writeRotTrack(
      frames.map((f) => orthonormalize(f.headR)),
      o.rotLever.head
    )
  })
  tally('footUp', () => {
    extras.footUpL = writeDirTrack(
      frames.map((f) => normalize(f.footUpL)),
      o.tol / o.rotLever.footUp
    )
    extras.footUpR = writeDirTrack(
      frames.map((f) => normalize(f.footUpR)),
      o.tol / o.rotLever.footUp
    )
  })
  const encodePropTrack = (propKey, propPlan) => {
    if (propPlan.mode === 'group') {
      bw.bit(0)
      const gi = propPlan.group
      bw.bits(gi, 3)
      const g = plan.groups[gi]
      const A = decoded[g.anchor]
      // prop rotation and origin, constant in the group frame
      const Rl = orthonormalize(
        frames
          .map((f, n) => mm(transpose(groupRot[gi][n]), orthonormalize(rot3(f[propKey]))))
          .reduce((s, R) => s.map((r, a) => r.map((v, b) => v + R[a][b] / N)))
      )
      const R0 = writeQuat(bw, Rl)
      const acc = [0, 0, 0]
      frames.forEach((f, n) => {
        const local = mtv(groupRot[gi][n], sub(trans3(f[propKey]), A[n]))
        for (let c = 0; c < 3; c++) acc[c] += local[c] / N
      })
      const ks = acc.map((v) => Math.round(v / LQ))
      ks.forEach((k) => bw.seK(k, LEN_EG_K))
      const off = ks.map((k) => k * LQ)
      return frames.map((_, n) =>
        toM4(mm(groupRot[gi][n], R0), add(A[n], mv(groupRot[gi][n], off)))
      )
    }
    bw.bit(1)
    const pos = [0, 1, 2].map((c) =>
      fitWrite(
        frames.map((f) => f[propKey][c][3]),
        o.tol / Math.sqrt(3)
      )
    )
    const Rs = writeRotTrack(
      frames.map((f) => orthonormalize(rot3(f[propKey]))),
      o.rotLever.prop
    )
    return frames.map((_, n) => toM4(Rs[n], [pos[0][n], pos[1][n], pos[2][n]]))
  }

  tally('prop', () => {
    if (propKind > 0) extras.propM = encodePropTrack('propM', plan.prop)
    if (prop2Kind > 0) extras.prop2M = encodePropTrack('prop2M', plan.prop2)
  })

  const useV3 = opts.version === 3 || propKind > 2 || prop2Kind > 0 || envKind > 0

  // header
  const head = new Uint8Array(HEADER_BYTES)
  const dv = new DataView(head.buffer)
  head.set(MAGIC, 0)
  head[3] = useV3 ? VERSION_V3 : VERSION
  head[4] = consts.fps
  dv.setUint16(5, recorded.length, true)
  dv.setUint16(7, loopFrames, true)
  head[9] = propKind
  head[10] = SKELETON_ID
  const cam = consts.camera
  ;[...cam.right, ...cam.dir, ...cam.up, cam.uc, cam.zc, cam.ortho, frameAspect(cam)].forEach(
    (v, i) => dv.setFloat32(11 + 4 * i, v, true)
  )
  // clip name: u8 length + ASCII
  const name = Uint8Array.from(Buffer.from(consts.clip, 'ascii'))
  if (name.length > 255 || !/^[\x20-\x7e]*$/.test(consts.clip))
    throw new Error(`bad clip name ${consts.clip}`)

  let v3Ext = new Uint8Array(0)
  if (useV3) {
    const extBytes = envKind > 0 ? 2 + 64 : 2
    v3Ext = new Uint8Array(extBytes)
    v3Ext[0] = prop2Kind
    v3Ext[1] = envKind
    if (envKind > 0) {
      const edv = new DataView(v3Ext.buffer)
      const M = consts.envM ?? [
        [1, 0, 0, 0],
        [0, 1, 0, 0],
        [0, 0, 1, 0],
        [0, 0, 0, 1],
      ]
      const dims = consts.envDims ?? [0, 0, 0, 0]
      let off = 2
      for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 4; c++) {
          edv.setFloat32(off, M[r][c], true)
          off += 4
        }
      }
      for (let i = 0; i < 4; i++) {
        edv.setFloat32(off, dims[i], true)
        off += 4
      }
    }
  }

  const body = bw.finish()
  const bytes = new Uint8Array(HEADER_BYTES + 1 + name.length + v3Ext.length + body.length)
  bytes.set(head, 0)
  bytes[HEADER_BYTES] = name.length
  bytes.set(name, HEADER_BYTES + 1)
  bytes.set(v3Ext, HEADER_BYTES + 1 + name.length)
  bytes.set(body, HEADER_BYTES + 1 + name.length + v3Ext.length)
  // the encoder's own reconstruction (the decoder must match it)
  const recon = recorded.map((_, r) => {
    const n = r % N
    return {
      joints: Object.fromEntries(JOINT_ORDER.map((j) => [j, decoded[j][n]])),
      footUpL: extras.footUpL[n],
      footUpR: extras.footUpR[n],
      headR: extras.headR[n],
      propM: extras.propM ? extras.propM[n] : null,
      ...(extras.prop2M ? { prop2M: extras.prop2M[n] } : {}),
    }
  })
  for (const k of Object.keys(stats.bits)) stats.bits[k] = Math.ceil(stats.bits[k] / 8)
  return { bytes, recon, stats, plan }
}

/** Frame width / height of the approved frame: `camera.aspect`, or from `camera.res` in the dump's clip.json. */
export function frameAspect(cam) {
  const a = cam.aspect ?? (cam.res ? cam.res[0] / cam.res[1] : 1)
  if (!(a > 0) || !Number.isFinite(a)) throw new Error(`bad camera.res ${cam.res}`)
  return a
}

/** A recording whose last frame repeats frame 0 (within 0.25 mm) loops over N - 1 frames. */
export const REPEAT_TOL = 0.00025

export function loopLength(frames) {
  const N = frames.length
  if (N < 3) return N
  const a = frames[0]
  const b = frames[N - 1]
  let d = Math.max(...JOINT_ORDER.map((j) => norm(sub(a.joints[j], b.joints[j]))))
  if (a.propM && b.propM) d = Math.max(d, norm(sub(trans3(a.propM), trans3(b.propM))))
  if (a.prop2M && b.prop2M) d = Math.max(d, norm(sub(trans3(a.prop2M), trans3(b.prop2M))))
  return d < REPEAT_TOL ? N - 1 : N
}

export const toM4 = (R, t) => [
  [R[0][0], R[0][1], R[0][2], t[0]],
  [R[1][0], R[1][1], R[1][2], t[1]],
  [R[2][0], R[2][1], R[2][2], t[2]],
  [0, 0, 0, 1],
]

export function base64Module(clipName, bytes) {
  const b64 = Buffer.from(bytes).toString('base64')
  return (
    `// Generated by scripts/exercise-figure/encode-motion.mjs. Do not edit.\n` +
    `// ${clipName}.wfm: ${bytes.length} bytes. Format: docs/exercise-figure/motion-format.md\n` +
    `export default '${b64}'\n`
  )
}
