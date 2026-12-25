/**
 * Records One trip, General Fitness's own move when the plan is made: four bags of groceries, one
 * heave, up on the toes and into the air with both arms straight out.
 *
 *   bun scripts/exercise-figure/build-one-trip.ts
 *
 * It works the move out with springs, straps and bags that swing and bump, then writes the athlete
 * as a motion (`one_trip.wfm.ts`) and the bags' swing beside it (`one_trip.bags.ts`), so none of
 * this runs in the app. The feet start where the jump squat lands and end where the squat stands.
 */
import { writeFileSync } from 'node:fs'
import { MOTION_BASE64 } from '../../assets/exercise-figure'
import {
  JOINT_NAMES,
  base64ToBytes,
  decodeMotion,
  sampleMotion,
} from '../../lib/exerciseFigure/motion'
import type { FrameInputs } from '../../lib/exerciseFigure/types'
import { BAGS, BAG_FPS, HANGS, STEP, facing, gripOf, type Grip } from '../../lib/liveMoves/bags'
import { BAG } from '../../lib/liveMoves/bagArt'
import { Body, SIDES, type ArmWay } from '../../lib/liveMoves/body'
import {
  Spring,
  add,
  clamp,
  cross,
  dot,
  ease,
  len,
  lerp,
  mix,
  mm,
  mul,
  rx,
  ry,
  sat,
  slerp,
  smooth,
  sub,
  unit,
  type Vec3,
} from '../../lib/liveMoves/space'
import { base64Module, defaultPlan, encodeMotion } from './motion-codec.mjs'

const FPS = 60
/** Seconds: the whole performance, the heave, and how long the arms stay out after the landing. */
const LASTS = 2.1
const HEAVE = 0.5
const HOLD = 0.26
const RATE = 240
/** How far the hips are behind the balls of the feet. */
const HIPS = 0.09

const CARRY: ArmWay = {
  upper: [0.66, -0.02, -0.75],
  fore: [0.5, -0.84, -0.02],
  hand: [0.48, -0.87, 0.02],
  palm: [-0.1, 0, -1],
}
const FLEX: ArmWay = {
  upper: [0.955, -0.1, 0.2],
  fore: [0.93, -0.19, 0.3],
  hand: [0.94, -0.2, 0.24],
  palm: [0.1, -0.1, -1],
}
const between = (a: ArmWay, b: ArmWay, k: number): ArmWay => ({
  upper: slerp(a.upper, b.upper, k),
  fore: slerp(a.fore, b.fore, k),
  hand: slerp(a.hand, b.hand, k),
  palm: slerp(a.palm, b.palm, k),
})
/** Down the forearm: where a bag hangs, and where it slides to when the arms go straight out. */
const ON_ARM = 0.56
const ARM_OUT = 0.42

const standing = (clip: 'jump_squat' | 'bodyweight_squat', seconds: number) =>
  sampleMotion(decodeMotion(base64ToBytes(MOTION_BASE64[clip])), seconds).joints
const FROM = standing('jump_squat', 2.7)
const TO = standing('bodyweight_squat', 0.45)
const footing = (joints: Record<string, Vec3>, side: 'l' | 'r') => {
  const [ball, foot] = [joints[`ball_${side}`], joints[`foot_${side}`]]
  return { ball, yaw: Math.atan2(ball[0] - foot[0], foot[1] - ball[1]) }
}

interface Hanging {
  p: Vec3
  v: Vec3
  s: number
  vs: number
  up: Vec3
  wide: Vec3
  grip: Grip
}

