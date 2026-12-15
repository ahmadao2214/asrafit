import type { Vec3 } from '../types'
import { SPINE, SPINE_W } from './constants'

/**
 * The build script's `spine_fit`: a weighted least-squares cubic through the 7 spine
 * joints (pelvis .. neck_01), parameter = normalised chord length. numpy solves it with
 * lstsq; here it is a Householder QR of the 7x4 weighted Vandermonde system, which is the
 * same minimiser. `coef` gets 4 rows x 3 columns, row-major: coef[r * 3 + c].
 */
const NP = 7
const A = new Float64Array(NP * 4) // weighted Vandermonde, row-major
const Bm = new Float64Array(NP * 3) // weighted joints, row-major
const T = new Float64Array(NP)
const HV = new Float64Array(NP)

export function spineFit(joints: Record<string, Vec3>, coef: Float64Array): Float64Array {
  // chord-length parameter
  let total = 0
  T[0] = 0
  let prev = joints[SPINE[0]]
  for (let i = 1; i < NP; i++) {
    const p = joints[SPINE[i]]
    const dx = p[0] - prev[0]
    const dy = p[1] - prev[1]
    const dz = p[2] - prev[2]
    total += Math.sqrt(dx * dx + dy * dy + dz * dz)
    T[i] = total
    prev = p
  }
  for (let i = 0; i < NP; i++) {
    const t = T[i] / total
    const w = SPINE_W[i]
    A[i * 4] = w
    A[i * 4 + 1] = w * t
    A[i * 4 + 2] = w * t * t
    A[i * 4 + 3] = w * t * t * t
    const p = joints[SPINE[i]]
    Bm[i * 3] = w * p[0]
    Bm[i * 3 + 1] = w * p[1]
    Bm[i * 3 + 2] = w * p[2]
  }
  // Householder QR, applied to A and B together.
  for (let k = 0; k < 4; k++) {
    let s = 0
    for (let i = k; i < NP; i++) s += A[i * 4 + k] * A[i * 4 + k]
    const nrm = Math.sqrt(s)
    const akk = A[k * 4 + k]
    const alpha = akk > 0 ? -nrm : nrm
    for (let i = k; i < NP; i++) HV[i] = A[i * 4 + k]
    HV[k] -= alpha
    let vv = 0
    for (let i = k; i < NP; i++) vv += HV[i] * HV[i]
    if (vv === 0) continue
    for (let c = k; c < 4; c++) {
      let d = 0
      for (let i = k; i < NP; i++) d += HV[i] * A[i * 4 + c]
      const f = (2 * d) / vv
      for (let i = k; i < NP; i++) A[i * 4 + c] -= f * HV[i]
    }
    for (let c = 0; c < 3; c++) {
      let d = 0
      for (let i = k; i < NP; i++) d += HV[i] * Bm[i * 3 + c]
      const f = (2 * d) / vv
      for (let i = k; i < NP; i++) Bm[i * 3 + c] -= f * HV[i]
    }
  }
  // back substitution: R coef = (Q^T B)[0..3]
  for (let c = 0; c < 3; c++) {
    for (let r = 3; r >= 0; r--) {
      let s = Bm[r * 3 + c]
      for (let q = r + 1; q < 4; q++) s -= A[r * 4 + q] * coef[q * 3 + c]
      coef[r * 3 + c] = s / A[r * 4 + r]
    }
  }
  return coef
}

/** `spine_point(coef, s)` */
export function spinePoint(o: Float64Array, coef: Float64Array, s: number): Float64Array {
  const s2 = s * s
  const s3 = s * s * s
  for (let c = 0; c < 3; c++) o[c] = coef[c] + s * coef[3 + c] + s2 * coef[6 + c] + s3 * coef[9 + c]
  return o
}

/** `spine_tangent(coef, s)`, not yet normalised (the caller's frameOf normalises it). */
export function spineTangentRaw(o: Float64Array, coef: Float64Array, s: number): Float64Array {
  const s2 = 2 * s
  const s3 = 3 * s * s
  for (let c = 0; c < 3; c++) o[c] = coef[3 + c] + s2 * coef[6 + c] + s3 * coef[9 + c]
  return o
}
