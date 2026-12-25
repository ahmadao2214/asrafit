/**
 * Decoder for the exercise-figure motion file (.wfm). Byte layout:
 * docs/exercise-figure/motion-format.md. Encoder: scripts/exercise-figure/encode-motion.mjs.
 *
 * Runs in Hermes and the browser: no Node APIs, no dependencies.
 */
import type { ClipConsts, EnvKind, PropKind, Vec3 } from '../types'
import { BitReader } from './bits'
import { JOINT_NAMES, JOINT_ORDER, PARENT_INDEX } from './skeleton'

export const WFM_VERSION = 2
export const WFM_VERSION_V3 = 3
const MAGIC = [0x57, 0x46, 0x4d] // "WFM"
const SKELETON_ID = 1
const HEADER_BYTES = 11 + 13 * 4
const LEN_Q = 2 ** -14
const LEN_EG_K = 8
/** By file number. An `undefined` place is reserved for a shape on another branch and is rejected. */
const PROP_KINDS: (PropKind | undefined)[] = [
  null,
  'kettlebell',
  'barbell',
  'dumbbell',
  'medball',
  'trapbar',
  'dowel',
  'cable_bar',
  undefined, // basketball (#448)
  'rower_handle',
  'rower_seat',
  'ski_handle',
  'air_bike_arm',
  'rope',
  'd_handle',
  'row_handle',
  'pull_bar',
  'band',
  'taut_band',
  'knee_band',
  'chest_band',
  'foot_band',
  'weight_plate',
]
const ENV_KINDS: (EnvKind | undefined)[] = [
  null,
  'bench',
  'box',
  'highbar',
  'lowbar',
  'dipbars',
  'incline_bench',
  'foam_roller',
  'stability_ball',
  'wall',
  'lat_machine',
  undefined, // hoop (#448)
  'rower',
  'ski_erg',
  'air_bike',
  'sled',
  'tank',
  'cable_station',
  'band_post',
  'ankle_bar',
]

export const MODE_POS = 0
export const MODE_DIR = 1
export const MODE_RIGID = 2

/** A rotation: R(t) = R0 * exp(v(t)), v from three channels. */
export interface RotTrack {
  R0: Float64Array // 3x3 rows
  ch: number // first of 3 channels
}

/** A unit vector: stereographic coordinates (2 channels) about a pole. */
export interface DirTrack {
  basis: Float64Array // r, e1, e2
  ch: number // first of 2 channels
}

export interface JointOp {
  mode: number
  parent: number
  /** POS: first of 3 channels. DIR: the direction track. */
  ch: number
  dir: DirTrack | null
  length: number
  group: number
  /** RIGID: constant offset in the group frame. */
  offset: Float64Array
}

export interface GroupOp {
  anchor: number
  rot: RotTrack
}

export type PropOp =
  | { mode: 'group'; group: number; R: Float64Array; offset: Float64Array }
  | { mode: 'own'; ch: number; rot: RotTrack }

/** A decoded clip. Treat everything but `consts` as opaque; sample it with sampleMotion(). */
export interface Motion {
  consts: ClipConsts
  /**
   * Frames in one loop: frameCount, or frameCount - 1 when the recording repeats frame 0
   * as its last frame (then that frame is reproduced by frame 0 and the loop does not
   * stall). The loop period is loopFrames / fps seconds.
   */
  loopFrames: number
  /** Control points of every channel, back to back. */
  ctrl: Float64Array
  chStart: Int32Array
  chCount: Int32Array
  joints: JointOp[]
  groups: GroupOp[]
  head: RotTrack
  footUpL: DirTrack
  footUpR: DirTrack
  prop: PropOp | null
  prop2: PropOp | null
  /** Scratch reused by every sample (no allocation per frame). */
  scratch: {
    vals: Float64Array
    pos: Float64Array
    groupR: Float64Array
    rotA: Float64Array
    rotB: Float64Array
  }
}