/** Four bags are this much of a load, metres the arms hang lower. */
const LOAD = 0.012 + 0.0075 * BAGS.length
const crouch = new Spring(0.2)
const sag = new Spring(0.05)
const arms = new Spring(0)
const toes = new Spring()
const look = new Spring()
let time = 0
let air = 0
let rising = 0
let leap = 0
let hold = 0
let heaved = false
/** How far the feet have moved from the first stance to the last. */
let across = 0
let body = pose()
const bags = BAGS.map((bag): Hanging => {
  const s = bag.arm ? ON_ARM : 1
  const grip = gripOf(body.joints, bag, s)
  return {
    p: add(grip.at, [0, 0, -HANGS]),
    v: [0, 0, 0],
    s,
    vs: 0,
    up: [0, 0, 1],
    wide: facing(bag, grip, [0, 0, 1]),
    grip,
  }
})

function charge() {
  return heaved ? 0 : lerp(0.12, 0.33, sat(time / HEAVE))
}

function pose(): Body {
  const down = crouch.x
  const out = clamp(arms.x, -0.1, 1.12)
  const tremble = heaved
    ? 0
    : charge() ** 2 * (0.012 * Math.sin(time * 83) + 0.008 * Math.sin(time * 131))
  const middle = lerp(FROM.ball_l[1], (TO.ball_l[1] + TO.ball_r[1]) / 2, across)
  const next = new Body(
    [0, middle + HIPS + 0.3 * down, 0.944 - down - 0.25 * Math.max(0, sag.x) + air + 0.03 * toes.x],
    { pitch: -0.085 + 1.05 * down, bank: tremble }
  )
  next.gaze(0, -0.02 + 0.5 * look.x - 0.25 * down, 0.35 * tremble)
  const hang = smooth(0, 0.25, air)
  for (const [side, s] of SIDES) {
    const [from, to] = [footing(FROM, side), footing(TO, side)]
    const ball = mix(from.ball, to.ball, across)
    ball[1] += 0.1 * hang * (side === 'l' ? 0.2 : 1) * (1 - smooth(0.4, 0.9, across))
    ball[2] = air - 0.05 * hang * (side === 'l' ? 0.4 : 1.4)
    const yaw = lerp(from.yaw, to.yaw, across)
    next.stand(side, ball, 0.5 * toes.x + 0.55 * hang, yaw, [0.34 * s, -1, 0])
    const way = between(CARRY, FLEX, out)
    const low = sag.x + LOAD
    next.shrug(side, 0.16 * clamp(arms.x, 0, 1.1) - 0.05 * Math.min(1, down * 5))
    next.armAlong(
      side,
      {
        upper: add(way.upper, [0, 0, -low]),
        fore: add(way.fore, [0, 0, -1.2 * low]),
        hand: add(way.hand, [0, 0, -1.15 * low]),
        palm: way.palm,
      },
      1,
      mm(ry(tremble), rx(0.5 * down))
    )
  }
  return next
}

function move(dt: number) {
  time += dt
  const c = charge()
  if (!heaved && time >= HEAVE) {
    heaved = true
    leap = 2.1
    hold = HOLD
    crouch.v -= 2
  }
  crouch.to(
    heaved ? (leap ? -0.03 : 0) : 0.3 * Math.sqrt(c),
    leap ? 420 : heaved ? 190 : 120,
    leap ? 24 : heaved ? 17 : 22,
    dt
  )
  const out = air > 0 || hold > 0
  arms.to(out ? 1.04 : -0.06 * Math.sqrt(c), out ? 260 : 90, out ? 21 : 15, dt)
  sag.to(0.16 * Math.sqrt(c), 210, 13, dt)
  toes.to(leap ? 1 : 0, 260, 26, dt)
  look.to(air > 0.05 ? -0.5 : heaved ? 0 : -0.1, 70, 14, dt)
  if (leap && crouch.x < 0.015 && air <= 0) {
    rising = leap
    leap = 0
    air = 1e-4
  }
  if (air > 0) {
    rising -= 9.81 * dt
    air += rising * dt
    // They leave the floor narrow and land wide
    across = Math.max(across, ease(1 - (rising + 1.7) / 3.4))
    if (air <= 0) {
      crouch.v += 0.95 * -rising
      sag.v += 0.85 * -rising
      air = rising = 0
      across = 1
    }
  } else if (heaved && !leap) hold -= dt
  body = pose()
  swing(dt)
}

