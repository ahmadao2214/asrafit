// Puts the cable and band exercises on real gear (#560), from the motions in cable-sources/:
//
//   bun scripts/exercise-figure/build-cables.ts [out dir, default assets/exercise-figure]
//
// Feet, legs, trunk, shoulders and head are never touched. Only the arms and the gear are placed.
//
// standing_chop is a recording. Its hands close on the two heads of a dumbbell and the elbows fold,
// so the fists are stacked on one handle instead and the arms kept long, on the path the hands
// already take. The two high-to-low chops are that recording played backwards. The face pull keeps
// its hands. In the other three the recorded closed fist is set on the handle and the elbow follows,
// on the side it was already on. Where they come from: docs/exercise-figure/README.md, "Cable and
// band exercises".
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { add, cross, dot, len, mul, proj, sub, unit } from '../../lib/exerciseFigure/chalk/pose'
import {
  createFrameInputs,
  decodeMotion,
  JOINT_NAMES,
  sampleMotion,
} from '../../lib/exerciseFigure/motion'
import { PULL_BAR, ROW_HANDLE } from '../../lib/exerciseFigure/rig/constants'
import type { FrameInputs, Vec3 } from '../../lib/exerciseFigure/types'
import { FIST, GRIP } from './fist'
import { base64Module, encodeMotion } from './motion-codec.mjs'

const ASSETS = resolve(__dirname, '../../assets/exercise-figure')
const SOURCES = resolve(__dirname, 'cable-sources')
const OUT = resolve(process.argv[2] ?? ASSETS)
const SIDES = ['l', 'r'] as const
type Side = (typeof SIDES)[number]
const FINGERS = Object.keys(FIST)

/** Where a hand holds: the middle of its grip, the way to the index finger, the way to the wrist. */
interface Hold {
  at: Vec3
  index: Vec3
  wrist: Vec3
}

/** The recorded fist's own frame: index finger, wrist, back of the hand. Left hand. */
const own = (p: Vec3): Vec3 => {
  const [x, y, z] = sub(p, GRIP)
  return [-y, z, x]
}
const knuckles = mul(
  FINGERS.filter((n) => !n.startsWith('thumb'))
    .map((n) => own(FIST[n]))
    .reduce(add),
  1 / 12
)

/** Read the hold off a hand that is already closed. */
function holdOf(J: Record<string, Vec3>, s: Side): Hold {
  const names = FINGERS.filter((n) => !n.startsWith('thumb'))
  const mean = mul(names.map((n) => J[`${n}_${s}`]).reduce(add), 1 / names.length)
  const row = (f: string) => [1, 2, 3].map((k) => J[`${f}_0${k}_${s}`]).reduce(add)
  const index = unit(sub(row('index'), row('pinky')))
  const wrist = unit(proj(sub(J['hand_' + s], mean), index))
  const back = backOf(s, index, wrist)
  const [a, w, b] = knuckles
  return { at: sub(mean, add(mul(index, a), add(mul(wrist, w), mul(back, b)))), index, wrist }
}
function backOf(s: Side, index: Vec3, wrist: Vec3): Vec3 {
  return s === 'l' ? cross(wrist, index) : cross(index, wrist)
}

/** Close the recorded fist on `at` with the grip along `index`, and let the elbow follow. */
function grab(J: Record<string, Vec3>, s: Side, at: Vec3, index: Vec3, strict = false): void {
  const shoulder = J['upperarm_' + s]
  const elbow = J['lowerarm_' + s]
  const upper = len(sub(elbow, shoulder))
  const lower = len(sub(J['hand_' + s], elbow))
  const pole = sub(elbow, shoulder)
  let bend = elbow
  // The hand lines up with the forearm, whose elbow depends on the hand: a few rounds settle it.
  for (let k = 0; k < 12; k++) {
    const wrist = unit(proj(sub(bend, at), index))
    const back = backOf(s, index, wrist)
    const place = (p: Vec3): Vec3 => {
      const [a, w, b] = own(p)
      return add(at, add(mul(index, a), add(mul(wrist, w), mul(back, b))))
    }
    J['hand_' + s] = place([0, 0, 0])
    for (const n of FINGERS) J[`${n}_${s}`] = place(FIST[n])
    const reach = sub(J['hand_' + s], shoulder)
    const d = len(reach)
    const along = (upper * upper - lower * lower + d * d) / (2 * d)
    const out = Math.sqrt(Math.max(upper * upper - along * along, 0))
    bend = add(shoulder, add(mul(unit(reach), along), mul(unit(proj(pole, unit(reach))), out)))
  }
  const over = len(sub(J['hand_' + s], shoulder)) - upper - lower
  if (strict && over > 0) throw new Error(`the ${s} hand is ${over} m out of reach`)
  J['lowerarm_' + s] = bend
}

