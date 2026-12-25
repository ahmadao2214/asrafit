import { base64ToBytes, createFrameInputs, decodeMotion, sampleMotion } from '../motion'
import type { Athlete } from '../athlete'
import type { ClipConsts, CreateFigureRenderer, FigureCamera } from '../types'
import { linkMatrix } from './crank'
import { EFFORT_BY_CLIP, createGlowClock, type Effort } from './effort'
import { narrow } from './female'
import { PONYTAIL_HELD_BACK, PONYTAIL_POINTS, createPonytail } from './ponytail'
import { orbitBounds } from './orbit'
import { adapt, rollTable, smooth, clearStep, PROP_MATRIX } from './pose'
import {
  BONE_FLOATS,
  SCENE_CRANK,
  SCENE_FLOATS,
  SCENE_HAIR,
  SCENE_TAIL,
  createChalkRenderer,
} from './renderer'
import { TAIL_BONE } from './tail'

/** Whole-loop fits for the new teaching views, in projected metres.
 * [yaw, pitch, horizontal center, vertical center, width, floor, half ground line / width].
 * All remaining clips keep their encoded camera. */
const VIEWS: Record<string, readonly [number, number, number, number, number, number, number]> = {
  goblet: [27, 8, -0.060414, 0.857164, 1.920752, -0.042706, 0.255],
  bench_press: [65, 26, -0.02643, 0.65957, 2.04796, -0.29171, 0.36],
  rdl: [130, 12, -0.07212, 0.86918, 1.93075, -0.02765, 0.345],
  pull_up: [166, 5, 0, 1.275232, 2.82808, -0.038414, 0.36],
  lunge: [66, 10, 0.303136, 0.865438, 1.936324, -0.033988, 0.405],
  adapt_db_bench_press: [44, 32, -0.115726, 0.410882, 1.834116, -0.441064, 0.36],
  front_squat: [27, 8, -0.056606, 0.85782, 1.938838, -0.042766, 0.345],
  wgs: [94, 12, -0.06903, 0.67936, 1.768668, -0.102162, 0.46],
  overhead_press: [29, 6, -0.043268, 1.165672, 2.577562, -0.031602, 0.19],
  // Looks down enough to show the bar go round the athlete. Level, it reads as a straight bar.
  trap_bar_deadlift: [25, 24, -0.026016, 0.676692, 2.046021, -0.138, 0.36],
  plank: [64, 7, -0.146388, 0.166582, 1.920222, -0.076812, 0.46],
  rower: [74, 4, -0.01, 0.662, 3.02, -0.041, 0.47],
  ski_erg: [118, 4, -0.22, 1.08, 2.42, -0.02, 0.36],
  air_bike: [68, 5, -0.17, 0.94, 2.12, -0.03, 0.42],
  // Looks down enough to show the tops of the plates.
  sled_push: [58, 3, -0.3972, 0.6205, 2.3307, -0.004, 0.46],
  sled_pull: [55, 3, -0.5075, 0.7651, 2.1657, -0.004, 0.46],
  tank_push: [57, 3, -0.3837, 0.6454, 2.3169, -0.004, 0.46],
  tank_pull: [54, 3, -0.5369, 0.7637, 2.2489, -0.004, 0.46],
  // The cable station or band post in the frame. The rows are seen from behind, where they
  // work. The face pull and the pulldown are seen from in front, where the hands and the handle are.
  low_high_woodchop: [-10, 3, -0.4693, 1.0087, 2.2717, -0.0412, 0.46],
  cable_woodchop: [-45, 3, 0.6748, 1.0722, 2.4203, -0.027, 0.46],
  band_woodchop: [-45, 3, 0.591, 1.0659, 2.2822, -0.027, 0.46],
  adapt_face_pull: [45, 3, -0.476, 1.0074, 2.2704, -0.024, 0.46],
  adapt_cable_row: [112, 3, -0.6616, 1.0819, 2.3005, -0.0056, 0.46],
  adapt_single_arm_cable_row: [-112, 3, 0.7662, 1.0801, 2.291, -0.0169, 0.46],
  adapt_straight_arm_pulldown: [60, 3, -0.6121, 1.0293, 2.2718, -0.0193, 0.46],
  adapt_band_row: [112, 3, -0.6537, 1.0792, 2.3287, -0.015, 0.46],
  weighted_pull_up: [45, 3, 0, 1.3328, 2.936, -0.02, 0.36],
  // From in front, where the band is.
  assisted_pull_up: [45, 3, 0, 1.2903, 2.8499, -0.0068, 0.36],
  // From the side and a little behind, where the hamstrings are.
  nordic_curl: [95, 3, -0.6395, 0.6654, 2.1416, -0.0112, 0.46],
  band_assisted_nordic_curl: [110, 3, -0.2684, 0.9876, 2.68, -0.0123, 0.46],
  overhead_plate_carry: [45, 0, -0.078, 1.1149, 2.3963, -0.004, 0.46],
  // From the side the arm works on.
  kroc_row: [-80, 3, 0.2478, 0.5987, 1.3047, -0.0171, 0.46],
  bird_dog_band: [62, 3, 0.079, 0.3195, 2.2243, -0.006, 0.46],
}

