/**
 * The rig: one posed frame -> the packed block the figure shader reads (CONTRACT.md).
 *
 * A port of `pack_frame()` in runtime_fig/dump_inputs.py and the parts of the approved
 * build script it packs (`body_prims`, `frame_of`, `spine_fit`, `Prim.bbox`, the finger
 * cones, the clothing fields, `head_matrix`, `frame_setup`, `GROUP_ATTACH`), BUILD 'r5', reshaped into the
 * locked Wedge silhouette (`WEDGE_RIG` in constants.ts; the joints are unchanged).
 * Every number is the script's. Doubles throughout; the output rounds to float32.
 *
 * Runs every animation frame: it allocates nothing per call except the output, and not even
 * that when `out` is passed.
 */
import type { ClipConsts, FrameInputs, Vec3 } from '../types'
import { PACKED_FLOATS } from '../types'
import {
  BALL_TO_SOLE,
  CHAIN_K,
  CHAIN_REACH,
  ENV_KIND_ID,
  FINGER_RS,
  FINGERS_FUSED,
  GROUP,
  GROUP_ATTACH,
  HEAD_H,
  KIND,
  MITTEN_CURL,
  MITTEN_K,
  MITTEN_R,
  N_FCONE,
  N_PRIM,
  OFF_CHAIN,
  OFF_FCONE,
  OFF_PRIM,
  PROP_KIND_ID,
  TAG,
  THUMB_RS,
  TOE_FLEX,
  TRAINER,
  TORSO_BACK,
  TORSO_FRONT,
  TORSO_RA,
  TORSO_S,
  TORSO_STATIONS,
  TORSO_W,
  V4_CHAIN,
  V4_COUNTS,
  V4_ENV,
  V4_ENV_DIMS,
  V4_FCONE,
  V4_HEAD,
  V4_PRIM,
  V4_PROP,
  V4_PROP2,
  V4_PROP_META,
  WEDGE_RIG,
} from './constants'
import { spineFit, spinePoint, spineTangentRaw } from './spineFit'
import {
  copy,
  cross,
  dot,
  frame,
  frameOf,
  interp,
  lerp,
  madd,
  set,
  sub,
  unit,
  vec,
  type Frame,
  type RV,
  type V,
} from './vec'

// ---------------------------------------------------------------- scratch (module level, reused)
const Rp = frame()
const Rc = frame()
const Rh = frame()
const Rs = frame()
const hipSide = vec()
const shSide = vec()
const coef = new Float64Array(12)
const t0 = vec()
const t1 = vec()
const t2 = vec()
const t3 = vec()
const t4 = vec()
const t5 = vec()
const up = vec()
const fwd = vec()
const lat = vec()
const sp = vec()
const chainLo = vec()
const chainHi = vec()
const Minv = new Float64Array(16)
const EMPTY_OUT = new Float32Array(0)
const EMPTY_JOINTS: Record<string, Vec3> = {}

// ---------------------------------------------------------------- writers
let B: Float32Array = EMPTY_OUT
let nPrim = 0

function v4(i: number, xyz: RV, w = 0): void {
  const o = i * 4
  B[o] = xyz[0]
  B[o + 1] = xyz[1]
  B[o + 2] = xyz[2]
  B[o + 3] = w
}

function v4s(i: number, x: number, y: number, z: number, w: number): void {
  const o = i * 4
  B[o] = x
  B[o + 1] = y
  B[o + 2] = z
  B[o + 3] = w
}

function primSlot(): number {
  if (nPrim >= N_PRIM) throw new Error(`packFrame: more than ${N_PRIM} prims`)
  return OFF_PRIM + nPrim++ * V4_PRIM
}

/** Slot +5..+7: kind, group, tag, k; bbox lo + clip; bbox hi. */
function primTail(
  o: number,
  kind: number,
  group: number,
  tag: number,
  k: number,
  clip: number,
  lx: number,
  ly: number,
  lz: number,
  hx: number,
  hy: number,
  hz: number
): void {
  v4s(o + 5, kind, group, tag, k)
  v4s(o + 6, lx, ly, lz, clip)
  v4s(o + 7, hx, hy, hz, 0)
}

