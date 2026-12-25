// Builds the Trap Bar Deadlift demo (#560) from motion the app already ships:
//
//   bun scripts/exercise-figure/build-trap-bar.ts [out dir, default assets/exercise-figure]
//
// The body is the recorded floor deadlift, frame for frame: feet, legs, trunk, shoulders and head
// are untouched. Only the arms and the bar change. The closed fists, palms facing in, are from the
// recorded suitcase deadlift. They sit at the middle of the two side handles and hold one rigid
// bar, which hangs from nearly straight arms and rests on its plates at the bottom.
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { MOTION_BASE64 } from '../../assets/exercise-figure'
import { add, len, mul, proj, sub, unit } from '../../lib/exerciseFigure/chalk/pose'
import {
  base64ToBytes,
  createFrameInputs,
  decodeMotion,
  JOINT_NAMES,
  sampleMotion,
} from '../../lib/exerciseFigure/motion'
import { TRAPBAR_HALF_GRIP_X, TRAPBAR_HEX } from '../../lib/exerciseFigure/rig/constants'
import type { FrameInputs, Vec3 } from '../../lib/exerciseFigure/types'
import { base64Module, encodeMotion } from './motion-codec.mjs'

const CLIP = 'trap_bar_deadlift'
const BODY = 'conventional_deadlift'
/** Hands are wider than the shoulders, so the fists lean out in line with the forearms. */
const FIST_LEAN = (12 * Math.PI) / 180
/** Shoulder to wrist. The straight arm measures 0.550 m, so this leaves a soft elbow. */
const REACH = 0.5462
/** The straight bar passes in front of the shins. This one goes round the legs, so it sits back. */
const BACK = 0.036
/** Elbows point back and a little out. */
const POLE: Vec3 = [0.35, 1, 0]

/** The recorded left fist, from the wrist, metres: +x is out from the body, -y is forward. */
const FIST: Record<string, Vec3> = {
  index_01: [0.0242, -0.0505, -0.0799],
  index_02: [-0.0123, -0.0497, -0.0981],
  index_03: [-0.0298, -0.0405, -0.0814],
  middle_01: [0.0328, -0.0247, -0.086],
  middle_02: [-0.017, -0.027, -0.0996],
  middle_03: [-0.0276, -0.0213, -0.078],
  ring_01: [0.0311, 0.0001, -0.0866],
  ring_02: [-0.0142, -0.0057, -0.1062],
  ring_03: [-0.0291, -0.0048, -0.0892],
  pinky_01: [0.019, 0.0193, -0.0848],
  pinky_02: [-0.0114, 0.0129, -0.1069],
  pinky_03: [-0.0283, 0.0086, -0.0963],
  thumb_01: [-0.0106, -0.0294, -0.0165],
  thumb_02: [-0.029, -0.0496, -0.0507],
  thumb_03: [-0.0308, -0.0552, -0.081],
}
/** The handle's middle in that fist: between the palm and the curled fingers. */
const GRIP: Vec3 = [0, -0.018, -0.076]

const SIDES = [
  ['l', 1],
  ['r', -1],
] as const

const motion = decodeMotion(base64ToBytes(MOTION_BASE64[BODY]))
const { fps, camera } = motion.consts
const recorded: FrameInputs[] = Array.from({ length: motion.loopFrames }, (_, i) =>
  structuredClone(sampleMotion(motion, i / fps, createFrameInputs(motion)))
)

/** A point of the left fist, from the handle's middle, leaned out; mirrored for the right. */
function held(p: Vec3, sign: number): Vec3 {
  const [x, y, z] = sub(p, GRIP)
  const c = Math.cos(FIST_LEAN)
  const s = Math.sin(FIST_LEAN)
  return [sign * (x * c - z * s), y, x * s + z * c]
}

const frames = recorded.map((f) => {
  const J = f.joints
  const y = f.propM![1][3] + BACK
  // How low nearly straight arms hang, the same for both hands so the bar stays level.
  const hang = SIDES.map(([s, sign]) => {
    const wrist = held([0, 0, 0], sign)
    const shoulder = J['upperarm_' + s]
    const dx = sign * TRAPBAR_HALF_GRIP_X + wrist[0] - shoulder[0]
    const dy = y + wrist[1] - shoulder[1]
    return shoulder[2] - Math.sqrt(REACH ** 2 - dx * dx - dy * dy) - wrist[2]
  })
  const z = Math.max((hang[0] + hang[1]) / 2, TRAPBAR_HEX.plateR)
  for (const [s, sign] of SIDES) {
    const grip: Vec3 = [sign * TRAPBAR_HALF_GRIP_X, y, z]
    const shoulder = J['upperarm_' + s]
    const upper = len(sub(J['lowerarm_' + s], shoulder))
    const lower = len(sub(J['hand_' + s], J['lowerarm_' + s]))
    const wrist = add(grip, held([0, 0, 0], sign))
    const reach = sub(wrist, shoulder)
    const d = len(reach)
    const along = (upper * upper - lower * lower + d * d) / (2 * d)
    const out = Math.sqrt(upper * upper - along * along)
    const pole = unit(proj([sign * POLE[0], POLE[1], POLE[2]], unit(reach)))
    J['lowerarm_' + s] = add(shoulder, add(mul(unit(reach), along), mul(pole, out)))
    J['hand_' + s] = wrist
    for (const [name, p] of Object.entries(FIST)) J[`${name}_${s}`] = add(grip, held(p, sign))
  }
  f.propM = [
    [1, 0, 0, 0],
    [0, 1, 0, y],
    [0, 0, 1, z],
    [0, 0, 0, 1],
  ]
  return f
})
// The encoder drops a last frame that repeats the first, so hand it a closed loop.
frames.push(structuredClone(frames[0]))

const consts = {
  clip: CLIP,
  fps,
  first: 0,
  last: frames.length - 1,
  prop: 'trapbar',
  camera,
  joint_names: JOINT_NAMES,
}
const { bytes } = encodeMotion({ name: CLIP, consts, frames }, { tol: 0.0004 })
const out = resolve(process.argv[2] ?? resolve(__dirname, '../../assets/exercise-figure'))
mkdirSync(out, { recursive: true })
writeFileSync(`${out}/${CLIP}.wfm`, bytes)
writeFileSync(`${out}/${CLIP}.wfm.ts`, base64Module(CLIP, bytes))
const heights = frames.map((f) => f.propM![2][3])
console.log(
  `${CLIP}: ${bytes.length} bytes, ${frames.length - 1} frames, handles ${Math.min(...heights).toFixed(3)} to ${Math.max(...heights).toFixed(3)} m high`
)
