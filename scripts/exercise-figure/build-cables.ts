// Puts the cable, band and some free-weight exercises on real gear (#560), from the motions in cable-sources/:
//
//   bun scripts/exercise-figure/build-cables.ts [out dir, default assets/exercise-figure]
//
// The trunk, shoulders and head are never touched. Only the gear and the limbs that hold it are
// placed: the arms, and in the two pull-ups the legs.
//
// standing_chop is a recording. Its hands close on the two heads of a dumbbell and the elbows fold,
// so the fists are stacked on one handle instead and the arms kept long, on the path the hands
// already take. The two high-to-low chops are that recording played backwards. The face pull keeps
// its hands. In the rows and the pulldown the recorded closed fist is set on the handle and the elbow
// follows, on the side it was already on. The Kroc row's hand goes round the knee with its dumbbell, and
// the plate carry's hands move from a ball to the plate's rim. The assisted pull-up holds one knee bent
// in the band; the Nordic curls and the pass-through keep every joint. Where they come from:
// docs/exercise-figure/README.md, "Cable, band and free-weight exercises".
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  add,
  cross,
  dot,
  len,
  mix,
  mul,
  proj,
  sub,
  unit,
} from '../../lib/exerciseFigure/chalk/pose'
import {
  createFrameInputs,
  decodeMotion,
  JOINT_NAMES,
  sampleMotion,
} from '../../lib/exerciseFigure/motion'
import {
  BAND,
  DUMBBELL_CENTRE,
  DUMBBELL_PARTS,
  MEDBALL_RADIUS,
  PULL_BAR,
  ROW_HANDLE,
  WEIGHT_PLATE,
} from '../../lib/exerciseFigure/rig/constants'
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
  /** Only these frames of a longer loop: the first, and how many. */
  part?: [number, number]
  /** Slow into and out of the first pose, and hold it: for a part that turns round at speed. */
  rest?: boolean
  /** Raise the bar and the athlete this far, for something hanging under the feet. */
  lift?: number
  steady?: boolean
  prop: string | null
  prop2?: string
  /** Left out, the recording's own. */
  env?: 'cable_station' | 'band_post' | 'highbar' | 'ankle_bar'
  envM?: number[][]
  envDims?: number[]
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
/** Where the band row starts, back in metres, and how much of its way to the ribs is left. */
const BAND_ROW_FROM = -0.588
const BAND_ROW_KEEP = 0.93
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
  // Chest height, as its instructions say.
  adapt_band_row: {
    from: 'adapt_band_row',
    prop: 'band',
    prop2: 'band',
    env: 'band_post',
    envM: facing(0, -1.45, [0, 0, 0]),
    envDims: [1.25, 0, 0, 0],
    hands: (f, anchor) => {
      // Stop with the fists beside the ribs, so the loose ends don't reach into them.
      for (const s of SIDES) {
        const { at, index } = holdOf(f.joints, s)
        at[1] = BAND_ROW_FROM + (at[1] - BAND_ROW_FROM) * BAND_ROW_KEEP
        grab(f.joints, s, at, index)
      }
      ropeEnds(f, anchor)
    },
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
  shoulder_pass_through: {
    from: 'shoulder_pass_through',
    prop: 'taut_band',
    // The dowel's place: level, and the hands never move along it.
    hands: () => {},
  },
  weighted_pull_up: { from: 'pull_up', prop: 'dumbbell', lift: 0.1, hands: betweenFeet },
  assisted_pull_up: { from: 'pull_up', prop: 'knee_band', hands: kneeInBand },
  // The bar is overhead and a little behind the feet, so the band holds the athlete back.
  band_assisted_nordic_curl: {
    from: 'nordic_curl',
    prop: 'chest_band',
    env: 'highbar',
    envM: [
      [1, 0, 0, 0],
      [0, 1, 0, 0.5],
      [0, 0, 1, 0],
      [0, 0, 0, 1],
    ],
    envDims: [0.75, 1.95, 0.017, 0.032],
    hands: acrossChest,
  },
  nordic_curl: {
    from: 'nordic_curl',
    prop: null,
    env: 'ankle_bar',
    envM: [
      [1, 0, 0, 0],
      [0, 1, 0, 0.2],
      [0, 0, 1, 0],
      [0, 0, 0, 1],
    ],
    envDims: [0.235, 0.27, 0, 0],
    hands: () => {},
  },
  // The recorded row, with a dumbbell on the line the hand already grips.
  kroc_row: { from: 'kroc_row', prop: 'dumbbell', hands: dumbbellInHand },
  overhead_plate_carry: {
    from: 'overhead_plate_carry',
    prop: 'weight_plate',
    hands: plateOverhead,
  },
  // The recording works both sides in turn. The band stays under one hand, so keep that side.
  bird_dog_band: {
    from: 'bird_dog_band',
    part: [63, 52],
    rest: true,
    prop: 'foot_band',
    prop2: 'foot_band',
    hands: footToHand,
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

/** Turn a leg's vector forward at the hip or knee, in degrees. */
const forward = ([x, y, z]: Vec3, deg: number): Vec3 => {
  const [c, s] = [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)]
  return [x, y * c + z * s, z * c - y * s]
}
/** The left leg that kneels in the band: this far forward and out at the hip, and folded at the knee. */
const KNEEL = { hip: 53, knee: 126, out: 3 }
/** How far below the knee the band sits, and how thick the shin is there. */
const SHIN = { down: 0.075, r: 0.061 }

/** Kneel in a band hung from the bar with the left leg. The trunk, arms and right leg stay recorded. */
function kneeInBand(f: FrameInputs, bar: Vec3): void {
  const J = f.joints
  const [hip, knee] = [J.thigh_l, J.calf_l]
  const [c, d] = [Math.cos((KNEEL.out * Math.PI) / 180), Math.sin((KNEEL.out * Math.PI) / 180)]
  const out = ([x, y, z]: Vec3): Vec3 => [x * c - z * d, y, z * c + x * d]
  const lower = (v: Vec3): Vec3 => out(forward(v, KNEEL.hip - KNEEL.knee))
  J.calf_l = add(hip, out(forward(sub(knee, hip), KNEEL.hip)))
  for (const n of ['foot_l', 'ball_l']) J[n] = add(J.calf_l, lower(sub(J[n], knee)))
  f.footUpL = lower(f.footUpL)
  const shin = unit(sub(J.foot_l, J.calf_l))
  const middle = add(J.calf_l, mul(shin, SHIN.down))
  const at = sub(middle, mul(unit(proj(sub(bar, middle), shin)), SHIN.r + BAND.thick))
  const z = unit(sub(bar, at))
  const x = unit(proj([1, 0, 0], z))
  f.propM = matrix(x, cross(z, x), z, at)
}

/** How far below the shoulders the band crosses the chest. */
const CHEST = 0.13

/** Loop the band across the chest and under the arms. Nobody moves. */
function acrossChest(f: FrameInputs): void {
  const J = f.joints
  const shoulders = mul(add(J.upperarm_l, J.upperarm_r), 0.5)
  const up = unit(sub(shoulders, J.pelvis))
  const x = unit(proj([1, 0, 0], up))
  f.propM = matrix(x, cross(up, x), up, sub(shoulders, mul(up, CHEST)))
}

/** Loop the band round the left shoe and pin its other end under the left hand. Nobody moves. */
function footToHand(f: FrameInputs): void {
  const J = f.joints
  const [heel, toes] = [J.foot_l, J.ball_l]
  const z = f.footUpL
  const y = unit(proj(sub(heel, toes), z))
  const x = cross(y, z)
  f.propM = matrix(x, y, z, add(mix(heel, toes, 0.65), mul(z, ARCH)))
  f.prop2M = matrix([1, 0, 0], [0, 1, 0], [0, 0, 1], [J.hand_l[0], J.hand_l[1] + 0.01, BAND.thick])
}
/** The middle of the shoe over the arch, from halfway between the ankle and the ball. */
const ARCH = 0.0185

/** A dumbbell is longer than the kettlebell of the recording, so it passes this far outside the knee. */
const ROUND_KNEE = 0.085
/** The recorded hand's lowest point, and how far above it the hand is fully out, in metres. */
const ROW_LOW = 0.48
const ROW_OUT = 0.1

/** Put a dumbbell's handle where the right fist is already closed, and carry it round the knee. */
function dumbbellInHand(f: FrameInputs): void {
  const J = f.joints
  const [shoulder, elbow, wrist] = [J.upperarm_r, J.lowerarm_r, J.hand_r]
  const t = Math.min(1, Math.max(0, (wrist[2] - ROW_LOW) / ROW_OUT))
  const out: Vec3 = [-ROUND_KNEE * t * t * (3 - 2 * t), 0, 0]
  for (const n of ['hand', ...FINGERS]) J[`${n}_r`] = add(J[`${n}_r`], out)
  J.lowerarm_r = elbowFor(
    len(sub(elbow, shoulder)),
    shoulder,
    elbow,
    J.hand_r,
    len(sub(wrist, elbow))
  )
  const { at, index } = holdOf(J, 'r')
  const up = unit(proj([0, 0, 1], index))
  f.propM = matrix(index, cross(up, index), up, sub(at, mul(up, DUMBBELL_CENTRE[2])))
}

/** From the rim of a plate out to the bones of the hand on it. */
const ON_RIM = 0.017
/** The plate over the shoulders: a little in front of them, and above the ball it replaces. */
const PLATE_AT = { front: 0.03, up: 0.012 }
/** Where the wrist and the knuckles are on the rim, radians above its widest point. */
const [WRIST_AT, KNUCKLES_AT] = [-0.4, 0.08]
/** The fingers side by side, from the middle of the rim to the back. Palms in overhead, thumbs are behind. */
const ACROSS = { index: 0.034, middle: 0.011, ring: -0.012, pinky: -0.033 }

/**
 * The hands were open on a ball, with their backs to it. Hold a plate at its widest point instead:
 * palms on the rim, fingers along its curve, thumbs over the back face. The arms go straight up, with
 * the elbows a little forward and out.
 */
function plateOverhead(f: FrameInputs): void {
  const J = f.joints
  const ball = f.propM!.slice(0, 3).map((r) => r[3]) as Vec3
  const over = (J.upperarm_l[1] + J.upperarm_r[1]) / 2 - PLATE_AT.front
  const centre: Vec3 = [ball[0], over, ball[2] + MEDBALL_RADIUS + PLATE_AT.up]
  const { r, half } = WEIGHT_PLATE
  for (const [s, sign] of [
    ['l', 1],
    ['r', -1],
  ] as const) {
    const old = structuredClone(J)
    const bone = (a: string, b: string) => len(sub(old[`${a}_${s}`], old[`${b}_${s}`]))
    const on = (angle: number, back: number, radius = r + ON_RIM): Vec3 =>
      add(centre, [sign * radius * Math.cos(angle), back, radius * Math.sin(angle)])
    J['hand_' + s] = on(WRIST_AT, 0)
    for (const [finger, back] of Object.entries(ACROSS)) {
      let angle = KNUCKLES_AT
      J[`${finger}_01_${s}`] = on(angle, back)
      for (const k of [2, 3]) {
        const long = bone(`${finger}_0${k - 1}`, `${finger}_0${k}`)
        angle += 2 * Math.asin(long / 2 / (r + ON_RIM))
        J[`${finger}_0${k}_${s}`] = on(angle, back)
      }
    }
    const thumb = [on(-0.27, 0.026), on(-0.12, half + 0.016, r), on(-0.02, half + 0.013, r - 0.04)]
    let from = (J[`thumb_01_${s}`] = thumb[0])
    for (const k of [2, 3]) {
      const way = unit(sub(thumb[k - 1], thumb[k - 2]))
      from = J[`thumb_0${k}_${s}`] = add(from, mul(way, bone(`thumb_0${k - 1}`, `thumb_0${k}`)))
    }
    J['lowerarm_' + s] = elbowFor(
      bone('upperarm', 'lowerarm'),
      J['upperarm_' + s],
      add(J['upperarm_' + s], [sign * 0.5, -1, 0]),
      J['hand_' + s],
      bone('lowerarm', 'hand')
    )
  }
  f.propM = matrix([1, 0, 0], [0, 1, 0], [0, 0, 1], centre)
}

/** The elbow for a hand that moved: both bones keep their length, bent towards `side`. */
function elbowFor(upper: number, shoulder: Vec3, side: Vec3, hand: Vec3, lower: number): Vec3 {
  const reach = sub(hand, shoulder)
  const d = len(reach)
  const along = (upper * upper - lower * lower + d * d) / (2 * d)
  const out = upper * upper - along * along
  if (out < 0) throw new Error(`a hand is ${d - upper - lower} m out of reach`)
  const bend = unit(proj(sub(side, shoulder), unit(reach)))
  return add(shoulder, add(mul(unit(reach), along), mul(bend, Math.sqrt(out))))
}

/** How far apart the ankles are with a dumbbell's handle squeezed between the shoes. */
const SQUEEZE = 0.061
/** From the middle of a shoe up to its laces, where the upper head rests. */
const INSTEP = 0.048

/** Hang a dumbbell upright between the feet: close the legs on its handle, a degree or two at the hip. */
function betweenFeet(f: FrameInputs): void {
  const J = f.joints
  for (const [s, sign] of [
    ['l', 1],
    ['r', -1],
  ] as const) {
    const hip = J['thigh_' + s]
    const [x, , z] = sub(J['foot_' + s], hip)
    const drop = Math.hypot(x, z)
    const turn = Math.asin((sign * SQUEEZE - hip[0]) / drop) - Math.asin(x / drop)
    const [c, d] = [Math.cos(turn), Math.sin(turn)]
    for (const n of LEG) {
      const p = sub(J[`${n}_${s}`], hip)
      J[`${n}_${s}`] = add(hip, [p[0] * c - p[2] * d, p[1], p[2] * c + p[0] * d])
    }
  }
  const heel = mul(add(J.foot_l, J.foot_r), 0.5)
  const toes = mul(add(J.ball_l, J.ball_r), 0.5)
  const across: Vec3 = [1, 0, 0]
  // Up through the laces, square to the soles.
  const up = unit(proj(add(f.footUpL, f.footUpR), across))
  const middle = add(mix(heel, toes, 0.62), mul(up, INSTEP - DUMBBELL_PARTS.head.from))
  const z = cross(up, across)
  f.propM = matrix(up, cross(z, up), z, sub(middle, mul(z, DUMBBELL_CENTRE[2])))
}
const LEG = JOINT_NAMES.filter((n) => /^(calf|foot|ball)_l$/.test(n)).map((n) => n.slice(0, -2))

/** How many frames either side of the seam give way when part of a loop is closed. */
const SEAM = 12
/** Frames held at the first pose, and how many more it takes to slow into it or out of it. */
const REST = { hold: 8, ramp: 8 }
const REACHING_LEG = /^(calf|foot|ball)_l$/
const REACHING_ARM = /^(lowerarm|hand|(thumb|index|middle|ring|pinky)_0\d)_r$/

const only = new Set((process.env.ONLY ?? '').split(',').filter(Boolean))
const jobs = Object.entries(JOBS).filter(([clip]) => !only.size || only.has(clip))
/** A clip that stays as it is in the app is read from there. */
const sourceOf = (from: string) =>
  [SOURCES, ASSETS].map((d) => `${d}/${from}.wfm`).find((p) => existsSync(p))!
const sources = new Map(
  jobs.map(([, { from }]) => [from, new Uint8Array(readFileSync(sourceOf(from)))])
)
mkdirSync(OUT, { recursive: true })
for (const [clip, job] of jobs) {
  const motion = decodeMotion(sources.get(job.from)!)
  const { fps, camera } = motion.consts
  const [first, n] = job.part ?? [0, motion.loopFrames]
  const { env, envM, envDims } = job.env ? (job as Required<Job>) : motion.consts
  const lift = job.lift ?? 0
  // A bar's height is its second measure, a pulley's its first.
  const height = envDims?.[env === 'highbar' ? 1 : 0] ?? 0
  const anchor: Vec3 = envM
    ? add(envM.slice(0, 3).map((r) => r[3]) as Vec3, [0, 0, height + lift])
    : [0, 0, 0]
  // Played backwards, the rep still starts at its first pose: the hands at the anchor's end.
  const start = job.backwards ? topFrame(motion) : 0
  let frames = Array.from({ length: n }, (_, i) => {
    const k = job.backwards ? (((start - i) % n) + n) % n : (first + i) % motion.loopFrames
    const f = structuredClone(sampleMotion(motion, k / fps, createFrameInputs(motion)))
    f.prop2M = null
    if (lift) for (const j of JOINT_NAMES) f.joints[j] = add(f.joints[j], [0, 0, lift])
    return f
  })
  if (job.part)
    close(
      frames,
      sampleMotion(motion, ((first + n) % motion.loopFrames) / fps, createFrameInputs(motion))
    )
  if (job.rest) frames = rest(frames)
  for (const f of frames) job.hands(f, anchor)
  if (job.steady) steady(frames, anchor)
  // The encoder drops a last frame that repeats the first, so hand it a closed loop.
  frames.push(structuredClone(frames[0]))
  const consts = {
    clip,
    fps,
    first: 0,
    last: frames.length - 1,
    prop: job.prop,
    prop2: job.prop2 ?? null,
    env,
    envM,
    envDims: lift ? envDims!.with(1, height + lift) : envDims,
    camera,
    joint_names: JOINT_NAMES,
  }
  const { bytes } = encodeMotion({ name: clip, consts, frames }, { tol: 0.0004 })
  writeFileSync(`${OUT}/${clip}.wfm`, bytes)
  writeFileSync(`${OUT}/${clip}.wfm.ts`, base64Module(clip, bytes))
  const pull = frames.map(({ propM }) =>
    propM ? len(sub(anchor, propM.slice(0, 3).map((r) => r[3]) as Vec3)) : 0
  )
  console.log(
    `${clip}: ${bytes.length} bytes, ${frames.length - 1} frames, hand to anchor ${Math.min(...pull).toFixed(2)} to ${Math.max(...pull).toFixed(2)} m`
  )
}

/**
 * Part of a loop ends a little off where it started. The body drifts back over the whole part, so
 * nothing planted slides. The arm and leg that reach out ride with the shoulder and hip, and the
 * rest of their difference goes in the few frames next to the seam, before they turn.
 */
function close(frames: FrameInputs[], end: FrameInputs): void {
  const start = structuredClone(frames[0].joints)
  const off = (j: string): Vec3 => sub(start[j], end.joints[j])
  const ease = (k: number): number => {
    const t = Math.max(0, 1 - k / SEAM)
    return (t * t * (3 - 2 * t)) / 2
  }
  frames.forEach((f, i) => {
    const drift = i / frames.length - 0.5
    const near = ease(frames.length - i) - ease(i)
    for (const j of JOINT_NAMES) {
      const root = REACHING_LEG.test(j) ? 'thigh_l' : REACHING_ARM.test(j) ? 'upperarm_r' : j
      const whole = mul(off(root), drift)
      const rest = mul(sub(off(j), off(root)), near)
      f.joints[j] = add(f.joints[j], add(whole, rest))
    }
  })
}

/** The same poses in the same order, with a rest at the first one. Only the timing changes. */
function rest(frames: FrameInputs[]): FrameInputs[] {
  const { hold, ramp } = REST
  const n = frames.length
  // Speeding up evenly covers half as many recorded frames as it takes.
  const total = n + ramp + hold
  const from = (i: number): number => {
    const t = Math.max(0, i - hold / 2)
    return t < ramp ? (t * t) / (2 * ramp) : t - ramp / 2
  }
  return Array.from({ length: total }, (_, i) => {
    const at = i <= total / 2 ? from(i) : n - from(total - i)
    const [a, b] = [frames[Math.floor(at) % n], frames[(Math.floor(at) + 1) % n]]
    const t = at % 1
    const f = structuredClone(a)
    for (const j of JOINT_NAMES) f.joints[j] = mix(a.joints[j], b.joints[j], t)
    f.footUpL = unit(mix(a.footUpL, b.footUpL, t))
    f.footUpR = unit(mix(a.footUpR, b.footUpR, t))
    f.headR = a.headR.map((row, k) => mix(row, b.headR[k], t)) as FrameInputs['headR']
    return f
  })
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