/** How far a bag goes from its middle along `n`. */
const reach = ({ wide, up }: Hanging, n: Vec3) =>
  0.5 *
  Math.hypot(dot(n, wide) * BAG.wide, dot(n, cross(up, wide)) * BAG.deep, dot(n, up) * BAG.high)

function swing(h: number) {
  const { joints } = body
  const flat = smooth(0.45, 0.95, arms.x)
  const before = bags.map(({ p }) => p)
  const solid: [Vec3, Vec3, number][] = [
    [joints.pelvis, joints.spine_04, 0.15],
    [joints.neck_01, joints.head, 0.14],
    ...SIDES.flatMap(([s]): [Vec3, Vec3, number][] => [
      [joints[`thigh_${s}`], joints[`calf_${s}`], 0.085],
      [joints[`calf_${s}`], joints[`foot_${s}`], 0.06],
    ]),
  ]
  bags.forEach((bag, i) => {
    if (BAGS[i].arm) {
      bag.vs += ((lerp(ON_ARM, ARM_OUT, flat) - bag.s) * 130 - bag.vs * 16) * h
      bag.s += bag.vs * h
    }
    const was = bag.grip.at
    bag.grip = gripOf(joints, BAGS[i], bag.s)
    const pulled = mul(sub(bag.grip.at, was), 1 / h)
    // Over the hand it only falls. Under it the arm takes some of the swing out.
    const falls: Vec3 = [0, 0, bag.p[2] > bag.grip.at[2] - 0.05 ? -17 : -9.81]
    const eased = len(pulled) < 12 ? mul(sub(pulled, bag.v), air > 0 ? 0.8 : 2.4) : falls
    bag.v = mul(add(bag.v, mul(add(falls, eased), h)), Math.exp(-0.5 * h))
    bag.p = add(bag.p, mul(bag.v, h))
  })
  for (let pass = 0; pass < 3; pass++) {
    bags.forEach((a, i) => {
      for (const b of bags.slice(i + 1)) {
        const d = sub(b.p, a.p)
        const n = unit(d, [1, 0, 0])
        const push = 0.97 * (reach(a, n) + reach(b, n)) - len(d)
        if (len(d) > 0.42 || push <= 0) continue
        a.p = sub(a.p, mul(n, push * 0.3))
        b.p = add(b.p, mul(n, push * 0.3))
      }
    })
    bags.forEach((bag, i) => {
      for (const [from, to, radius] of solid) {
        const along = sub(to, from)
        const near = add(from, mul(along, sat(dot(sub(bag.p, from), along) / dot(along, along))))
        const n = unit(sub(bag.p, near), [0, -1, 0])
        const push = radius + 0.9 * reach(bag, n) - len(sub(bag.p, near))
        if (push > 0) bag.p = add(bag.p, mul(n, push * 0.5))
      }
      // A strap pulls and never pushes: thrown up, the bag floats slack for a moment
      const at = bag.grip.at
      const d = sub(bag.p, at)
      if (len(d) > HANGS) bag.p = add(at, mul(d, HANGS / len(d)))
      else if (len(d) < 0.6 * HANGS) bag.p = add(at, mul(unit(d, [0, 0, -1]), 0.6 * HANGS))
      // Up in the air they stay out over the arms, never in front of the face
      const side = BAGS[i].side === 'l' ? 1 : -1
      const shoulder = joints[`upperarm_${BAGS[i].side}`]
      const over =
        smooth(-0.3, -0.02, bag.p[2] - shoulder[2]) * 0.47 - side * (bag.p[0] - joints.neck_01[0])
      if (over > 0) bag.p[0] += side * over * 0.3
      bag.p[2] = Math.max(bag.p[2], (BAG.high / 2) * Math.abs(bag.up[2]) + 0.004)
    })
  }
  bags.forEach((bag, i) => {
    bag.v = mul(sub(bag.p, before[i]), 1 / h)
    bag.up = unit(mix(bag.up, unit(sub(bag.grip.at, bag.p)), 1 - Math.exp(-h * 24)))
    if (bag.up[2] < 0.35) {
      const level = unit([bag.up[0], bag.up[1], 0], [1, 0, 0])
      bag.up = [level[0] * 0.937, level[1] * 0.937, 0.35]
    }
    let way = facing(BAGS[i], bag.grip, bag.up)
    if (dot(way, bag.wide) < 0) way = mul(way, -1)
    const wide = unit(mix(bag.wide, way, 1 - Math.exp(-h * 13)))
    bag.wide = unit(sub(wide, mul(bag.up, dot(wide, bag.up))))
  })
}