/**
 * Her ponytail reaches past the crop fitted to the standard athlete in these clips, lying on
 * her back, folded over or face down. [sideways shift in half-widths, zoom-out factor] keeps the tail and
 * the shoes in the frame. `ponytail-gate.ts` checks every clip's tail is inside.
 */
const FEMALE_CROP: Record<string, readonly [number, number]> = {
  glute_bridge: [0.17, 1.1],
  single_leg_glute_bridge: [0.11, 1.04],
  wgs: [-0.05, 1.08],
  plank: [-0.03, 1.05],
  plank_shoulder_taps: [-0.02, 1.03],
  push_up: [-0.03, 1.04],
  stability_ball_plank: [0, 1.08],
}

function viewFor(clip: string, camera: FigureCamera) {
  const [yaw, pitch, uc, zc, width, floor, line] = VIEWS[clip] ?? [
    (Math.atan2(camera.right[1], camera.right[0]) * 180) / Math.PI,
    0,
    camera.uc,
    camera.zc,
    camera.ortho,
    0,
    0.34,
  ]
  return { yaw, pitch, uc, zc, width, floor, line }
}

/** Adjust only the rendered platform. Keep the recording and its joint tracks intact. */
export function equipmentFit(c: ClipConsts): ClipConsts {
  if (!c.envDims || !c.envM) return c
  const [x, y, z, r] = c.envDims
  if (c.clip === 'feet_elevated_inverted_row') return { ...c, envDims: [x, y, 0.425, r] } // measured heel height
  return c
}

function matrix(block: Float32Array, offset: number, m: number[][] | null | undefined) {
  if (!m) return
  for (let col = 0; col < 4; col++)
    for (let row = 0; row < 4; row++) block[offset + col * 4 + row] = m[row][col]
}

/** The ponytail steps on a fixed 60 Hz clock, whatever the display rate. */
const TICK = 1 / 60
/** Half a second at the first pose, so the tail starts hanging, not falling. */
const SETTLE_STEPS = 30
/** A longer gap (a seek, a still frame, the app in the background) settles the tail again. */
const MAX_GAP = 0.25

/**
 * The female athlete's ponytail, advanced by the figure's clock. The chain is simulated at
 * fixed 60 Hz ticks, so a 120 Hz screen and dropped frames give the same motion. Between
 * ticks it moves with the head, so its root never leaves the tie.
 */