function cone(
  tag: number,
  group: number,
  a: RV,
  b: RV,
  r1: number,
  r2: number,
  k: number,
  clip = 0
): void {
  const o = primSlot()
  v4(o, a, r1)
  v4(o + 1, b, r2)
  const r = Math.max(r1, r2) + k + 0.01
  primTail(
    o,
    KIND.cone,
    group,
    tag,
    k,
    clip,
    Math.min(a[0], b[0]) - r,
    Math.min(a[1], b[1]) - r,
    Math.min(a[2], b[2]) - r,
    Math.max(a[0], b[0]) + r,
    Math.max(a[1], b[1]) + r,
    Math.max(a[2], b[2]) + r
  )
}

function ell(
  tag: number,
  group: number,
  c: RV,
  R: Frame,
  rx: number,
  ry: number,
  rz: number,
  k: number,
  clip = 0
): void {
  const o = primSlot()
  v4(o, c)
  v4s(o + 1, rx, ry, rz, 0)
  v4(o + 2, R.l)
  v4(o + 3, R.f)
  v4(o + 4, R.u)
  const r = Math.max(rx, ry, rz) + k + 0.01
  primTail(
    o,
    KIND.ell,
    group,
    tag,
    k,
    clip,
    c[0] - r,
    c[1] - r,
    c[2] - r,
    c[0] + r,
    c[1] + r,
    c[2] + r
  )
}

/**
 * The cross-trainer (KIND.trainer), in the foot frame of the module scratch `sp`, `fwd`, `up`
 * and `lat`. Slots: +0 sole point at the ball, rear (heel distance behind it); +1 forward,
 * front (toe distance ahead of it); +2 up, profile height; +3 across, half width; +4 cos and
 * sin of the toe bend. Its box is the world box of the shoe's own box in the foot frame: heel
 * to toe, sole plane to the top of the instep (or of the toes, bent up by at most their length),
 * and the widest the profile gets across (1.1 x the half width), plus the usual 0.01 margin.
 */
function trainer(
  tag: number,
  group: number,
  rear: number,
  front: number,
  height: number,
  halfWidth: number,
  bend: number
): void {
  const o = primSlot()
  v4(o, sp, rear)
  v4(o + 1, fwd, front)
  v4(o + 2, up, height)
  v4(o + 3, lat, halfWidth)
  v4s(o + 4, Math.cos(bend), Math.sin(bend), 0, 0)
  const top = Math.max(1.02 * height, bend > 0 ? Math.hypot(front, height) : 0)
  const across = 1.1 * halfWidth
  let lx = Infinity
  let ly = Infinity
  let lz = Infinity
  let hx = -Infinity
  let hy = -Infinity
  let hz = -Infinity
  for (let c = 0; c < 8; c++) {
    const a = c & 1 ? front : -rear
    const b = c & 2 ? top : 0
    const w = c & 4 ? across : -across
    for (let i = 0; i < 3; i++) {
      const x = sp[i] + fwd[i] * a + up[i] * b + lat[i] * w
      if (i === 0) {
        lx = Math.min(lx, x)
        hx = Math.max(hx, x)
      } else if (i === 1) {
        ly = Math.min(ly, x)
        hy = Math.max(hy, x)
      } else {
        lz = Math.min(lz, x)
        hz = Math.max(hz, x)
      }
    }
  }
  const m = TRAINER.k + 0.01
  primTail(
    o,
    KIND.trainer,
    group,
    tag,
    TRAINER.k,
    0,
    lx - m,
    ly - m,
    lz - m,
    hx + m,
    hy + m,
    hz + m
  )
}

function fcone(n: number, a: RV, b: RV, r1: number, r2: number, k: number, obj: number): void {
  const o = OFF_FCONE + n * V4_FCONE
  v4(o, a, r1)
  v4(o + 1, b, r2)
  v4s(o + 2, k, obj, 0, 0)
}

// ---------------------------------------------------------------- helpers
let joints: Record<string, Vec3> = EMPTY_JOINTS

function J(name: string): Vec3 {
  const p = joints[name]
  if (p === undefined) throw new Error(`packFrame: missing joint ${name}`)
  return p
}

