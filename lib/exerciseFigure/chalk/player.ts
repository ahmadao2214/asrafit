import { base64ToBytes, createFrameInputs, decodeMotion, sampleMotion } from '../motion'
import type { Athlete } from '../athlete'
import type { ClipConsts, CreateFigureRenderer, FigureCamera } from '../types'
import { narrow } from './female'
import { orbitBounds } from './orbit'
import { adapt, rollTable, smooth, clearStep } from './pose'
import { BONE_FLOATS, SCENE_FLOATS, createChalkRenderer } from './renderer'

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
  plank: [64, 7, -0.146388, 0.166582, 1.920222, -0.076812, 0.46],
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
function equipmentFit(c: ClipConsts): ClipConsts {
  if (!c.envDims || !c.envM) return c
  const [x, y, z, r] = c.envDims
  if (c.clip === 'feet_elevated_inverted_row') return { ...c, envDims: [x, y, 0.425, r] } // measured heel height
  if (c.clip === 'sled_pull' || c.clip === 'tank_pull') {
    // Recess the toe end of the chassis 13 cm. The grips still meet the hands.
    const envM = c.envM.map((row) => row.slice())
    envM[1][3] -= 0.065
    return { ...c, envDims: [x, y - 0.065, z, r], envM }
  }
  return c
}

export type ChalkPlayerOptions = {
  /** Which athlete to draw. Defaults to the standard athlete. */
  athlete?: Athlete
}

/** Clip-local state is reused throughout a loop, including paused redraws. */
export function createChalkPlayer(clip: string, base64: string, options: ChalkPlayerOptions = {}) {
  const athlete: Athlete = options.athlete ?? 'standard'
  const motion = decodeMotion(base64ToBytes(base64))
  const c = equipmentFit(motion.consts)
  const period = motion.loopFrames / c.fps
  const frame = createFrameInputs(motion)
  const rolls = rollTable(motion)
  const block = new Float32Array(BONE_FLOATS + SCENE_FLOATS)
  const view = viewFor(clip, c.camera)
  const pitch = (view.pitch * Math.PI) / 180
  const slope = Math.sin(pitch),
    vertical = Math.cos(pitch)
  const grip =
    c.prop === 'kettlebell'
      ? 1
      : c.prop === 'barbell'
        ? 2
        : c.prop === 'dumbbell'
          ? 3
          : c.env === 'highbar'
            ? 4
            : 0
  const env = c.env === 'bench' ? 1 : c.env === 'box' ? 2 : 0
  block.set(c.envDims ?? [0, 0, 0, 0], BONE_FLOATS + 60)
  block.set([env, grip, view.floor + view.width * 0.004, view.width * view.line], BONE_FLOATS + 64)
  function matrix(offset: number, m: number[][] | null | undefined) {
    if (!m) return
    for (let col = 0; col < 4; col++)
      for (let row = 0; row < 4; row++) block[BONE_FLOATS + offset + col * 4 + row] = m[row][col]
  }
  matrix(44, c.envM)
  let orbit: ReturnType<typeof orbitBounds> | undefined
  let previousAngle = NaN
  function packed(t: number, azimuth = 0) {
    const angle = Number.isFinite(azimuth) ? azimuth : 0
    if (angle !== previousAngle) {
      const a = ((view.yaw + angle) * Math.PI) / 180
      const x = Math.cos(a),
        y = Math.sin(a)
      // Blend out of the art-directed teaching crop as the camera turns.
      const blend = smooth(0, 12, Math.abs(angle - 360 * Math.round(angle / 360)))
      const fit = blend ? (orbit ??= orbitBounds(motion, c))(x, y, slope, vertical) : view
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
    matrix(12, frame.propM)
    matrix(28, frame.prop2M)
    return block
  }
  const createRenderer: CreateFigureRenderer<Float32Array> = (device, opts) =>
    createChalkRenderer(device, opts, c)
  return { motion, period, athlete, packed, createRenderer }
}
