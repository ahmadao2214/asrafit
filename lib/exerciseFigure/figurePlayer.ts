/**
 * Plays one exercise: motion file -> pose at time t -> packed block for the renderer.
 *
 * It also owns what the renderer needs beyond the pose: the camera (the clip's own, or
 * turned about the figure) and the ground line's span.
 */
import { decodeMotion, sampleMotion, createFrameInputs, type Motion } from './motion'
import {
  AIR_BIKE,
  BAND_POST,
  BARBELL_AXIS,
  BARBELL_CENTRE,
  BARBELL_PARTS,
  CABLE_BAR_DROP,
  CABLE_BAR_HALF_LEN,
  CABLE_STATION,
  DUMBBELL_CENTRE,
  DUMBBELL_PARTS,
  KETTLEBELL_BELL_R,
  KETTLEBELL_BELL_Z,
  KIND,
  LAT_MACHINE,
  MEDBALL_CENTRE,
  MEDBALL_RADIUS,
  N_FCONE,
  OFF_FCONE,
  OFF_PRIM,
  ROWER,
  SKI_ERG,
  SLED,
  TANK,
  TRAPBAR_PLATE_R,
  TRAPBAR_SLEEVE_TO,
  V4_COUNTS,
  V4_FCONE,
  V4_GROUND,
  V4_HEAD,
  V4_PRIM,
} from './rig/constants'
import { FIGURE_LOOK } from './renderer/createFigureRenderer'
import { packFrame } from './rig/packFrame'
import type { ClipConsts, FigureCamera, FrameInputs, PropKind, Vec3 } from './types'
import { PACKED_FLOATS } from './types'

// Packed block offsets, in floats.
const O_PRIM = OFF_PRIM * 4
const O_FCONE = OFF_FCONE * 4
const O_GROUND = V4_GROUND * 4
const O_COUNTS = V4_COUNTS * 4
const O_HEAD = V4_HEAD * 4
/** The head egg as two spheres on its long axis: this far from the centre, this radius. */
const HEAD_SPHERES = { offset: 0.03, r: 0.12 }
/** Spheres round each barbell plate's rim. */
const PLATE_RIM_SPHERES = 64

/** Unit vectors across the bar, for walking round a plate's rim. */
const BAR_SIDE: Vec3 = [0, 1, 0]
const BAR_UP: Vec3 = [
  BARBELL_AXIS[1] * BAR_SIDE[2] - BARBELL_AXIS[2] * BAR_SIDE[1],
  BARBELL_AXIS[2] * BAR_SIDE[0] - BARBELL_AXIS[0] * BAR_SIDE[2],
  BARBELL_AXIS[0] * BAR_SIDE[1] - BARBELL_AXIS[1] * BAR_SIDE[0],
]

/** The barbell in its bind pose as spheres [x, y, z, r]: both plates' rims and the bar's ends. */
const BARBELL_SPHERES: number[][] = (() => {
  const { plate, sleeve } = BARBELL_PARTS
  const half = (plate.to - plate.from) / 2
  const out: number[][] = []
  const at = (t: number, a: number, b: number, r: number) =>
    out.push([
      ...BARBELL_CENTRE.map((c, i) => c + BARBELL_AXIS[i] * t + BAR_SIDE[i] * a + BAR_UP[i] * b),
      r,
    ])
  for (const s of [-1, 1]) {
    for (let k = 0; k < PLATE_RIM_SPHERES; k++) {
      const ang = (k / PLATE_RIM_SPHERES) * 2 * Math.PI
      const ring = plate.r - half
      at(s * (plate.from + half), Math.cos(ang) * ring, Math.sin(ang) * ring, half)
    }
    at(s * (sleeve.to - sleeve.r), 0, 0, sleeve.r)
  }
  return out
})()
const PRIM_FLOATS = V4_PRIM * 4
const FCONE_FLOATS = V4_FCONE * 4

/** The approved frame is 720 px wide: the look's pixel sizes are fractions of the frame width. */
const FRAME_PX = 720
/** The ground line spans what sits within this many frame pixels of the floor over the loop... */
const NEAR_FLOOR_PX = 90
/** ...drawn with its outer contour, plus this much on each side. */
const GROUND_OVERHANG_PX: [number, number] = [44, 45]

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

/** A sphere of the figure, grown by its outer contour, within NEAR_FLOOR of the floor at some frame. */
type FloorSpheres = Float32Array // x, y, z, r, ...

