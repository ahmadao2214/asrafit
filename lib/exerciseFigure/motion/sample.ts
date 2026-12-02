/**
 * sampleMotion(): the pose at any time, looping. Runs every animation frame, so it
 * writes into reusable arrays and allocates nothing once `out` exists.
 */
import type { FrameInputs, Vec3 } from '../types'
import {
  type DirTrack,
  type Motion,
  type PropOp,
  type RotTrack,
  MODE_DIR,
  MODE_POS,
  quatToMat,
} from './decode'
import { JOINT_ORDER } from './skeleton'

function identityM4(): number[][] {
  return [
    [1, 0, 0, 0],
    [0, 1, 0, 0],
    [0, 0, 1, 0],
    [0, 0, 0, 1],
  ]
}

/** A FrameInputs to pass back into sampleMotion() as `out`. */
export function createFrameInputs(motion: Motion): FrameInputs {
  const joints: Record<string, Vec3> = {}
  for (const j of JOINT_ORDER) joints[j] = [0, 0, 0]
  const res: FrameInputs = {
    joints,
    footUpL: [0, 0, 1],
    footUpR: [0, 0, 1],
    headR: [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
    ],
    propM: motion.consts.prop === null ? null : identityM4(),
  }
  if (motion.prop2 !== null) res.prop2M = identityM4()
  return res
}

/** Periodic uniform cubic B-spline of every channel at loop position s (frames). */
function evalChannels(m: Motion, s: number): void {
  const N = m.loopFrames
  const { ctrl, chStart, chCount } = m
  const vals = m.scratch.vals
  for (let c = 0; c < vals.length; c++) {
    const M = chCount[c]
    const base = chStart[c]
    if (M === 1) {
      vals[c] = ctrl[base]
      continue
    }
    const u = (s * M) / N
    const i = Math.floor(u)
    const f = u - i
    const f2 = f * f
    const f3 = f2 * f
    const g = 1 - f
    const i0 = (((i - 1) % M) + M) % M
    const i1 = i0 + 1 === M ? 0 : i0 + 1
    const i2 = i1 + 1 === M ? 0 : i1 + 1
    const i3 = i2 + 1 === M ? 0 : i2 + 1
    vals[c] =
      ((g * g * g) / 6) * ctrl[base + i0] +
      ((3 * f3 - 6 * f2 + 4) / 6) * ctrl[base + i1] +
      ((-3 * f3 + 3 * f2 + 3 * f + 1) / 6) * ctrl[base + i2] +
      (f3 / 6) * ctrl[base + i3]
  }
}

/** out = R0 * exp(v), v from the track's three channels. `tmp` is scratch. */
function evalRot(
  m: Motion,
  t: RotTrack,
  out: Float64Array,
  outOff: number,
  tmp: Float64Array
): void {
  const v = m.scratch.vals
  const x = v[t.ch]
  const y = v[t.ch + 1]
  const z = v[t.ch + 2]
  const th = Math.sqrt(x * x + y * y + z * z)
  const s = th < 1e-12 ? 0.5 : Math.sin(th * 0.5) / th
  quatToMat(Math.cos(th * 0.5), x * s, y * s, z * s, tmp)
  mul3(t.R0, 0, tmp, 0, out, outOff)
}

/** C = A * B for row-major 3x3 blocks. C must not alias A or B. */
function mul3(
  A: Float64Array,
  a: number,
  B: Float64Array,
  b: number,
  C: Float64Array,
  c: number
): void {
  for (let r = 0; r < 3; r++) {
    const a0 = A[a + r * 3]
    const a1 = A[a + r * 3 + 1]
    const a2 = A[a + r * 3 + 2]
    C[c + r * 3] = a0 * B[b] + a1 * B[b + 3] + a2 * B[b + 6]
    C[c + r * 3 + 1] = a0 * B[b + 1] + a1 * B[b + 4] + a2 * B[b + 7]
    C[c + r * 3 + 2] = a0 * B[b + 2] + a1 * B[b + 5] + a2 * B[b + 8]
  }
}