/**
 * A dumbbell is chopped with a fist on each head and the elbows folding. On a cable both fists are
 * stacked on one handle and the arms stay long. Carry the hands out from the chest along the line
 * they are already on until the longer arm is `reach` long, the far hand next to the cable. The
 * handle keeps the recorded fists' direction, eased towards the cable so the rope never doubles back.
 * `leaves` is the way the cable leaves the fists: +1 past the index finger, -1 past the little one.
 */
function chop(f: FrameInputs, reach: number, anchor: Vec3, leaves: number): void {
  const J = f.joints
  const holds = SIDES.map((s) => holdOf(J, s))
  const elbows = SIDES.map((s) => J['lowerarm_' + s])
  const wrists = SIDES.map((s) => J['hand_' + s])
  const middle = mul(add(holds[0].at, holds[1].at), 0.5)
  const out = unit(sub(middle, mul(add(J.upperarm_l, J.upperarm_r), 0.5)))
  const recorded = mul(add(holds[0].index, holds[1].index), leaves / 2)
  const farSide = anchor[0] > 0 ? 'r' : 'l'
  let hold: { at: Vec3; exit: Vec3 } = { at: middle, exit: recorded }
  /** Set both hands `t` further out. Returns how long the longer arm is. */
  const place = (t: number): number => {
    const at = add(middle, mul(out, t))
    const pull = unit(sub(anchor, at))
    let exit = unit(recorded)
    let longest = 0
    for (let n = 0; n < 8; n++) {
      const back = SIDES.map((s) => unit(sub(J['lowerarm_' + s], J['hand_' + s]))).reduce(add)
      exit = unit(proj(add(unit(recorded), mul(pull, EASE)), unit(back)))
      longest = 0
      SIDES.forEach((s, k) => {
        // Both, or the forearm changes length.
        J['lowerarm_' + s] = elbows[k]
        J['hand_' + s] = wrists[k]
        const along = s === farSide ? STACK : -STACK
        grab(J, s, add(at, mul(exit, along)), mul(exit, leaves))
        longest = Math.max(longest, len(sub(J['hand_' + s], J['upperarm_' + s])))
      })
    }
    hold = { at, exit }
    return longest
  }
  let [near, far] = [-0.15, 0.4]
  for (let k = 0; k < 16; k++) {
    const t = (near + far) / 2
    if (place(t) < reach) near = t
    else far = t
  }
  if (place(near) > reach + 0.002) throw new Error('the hands are out of reach')
  const x = mul(hold.exit, -1)
  const z = unit(proj(sub(anchor, hold.at), x))
  f.propM = matrix(x, cross(z, x), z, hold.at)
}

/**
 * When the line runs straight out of the fists, nothing says which way the end faces and it would
 * flip over. Keep some of the frame before, going round the loop until it closes.
 */
function steady(frames: FrameInputs[], anchor: Vec3): void {
  let before: Vec3 = [0, 0, 0]
  for (let k = 0; k < frames.length * 3; k++) {
    const f = frames[k % frames.length]
    const m = f.propM!
    const x: Vec3 = [m[0][0], m[1][0], m[2][0]]
    const at: Vec3 = [m[0][3], m[1][3], m[2][3]]
    const pull = proj(unit(sub(anchor, at)), x)
    const z = unit(add(pull, mul(proj(before, x), 0.4)))
    f.propM = matrix(x, cross(z, x), z, at)
    before = z
  }
}

const matrix = (x: Vec3, y: Vec3, z: Vec3, p: Vec3): number[][] => [
  [x[0], y[0], z[0], p[0]],
  [x[1], y[1], z[1], p[1]],
  [x[2], y[2], z[2], p[2]],
  [0, 0, 0, 1],
]

/** One end of a rope or band in a fist. `free` is the way its loose end points: +1 past the index finger. */
function strand(hold: Hold, anchor: Vec3, free: number): number[][] {
  const x = mul(hold.index, free)
  const z = unit(proj(sub(anchor, hold.at), x))
  return matrix(x, cross(z, x), z, hold.at)
}

