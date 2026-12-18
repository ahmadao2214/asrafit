// TEMPORARY stand-in from the spike, for the Lead's player work. Builder 1's ponytail.ts replaces it.
// @ts-nocheck
import type { ClipConsts } from '../types'
// Allocation-free, one-frame-at-a-time port of hair.ts simulate(). Same physics.
import { JOINT_NAMES } from '../motion'
const J = (n: string) => (JOINT_NAMES as readonly string[]).indexOf(n)
const HEAD = J('head')
const SEG = 0.041,
  N = 10,
  SUB = 4,
  DT = 1 / 60 / SUB
const BEND = [0, 0, 0.007, 0.0035, 0.002, 0.0015, 0.0015, 0.0015, 0.0015, 0.0015]
const girth = (t: number) => {
  const s = (a: number, b: number) => {
    const u = Math.max(0, Math.min(1, (t - a) / (b - a)))
    return u * u * (3 - 2 * u)
  }
  return 0.0145 + 0.0165 * s(0.03, 0.5) - 0.021 * s(0.5, 1) ** 1.25
}
const PADR = new Float64Array(N)
for (let k = 0; k < N; k++) PADR[k] = girth(k / (N - 1)) * 0.45
// collider spec: [boneA, pA, boneB, pB, r]
const SPEC: [string, number[], string, number[], number, number][] = [
  ['head', [0, -0.012, 0.735], 'head', [0, -0.012, 0.735], 0.088, 0],
  ['neck_01', [0, 0, 0.575], 'head', [0, -0.012, 0.735], 0.052, 0],
  ['spine_03', [0, 0, 0.177], 'spine_05', [0, 0, 0.457], 0.098, 0],
  ['upperarm_l', [0.191, 0, 0.48], 'upperarm_r', [-0.191, 0, 0.48], 0.07, 0.12],
  ['upperarm_l', [0.191, 0, 0.48], 'lowerarm_l', [0.191, 0, 0.202], 0.043, 0],
  ['upperarm_r', [-0.191, 0, 0.48], 'lowerarm_r', [-0.191, 0, 0.202], 0.043, 0],
]
const NC = SPEC.length,
  SB = SPEC.map((s) => [J(s[0]), J(s[2])])
const TIE = [0, 0.046, 0.798],
  o0 = [0, 0.88, 0.47],
  ol = Math.hypot(...o0),
  OUT = o0.map((x) => x / ol)