function nearFloorSpheres(motion: Motion): { spheres: FloorSpheres; pivot: Vec3 } {
  const clip = motion.consts
  const px = clip.camera.ortho / FRAME_PX
  const reach = NEAR_FLOOR_PX * px
  const contour = FIGURE_LOOK.outerPx * px
  const inputs = createFrameInputs(motion)
  const block = new Float32Array(PACKED_FLOATS)
  const out: number[] = []
  const pivot: Vec3 = [0, 0, 0]
  const add = (x: number, y: number, z: number, r: number) => {
    if (z - r - contour < reach) out.push(x, y, z, r + contour)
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
  const trainer = (o: number) => {
    // the cross-trainer: six spheres as wide as the shoe along its sole, heel to toe; those
    // ahead of the ball turn up with the toe bend (cos, sin at +16, +17), as the shader's do
    const rear = block[o + 3]
    const front = block[o + 7]
    const r = block[o + 15] // half width
    const c = block[o + 16]
    const sn = block[o + 17]
    for (let s = 0; s <= 5; s++) {
      const along = -rear + r + ((front + rear - 2 * r) * s) / 5
      const bc = along > 0 ? c : 1
      const bs = along > 0 ? sn : 0
      // forward (fwd c + up s) * along, then up (up c - fwd s) * r
      const f = along * bc - r * bs
      const u = along * bs + r * bc
      add(
        block[o] + block[o + 4] * f + block[o + 8] * u,
        block[o + 1] + block[o + 5] * f + block[o + 9] * u,
        block[o + 2] + block[o + 6] * f + block[o + 10] * u,
        r
      )
    }
  }
  const ellipsoid = (o: number) => {
    // as five spheres along its longest axis, as wide as its second longest
    const r = [block[o + 4], block[o + 5], block[o + 6]]
    const long = r.indexOf(Math.max(...r))
    const wide = Math.max(...r.filter((_, i) => i !== long))
    const reach = r[long] - wide
    const ax = o + 8 + long * 4 // that axis: a column of the part's rotation
    for (let s = -2; s <= 2; s++) {
      const t = (s / 2) * reach
      add(
        block[o] + block[ax] * t,
        block[o + 1] + block[ax + 1] * t,
        block[o + 2] + block[ax + 2] * t,
        wide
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
      else if (kind === 1) ellipsoid(o)
      else if (kind === KIND.trainer) trainer(o)
      // the trunk (kind 2) is never the widest thing near the floor: limbs and shoes are
    }
    for (let c = 0; c < N_FCONE; c++) cone(O_FCONE + c * FCONE_FLOATS, 0)
    // the head: an egg along its own up axis (the third column of its rotation)
    for (const s of [-HEAD_SPHERES.offset, HEAD_SPHERES.offset]) {
      add(
        block[O_HEAD] + block[O_HEAD + 12] * s,
        block[O_HEAD + 1] + block[O_HEAD + 13] * s,
        block[O_HEAD + 2] + block[O_HEAD + 14] * s,
        HEAD_SPHERES.r
      )
    }
    const addPropSpheres = (kind: PropKind | undefined, m: number[][] | null | undefined) => {
      if (!kind || !m) return
      const xf = (x: number, y: number, z: number, r: number) =>
        add(
          m[0][0] * x + m[0][1] * y + m[0][2] * z + m[0][3],
          m[1][0] * x + m[1][1] * y + m[1][2] * z + m[1][3],
          m[2][0] * x + m[2][1] * y + m[2][2] * z + m[2][3],
          r
        )
      if (kind === 'kettlebell') {
        xf(0, 0, KETTLEBELL_BELL_Z, KETTLEBELL_BELL_R)
      } else if (kind === 'barbell') {
        for (const [x, y, z, r] of BARBELL_SPHERES) xf(x, y, z, r)
      } else if (kind === 'dumbbell') {
        for (const s of [-1, 1]) {
          xf(
            DUMBBELL_CENTRE[0] + s * 0.12,
            DUMBBELL_CENTRE[1],
            DUMBBELL_CENTRE[2],
            DUMBBELL_PARTS.head.r
          )
        }
      } else if (kind === 'medball') {
        xf(MEDBALL_CENTRE[0], MEDBALL_CENTRE[1], MEDBALL_CENTRE[2], MEDBALL_RADIUS)
      } else if (kind === 'trapbar') {
        for (const s of [-1, 1]) xf(s * 0.42, 0, 0, TRAPBAR_PLATE_R)
        for (const s of [-1, 1]) xf(s * TRAPBAR_SLEEVE_TO, 0, 0, 0.03)
      } else if (kind === 'cable_bar') {
        for (const s of [-1, 1]) xf(s * CABLE_BAR_HALF_LEN, 0, -CABLE_BAR_DROP, 0.03)
      }
    }
    addPropSpheres(clip.prop, inputs.propM)
    addPropSpheres(clip.prop2, inputs.prop2M)
  }
  if (clip.env && clip.envM && clip.envDims) {
    const m = clip.envM
    const d = clip.envDims
    const xf = (x: number, y: number, z: number, r: number) =>
      add(
        m[0][0] * x + m[0][1] * y + m[0][2] * z + m[0][3],
        m[1][0] * x + m[1][1] * y + m[1][2] * z + m[1][3],
        m[2][0] * x + m[2][1] * y + m[2][2] * z + m[2][3],
        r
      )
    if (clip.env === 'bench') {
      const fx = d[0] * 0.72
      const fy = d[1] * 0.92
      for (const sx of [-1, 1]) for (const sy of [-1, 1]) xf(sx * fx, sy * fy, 0.02, 0.04)
    } else if (clip.env === 'box') {
      for (const sx of [-1, 1]) for (const sy of [-1, 1]) xf(sx * d[0], sy * d[1], 0.02, 0.03)
    } else if (clip.env === 'highbar' || clip.env === 'lowbar') {
      for (const sx of [-1, 1]) for (const sy of [-1, 1]) xf(sx * d[0], sy * 0.24, 0.02, 0.04)
    } else if (clip.env === 'dipbars') {
      for (const sx of [-1, 1]) for (const sy of [-1, 1]) xf(sx * d[0], sy * d[1], 0.02, 0.03)
    } else if (clip.env === 'incline_bench') {
      for (const sx of [-1, 1]) for (const sy of [-1, 1]) xf(sx * 0.45, sy * d[2], 0.02, 0.04)
    } else if (clip.env === 'foam_roller') {
      for (const sx of [-1, 1]) xf(sx * d[0], 0, d[1], d[1])
    } else if (clip.env === 'stability_ball') {
      xf(0, 0, d[0], d[0])
    } else if (clip.env === 'wall') {
      for (const sx of [-1, 1]) xf(sx * d[0], 0, 0.02, d[1] + 0.02)
    } else if (clip.env === 'lat_machine') {
      // The base rail runs from behind the seat to the tower.
      for (const y of [LAT_MACHINE.seatY + 0.2, LAT_MACHINE.towerY]) xf(0, y, 0.02, 0.06)
    } else if (clip.env === 'rower') {
      for (const { y, half } of [ROWER.rearFoot, ROWER.frontFoot])
        for (const s of [-1, 1]) xf(s * half, y, 0.02, 0.03)
    } else if (clip.env === 'ski_erg') {
      const { deck } = SKI_ERG
      for (const y of [deck.back, deck.front])
        for (const s of [-1, 1]) xf(s * deck.halfWidth, y, 0.01, 0.01)
    } else if (clip.env === 'sled' || clip.env === 'tank') {
      const { pole, hook } = clip.env === 'sled' ? SLED : TANK
      for (const y of [pole.y, hook[0]]) for (const s of [-1, 1]) xf(s * pole.x, y, 0.02, 0.03)
    } else if (clip.env === 'cable_station') {
      const { tower, foot, seat } = CABLE_STATION
      for (const sx of [-1, 1])
        for (const sy of [-1, 1]) xf(sx * foot.half[0], tower.y + sy * foot.half[1], 0.02, 0.02)
      if (d[1]) for (const s of [-1, 1]) xf(s * 0.17, d[2] + seat.post, 0.02, 0.02)
    } else if (clip.env === 'band_post') {
      for (const s of [-1, 1])
        for (const t of [-1, 1])
          xf(s * BAND_POST.foot[0], t * BAND_POST.foot[1] - BAND_POST.r, 0.02, 0.02)
    } else if (clip.env === 'ankle_bar') {
      for (const s of [-1, 1]) for (const y of [-d[1], 0]) xf(s * d[0], y, 0.02, 0.02)
    } else if (clip.env === 'air_bike') {
      for (const { y, half } of [AIR_BIKE.rearFoot, AIR_BIKE.frontFoot])
        for (const s of [-1, 1]) xf(s * half, y, 0.02, 0.03)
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
  out.aspect = camera.aspect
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