/** The station's or post's frame: on the floor under the anchor, +Y towards the athlete. */
function facing(x: number, y: number, towards: Vec3): number[][] {
  const back = unit([towards[0] - x, towards[1] - y, 0])
  return matrix(cross(back, [0, 0, 1]), back, [0, 0, 1], [x, y, 0])
}

interface Job {
  from: string
  backwards?: boolean
  steady?: boolean
  prop: string
  prop2?: string
  env: 'cable_station' | 'band_post'
  envM: number[][]
  envDims: number[]
  hands: (f: FrameInputs, anchor: Vec3) => void
}

const ropeEnds = (f: FrameInputs, anchor: Vec3): void => {
  f.propM = strand(holdOf(f.joints, 'l'), anchor, 1)
  f.prop2M = strand(holdOf(f.joints, 'r'), anchor, 1)
}

/** The chest of the standing chop, which the machine at its side faces. */
const CHOP_MIDDLE: Vec3 = [0, -0.25, 0]

/** Shoulder to wrist in the chops. The straight arm measures 0.550 m, so this leaves soft elbows. */
const LONG_ARM = 0.535
/** Half the distance between the middles of two fists stacked on one handle. */
const STACK = 0.047
/** How much the handle gives way to the pull. */
const EASE = 0.3
const chopFrom =
  (leaves: number) =>
  (f: FrameInputs, anchor: Vec3): void =>
    chop(f, LONG_ARM, anchor, leaves)

/** Where the one-arm row starts, back and up in metres, and how much of its way to the hip is left. */
const ROW_FROM = [-0.62, 1.37]
const ROW_KEEP = [0.75, 0.6]
/** The pulldown stops when the bar is this far in front of the hips, instead of inside the thighs. */
const BAR_FROM = -0.67
const BAR_KEEP = 0.9

const JOBS: Record<string, Job> = {
  // The recording. The pulley is low on the athlete's right.
  low_high_woodchop: {
    from: 'standing_chop',
    prop: 'rope',
    env: 'cable_station',
    envM: facing(-1.15, -0.75, CHOP_MIDDLE),
    envDims: [0.3, 0, 0, 0],
    steady: true,
    hands: chopFrom(-1),
  },
  cable_woodchop: {
    from: 'standing_chop',
    backwards: true,
    prop: 'rope',
    env: 'cable_station',
    envM: facing(1.12, -0.75, CHOP_MIDDLE),
    envDims: [2.02, 0, 0, 0],
    steady: true,
    hands: chopFrom(-1),
  },
  band_woodchop: {
    from: 'standing_chop',
    backwards: true,
    prop: 'band',
    env: 'band_post',
    envM: facing(1.12, -0.75, CHOP_MIDDLE),
    envDims: [1.4, 0, 0, 0],
    steady: true,
    hands: chopFrom(-1),
  },
  adapt_face_pull: {
    from: 'adapt_face_pull',
    prop: 'rope',
    prop2: 'rope',
    env: 'cable_station',
    envM: facing(0, -1.3, [0, 0, 0]),
    envDims: [1.62, 0, 0, 0],
    hands: ropeEnds,
  },
  adapt_cable_row: {
    from: 'adapt_cable_row',
    prop: 'row_handle',
    env: 'cable_station',
    envM: facing(0, -1.3, [0, 0, 0]),
    envDims: [0.86, 0.42, 1.36, 0],
    hands: (f, anchor) => {
      const holds = SIDES.map((s) => holdOf(f.joints, s))
      const at = mul(add(holds[0].at, holds[1].at), 0.5)
      at[0] = 0
      const y = unit(sub(at, anchor))
      const x: Vec3 = [1, 0, 0]
      const z = cross(x, y)
      for (const [s, sign] of [
        ['l', 1],
        ['r', -1],
      ] as const)
        grab(f.joints, s, [sign * ROW_HANDLE.gripX, at[1], at[2]], z)
      f.propM = matrix(x, y, z, at)
    },
  },
  adapt_single_arm_cable_row: {
    from: 'adapt_single_arm_cable_row',
    prop: 'd_handle',
    env: 'cable_station',
    envM: facing(-0.13, -1.3, [-0.13, 0, 0]),
    envDims: [1.25, 0, 0, 0],
    hands: (f, anchor) => {
      const { at, index } = holdOf(f.joints, 'r')
      // Row to the ribs, not past the hip, so the forearm finishes in line with the cable.
      at[1] = ROW_FROM[0] + (at[1] - ROW_FROM[0]) * ROW_KEEP[0]
      at[2] = Math.max(at[2], ROW_FROM[1] + (at[2] - ROW_FROM[1]) * ROW_KEEP[1])
      const z = unit(sub(anchor, at))
      const x = unit(proj(index, z))
      grab(f.joints, 'r', at, x)
      f.propM = matrix(x, cross(z, x), z, at)
    },
  },
  adapt_straight_arm_pulldown: {
    from: 'adapt_straight_arm_pulldown',
    prop: 'pull_bar',
    env: 'cable_station',
    envM: facing(0, -1.12, [0, 0, 0]),
    envDims: [2.02, 0, 0, 0],
    hands: (f, anchor) => {
      const J = f.joints
      const holds = SIDES.map((s) => holdOf(J, s))
      const at = mul(add(holds[0].at, holds[1].at), 0.5)
      at[0] = 0
      at[1] = BAR_FROM + (at[1] - BAR_FROM) * BAR_KEEP
      const x: Vec3 = [1, 0, 0]
      // Overhand: the index fingers are on the inside.
      const wide = (PULL_BAR.grip[0] + PULL_BAR.grip[1]) / 2
      for (const [s, sign] of [
        ['l', 1],
        ['r', -1],
      ] as const)
        grab(J, s, [sign * wide, at[1], at[2]], [-sign, 0, 0])
      const z = unit(proj(sub(anchor, at), x))
      f.propM = matrix(x, cross(z, x), z, at)
    },
  },
}