function poleBasis(index: number): Float64Array {
  if (index > 26 || index === 13) throw new Error(`wfm: bad pole ${index}`)
  const i = Math.floor(index / 9) - 1
  const j = (Math.floor(index / 3) % 3) - 1
  const k = (index % 3) - 1
  const n = Math.hypot(i, j, k)
  const r = [i / n, j / n, k / n]
  const a = Math.abs(r[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1]
  // e1 = normalize(a x r), e2 = r x e1
  let e1 = [a[1] * r[2] - a[2] * r[1], a[2] * r[0] - a[0] * r[2], a[0] * r[1] - a[1] * r[0]]
  const l = Math.hypot(e1[0], e1[1], e1[2])
  e1 = e1.map((v) => v / l)
  const e2 = [r[1] * e1[2] - r[2] * e1[1], r[2] * e1[0] - r[0] * e1[2], r[0] * e1[1] - r[1] * e1[0]]
  return Float64Array.from([...r, ...e1, ...e2])
}

export function quatToMat(w: number, x: number, y: number, z: number, out: Float64Array): void {
  out[0] = 1 - 2 * (y * y + z * z)
  out[1] = 2 * (x * y - w * z)
  out[2] = 2 * (x * z + w * y)
  out[3] = 2 * (x * y + w * z)
  out[4] = 1 - 2 * (x * x + z * z)
  out[5] = 2 * (y * z - w * x)
  out[6] = 2 * (x * z - w * y)
  out[7] = 2 * (y * z + w * x)
  out[8] = 1 - 2 * (x * x + y * y)
}

function readQuat(br: BitReader): Float64Array {
  const big = br.bits(2)
  const q = [0, 0, 0, 0]
  let s = 0
  for (let i = 0; i < 4; i++) {
    if (i === big) continue
    q[i] = (br.bits(16) / 32767.5 - 1) * Math.SQRT1_2
    s += q[i] * q[i]
  }
  q[big] = Math.sqrt(Math.max(0, 1 - s))
  const R = new Float64Array(9)
  quatToMat(q[0], q[1], q[2], q[3], R)
  return R
}

/** Inverse of the encoder's order-d differences. */
function undifference(heads: number[], rest: number[]): number[] {
  let cur = rest
  for (let d = heads.length - 1; d >= 0; d--) {
    const next = [heads[d]]
    for (let i = 0; i < cur.length; i++) next.push(next[i] + cur[i])
    cur = next
  }
  return cur
}

export function decodeMotion(bytes: Uint8Array): Motion {
  if (!(bytes instanceof Uint8Array)) throw new Error('wfm: expected a Uint8Array')
  if (bytes.length < HEADER_BYTES + 1)
    throw new Error(`wfm: file is truncated (${bytes.length} bytes)`)
  if (bytes[0] !== MAGIC[0] || bytes[1] !== MAGIC[1] || bytes[2] !== MAGIC[2]) {
    throw new Error('wfm: not a motion file (bad magic)')
  }
  const version = bytes[3]
  if (version !== WFM_VERSION && version !== WFM_VERSION_V3)
    throw new Error(`wfm: unsupported version ${version}`)
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const fps = bytes[4]
  const frameCount = dv.getUint16(5, true)
  const loopFrames = dv.getUint16(7, true)
  if (fps === 0 || frameCount === 0 || loopFrames === 0) throw new Error('wfm: empty clip')
  if (loopFrames > frameCount) throw new Error('wfm: loop is longer than the clip')
  const propIndex = bytes[9]
  const prop = version === WFM_VERSION && propIndex > 2 ? undefined : PROP_KINDS[propIndex]
  if (prop === undefined) throw new Error(`wfm: unknown prop kind ${propIndex}`)
  if (bytes[10] !== SKELETON_ID) throw new Error(`wfm: unknown skeleton ${bytes[10]}`)
  const f = (i: number) => dv.getFloat32(11 + 4 * i, true)
  const v3 = (i: number): Vec3 => [f(i), f(i + 1), f(i + 2)]
  const right = v3(0)
  const dir = v3(3)
  const up = v3(6)
  const uc = f(9)
  const zc = f(10)
  const ortho = f(11)
  const aspect = f(12)
  if (!(aspect > 0) || !Number.isFinite(aspect)) throw new Error('wfm: bad frame aspect')
  if (
    !Number.isFinite(uc) ||
    !Number.isFinite(zc) ||
    !(ortho > 0) ||
    !Number.isFinite(ortho) ||
    ![...right, ...dir, ...up].every(Number.isFinite) ||
    Math.hypot(...right) < 1e-6 ||
    Math.hypot(...dir) < 1e-6 ||
    Math.hypot(...up) < 1e-6
  ) {
    throw new Error('wfm: bad camera')
  }
  const nameLen = bytes[HEADER_BYTES]
  if (bytes.length < HEADER_BYTES + 1 + nameLen)
    throw new Error('wfm: file is truncated (clip name)')
  let clip = ''
  for (let i = 0; i < nameLen; i++) clip += String.fromCharCode(bytes[HEADER_BYTES + 1 + i])

  let bodyOffset = HEADER_BYTES + 1 + nameLen
  let prop2: PropKind = null
  let env: EnvKind = null
  let envM: number[][] | null = null
  let envDims: [number, number, number, number] | null = null
  if (version === WFM_VERSION_V3) {
    if (bytes.length < bodyOffset + 2) throw new Error('wfm: file is truncated (v3 header)')
    const prop2Index = bytes[bodyOffset++]
    const envIndex = bytes[bodyOffset++]
    const prop2Kind = PROP_KINDS[prop2Index]
    const envKind = ENV_KINDS[envIndex]
    if (prop2Kind === undefined) throw new Error(`wfm: unknown prop2 kind ${prop2Index}`)
    if (envKind === undefined) throw new Error(`wfm: unknown env kind ${envIndex}`)
    prop2 = prop2Kind
    env = envKind
    if (env !== null) {
      if (bytes.length < bodyOffset + 64) throw new Error('wfm: file is truncated (v3 env)')
      envM = [
        [
          dv.getFloat32(bodyOffset + 0, true),
          dv.getFloat32(bodyOffset + 4, true),
          dv.getFloat32(bodyOffset + 8, true),
          dv.getFloat32(bodyOffset + 12, true),
        ],
        [
          dv.getFloat32(bodyOffset + 16, true),
          dv.getFloat32(bodyOffset + 20, true),
          dv.getFloat32(bodyOffset + 24, true),
          dv.getFloat32(bodyOffset + 28, true),
        ],
        [
          dv.getFloat32(bodyOffset + 32, true),
          dv.getFloat32(bodyOffset + 36, true),
          dv.getFloat32(bodyOffset + 40, true),
          dv.getFloat32(bodyOffset + 44, true),
        ],
        [0, 0, 0, 1],
      ]
      envDims = [
        dv.getFloat32(bodyOffset + 48, true),
        dv.getFloat32(bodyOffset + 52, true),
        dv.getFloat32(bodyOffset + 56, true),
        dv.getFloat32(bodyOffset + 60, true),
      ]
      bodyOffset += 64
      const flatM = [...envM[0], ...envM[1], ...envM[2]]
      if (!flatM.every(Number.isFinite)) throw new Error('wfm: bad env matrix')
      const [[a, b, c], [d, e, g], [h, k, l]] = envM
      const det3 = a * (e * l - g * k) - b * (d * l - g * h) + c * (d * k - e * h)
      if (!Number.isFinite(det3) || Math.abs(det3) < 1e-6)
        throw new Error('wfm: singular env matrix')
      for (let r = 0; r < 3; r++) {
        for (let col = 0; col < 3; col++) {
          const dp =
            envM[r][0] * envM[col][0] + envM[r][1] * envM[col][1] + envM[r][2] * envM[col][2]
          if (Math.abs(dp - (r === col ? 1 : 0)) > 1e-3)
            throw new Error('wfm: non-rigid env matrix')
        }
      }
      if (!envDims.every((x) => Number.isFinite(x) && x >= 0)) throw new Error('wfm: bad env dims')
      const [d0, d1, d2, d3] = envDims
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
      if (!dimsOk) throw new Error('wfm: bad env dims')
    }
  }

  const consts: ClipConsts = {
    clip,
    fps,
    frameCount,
    prop,
    ...(version === WFM_VERSION_V3 ? { prop2, env, envM, envDims } : {}),
    camera: { right, dir, up, uc, zc, ortho, aspect },
    jointNames: [...JOINT_NAMES],
  }

  const br = new BitReader(bytes, bodyOffset)
  const ctrl: number[] = []
  const chStart: number[] = []
  const chCount: number[] = []

  const readChannel = (): number => {
    const M = br.bits(8) + 1
    if (M > loopFrames)
      throw new Error(`wfm: channel has ${M} control points for ${loopFrames} frames`)
    const q = 2 ** -(br.bits(5) - 8)
    let ints: number[]
    if (M === 1) {
      ints = [br.se()]
    } else {
      const order = br.bits(2)
      if (order > 2) throw new Error('wfm: bad difference order')
      const heads: number[] = []
      for (let d = 0; d < order; d++) heads.push(br.se())
      const k = br.bits(4)
      const rest: number[] = []
      for (let i = order; i < M; i++) {
        const z = br.rice(k)
        rest.push(z % 2 === 0 ? z / 2 : -(z + 1) / 2)
      }
      ints = undifference(heads, rest)
    }
    chStart.push(ctrl.length)
    chCount.push(M)
    for (const k of ints) ctrl.push(k * q)
    return chStart.length - 1
  }
  const readRot = (): RotTrack => {
    const R0 = readQuat(br)
    const ch = readChannel()
    readChannel()
    readChannel()
    return { R0, ch }
  }
  const readDir = (): DirTrack => {
    const basis = poleBasis(br.bits(5))
    const ch = readChannel()
    readChannel()
    return { basis, ch }
  }

  const groupCount = br.bits(3)
  const groups: GroupOp[] = []
  for (let g = 0; g < groupCount; g++) {
    const anchor = br.bits(6)
    if (anchor >= JOINT_ORDER.length) throw new Error(`wfm: bad group anchor ${anchor}`)
    groups.push({ anchor, rot: readRot() })
  }

  const joints: JointOp[] = []
  for (let j = 0; j < JOINT_ORDER.length; j++) {
    const mode = br.bits(2)
    const op: JointOp = {
      mode,
      parent: PARENT_INDEX[j],
      ch: -1,
      dir: null,
      length: 0,
      group: -1,
      offset: new Float64Array(3),
    }
    if (mode === MODE_POS) {
      op.ch = readChannel()
      readChannel()
      readChannel()
    } else if (mode === MODE_DIR) {
      if (op.parent < 0) throw new Error(`wfm: root joint cannot be a bone direction`)
      op.length = br.ueK(LEN_EG_K) * LEN_Q
      op.dir = readDir()
    } else if (mode === MODE_RIGID) {
      op.group = br.bits(3)
      const g = groups[op.group]
      if (!g || g.anchor >= j) throw new Error(`wfm: ${JOINT_ORDER[j]} rides an undecoded group`)
      // offsets chain from the parent's when the parent rides the same group
      const parent = op.parent >= 0 ? joints[op.parent] : null
      const base =
        parent && parent.mode === MODE_RIGID && parent.group === op.group ? parent.offset : null
      for (let c = 0; c < 3; c++) op.offset[c] = (base ? base[c] : 0) + br.seK(LEN_EG_K) * LEN_Q
    } else {
      throw new Error(`wfm: bad joint mode ${mode}`)
    }
    joints.push(op)
  }

  const head = readRot()
  const footUpL = readDir()
  const footUpR = readDir()
  const readProp = (): PropOp => {
    if (br.bit() === 0) {
      const group = br.bits(3)
      if (!groups[group]) throw new Error(`wfm: prop rides missing group ${group}`)
      const R = readQuat(br)
      const offset = new Float64Array(3)
      for (let c = 0; c < 3; c++) offset[c] = br.seK(LEN_EG_K) * LEN_Q
      return { mode: 'group', group, R, offset }
    }
    const ch = readChannel()
    readChannel()
    readChannel()
    return { mode: 'own', ch, rot: readRot() }
  }

  const propOp: PropOp | null = consts.prop !== null ? readProp() : null
  const prop2Op: PropOp | null = version === WFM_VERSION_V3 && prop2 !== null ? readProp() : null

  return {
    consts,
    loopFrames,
    ctrl: Float64Array.from(ctrl),
    chStart: Int32Array.from(chStart),
    chCount: Int32Array.from(chCount),
    joints,
    groups,
    head,
    footUpL,
    footUpR,
    prop: propOp,
    prop2: prop2Op,
    scratch: {
      vals: new Float64Array(chStart.length),
      pos: new Float64Array(JOINT_ORDER.length * 3),
      groupR: new Float64Array(groups.length * 9),
      rotA: new Float64Array(9),
      rotB: new Float64Array(9),
    },
  }
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'

/** Base64 to bytes, for the generated `<clip>.wfm.ts` modules (no atob/Buffer needed). */
export function base64ToBytes(b64: string): Uint8Array {
  const clean = b64.replace(/[^A-Za-z0-9+/]/g, '')
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4))
  let acc = 0
  let bits = 0
  let o = 0
  for (let i = 0; i < clean.length; i++) {
    acc = ((acc << 6) | B64.indexOf(clean[i])) & 0xffff
    bits += 6
    if (bits >= 8) {
      bits -= 8
      out[o++] = (acc >> bits) & 0xff
    }
  }
  return out.subarray(0, o)
}