function createTailClock(
  clip: string,
  consts: ClipConsts,
  motion: ReturnType<typeof decodeMotion>,
  rolls: ReturnType<typeof rollTable>,
  period: number
) {
  const tail = createPonytail(consts)
  // Her head tips forward over a cable or band, so the tail has to start behind it.
  const behind =
    consts.env === 'cable_station' || consts.env === 'band_post' || consts.prop === 'chest_band'
  const frame = createFrameInputs(motion)
  const prev = new Float32Array(PROP_MATRIX + 16)
  const next = new Float32Array(prev.length)
  /** The chain at the tick before the last, and the chain drawn this frame. */
  const before = new Float64Array(PONYTAIL_POINTS * 3)
  const drawn = new Float64Array(PONYTAIL_POINTS * 3)
  /** The head bone at the tick before the last. */
  const beforeHead = new Float32Array(16)
  /** Clip time of the last tick, and of the last frame. */
  let time = NaN
  let last = NaN
  function bonesAt(t: number, out: Float32Array) {
    sampleMotion(motion, t, frame)
    if (clip === 'lateral_step_up_clean') clearStep(frame)
    narrow(frame.joints)
    adapt(frame, rolls, t / period, out)
    if (consts.prop === 'barbell') matrix(out, PROP_MATRIX, frame.propM)
  }
  function tick() {
    before.set(tail.points)
    for (let i = 0; i < 16; i++) beforeHead[i] = prev[TAIL_BONE * 16 + i]
    time += TICK
    bonesAt(time, next)
    tail.step(prev, next)
    prev.set(next)
  }
  function settle(t: number) {
    time = t
    bonesAt(time, prev)
    tail.reset(prev, behind)
    for (let i = 0; i < SETTLE_STEPS; i++) tail.step(prev, prev, true)
    before.set(tail.points)
    for (let i = 0; i < 16; i++) beforeHead[i] = prev[TAIL_BONE * 16 + i]
  }
  /**
   * Step up to time `t`, then write the chain for the bones already in `block`.
   *
   * The chain drawn is blended between the last two ticks by how far `t` is past the last, so
   * it moves continuously with time. Drawing the last tick as it stands would make a frame
   * that lands where a tick falls due get 0 or 2 ticks on timestamp jitter alone, and the tail
   * would stutter at any display rate that isn't exactly 60 Hz or 120 Hz. The blend is pushed
   * back out of the equipment, which a straight line between two clear chains can cut into.
   */
  return function write(t: number, block: Float32Array) {
    if (!(t >= last) || t - last > MAX_GAP) settle(t)
    while (time + TICK <= t) tick()
    last = t
    // Each tick's chain in its own head's frame, blended by how far `t` is past the last
    // tick, then out through the head now: the tail turns and moves with the head between
    // ticks, so its root never leaves the tie.
    const P = tail.points
    const u = (t - time) / TICK
    const h = TAIL_BONE * 16
    for (let k = 0; k < PONYTAIL_POINTS; k++) {
      const i = k * 3
      const bx = before[i] - beforeHead[12]
      const by = before[i + 1] - beforeHead[13]
      const bz = before[i + 2] - beforeHead[14]
      const px = P[i] - prev[h + 12]
      const py = P[i + 1] - prev[h + 13]
      const pz = P[i + 2] - prev[h + 14]
      let x = block[h + 12]
      let y = block[h + 13]
      let z = block[h + 14]
      for (let c = 0; c < 3; c++) {
        const from =
          beforeHead[c * 4] * bx + beforeHead[c * 4 + 1] * by + beforeHead[c * 4 + 2] * bz
        const to = prev[h + c * 4] * px + prev[h + c * 4 + 1] * py + prev[h + c * 4 + 2] * pz
        const local = from + (to - from) * u
        x += block[h + c * 4] * local
        y += block[h + c * 4 + 1] * local
        z += block[h + c * 4 + 2] * local
      }
      drawn[i] = x
      drawn[i + 1] = y
      drawn[i + 2] = z
    }
    tail.clearEquipment(drawn, block)
    for (let k = 0; k < PONYTAIL_POINTS; k++) {
      const o = BONE_FLOATS + SCENE_TAIL + k * 4
      block[o] = drawn[k * 3]
      block[o + 1] = drawn[k * 3 + 1]
      block[o + 2] = drawn[k * 3 + 2]
    }
  }
}

export type ChalkPlayerOptions = {
  /** Which athlete to draw. Defaults to the standard athlete. */
  athlete?: Athlete
  /** When its muscles work. Defaults to the clip's own entry; for the glow checks. */
  effort?: Effort
  /** False leaves the female athlete's ponytail to the caller, which must write it itself. */
  tail?: boolean
}

/** Clip-local state is reused throughout a loop, including paused redraws. */
export function createChalkPlayer(clip: string, base64: string, options: ChalkPlayerOptions = {}) {
  // A clip whose ponytail still fails its checks draws the standard athlete until it's repaired.
  const athlete: Athlete =
    options.athlete === 'female' && !PONYTAIL_HELD_BACK.has(clip) ? 'female' : 'standard'
  return createPlayer(clip, base64, athlete, options.effort, options.tail)
}

/** Measure the female tail even on clips that still fall back in the app. */
export function createPonytailGatePlayer(clip: string, base64: string) {
  return createPlayer(clip, base64, 'female')
}

