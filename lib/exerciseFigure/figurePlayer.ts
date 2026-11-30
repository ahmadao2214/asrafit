/**
 * Plays one exercise: motion file -> pose at time t -> packed block for the renderer.
 *
 * It also owns what the renderer needs beyond the pose: the camera (the clip's own, or
 * turned about the figure) and the ground line's span.
 */
import { decodeMotion, sampleMotion, createFrameInputs, type Motion } from './motion'
import {
  KETTLEBELL_BELL_R,
  KETTLEBELL_BELL_Z,
  N_FCONE,
  OFF_FCONE,
  OFF_PRIM,
  V4_COUNTS,
  V4_FCONE,
  V4_GROUND,
  V4_PRIM,
} from './rig/constants'
import { packFrame } from './rig/packFrame'
import type { ClipConsts, FigureCamera, FrameInputs, Vec3 } from './types'
import { PACKED_FLOATS } from './types'

// Packed block offsets, in floats.
const O_PRIM = OFF_PRIM * 4
const O_FCONE = OFF_FCONE * 4
const O_GROUND = V4_GROUND * 4
const O_COUNTS = V4_COUNTS * 4
const PRIM_FLOATS = V4_PRIM * 4
const FCONE_FLOATS = V4_FCONE * 4

/** The approved frame is 720 px wide: the look's pixel sizes are fractions of the frame width. */
const FRAME_PX = 720
/** The ground line spans what sits within this many frame pixels of the floor over the loop... */
const NEAR_FLOOR_PX = 90
/** ...plus this much on each side (and the 2 px outer contour). */
const GROUND_OVERHANG_PX: [number, number] = [46, 47]

export interface FigurePlayer {
  motion: Motion
  /** Seconds in one loop. */
  period: number
  /**
   * The packed block at `tSeconds` (loops). The returned array is reused by the next call.
   * `azimuthDeg` turns the camera about the figure's vertical axis, from the clip's own angle.
   */
  packed(tSeconds: number, azimuthDeg?: number): Float32Array
}

/** A sphere that is part of the figure within NEAR_FLOOR of the floor, at some frame. */
type FloorSpheres = Float32Array // x, y, z, r, ...

function nearFloorSpheres(motion: Motion): { spheres: FloorSpheres; pivot: Vec3 } {
  const clip = motion.consts
  const reach = (NEAR_FLOOR_PX * clip.camera.ortho) / FRAME_PX
  const inputs = createFrameInputs(motion)
  const block = new Float32Array(PACKED_FLOATS)
  const out: number[] = []
  const pivot: Vec3 = [0, 0, 0]
  const add = (x: number, y: number, z: number, r: number) => {
    if (z - r < reach) out.push(x, y, z, r)
  }
  const cone = (o: number, k: number) => {
    // a round cone as five spheres along its axis
    for (let s = 0; s <= 4; s++) {
      const t = s / 4
      add(
        block[o] + (block[o + 4] - block[o]) * t,
        block[o + 1] + (block[o + 5] - block[o + 1]) * t,
        block[o + 2] + (block[o + 6] - block[o + 2]) * t,
        block[o + 3] + (block[o + 7] - block[o + 3]) * t + k
      )
    }
  }
  for (let n = 0; n < motion.loopFrames; n++) {
    sampleMotion(motion, n / clip.fps, inputs)
    packFrame(inputs, clip, block)
    pivot[0] += inputs.joints.pelvis[0] / motion.loopFrames
    pivot[1] += inputs.joints.pelvis[1] / motion.loopFrames
    const prims = block[O_COUNTS]
    for (let i = 0; i < prims; i++) {
      const o = O_PRIM + i * PRIM_FLOATS
      const kind = block[o + 20]
      if (kind === 0) cone(o, 0)
      else if (kind === 1)
        add(
          block[o],
          block[o + 1],
          block[o + 2],
          Math.max(block[o + 4], block[o + 5], block[o + 6])
        )
      // the trunk (kind 2) is never the widest thing near the floor: limbs and shoes are
    }
    for (let c = 0; c < N_FCONE; c++) cone(O_FCONE + c * FCONE_FLOATS, 0)
    if (clip.prop === 'kettlebell' && inputs.propM) {
      // the bell: a sphere in the prop's bind pose
      const m = inputs.propM
      const z = KETTLEBELL_BELL_Z
      add(m[0][2] * z + m[0][3], m[1][2] * z + m[1][3], m[2][2] * z + m[2][3], KETTLEBELL_BELL_R)
    }
  }
  return { spheres: Float32Array.from(out), pivot }
}

/** Extent along `right` of the near-floor spheres, clipped to the part under the reach height. */
function groundSpan(spheres: FloorSpheres, right: Vec3, clip: ClipConsts): [number, number] {
  if (spheres.length === 0) return [0, 0]
  const px = clip.camera.ortho / FRAME_PX
  const reach = NEAR_FLOOR_PX * px
  let lo = Infinity
  let hi = -Infinity
  for (let i = 0; i < spheres.length; i += 4) {
    const z = spheres[i + 2]
    const r = spheres[i + 3]
    const over = z - reach
    const half = over <= 0 ? r : Math.sqrt(Math.max(r * r - over * over, 0))
    const u = spheres[i] * right[0] + spheres[i + 1] * right[1] + z * right[2]
    if (u - half < lo) lo = u - half
    if (u + half > hi) hi = u + half
  }
  return [lo - GROUND_OVERHANG_PX[0] * px, hi + GROUND_OVERHANG_PX[1] * px]
}

/** The clip's camera turned by `deg` about the vertical axis through `pivot`. */
export function orbitCamera(
  camera: FigureCamera,
  deg: number,
  pivot: Vec3,
  out: FigureCamera
): FigureCamera {
  const a = (deg * Math.PI) / 180
  const c = Math.cos(a)
  const s = Math.sin(a)
  const r = camera.right
  const d = camera.dir
  // how far the pivot sits from the frame centre, kept as the camera turns
  const off = camera.uc - (pivot[0] * r[0] + pivot[1] * r[1] + pivot[2] * r[2])
  out.right = [r[0] * c - r[1] * s, r[0] * s + r[1] * c, r[2]]
  out.dir = [d[0] * c - d[1] * s, d[0] * s + d[1] * c, d[2]]
  out.up = camera.up
  out.uc = pivot[0] * out.right[0] + pivot[1] * out.right[1] + pivot[2] * out.right[2] + off
  out.zc = camera.zc
  out.ortho = camera.ortho
  return out
}

export function createFigurePlayer(bytes: Uint8Array): FigurePlayer {
  const motion = decodeMotion(bytes)
  const clip = motion.consts
  const { spheres, pivot } = nearFloorSpheres(motion)
  const inputs: FrameInputs = createFrameInputs(motion)
  const block = new Float32Array(PACKED_FLOATS)
  const turned: ClipConsts = { ...clip, camera: { ...clip.camera } }
  let spanFor = NaN
  let span: [number, number] = [0, 0]
  return {
    motion,
    period: motion.loopFrames / clip.fps,
    packed(tSeconds, azimuth = 0) {
      const azimuthDeg = Number.isFinite(azimuth) ? azimuth : 0
      if (azimuthDeg !== spanFor) {
        orbitCamera(clip.camera, azimuthDeg, pivot, turned.camera)
        span = groundSpan(spheres, turned.camera.right, clip)
        spanFor = azimuthDeg
      }
      sampleMotion(motion, tSeconds, inputs)
      packFrame(inputs, turned, block)
      block[O_GROUND] = span[0]
      block[O_GROUND + 1] = span[1]
      return block
    },
  }
}