/** Unit vector from a stereographic track, written to out[o..o+2]. */
function evalDir(m: Motion, d: DirTrack, out: Float64Array | number[], o: number): void {
  const a = m.scratch.vals[d.ch]
  const b = m.scratch.vals[d.ch + 1]
  const s = a * a + b * b
  const k = 1 / (1 + s)
  const B = d.basis
  for (let c = 0; c < 3; c++)
    out[o + c] = ((1 - s) * B[c] + 2 * a * B[3 + c] + 2 * b * B[6 + c]) * k
}

/**
 * The pose at `tSeconds`, looping every loopFrames / fps seconds (see Motion.loopFrames). At t = n / fps it
 * reproduces recorded frame n; between frames the curves interpolate smoothly, and the
 * last frame blends back into frame 0. Pass the previous result as `out` to reuse it.
 */
export function sampleMotion(motion: Motion, tSeconds: number, out?: FrameInputs): FrameInputs {
  const res = out ?? createFrameInputs(motion)
  const N = motion.loopFrames
  let s = (tSeconds * motion.consts.fps) % N
  if (s < 0) s += N
  if (!(s >= 0 && s < N)) s = 0 // NaN or Infinity
  evalChannels(motion, s)
  const { vals, pos, groupR, rotA, rotB } = motion.scratch

  for (let g = 0; g < motion.groups.length; g++)
    evalRot(motion, motion.groups[g].rot, groupR, g * 9, rotA)

  const ops = motion.joints
  for (let j = 0; j < ops.length; j++) {
    const op = ops[j]
    const o = j * 3
    if (op.mode === MODE_POS) {
      pos[o] = vals[op.ch]
      pos[o + 1] = vals[op.ch + 1]
      pos[o + 2] = vals[op.ch + 2]
    } else if (op.mode === MODE_DIR) {
      evalDir(motion, op.dir!, pos, o)
      const p = op.parent * 3
      pos[o] = pos[p] + pos[o] * op.length
      pos[o + 1] = pos[p + 1] + pos[o + 1] * op.length
      pos[o + 2] = pos[p + 2] + pos[o + 2] * op.length
    } else {
      const R = op.group * 9
      const a = motion.groups[op.group].anchor * 3
      const d = op.offset
      for (let c = 0; c < 3; c++) {
        pos[o + c] =
          pos[a + c] +
          groupR[R + c * 3] * d[0] +
          groupR[R + c * 3 + 1] * d[1] +
          groupR[R + c * 3 + 2] * d[2]
      }
    }
    const v = res.joints[JOINT_ORDER[j]]
    v[0] = pos[o]
    v[1] = pos[o + 1]
    v[2] = pos[o + 2]
  }

  evalRot(motion, motion.head, rotB, 0, rotA)
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) res.headR[r][c] = rotB[r * 3 + c]
  evalDir(motion, motion.footUpL, res.footUpL, 0)
  evalDir(motion, motion.footUpR, res.footUpR, 0)

  const evalProp = (prop: PropOp, M: number[][]) => {
    if (prop.mode === 'group') {
      const R = prop.group * 9
      const a = motion.groups[prop.group].anchor * 3
      mul3(groupR, R, prop.R, 0, rotB, 0)
      const d = prop.offset
      for (let c = 0; c < 3; c++) {
        M[c][3] =
          pos[a + c] +
          groupR[R + c * 3] * d[0] +
          groupR[R + c * 3 + 1] * d[1] +
          groupR[R + c * 3 + 2] * d[2]
      }
    } else {
      evalRot(motion, prop.rot, rotB, 0, rotA)
      for (let c = 0; c < 3; c++) M[c][3] = vals[prop.ch + c]
    }
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) M[r][c] = rotB[r * 3 + c]
    M[3][0] = 0
    M[3][1] = 0
    M[3][2] = 0
    M[3][3] = 1
  }

  if (motion.prop && res.propM) evalProp(motion.prop, res.propM)
  if (motion.prop2) {
    if (!res.prop2M) res.prop2M = identityM4()
    evalProp(motion.prop2, res.prop2M)
  }
  return res
}