// Joint names per side, built once (no string building per frame). FINGER_SEGS is in the
// packed order: the four fused fingers, then the thumb.
const FINGER_SEGS = [...FINGERS_FUSED, 'thumb'].map(
  (f) => [`${f}_01_`, `${f}_02_`, `${f}_03_`] as const
)
const SIDED = new Map<string, readonly [string, string]>()
for (const prefix of [
  'upperarm_',
  'lowerarm_',
  'hand_',
  'clavicle_',
  'thigh_',
  'calf_',
  'foot_',
  'ball_',
  ...FINGER_SEGS.flat(),
]) {
  SIDED.set(prefix, [prefix + 'l', prefix + 'r'])
}

/** Joint `<prefix>l` (k = 0) or `<prefix>r` (k = 1). */
function Js(prefix: string, k: number): Vec3 {
  const names = SIDED.get(prefix)
  if (names === undefined) throw new Error(`packFrame: no sided joint ${prefix}`)
  return J(names[k])
}

/** Angle between two vectors in degrees, as the script's curl test computes it. */
function angleDeg(a: RV, b: RV): number {
  unit(t4, a)
  unit(t5, b)
  const c = Math.min(1, Math.max(-1, dot(t4, t5)))
  return (Math.acos(c) * 180) / Math.PI
}

/** General 4x4 inverse of a row-major matrix, into Minv (row-major). */
function invert4(m: number[][]): void {
  const a00 = m[0][0],
    a01 = m[0][1],
    a02 = m[0][2],
    a03 = m[0][3]
  const a10 = m[1][0],
    a11 = m[1][1],
    a12 = m[1][2],
    a13 = m[1][3]
  const a20 = m[2][0],
    a21 = m[2][1],
    a22 = m[2][2],
    a23 = m[2][3]
  const a30 = m[3][0],
    a31 = m[3][1],
    a32 = m[3][2],
    a33 = m[3][3]
  const b00 = a00 * a11 - a01 * a10
  const b01 = a00 * a12 - a02 * a10
  const b02 = a00 * a13 - a03 * a10
  const b03 = a01 * a12 - a02 * a11
  const b04 = a01 * a13 - a03 * a11
  const b05 = a02 * a13 - a03 * a12
  const b06 = a20 * a31 - a21 * a30
  const b07 = a20 * a32 - a22 * a30
  const b08 = a20 * a33 - a23 * a30
  const b09 = a21 * a32 - a22 * a31
  const b10 = a21 * a33 - a23 * a31
  const b11 = a22 * a33 - a23 * a32
  const det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06
  if (det === 0 || !Number.isFinite(det)) throw new Error('packFrame: prop matrix is singular')
  const id = 1 / det
  Minv[0] = (a11 * b11 - a12 * b10 + a13 * b09) * id
  Minv[1] = (a02 * b10 - a01 * b11 - a03 * b09) * id
  Minv[2] = (a31 * b05 - a32 * b04 + a33 * b03) * id
  Minv[3] = (a22 * b04 - a21 * b05 - a23 * b03) * id
  Minv[4] = (a12 * b08 - a10 * b11 - a13 * b07) * id
  Minv[5] = (a00 * b11 - a02 * b08 + a03 * b07) * id
  Minv[6] = (a32 * b02 - a30 * b05 - a33 * b01) * id
  Minv[7] = (a20 * b05 - a22 * b02 + a23 * b01) * id
  Minv[8] = (a10 * b10 - a11 * b08 + a13 * b06) * id
  Minv[9] = (a01 * b08 - a00 * b10 - a03 * b06) * id
  Minv[10] = (a30 * b04 - a31 * b02 + a33 * b00) * id
  Minv[11] = (a21 * b02 - a20 * b04 - a23 * b00) * id
  Minv[12] = (a11 * b07 - a10 * b09 - a12 * b06) * id
  Minv[13] = (a00 * b09 - a01 * b07 + a02 * b06) * id
  Minv[14] = (a31 * b01 - a30 * b03 - a32 * b00) * id
  Minv[15] = (a20 * b03 - a21 * b01 + a22 * b00) * id
}

// ---------------------------------------------------------------- the rig
/**
 * Pack one frame. Returns `out` (or a new Float32Array of PACKED_FLOATS) filled with the
 * 610-vec4 block described in CONTRACT.md.
 */