const only = new Set((process.env.ONLY ?? '').split(',').filter(Boolean))
const jobs = Object.entries(JOBS).filter(([clip]) => !only.size || only.has(clip))
const sources = new Map(
  jobs.map(([, { from }]) => [from, new Uint8Array(readFileSync(`${SOURCES}/${from}.wfm`))])
)
mkdirSync(OUT, { recursive: true })
for (const [clip, job] of jobs) {
  const motion = decodeMotion(sources.get(job.from)!)
  const { fps, camera } = motion.consts
  const n = motion.loopFrames
  const anchor = add(job.envM.slice(0, 3).map((r) => r[3]) as Vec3, [0, 0, job.envDims[0]])
  // Played backwards, the rep still starts at its first pose: the hands at the anchor's end.
  const start = job.backwards ? topFrame(motion) : 0
  const frames = Array.from({ length: n }, (_, i) => {
    const k = job.backwards ? (((start - i) % n) + n) % n : i
    const f = structuredClone(sampleMotion(motion, k / fps, createFrameInputs(motion)))
    f.propM = null
    f.prop2M = null
    job.hands(f, anchor)
    return f
  })
  if (job.steady) steady(frames, anchor)
  // The encoder drops a last frame that repeats the first, so hand it a closed loop.
  frames.push(structuredClone(frames[0]))
  const consts = {
    clip,
    fps,
    first: 0,
    last: n,
    prop: job.prop,
    prop2: job.prop2 ?? null,
    env: job.env,
    envM: job.envM,
    envDims: job.envDims,
    camera,
    joint_names: JOINT_NAMES,
  }
  const { bytes } = encodeMotion({ name: clip, consts, frames }, { tol: 0.0004 })
  writeFileSync(`${OUT}/${clip}.wfm`, bytes)
  writeFileSync(`${OUT}/${clip}.wfm.ts`, base64Module(clip, bytes))
  const pull = frames.map((f) => len(sub(anchor, f.propM!.slice(0, 3).map((r) => r[3]) as Vec3)))
  console.log(
    `${clip}: ${bytes.length} bytes, ${n} frames, hand to anchor ${Math.min(...pull).toFixed(2)} to ${Math.max(...pull).toFixed(2)} m`
  )
}

/** The frame with the hands highest. */
function topFrame(motion: ReturnType<typeof decodeMotion>): number {
  let best = 0
  let top = -Infinity
  for (let i = 0; i < motion.loopFrames; i++) {
    const { hand_l, hand_r } = sampleMotion(
      motion,
      i / motion.consts.fps,
      createFrameInputs(motion)
    ).joints
    if (hand_l[2] + hand_r[2] > top) [best, top] = [i, hand_l[2] + hand_r[2]]
  }
  return best
}