const frames: FrameInputs[] = []
const numbers: number[] = []
function record(withBags: boolean) {
  const { joints, ...rest } = body.frame()
  frames.push({ ...rest, joints: { ...joints } })
  if (!withBags) return
  bags.forEach((bag, i) => {
    const ahead = facing(BAGS[i], bag.grip, bag.up)
    const turn = Math.atan2(dot(bag.wide, cross(bag.up, ahead)), dot(bag.wide, ahead))
    numbers.push(...sub(bag.p, bag.grip.at), bag.up[0], bag.up[1], turn, bag.s)
  })
}

// The bags hang still before it starts
for (let k = 0; k < RATE; k++) swing(1 / RATE)
const count = Math.round(LASTS * FPS)
for (let frame = 0; frame <= count; frame++) {
  record(frame % (FPS / BAG_FPS) === 0)
  for (let k = 0; k < RATE / FPS; k++) move(1 / RATE)
}

const camera = {
  right: [1, 0, 0],
  dir: [0, -1, 0],
  up: [0, 0, 1],
  uc: 0,
  zc: 1,
  ortho: 2.4,
  aspect: 1,
}
const consts = {
  clip: 'one_trip',
  fps: FPS,
  frameCount: frames.length,
  prop: null,
  camera,
  jointNames: [...JOINT_NAMES],
}
const clip = { name: 'one_trip', consts, frames }
const { bytes } = encodeMotion(clip, { tol: 0.0008, plan: defaultPlan(clip) })
const by = 'scripts/exercise-figure/build-one-trip.ts'
const out = new URL('../../assets/exercise-figure/one_trip', import.meta.url).pathname
writeFileSync(`${out}.wfm`, bytes)
writeFileSync(
  `${out}.wfm.ts`,
  base64Module('one_trip', bytes).replace('scripts/exercise-figure/encode-motion.mjs', by)
)
const worst = Math.max(...numbers.map(Math.abs))
if (worst / STEP > 32767) throw new Error(`A bag's number does not fit: ${worst}`)
const swings = Buffer.from(Int16Array.from(numbers, (n) => Math.round(n / STEP)).buffer)
writeFileSync(
  `${out}.bags.ts`,
  `// Generated by ${by}. Do not edit.\n` +
    `// How the four bags of one_trip.wfm swing: ${swings.length} bytes, read by lib/liveMoves/bags.ts\n` +
    `export default '${swings.toString('base64')}'\n`
)

const decoded = decodeMotion(bytes)
let off = 0
frames.forEach((frame, i) => {
  if (i >= decoded.loopFrames) return
  const { joints } = sampleMotion(decoded, i / FPS)
  for (const name in frame.joints) off = Math.max(off, len(sub(joints[name], frame.joints[name])))
})
console.log({
  bytes: bytes.length,
  bags: swings.length,
  frames: frames.length,
  loops: decoded.loopFrames,
  offMm: +(off * 1000).toFixed(2),
  left: frames.findIndex((f) => f.joints.ball_l[2] > 0.03) / FPS,
  lands: frames.findLastIndex((f) => f.joints.ball_l[2] > 0.03) / FPS,
})