export function packFrame(inputs: FrameInputs, clip: ClipConsts, out?: Float32Array): Float32Array {
  const dst = out ?? new Float32Array(PACKED_FLOATS)
  if (dst.length < PACKED_FLOATS) throw new Error(`packFrame: out needs ${PACKED_FLOATS} floats`)
  dst.fill(0, 0, PACKED_FLOATS)
  B = dst
  nPrim = 0
  joints = inputs.joints
  try {
    packInto(inputs, clip)
  } finally {
    B = EMPTY_OUT
    joints = EMPTY_JOINTS
  }
  return dst
}

function packInto(inputs: FrameInputs, clip: ClipConsts): void {
  const barbell = clip.prop === 'barbell'

  // ---- camera
  const cam = clip.camera
  v4(0, cam.right, cam.uc)
  v4(1, cam.dir, cam.zc)
  v4(2, cam.up, cam.ortho)

  // ---- body frames (body_prims)
  const pel = J('pelvis')
  const s2 = J('spine_02')
  const s3 = J('spine_03')
  const neck1 = J('neck_01')
  const neck2 = J('neck_02')
  const head = J('head')
  sub(hipSide, J('thigh_l'), J('thigh_r'))
  sub(shSide, J('upperarm_l'), J('upperarm_r'))
  frameOf(Rp, sub(t0, s2, pel), hipSide)
  frameOf(Rc, sub(t0, neck1, s3), shSide)

  // ---- torso: pelvis and seats (Wedge: narrower pelvis, shallower trunk)
  const PS = WEDGE_RIG.pelvisScale
  const TD = WEDGE_RIG.torsoDepth
  madd(t0, pel, Rp.u, 0.03)
  madd(t0, t0, Rp.f, -0.005)
  ell(TAG.pelvis, GROUP.torso, t0, Rp, 0.163 * PS, 0.104 * PS * TD, 0.13 * Math.max(0.82, PS), 0.0)
  // glute seats: trimmed (WEDGE_RIG.seat) and tucked closer to the hip line so the shorts sit
  // smoothly from the waist onto the quads, with no shelf behind
  const SE = WEDGE_RIG.seat
  for (let k = 0; k < 2; k++) {
    const s = k === 0 ? 1 : -1
    madd(t0, J(k === 0 ? 'thigh_l' : 'thigh_r'), Rp.f, -0.036)
    madd(t0, t0, Rp.u, 0.012)
    madd(t0, t0, Rp.l, s * -0.012)
    ell(
      TAG.pelvis,
      GROUP.torso,
      t0,
      Rp,
      0.085 * PS * SE,
      0.076 * PS * TD * SE,
      0.092 * Math.max(0.82, PS) * SE,
      0.05
    )
  }

  // ---- torso: one chain of ellipsoids swept along the fitted spine curve
  spineFit(joints, coef)
  {
    const o = OFF_CHAIN
    let lx = Infinity,
      ly = Infinity,
      lz = Infinity,
      hx = -Infinity,
      hy = -Infinity,
      hz = -Infinity
    for (let e = 0; e < TORSO_STATIONS; e++) {
      const s = e === TORSO_STATIONS - 1 ? 1.0 : e * (1.0 / (TORSO_STATIONS - 1))
      spinePoint(t0, coef, s)
      unit(t1, spineTangentRaw(t1, coef, s))
      // side_ = hip_side * (1 - s) + sh_side * s
      set(
        t2,
        hipSide[0] * (1 - s) + shSide[0] * s,
        hipSide[1] * (1 - s) + shSide[1] * s,
        hipSide[2] * (1 - s) + shSide[2] * s
      )
      frameOf(Rs, t1, t2)
      const w = interp(s, TORSO_S, TORSO_W) * interp(s, TORSO_S, WEDGE_RIG.torsoW)
      const db = interp(s, TORSO_S, TORSO_BACK) * TD
      const df = interp(s, TORSO_S, TORSO_FRONT) * TD
      madd(t0, t0, Rs.f, (df - db) * 0.5)
      const oc = o + e * V4_CHAIN
      v4(oc, t0)
      v4s(oc + 1, w, (df + db) * 0.5, TORSO_RA, 0)
      v4(oc + 2, Rs.l)
      v4(oc + 3, Rs.f)
      v4(oc + 4, Rs.u)
      lx = Math.min(lx, t0[0])
      ly = Math.min(ly, t0[1])
      lz = Math.min(lz, t0[2])
      hx = Math.max(hx, t0[0])
      hy = Math.max(hy, t0[1])
      hz = Math.max(hz, t0[2])
    }
    const r = CHAIN_REACH + CHAIN_K + 0.01
    set(chainLo, lx - r, ly - r, lz - r)
    set(chainHi, hx + r, hy + r, hz + r)
    const p = primSlot()
    primTail(
      p,
      KIND.chain,
      GROUP.torso,
      TAG.chest,
      CHAIN_K,
      0,
      chainLo[0],
      chainLo[1],
      chainLo[2],
      chainHi[0],
      chainHi[1],
      chainHi[2]
    )
  }

  // ---- neck (R5 radii, Wedge-thinned)
  const NK = WEDGE_RIG.neck
  madd(t0, neck1, Rc.u, -0.03)
  cone(TAG.neck, GROUP.torso, t0, neck2, 0.068 * NK, 0.065 * NK, 0.03)
  madd(t0, head, Rc.f, 0.005)
  cone(TAG.neck, GROUP.torso, neck2, t0, 0.065 * NK, 0.062 * NK, 0.03)

  // ---- per side: shoulder, arm, hand, fingers, leg, shoe
  for (let k = 0; k < 2; k++) {
    const left = k === 0
    const s = left ? 1 : -1
    const ga = left ? GROUP.arm_l : GROUP.arm_r
    const gl = left ? GROUP.leg_l : GROUP.leg_r
    const ua = Js('upperarm_', k)
    const la = Js('lowerarm_', k)
    const ha = Js('hand_', k)

    // shoulder: clavicle out to the upper arm
    const cl = Js('clavicle_', k)
    madd(t0, cl, Rc.l, s * 0.035)
    madd(t0, t0, Rc.u, 0.008)
    madd(t1, ua, Rc.u, 0.01)
    madd(t1, t1, Rc.l, s * 0.008)
    const SH = WEDGE_RIG.shoulder
    cone(TAG.shoulder, GROUP.torso, t0, t1, 0.064 * SH, 0.07 * SH, 0.05)
    // arm: deltoid -> biceps (tagged for the sleeve) -> a soft elbow -> a slimmer forearm whose
    // belly sits a third of the way down, then a clean taper into the wrist. The upper arm
    // always reads fuller than the forearm.
    const AR = WEDGE_RIG.arm
    cone(left ? TAG.upperarm_l : TAG.upperarm_r, ga, ua, la, AR[0], AR[1], 0.012)
    lerp(t0, la, ha, 0.34)
    cone(TAG.skin, ga, la, t0, AR[1] * 0.9, AR[2], 0.012)
    cone(TAG.skin, ga, t0, ha, AR[2], AR[3], 0.008)

    // hand: flat palm plus a knuckle row
    const kIndex = Js('index_01_', k)
    const kMiddle = Js('middle_01_', k)
    const kRing = Js('ring_01_', k)
    const kPinky = Js('pinky_01_', k)
    sub(t2, kIndex, kPinky) // across
    set(
      t3,
      (kMiddle[0] + kRing[0]) * 0.5 - ha[0],
      (kMiddle[1] + kRing[1]) * 0.5 - ha[1],
      (kMiddle[2] + kRing[2]) * 0.5 - ha[2]
    ) // along
    frameOf(Rh, t3, t2)
    madd(t0, ha, t3, 0.48)
    const HK = WEDGE_RIG.hand
    ell(TAG.skin, ga, t0, Rh, 0.036 * HK, 0.0175 * HK, 0.04 * HK, 0.012)
    cone(TAG.skin, ga, kIndex, kPinky, 0.0145 * HK, 0.0135 * HK, 0.01)
    const th0 = Js('thumb_01_', k)
    lerp(t0, ha, th0, 0.25)
    cone(TAG.skin, ga, t0, th0, 0.019 * HK, 0.0165 * HK, 0.012)

    // fingers: an open hand is a mitten, a curled one a fused grip (R5); thumb separate
    const m1 = Js('middle_01_', k)
    const m2 = Js('middle_02_', k)
    const m3 = Js('middle_03_', k)
    sub(t0, m1, ha)
    sub(t1, m2, m1)
    sub(t2, m3, m2)
    const curl = angleDeg(t0, t1) + angleDeg(t1, t2)
    const mitten = curl < MITTEN_CURL
    const objFused = left ? 0 : 2
    const base = left ? 0 : N_FCONE / 2
    let n = base
    for (let fi = 0; fi < 5; fi++) {
      const thumb = fi === 4
      const seg = FINGER_SEGS[fi]
      const p1 = Js(seg[0], k)
      const p2 = Js(seg[1], k)
      const p3 = Js(seg[2], k)
      const tipExt = !mitten && barbell && !thumb ? 1.05 : 0.85
      sub(t0, p3, p2)
      madd(t0, p3, t0, tipExt) // tip
      const rs = thumb ? THUMB_RS : FINGER_RS
      let scale: number
      let kf: number
      if (mitten) {
        scale = thumb ? 1.12 : MITTEN_R
        kf = thumb ? 0.003 : MITTEN_K
      } else {
        scale = thumb ? 1.06 : barbell ? 1.12 : 1.05
        kf = thumb ? 0.003 : 0.013
      }
      const obj = thumb ? objFused + 1 : objFused
      const at0 = thumb ? base + 12 : n
      scale *= HK
      fcone(at0, p1, p2, rs[0] * scale, rs[1] * scale, kf, obj)
      fcone(at0 + 1, p2, p3, rs[1] * scale, rs[2] * scale, kf, obj)
      fcone(at0 + 2, p3, t0, rs[2] * scale, rs[3] * scale, kf, obj)
      if (!thumb) n += 3
    }

    // leg
    const th = Js('thigh_', k)
    const ca = Js('calf_', k)
    const fo = Js('foot_', k)
    const ba = Js('ball_', k)
    // leg: a full thigh tapering to a round knee, a calf that swells gently to its belly a
    // third of the way down and runs smoothly into the ankle (no triangular flare)
    const LG = WEDGE_RIG.leg
    const tagCalf = left ? TAG.calf_l : TAG.calf_r
    madd(t0, th, sub(t0, th, ca), 0.06)
    cone(left ? TAG.thigh_l : TAG.thigh_r, gl, t0, ca, LG[0], LG[1], WEDGE_RIG.kneeK)
    lerp(t1, ca, fo, 0.33) // calf belly
    cone(tagCalf, gl, ca, t1, LG[2], LG[3], WEDGE_RIG.kneeK)
    cone(tagCalf, gl, t1, fo, LG[3], LG[4], 0.012)

    // shoe, in the foot frame (frame_setup: sole point = ball - up * 0.0075)
    copy(up, left ? inputs.footUpL : inputs.footUpR)
    madd(sp, ba, up, -BALL_TO_SOLE)
    sub(t0, ba, fo)
    madd(t0, t0, up, -dot(t0, up))
    unit(fwd, t0)
    cross(lat, fwd, up)
    // Shoe: the flagship cross-trainer, one part per foot (KIND.trainer, `trainer_dist` in the
    // march shader): an exact side profile (toe spring, instep, collar scoop, heel counter, a
    // waisted midfoot) extruded across the foot and laid on the sole plane through the ball.
    // Its length runs from behind the ankle to ahead of the ball, so it keeps its shape
    // whatever the ankle does. The sole region in the shader is its first 24 mm.
    const FK = WEDGE_RIG.foot
    const FH = WEDGE_RIG.footH
    // toe crease: with the ball on the floor and the heel up, the toes bend back about the ball
    // by the foot's pitch, so the toe box stays flat on the floor (TOE_FLEX). The shader bends
    // the profile, and the sole plane, by this angle about the crease line through `sp`.
    const pitch = Math.asin(Math.min(1, Math.max(-1, -fwd[2])))
    const lift = Math.min(
      1,
      Math.max(0, (sp[2] - TOE_FLEX.liftFrom) / (TOE_FLEX.liftTo - TOE_FLEX.liftFrom))
    )
    const contact = 1 - lift * lift * (3 - 2 * lift)
    const toeTh = Math.min(TOE_FLEX.max, Math.max(0, pitch - TOE_FLEX.dead)) * contact
    // t0 still holds ball - ankle along the foot line: the heel sits that far behind the ball
    const rear = dot(t0, fwd) + TRAINER.heelPad + TRAINER.heelReach * FK
    const front = TRAINER.toeReach * FK
    const height = TRAINER.height * FH
    const halfWidth = TRAINER.halfWidth * FK
    trainer(left ? TAG.sole_l : TAG.sole_r, gl, rear, front, height, halfWidth, toeTh)

    // ---- header rows for this side (clothing fields)
    // armhole centre (radii 0.090, 0.084, 0.120 in Rc)
    madd(t0, ua, Rc.l, s * 0.04)
    madd(t0, t0, Rc.u, -0.004)
    v4(16 + k, t0)
    // shorts hem
    lerp(t0, th, ca, 0.5)
    v4(18 + 2 * k, t0)
    v4(19 + 2 * k, unit(t0, sub(t0, ca, th)))
    // sole plane
    // sole plane; w = the toe bend about the crease through sp (the shader bends the plane there)
    v4(22 + 2 * k, sp)
    v4(23 + 2 * k, up, toeTh)
    // shoe collar
    sub(t0, fo, sp)
    madd(t0, fo, up, 0.09 - dot(t0, up))
    v4(26 + 2 * k, t0)
    madd(t0, up, fwd, 0.18)
    v4(27 + 2 * k, unit(t0, t0))
  }

  // ---- header
  v4s(V4_COUNTS, nPrim, TORSO_STATIONS, N_FCONE, clip.prop ? PROP_KIND_ID[clip.prop] : 0)
  for (const g of GROUP_ATTACH) v4(3 + g.group, J(g.joint), g.R)
  v4(8, J('hand_l'))
  v4(9, J('hand_r'))
  v4(10, madd(t0, pel, Rp.u, 0.085)) // waist point pw
  v4(11, unit(t0, sub(t0, s2, pel))) // waist normal nw
  v4(12, neck1)
  v4(13, Rc.l)
  v4(14, Rc.f)
  v4(15, Rc.u)

  // head centre (head_matrix), Wedge head: head + up * (HEAD_H * 0.86 / 2 - 0.068) + forward * 0.02 * 0.86
  const R = inputs.headR
  unit(t1, set(t1, R[0][2], R[1][2], R[2][2])) // Rd @ (0, 0, 1)
  unit(t2, set(t2, -R[0][1], -R[1][1], -R[2][1])) // Rd @ (0, -1, 0)
  madd(t0, head, t1, (HEAD_H * WEDGE_RIG.head) / 2 - 0.068)
  madd(t0, t0, t2, 0.02 * WEDGE_RIG.head)
  v4(V4_HEAD, t0)
  for (let c = 0; c < 3; c++) v4s(V4_HEAD + 1 + c, R[0][c], R[1][c], R[2][c], 0)

  // world-to-prop matrix rows
  if (inputs.propM) {
    invert4(inputs.propM)
    for (let r = 0; r < 4; r++)
      v4s(V4_PROP + r, Minv[r * 4], Minv[r * 4 + 1], Minv[r * 4 + 2], Minv[r * 4 + 3])
  }

  // v3 trailing slots (610..619): stay all-zero on v2 clips
  const prop2Id = clip.prop2 ? PROP_KIND_ID[clip.prop2] : 0
  const envId = clip.env ? ENV_KIND_ID[clip.env] : 0
  if (prop2Id > 0 && inputs.prop2M) {
    invert4(inputs.prop2M)
    for (let r = 0; r < 4; r++)
      v4s(V4_PROP2 + r, Minv[r * 4], Minv[r * 4 + 1], Minv[r * 4 + 2], Minv[r * 4 + 3])
  }
  if (envId > 0 && clip.envM) {
    invert4(clip.envM)
    for (let r = 0; r < 4; r++)
      v4s(V4_ENV + r, Minv[r * 4], Minv[r * 4 + 1], Minv[r * 4 + 2], Minv[r * 4 + 3])
    const d = clip.envDims ?? [0, 0, 0, 0]
    v4s(V4_ENV_DIMS, d[0], d[1], d[2], d[3])
  }
  if (prop2Id > 0 || envId > 0) {
    v4s(V4_PROP_META, prop2Id, envId, 0, 0)
  }
}