function ap(
  B: Float32Array,
  i: number,
  x: number,
  y: number,
  z: number,
  out: Float64Array,
  o: number
) {
  const a = i * 16
  for (let r = 0; r < 3; r++)
    out[o + r] = B[a + r] * x + B[a + 4 + r] * y + B[a + 8 + r] * z + B[a + 12 + r]
}
export function createTail() {
  const P = new Float64Array(N * 3),
    Q = new Float64Array(N * 3)
  const C0 = new Float64Array(NC * 7),
    C1 = new Float64Array(NC * 7),
    C = new Float64Array(NC * 7) // ax ay az bx by bz r
  const R0 = new Float64Array(3),
    R1 = new Float64Array(3),
    O0 = new Float64Array(3),
    O1 = new Float64Array(3),
    T = new Float64Array(3)
  let started = false
  function cols(B: Float32Array, out: Float64Array) {
    for (let c = 0; c < NC; c++) {
      const s = SPEC[c],
        [ia, ib] = SB[c],
        o = c * 7
      ap(B, ia, s[1][0], s[1][1], s[1][2], out, o)
      ap(B, ib, s[3][0], s[3][1], s[3][2], out, o + 3)
      out[o + 6] = s[4]
      if (s[5]) {
        const f = s[5]
        for (let i = 0; i < 3; i++) {
          const a = out[o + i],
            b = out[o + 3 + i]
          out[o + i] = a + (b - a) * f
          out[o + 3 + i] = b + (a - b) * f
        }
      }
    }
  }
  function frameOf(B: Float32Array, R: Float64Array, O: Float64Array) {
    ap(B, HEAD, TIE[0], TIE[1], TIE[2], R, 0)
    ap(B, HEAD, 0, 0, 0, T, 0)
    ap(B, HEAD, OUT[0], OUT[1], OUT[2], O, 0)
    for (let i = 0; i < 3; i++) O[i] -= T[i]
  }
  function reset(B: Float32Array) {
    frameOf(B, R1, O1)
    for (let k = 0; k < N; k++)
      for (let i = 0; i < 3; i++) {
        const v =
          k < 2 ? R1[i] + O1[i] * SEG * k : R1[i] + O1[i] * SEG + (i === 2 ? -SEG * (k - 1) : 0)
        P[k * 3 + i] = Q[k * 3 + i] = v
      }
    started = true
  }
  function push(k: number) {
    const pr = PADR[k]
    let px = P[k * 3],
      py = P[k * 3 + 1],
      pz = P[k * 3 + 2]
    for (let c = 0; c < NC; c++) {
      const o = c * 7,
        ax = C[o],
        ay = C[o + 1],
        az = C[o + 2],
        abx = C[o + 3] - ax,
        aby = C[o + 4] - ay,
        abz = C[o + 5] - az,
        r = C[o + 6]
      const l = abx * abx + aby * aby + abz * abz
      let t = l > 1e-9 ? ((px - ax) * abx + (py - ay) * aby + (pz - az) * abz) / l : 0
      t = t < 0 ? 0 : t > 1 ? 1 : t
      const cx = ax + abx * t,
        cy = ay + aby * t,
        cz = az + abz * t,
        dx = px - cx,
        dy = py - cy,
        dz = pz - cz,
        d = Math.sqrt(dx * dx + dy * dy + dz * dz)
      if (d < r + pr) {
        let nx = 0,
          ny = 1,
          nz = 0
        if (d > 1e-6) {
          nx = dx / d
          ny = dy / d
          nz = dz / d
        }
        const qx = cx + nx * (r + pr),
          qy = cy + ny * (r + pr),
          qz = cz + nz * (r + pr)
        Q[k * 3] += qx - px
        Q[k * 3 + 1] += qy - py
        Q[k * 3 + 2] += qz - pz
        px = qx
        py = qy
        pz = qz
      }
    }
    if (pz < 0.02) pz = 0.02
    P[k * 3] = px
    P[k * 3 + 1] = py
    P[k * 3 + 2] = pz
  }
  /** Advance one 60 Hz frame from bones B0 to B1. */
  function step(B0: Float32Array, B1: Float32Array) {
    if (!started) reset(B0)
    frameOf(B0, R0, O0)
    frameOf(B1, R1, O1)
    const jx = R1[0] - R0[0],
      jy = R1[1] - R0[1],
      jz = R1[2] - R0[2],
      jumped = Math.sqrt(jx * jx + jy * jy + jz * jz) > 0.25
    if (jumped)
      for (let k = 0; k < N; k++) {
        P[k * 3] += jx
        P[k * 3 + 1] += jy
        P[k * 3 + 2] += jz
        Q[k * 3] += jx
        Q[k * 3 + 1] += jy
        Q[k * 3 + 2] += jz
      }
    cols(B0, C0)
    cols(B1, C1)
    for (let s = 1; s <= SUB; s++) {
      const u = jumped ? 1 : s / SUB
      for (let c = 0; c < NC; c++) {
        const o = c * 7
        for (let i = 0; i < 6; i++) C[o + i] = C0[o + i] + (C1[o + i] - C0[o + i]) * u
        C[o + 6] = C1[o + 6]
      }
      let rx = R0[0] + (R1[0] - R0[0]) * u,
        ry = R0[1] + (R1[1] - R0[1]) * u,
        rz = R0[2] + (R1[2] - R0[2]) * u
      let ox = O0[0] + (O1[0] - O0[0]) * u,
        oy = O0[1] + (O1[1] - O0[1]) * u,
        oz = O0[2] + (O1[2] - O0[2]) * u
      const ol = Math.sqrt(ox * ox + oy * oy + oz * oz) || 1
      ox /= ol
      oy /= ol
      oz /= ol
      const tx = rx + ox * SEG,
        ty = ry + oy * SEG,
        tz = rz + oz * SEG
      let ax = tx - P[3],
        ay = ty - P[4],
        az = tz - P[5]
      for (let k = 2; k < N; k++) {
        const i = k * 3
        let vx = P[i] - Q[i],
          vy = P[i + 1] - Q[i + 1],
          vz = P[i + 2] - Q[i + 2]
        vx += (ax - vx) * 7 * DT
        vy += (ay - vy) * 7 * DT
        vz += (az - vz) * 7 * DT
        ax = vx
        ay = vy
        az = vz
        Q[i] = P[i]
        Q[i + 1] = P[i + 1]
        Q[i + 2] = P[i + 2]
        const f = 1 - 1.2 * DT
        P[i] += vx * f
        P[i + 1] += vy * f
        P[i + 2] += vz * f - 9.81 * DT * DT
      }
      Q[0] = P[0]
      Q[1] = P[1]
      Q[2] = P[2]
      Q[3] = P[3]
      Q[4] = P[4]
      Q[5] = P[5]
      P[0] = rx
      P[1] = ry
      P[2] = rz
      P[3] = tx
      P[4] = ty
      P[5] = tz
      for (let k = 2; k < N; k++) {
        const i = k * 3,
          w = BEND[k]
        for (let c = 0; c < 3; c++) {
          const t = 2 * P[i - 3 + c] - P[i - 6 + c]
          P[i + c] += (t - P[i + c]) * w
        }
      }
      for (let it = 0; it < 14; it++)
        for (let k = 2; k < N; k++) {
          const i = k * 3,
            h = i - 3
          {
            const dx = P[i] - P[h],
              dy = P[i + 1] - P[h + 1],
              dz = P[i + 2] - P[h + 2],
              l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1,
              f = (l - SEG) / l
            if (k === 2) {
              P[i] -= dx * f
              P[i + 1] -= dy * f
              P[i + 2] -= dz * f
            } else {
              const g = f * 0.5
              P[h] += dx * g
              P[h + 1] += dy * g
              P[h + 2] += dz * g
              P[i] -= dx * g
              P[i + 1] -= dy * g
              P[i + 2] -= dz * g
            }
          }
          {
            const m2 = i - 6,
              ex = P[i] - P[m2],
              ey = P[i + 1] - P[m2 + 1],
              ez = P[i + 2] - P[m2 + 2],
              m = Math.sqrt(ex * ex + ey * ey + ez * ez) || 1,
              L = SEG * 1.82
            if (m < L) {
              const g = (L - m) / m
              if (k < 4) {
                P[i] += ex * g
                P[i + 1] += ey * g
                P[i + 2] += ez * g
              } else {
                const h2 = g * 0.5
                P[i] += ex * h2
                P[i + 1] += ey * h2
                P[i + 2] += ez * h2
                P[m2] -= ex * h2
                P[m2 + 1] -= ey * h2
                P[m2 + 2] -= ez * h2
              }
            }
          }
          push(k)
        }
    }
  }
  return { P, step, reset }
}

export const PONYTAIL_POINTS = 10
export type Ponytail = {
  readonly points: Float64Array
  reset(bones: Float32Array): void
  step(prev: Float32Array, next: Float32Array): void
}
export function createPonytail(_consts: ClipConsts): Ponytail {
  const t = createTail()
  return { points: t.P, reset: t.reset, step: t.step }
}
export const PONYTAIL_HELD_BACK: ReadonlySet<string> = new Set()