function createPlayer(
  clip: string,
  base64: string,
  athlete: Athlete,
  effort: Effort | undefined = EFFORT_BY_CLIP[clip],
  hasTail = true
) {
  const motion = decodeMotion(base64ToBytes(base64))
  const c = equipmentFit(motion.consts)
  const period = motion.loopFrames / c.fps
  const frame = createFrameInputs(motion)
  const rolls = rollTable(motion)
  const block = new Float32Array(BONE_FLOATS + SCENE_FLOATS)
  const view = viewFor(clip, c.camera)
  const crop = athlete === 'female' ? FEMALE_CROP[clip] : undefined
  if (crop) {
    view.width *= crop[1]
    view.uc += (crop[0] * view.width) / 2
  }
  const pitch = (view.pitch * Math.PI) / 180
  const slope = Math.sin(pitch),
    vertical = Math.cos(pitch)
  const grip =
    // Hanging from a bar, the hands hold that, also with a dumbbell between the feet.
    c.env === 'highbar' && c.prop !== 'chest_band'
      ? 4
      : c.prop === 'kettlebell'
        ? 1
        : c.prop === 'barbell'
          ? 2
          : c.prop === 'dumbbell'
            ? 3
            : 0
  const env = c.env === 'bench' ? 1 : c.env === 'box' ? 2 : 0
  block.set(c.envDims ?? [0, 0, 0, 0], BONE_FLOATS + 60)
  block.set([env, grip, view.floor + view.width * 0.004, view.width * view.line], BONE_FLOATS + 64)
  matrix(block, BONE_FLOATS + 44, c.envM)
  block[BONE_FLOATS + SCENE_HAIR] = athlete === 'female' ? 1 : 0
  const tail =
    hasTail && athlete === 'female' ? createTailClock(clip, c, motion, rolls, period) : null
  const glow = effort ? createGlowClock(effort, period) : null
  let orbit: ReturnType<typeof orbitBounds> | undefined
  let previousAngle = NaN
  /** How the motion is framed from any side. Measured once, over the whole loop. */
  const framing = () => (orbit ??= orbitBounds(motion, c))
  /** The block for time `t`. `still` says this frame is held on screen, not part of a loop. */
  function packed(t: number, azimuth = 0, still = false) {
    const angle = Number.isFinite(azimuth) ? azimuth : 0
    if (angle !== previousAngle) {
      const a = ((view.yaw + angle) * Math.PI) / 180
      const x = Math.cos(a),
        y = Math.sin(a)
      // Blend out of the art-directed teaching crop as the camera turns.
      const blend = smooth(0, 12, Math.abs(angle - 360 * Math.round(angle / 360)))
      const fit = blend ? framing()(x, y, slope, vertical) : view
      const cx = view.uc + (fit.uc - view.uc) * blend
      const cy = view.zc + (fit.zc - view.zc) * blend
      const width = view.width + (fit.width - view.width) * blend
      block[BONE_FLOATS + 67] = width * view.line
      block.set(
        [
          x,
          y,
          0,
          cx,
          y * vertical,
          -x * vertical,
          slope,
          cy,
          -y * slope,
          x * slope,
          vertical,
          2 / width,
        ],
        BONE_FLOATS
      )
      previousAngle = angle
    }
    sampleMotion(motion, t, frame)
    if (clip === 'lateral_step_up_clean') clearStep(frame)
    if (athlete === 'female') narrow(frame.joints)
    adapt(frame, rolls, t / period, block)
    matrix(block, PROP_MATRIX, frame.propM)
    matrix(block, BONE_FLOATS + 28, frame.prop2M)
    matrix(block, BONE_FLOATS + SCENE_CRANK, linkMatrix(frame, c))
    tail?.(t, block)
    if (glow) {
      const [left, right] = glow(t, still)
      block[BONE_FLOATS + SCENE_HAIR + 2] = 1 - left
      block[BONE_FLOATS + SCENE_HAIR + 3] = 1 - right
    }
    return block
  }
  const createRenderer: CreateFigureRenderer<Float32Array> = (device, opts) =>
    createChalkRenderer(device, opts, c, athlete)
  return {
    motion,
    period,
    athlete,
    packed,
    /** Do the first turn's measuring ahead of it. */
    prepareTurn: () => void framing(),
    createRenderer,
  }
}
