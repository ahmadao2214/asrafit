/** The stuck jar. Nearly all of it is not getting it open. */
import { Act, type Camera, type Fire, type LetGo } from './act'
import { Body, SIDES, type Side } from './body'
import { jarMesh, lidMesh, pickleMesh } from './jarArt'
import {
  POSE_KEYS,
  READY,
  beatPose,
  draggedPose,
  heldPose,
  type Beat,
  type JarSize,
  type Pose,
  type PoseKey,
  type Try,
} from './jarPoses'
import {
  Spring,
  add,
  clamp,
  cross,
  dot,
  ease,
  ik,
  lerp,
  mix,
  mul,
  rot,
  rz,
  sat,
  slerp,
  smooth,
  sub,
  unit,
  type Frame,
  type Vec3,
} from './space'

const TRIES: readonly Try[] = ['strain', 'smack', 'hug', 'knees']
/** Seconds each beat takes. */
const LASTS: Readonly<Record<Beat, number>> = {
  strain: 1.05,
  smack: 1.15,
  hug: 1.15,
  knees: 1.35,
  shake: 1,
  stare: 1.15,
  gulp: 1.1,
  proud: 1.15,
  rest: Infinity,
}
/** When the hand slips, in the tries where it does. */
const SLIPS: Partial<Record<Beat, number>> = { strain: 0.8, hug: 0.88, knees: 1.08 }
const isTry = (beat: Beat): beat is Try => (TRIES as readonly Beat[]).includes(beat)

const PICKLES = 5
const JAR = 0
const LID = 1
const FIRST_PICKLE = 2
export const JAR_BONES = FIRST_PICKLE + PICKLES
/** The most weeks a jar shows: it is as big as it gets. */
const BIGGEST = 10

/** Stiffness and damping of each number's spring. */
const HANDS = new Set<PoseKey>([
  'leftTurn',
  'leftHeight',
  'rightTurn',
  'rightTop',
  'rightX',
  'rightY',
  'rightZ',
  'jarX',
  'jarY',
  'jarZ',
])
function springOf(key: PoseKey, quick: boolean, kneesTake: boolean): readonly [number, number] {
  if (key === 'rightFree' || key === 'open') return quick ? [520, 40] : [260, 30]
  if (key === 'knees') return kneesTake ? [120, 21] : [200, 28]
  if (key === 'leftOnLid') return [240, 30]
  if (key === 'effort') return [150, 24]
  return HANDS.has(key) ? [190, 24] : [135, 20]
}

/** Half-widths of the drawn trunk by height below the top of the back: side, front, back. */
const TRUNK: readonly (readonly [number, number, number, number])[] = [
  [-0.5, 0.18, 0.09, 0.14],
  [-0.41, 0.17, 0.1, 0.12],
  [-0.3, 0.14, 0.1, 0.095],
  [-0.18, 0.155, 0.12, 0.11],
  [-0.07, 0.195, 0.145, 0.12],
  [0.03, 0.18, 0.12, 0.11],
]
const UPPER_ARM = 0.278
const FOREARM = 0.272
/** Places on the arm that keep clear of the trunk: along it, and how thick it is there. */
const ALONG_UPPER = [
  [0.42, 0.066],
  [0.6, 0.062],
  [0.8, 0.058],
] as const
const ALONG_FORE = [
  [0, 0.048],
  [0.25, 0.05],
  [0.55, 0.045],
  [0.85, 0.04],
] as const

/** Eases a swing towards its limit without ever passing it. */
const within = (limit: number, x: number) => limit * Math.tanh(x / limit)
const sum = (...all: Vec3[]) => all.reduce(add)

export class Jar extends Act {
  private readonly at = Object.fromEntries(
    POSE_KEYS.map((key) => [key, new Spring(READY[key])])
  ) as Record<PoseKey, Spring>
  private beat: Beat = 'rest'
  private age = 0
  private turn = -1
  /** Another tap came: the next try starts early. */
  private keen = false
  /** When in this try the lid gives. */
  private popAt = -1
  private readonly big = new Spring(0)
  private readonly twist = new Spring()
  private readonly jolt = new Spring()
  private readonly kick = new Spring()
  private readonly skid = new Spring()
  private readonly lid = new Spring()
  private bothOnLid = 0
  /** How far along they are, 0 to 1. */
  private won = 0
  private air = 0
  private rising = 0
  /** The weeks of the bigger jar that comes next. */
  private grow = 0
  private readonly pickles = Array.from({ length: PICKLES }, () => ({
    p: [0, 0, 0] as Vec3,
    v: [0, 0, 0] as Vec3,
    turn: 0,
    out: false,
  }))
  private readonly cleared: Record<Side, { turn: number; at: number }> = {
    l: { turn: 0, at: 0 },
    r: { turn: 0, at: 0 },
  }
  private jarFrame: Frame = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1], o: [0, -0.3, 1] }
  private lidFrame: Frame = this.jarFrame
  private lidHeight = 0.03

  parts() {
    const pickle = pickleMesh()
    return [
      { mesh: jarMesh(), bone: JAR },
      { mesh: lidMesh(), bone: LID },
      ...this.pickles.map((_, k) => ({ mesh: pickle, bone: FIRST_PICKLE + k })),
    ]
  }

  private get radius() {
    return lerp(0.054, 0.185, this.big.x)
  }
  private get height() {
    return lerp(0.178, 0.5, this.big.x)
  }
  private get jarSize(): JarSize {
    return {
      big: this.big.x,
      front: -(0.235 + 0.72 * this.radius),
      bothOnLid: this.bothOnLid,
    }
  }
  private bigFor(weeks: number) {
    return (Math.max(1, weeks) - 1) / (BIGGEST - 1)
  }
  /** Tries it takes, and seconds of holding. A bigger jar takes more of both. */
  private get triesNeeded() {
    return 3 + Math.round(Math.max(1, this.weeks) / 3)
  }
  private get patience() {
    return 2 + 0.13 * this.weeks
  }
  reset(weeks: number) {
    this.weeks = weeks
    this.script = []
    this.trace = []
    this.grow = this.won = this.air = this.rising = 0
    this.popAt = this.turn = -1
    this.press = -1
    this.keen = false
    this.size = this.sizeOf(weeks)
    for (const pickle of this.pickles) pickle.out = false
    for (const s of [this.big, this.twist, this.jolt, this.kick, this.skid, this.lid]) {
      s.x = s.v = 0
    }
    this.big.x = this.bigFor(weeks)
    this.bothOnLid = Number(this.big.x > 0.72)
    this.go('rest')
    const goal = this.goal()
    for (const key of POSE_KEYS) {
      this.at[key].x = goal[key]
      this.at[key].v = 0
    }
    for (let i = 0; i < 60; i++) this.step(1 / 120)
  }

  private go(beat: Beat) {
    this.beat = beat
    this.age = 0
  }

  /** The pose they are heading for now. */
  private goal(): Pose {
    if (this.press < 0) return beatPose(this.beat, this.age, this.jarSize, this.at.knees.x > 0.5)
    return this.finger
      ? draggedPose(this.jarSize, this.across(), this.finger[2])
      : heldPose(this.jarSize, this.press, this.won)
  }

  /** How far the finger went across the glass, in metres. */
  private across() {
    return this.finger ? this.finger[0] / Math.cos((this.camera().yaw * Math.PI) / 180) : 0
  }

  /** Keeps an elbow out of the ribs: the least turn away from them that clears the drawn trunk. */
  private clearOfTrunk(
    pose: Body,
    side: Side,
    wrist: Vec3,
    pole: Vec3,
    across: Vec3,
    forward: Vec3
  ): Vec3 {
    const { joints } = pose
    const shoulder = joints[`upperarm_${side}`]
    const top = joints.spine_05
    const up = unit(sub(top, joints.pelvis))
    const out = unit(sum(mul(across, side === 'l' ? 1 : -1), mul(forward, 0.25), mul(up, 0.35)))
    const bowed = mix(joints.spine_01, joints.spine_03, 0.5)
    const bow = sub(bowed, add(top, mul(up, dot(sub(bowed, top), up))))
    /** How far a place on the arm is outside the trunk. Below 0 it is inside. */
    const outside = (at: Vec3, thick: number) => {
      const z = dot(sub(at, top), up)
      if (z > 0.06 || z < -0.52) return 9
      const down = sat(-z / 0.5)
      const middle = sum(top, mul(up, z), mul(bow, 4 * down * (1 - down)))
      const from = sub(at, middle)
      const x = Math.abs(dot(from, across))
      const y = dot(from, forward)
      let i = 1
      while (i < TRUNK.length - 1 && TRUNK[i][0] < z) i++
      const [low, high] = [TRUNK[i - 1], TRUNK[i]]
      const m = sat((z - low[0]) / (high[0] - low[0]))
      const halfX = lerp(low[1], high[1], m) + thick
      const depth = y > 0 ? 2 : 3
      const halfY = lerp(low[depth], high[depth], m) + thick
      return ((x / halfX) ** 2.4 + (Math.abs(y) / halfY) ** 2.4) ** (1 / 2.4) - 1
    }
    const isClear = (towards: Vec3) => {
      const [elbow, hand] = ik(shoulder, wrist, towards, UPPER_ARM, FOREARM)
      return (
        ALONG_UPPER.every(([u, thick]) => outside(mix(shoulder, elbow, u), thick) >= 0) &&
        ALONG_FORE.every(([u, thick]) => outside(mix(elbow, hand, u), thick) >= 0)
      )
    }
    // The first turn that clears, walking out from the pose's own elbow; then eased, so the elbow
    // never flips from one answer to another
    let need = 0
    if (!isClear(pole)) {
      const steps = 12
      let k = 1
      while (k < steps && !isClear(slerp(pole, out, k / steps))) k++
      let a = (k - 1) / steps
      need = k / steps
      for (let q = 0; q < 5; q++) {
        const middle = (a + need) / 2
        if (isClear(slerp(pole, out, middle))) need = middle
        else a = middle
      }
    }
    const last = this.cleared[side]
    const dt = clamp(this.time - last.at, 0, 0.05)
    last.at = this.time
    last.turn += (need - last.turn) * (1 - Math.exp(-dt / (need > last.turn ? 0.012 : 0.11)))
    return last.turn < 1e-4 ? pole : slerp(pole, out, last.turn)
  }

  protected body(): Body {
    const v = (key: PoseKey) => this.at[key].x
    const { radius: r, height: h, time: t } = this
    const big = this.big.x
    const effort = sat(v('effort'))
    // Two quick shakes that never line up
    const strength = effort * effort
    const tremble = strength * (0.6 * Math.sin(t * 79) + 0.4 * Math.sin(t * 113))
    const quiver = strength * (0.6 * Math.sin(t * 91 + 1) + 0.4 * Math.sin(t * 67))
    const twist = within(0.75, this.twist.x)
    const skid = within(0.7, this.skid.x)
    const kick = within(0.2, this.kick.x)
    const knees = sat(v('knees'))
    const chest = v('chest') + 0.72 * (1 - 0.65 * knees) * twist + 0.02 * tremble
    const drop = Math.max(-0.02, v('drop') + within(0.12, this.jolt.x))
    const p = new Body([0, v('y') + 0.5 * kick, 0.945 - drop + this.air], {
      pitch: v('pitch') - 0.8 * kick + 0.004 * tremble,
      bank: v('bank') + 0.12 * twist,
      hip: v('hip') - 0.4 * twist,
      chest,
      arch: v('arch') - 0.2 * kick,
    })
    p.gaze(
      v('lookYaw') + 0.4 * twist,
      v('lookPitch') - 0.35 * big * sat(2 * v('pitch') - 0.3) + 0.018 * quiver,
      v('lookBank') + 0.02 * tremble
    )
    p.shrug('l', v('shrug') + 0.02 * quiver)
    p.shrug('r', v('shrug') + 0.02 * tremble)

    // The knees come in on the jar when they have it
    const inKnees = ease(knees)
    /** Leaves the ground and comes back: used by whatever goes round another thing. */
    const between = Math.sin(Math.PI * inKnees)
    const lifted = smooth(0, 0.2, this.air)
    for (const [side, s] of SIDES) {
      const foot: Vec3 = [s * 0.185, side === 'l' ? -0.05 : 0.05, this.air]
      const raised = v(side === 'l' ? 'heelL' : 'heelR') + 0.5 * sat(-s * twist - 0.1)
      const heel = clamp(raised, 0, 0.8) + 0.5 * lifted
      const kneeTo = (out: number) => p.stand(side, foot, heel, s * 0.34, [out * s, -1, 0])
      kneeTo(0.4)
      if (inKnees <= 0.001) continue
      const wide = r + 0.066 + 0.03 * big
      let a = -1.6
      let b = 2.2
      for (let q = 0; q < 12; q++) {
        const middle = (a + b) / 2
        kneeTo(middle)
        if (p.joints[`calf_${side}`][0] * s < wide) a = middle
        else b = middle
      }
      kneeTo(lerp(0.4, (a + b) / 2, inKnees))
    }

    const { joints } = p
    const top = joints.spine_05
    const facing = rz(chest)
    const from = (q: Vec3): Vec3 => add(top, rot(facing, q))
    // The jar in the hands, then in the knees, and the way from one to the other
    const inHands = from([
      v('jarX') + 0.004 * tremble,
      v('jarY') -
        0.07 * big * sat(Math.abs(twist) - 0.15) * sat(3 * v('pitch') - 0.6) -
        0.02 * sat(kick * 5) -
        0.3 * big * Math.max(0, v('pitch') - 0.45) * (1 - inKnees),
      v('jarZ') + 0.004 * quiver,
    ])
    const lap = mix(mix(joints.calf_l, joints.calf_r, 0.5), joints.pelvis, 0.12 * (1 - big))
    const onKnees: Vec3 = [
      0,
      lap[1] - 0.05 - 0.38 * r - 0.02 * big,
      Math.max(h * 0.5 + 0.02, lap[2] + 0.075 + 0.02 * big),
    ]
    const axis = unit(
      mix(
        unit(rot(facing, [v('tiltX') + 0.012 * tremble, v('tiltY') + 0.012 * quiver, 1])),
        unit([0.01 * tremble, -0.1, 1]),
        inKnees
      )
    )
    const loose = add(mix(inHands, onKnees, inKnees), [
      0,
      (-0.13 - 0.17 * big) * between,
      0.09 * between,
    ])
    // Never into the belly: whatever they are doing, the glass stays in front of the drawn trunk
    const deep = 0.13 + 0.03 * sat(2 * v('pitch'))
    let push = 0
    for (const u of [-0.4, 0, 0.4]) {
      const q = add(loose, mul(axis, h * u))
      const k = (q[2] - joints.pelvis[2]) / Math.max(0.05, top[2] - joints.pelvis[2])
      if (k > -0.3 && k < 1.1)
        push = Math.max(push, q[1] - (lerp(joints.pelvis[1], top[1], sat(k)) - deep - r))
    }
    const middle: Vec3 = [
      loose[0],
      loose[1] - push * sat(1 - (Math.abs(loose[0]) - 0.09) * 12),
      loose[2],
    ]
    const foot = sub(middle, mul(axis, h * 0.5))
    const yaw = chest * (1 - inKnees) + 0.25 * chest * inKnees
    const flat: Vec3 = [Math.cos(yaw), Math.sin(yaw), 0]
    const X = unit(sub(flat, mul(axis, dot(flat, axis))))
    const Y = cross(axis, X)
    /** The way out from the jar's middle at an angle round it. */
    const round = (a: number): Vec3 => add(mul(X, Math.cos(a)), mul(Y, Math.sin(a)))

    // The lid, on the jar or away in the right hand
    const lidHeight = lerp(0.03, 0.058, big)
    /** The right hand takes the lid by its side once it is too wide to go over. */
    const bySide = smooth(0.075, 0.115, r) * (1 - v('rightTop'))
    const loosened = this.lid.x
    const seat = add(foot, mul(axis, h * 0.9 + 0.012 * loosened))
    const open = clamp(v('open'), 0, 1.06)
    const over = Math.sin(Math.PI * sat(open))
    const away = from([-0.35 + 0.09 * big, -0.34, -0.1 + 0.25 * big])
    const lidAt = sum(
      mix(seat, away, open),
      mul(axis, (0.05 + 0.3 * r) * over),
      mul([0, -0.09, 0], (1 - big) * inKnees * over)
    )
    const lidUp = unit(mix(axis, rot(facing, [-0.35, -0.3, 0.9]), sat(open)))
    const lidX = unit(sub(X, mul(lidUp, dot(X, lidUp))))
    const lidY = cross(lidUp, lidX)
    const roundLid = (a: number): Vec3 => add(mul(lidX, Math.cos(a)), mul(lidY, Math.sin(a)))
    const blend = (a: Vec3, b: Vec3, k: number) => unit(mix(a, b, k))
    const pole = (side: 'left' | 'right'): Vec3 =>
      rot(facing, unit([v(`${side}PoleX`), v(`${side}PoleY`), v(`${side}PoleZ`)]))
    const across0 = sub(
      mix(joints.upperarm_l, joints.thigh_l, 0.4),
      mix(joints.upperarm_r, joints.thigh_r, 0.4)
    )
    const spine = unit(sub(top, joints.pelvis))
    const width = unit(across0)
    const across = unit(sub(width, mul(spine, dot(width, spine))))
    const forward = cross(across, spine)

    // The left hand: on the glass, or on the other side of the lid
    const leftAngle = lerp(-0.85, -0.12, big) + 0.4 * between + v('leftTurn') - 0.3 * skid
    const leftOut = round(leftAngle)
    const low = add(foot, mul(axis, h * v('leftHeight') * (1 - 0.45 * (1 - big) * between)))
    let leftAt = add(low, mul(leftOut, r + 0.029))
    let leftAlong = unit(
      add(round(leftAngle - Math.PI / 2), mul(axis, lerp(0.12, -0.6 + 0.13 * (1 - big), inKnees)))
    )
    let leftPalm = mul(leftOut, -1)
    const onLid = ease(sat(v('leftOnLid')))
    if (onLid > 0.001) {
      const a = -0.55 + v('leftTurn') + 0.5 * skid
      const out = roundLid(a)
      const there = sum(lidAt, mul(out, r * 0.97 + 0.026), mul(lidUp, lidHeight * 0.45))
      leftAt = add(mix(leftAt, there, onLid), mul(leftOut, 0.16 * Math.sin(Math.PI * onLid)))
      leftAlong = blend(leftAlong, unit(add(roundLid(a - Math.PI / 2), mul(lidUp, -0.15))), onLid)
      leftPalm = blend(leftPalm, mul(out, -1), onLid)
    }
    const leftWrist = sub(leftAt, mul(leftAlong, 0.075))
    p.reach(
      'l',
      leftWrist,
      this.clearOfTrunk(p, 'l', leftWrist, pole('left'), across, forward),
      leftAlong,
      leftPalm,
      lerp(0.2, 0.08, sat((r - 0.05) / 0.1)),
      0.95
    )

    // The right: over the lid while it is small, round its side once it is not, or off it
    const rightAngle =
      Math.PI + lerp(0.8, 0.5, big) + v('rightTurn') + skid - 0.6 * (1 - big) * between
    const rightOut = roundLid(rightAngle)
    let rightPalm = blend(mul(lidUp, -1), mul(rightOut, -1), bySide)
    let rightAt = sum(
      lidAt,
      mul(rightOut, r * 0.97 * bySide),
      mul(lidUp, lerp(lidHeight, lidHeight * 0.45, bySide)),
      mul(rightPalm, -0.028),
      mul(lidUp, 0.022 * (1 - big) * between)
    )
    let rightAlong = unit(
      add(roundLid(rightAngle + Math.PI / 2), mul(lidUp, lerp(-0.02, -0.15, bySide)))
    )
    const free = ease(sat(v('rightFree')))
    if (free > 0.001) {
      // Off the lid it can shake itself out
      const shaking =
        this.beat === 'shake' ? smooth(0.1, 0.25, this.age) * smooth(0.95, 0.6, this.age) : 0
      const wave = 0.85 * shaking * Math.sin(this.age * 42)
      const there = from([
        v('rightX') + 0.05 * shaking * Math.sin(this.age * 42 + 1),
        v('rightY'),
        v('rightZ'),
      ])
      rightAt = add(
        mix(rightAt, there, free),
        mul(axis, 0.03 * Math.sin(Math.PI * free) * (1 - v('rightTop')))
      )
      rightAlong = blend(
        rightAlong,
        rot(facing, unit([0.35 + 0.5 * wave, -0.85, -0.2 + wave])),
        free
      )
      rightPalm = blend(rightPalm, rot(facing, unit([0.1, -0.2 + wave, -1])), free)
    }
    const rightWrist = sub(rightAt, mul(rightAlong, 0.075))
    p.reach(
      'r',
      rightWrist,
      this.clearOfTrunk(p, 'r', rightWrist, pole('right'), across, forward),
      rightAlong,
      rightPalm,
      lerp(lerp(lerp(0.4, 0.22, bySide), 0.1, v('rightTop')), 0.3, free),
      0.95
    )

    const label = round(-0.1)
    this.jarFrame = { x: label, y: cross(axis, label), z: axis, o: foot }
    const stripe = roundLid(loosened * 1.9 + 0.35 * v('rightTurn') * (1 - open) + 0.7)
    this.lidFrame = { x: stripe, y: cross(lidUp, stripe), z: lidUp, o: lidAt }
    this.lidHeight = lidHeight
    return p
  }

  protected move(dt: number) {
    const held = this.press >= 0
    const was = this.age
    this.age += dt
    const passes = (time: number) => was < time && this.age >= time
    if (held) this.holdOn(dt)
    else this.carryOn(passes)
    this.springs(dt, held)
    if (this.air > 0 || this.rising > 0) this.fall(dt)
    this.dropPickles(dt)
  }

  /** A finger that holds or turns wins a little all the time. */
  private holdOn(dt: number) {
    if (this.press <= 0.2) return
    const hard = this.finger
      ? sat(Math.abs(this.across()) * 1.6 + 0.4 * Math.abs(this.finger[2]))
      : 1
    this.won += (dt * hard) / this.patience
    if (this.won >= 1) this.pop(0.35 + 0.65 * sat(this.press / 3))
  }

  /** Goes on from one beat to the next. */
  private carryOn(passes: (time: number) => boolean) {
    const { beat } = this
    if (beat === 'smack' && (passes(0.33) || passes(0.75))) {
      this.jolt.v += 1.5
      this.stage.shudder(2.2)
      this.stage.feel()
      this.stage.burst(this.lidFrame.o, 5, 0.5)
    }
    if (isTry(beat)) {
      if (this.popAt >= 0 && this.age >= this.popAt) this.pop(0.35 + 0.35 * sat(this.heat / 7))
      else if (this.keen && this.age > 0.5) this.attempt()
      else {
        if (passes(SLIPS[beat] ?? Infinity)) this.slip()
        if (this.age > LASTS[beat]) this.go(this.turn % 2 ? 'stare' : 'shake')
      }
    } else if (this.age > LASTS[beat]) {
      if (beat === 'proud' && this.grow) {
        // A bigger one lands in their hands
        this.weeks = this.grow
        this.grow = 0
        this.stage.blaze = 1.2
        this.big.v += 1.6
        this.go('gulp')
      } else this.go('rest')
    }
    if (beat === 'proud' && passes(1)) {
      this.jolt.v += 0.6
      this.won = 0
      this.stage.feel()
    }
  }

  private springs(dt: number, held: boolean) {
    const goal = this.goal()
    const { at } = this
    // They straighten up as the jar leaves the knees, not ahead of it, so the arms never have to
    // stretch down past the ribs
    if (goal.knees < 0.5 && at.knees.x > 0.05) {
      const k = 0.75 * smooth(0.05, 0.75, at.knees.x)
      goal.drop = lerp(goal.drop, Math.max(goal.drop, 0.27), k)
      goal.pitch = lerp(goal.pitch, Math.max(goal.pitch, 0.8), k)
      goal.chest *= 1 - k
      goal.hip *= 1 - k
    }
    // A hand keeps the jar until the knees have it
    if (goal.knees > 0.5 && at.knees.x <= 0.93) goal.leftOnLid = 0
    if (at.knees.x <= 0.05) this.bothOnLid = Number(this.big.x > 0.72)
    const quick = this.beat === 'smack' || this.beat === 'proud'
    for (const key of POSE_KEYS) {
      const [stiffness, damping] = springOf(key, quick, goal.knees > 0.5)
      at[key].to(goal[key], stiffness, damping, dt)
    }
    const turning = held && this.finger ? clamp(this.across() * 2, -1.2, 1.2) : 0
    this.twist.to(turning, 170, 16, dt)
    this.jolt.to(0, 260, 17, dt)
    this.kick.to(0, 120, 13, dt)
    this.skid.to(0, 95, 14, dt)
    this.lid.to(at.open.x > 0.3 ? 0 : sat(this.won), 140, 22, dt)
    this.big.to(this.bigFor(this.weeks), 190, 15, dt)
    const effort = sat(at.effort.x) ** 2
    this.tall = Math.max(this.tall, 0.34 * effort)
    this.stage.blaze = Math.max(this.stage.blaze, 0.75 * effort)
  }

  private fall(dt: number) {
    this.rising -= 9.81 * dt
    this.air += this.rising * dt
    if (this.air > 0) return
    const hit = -this.rising
    this.air = this.rising = 0
    this.jolt.v += 0.7 * hit
    this.stage.shudder(2 * hit)
    this.stage.feel()
    this.stage.burst([0, 0, 0.04], Math.round(4 * hit), 0.5 * hit)
  }

  /** Pickles that jumped out fall back into the jar. */
  private dropPickles(dt: number) {
    for (const pickle of this.pickles) {
      if (!pickle.out) continue
      const { p, v } = pickle
      v[2] -= 9.81 * dt
      for (let i = 0; i < 3; i++) p[i] += v[i] * dt
      pickle.turn += dt * 9
      if (v[2] >= 0) continue
      const mouth = add(this.jarFrame.o, mul(this.jarFrame.z, this.height * 0.9))
      p[0] += (mouth[0] - p[0]) * dt * 12
      p[1] += (mouth[1] - p[1]) * dt * 12
      if (p[2] >= mouth[2]) continue
      pickle.out = false
      this.jolt.v += 0.15
    }
  }

  /** The hand skids over the lid and everything they had goes nowhere. */
  private slip() {
    this.skid.v += 13
    this.kick.v += 1
    this.twist.v -= 2
    this.jolt.v += 0.5
    this.stage.burst(this.lidFrame.o, 4, 0.4)
    this.stage.feel()
  }

  /** Another way of trying. */
  private attempt(which?: Try) {
    this.keen = false
    this.turn++
    this.go(which ?? TRIES[this.turn % TRIES.length])
    this.jolt.v += 0.7
    if (this.won >= 0.99)
      this.popAt = this.beat === 'knees' ? 0.85 : this.beat === 'smack' ? 0.76 : 0.62
  }

  /** It gives: a jolt, and they are left holding the lid. */
  private pop(hard: number) {
    // A finger got there before the end of the move: the jar opens once, and the next one still comes
    if (this.script.length) {
      this.script = []
      this.grow = this.weeks + 1
    }
    this.popAt = -1
    this.keen = false
    this.press = -1
    this.charge = 0
    this.finger = null
    this.go('proud')
    this.won = 1
    this.kick.v += 2.2 + 1.2 * hard
    this.at.open.v += 3.5
    this.jolt.v -= 0.8
    this.skid.v += 4
    this.hot(1 + 5 * hard)
    this.tall = Math.max(this.tall, hard)
    this.stage.blaze = 0.8 + 1.1 * hard
    this.stage.freeze(0.02 + 0.05 * hard)
    this.stage.shudder(3 + 3 * hard, true)
    const mouth = add(this.jarFrame.o, mul(this.jarFrame.z, this.height * 0.95))
    const jumping = 1 + Math.round(3 * hard * (0.4 + 0.6 * this.big.x))
    this.pickles.slice(0, jumping).forEach((pickle, k) => {
      const side = (k % 3) - 1
      pickle.out = true
      pickle.p = add(mouth, [side * 0.4 * this.radius, 0, 0])
      pickle.v = [side * 0.2, -0.12, 1.5 + 0.8 * hard + 0.22 * k]
      pickle.turn = k
    })
    this.stage.burst(mouth, Math.round(6 + 16 * hard), 0.8 + 0.8 * hard)
    this.stage.feel(true)
  }

  override down() {
    super.down()
    if (this.beat !== 'proud' || !this.grow) return
    // The lid is off and a bigger jar is coming: there is nothing to open until it lands
    this.press = -1
    this.hot(1)
    this.jolt.v += 0.5
    this.stage.feel()
  }

  protected letGo({ press }: { press: number }, { tap, vx, vy }: LetGo) {
    if (press < 0) return
    if (tap) return this.tapped()
    const speed = Math.hypot(vx, vy)
    if (speed > 350) {
      const [x, , z] = this.stage.toWorld(vx, vy)
      const across = x / Math.cos((this.camera().yaw * Math.PI) / 180)
      this.flicked(across, z, speed)
    } else if (press > 0.25) {
      this.hot(0.5)
      this.turn++
      this.go(this.turn % 2 ? 'stare' : 'shake')
      this.slip()
    }
  }

  private tapped() {
    this.hot(1)
    this.stage.feel()
    if (this.beat === 'proud' && this.age < 0.8) {
      this.jolt.v += 0.5
      return
    }
    if (this.beat === 'proud') this.won = 0
    const way = this.turn % 2 ? -1 : 1
    // It is already letting go. More tapping only makes them pull harder
    if (this.popAt >= 0) {
      this.twist.v += way * 2
      this.jolt.v += 0.6
      return
    }
    // A tap while they are still getting hold is one more heave at the same try. Otherwise they
    // try something else
    const early = isTry(this.beat) && this.age < 0.5
    this.won = Math.min(1, this.won + (early ? 0.5 : 1) / this.triesNeeded + 1e-3)
    if (!early) return this.attempt()
    this.keen = true
    this.twist.v += way * 3.4
    this.jolt.v += 0.9
    this.at.effort.v += 5
    if (this.won >= 0.99) this.popAt = this.age + 0.3
  }

  private flicked(across: number, up: number, speed: number) {
    const hard = speed / 900
    this.hot(1 + Math.min(4, hard))
    this.stage.blaze = Math.max(this.stage.blaze, 0.3 + speed / 2600)
    this.stage.feel()
    this.won = Math.min(1, this.won + Math.min(2, 0.6 + 0.4 * hard) / this.triesNeeded)
    if (Math.abs(across) > Math.abs(up)) {
      this.attempt(this.won >= 0.99 ? 'hug' : 'strain')
      this.twist.v += Math.sign(across) * (5 + 5 * hard)
    } else if (up > 0) {
      // Thrown up, they go with it
      this.attempt('strain')
      this.rising = 4 * (1 - Math.exp(-(0.6 + 0.4 * up) / 4))
      this.air = 1e-4
    } else {
      this.attempt('knees')
      this.jolt.v += 1.2 + 0.6 * hard
    }
  }

  /** It gives at once. */
  open() {
    this.pop(0.85)
  }

  /** The hands, then the back, then the knees; then it goes, and a bigger one comes. */
  play() {
    if (this.script.length || this.weeks >= BIGGEST || this.grow) return
    const next = this.weeks + 1
    this.won = 0.1
    this.turn = 0
    this.attempt('strain')
    this.popAt = -1
    this.after(1, () => {
      this.won = 0.4
      this.attempt('hug')
    })
    this.after(2.05, () => {
      this.won = 0.7
      this.attempt('knees')
    })
    this.after(2.95, () => {
      this.won = 1
      this.heat = Math.max(this.heat, 4)
      this.pop(0.85)
      this.grow = next
    })
  }

  protected moving() {
    return (
      this.beat !== 'rest' ||
      this.air > 0 ||
      [this.twist, this.jolt, this.kick, this.skid, this.lid, this.big].some(
        ({ v }) => Math.abs(v) > 0.02
      ) ||
      POSE_KEYS.some((key) => Math.abs(this.at[key].v) > 0.02) ||
      this.pickles.some(({ out }) => out)
    )
  }

  protected source(): Vec3 {
    const { pelvis, spine_03 } = this.last.joints
    return add(mix(pelvis, spine_03, 0.75), [-0.03, 0.13, 0])
  }

  camera(): Camera {
    const width = 1.72 + 0.1 * this.tall
    const { room } = this.stage
    return {
      yaw: -36,
      pitch: 6,
      at: [0, 0, (width * room.height) / room.width / 2 - 0.3],
      side: -0.09,
      width,
    }
  }

  fires(): Fire[] {
    const fire = this.trail({
      length: [0.85, 1.25],
      width: [36, 68],
      reach: [58, 116],
      stand: 0.9,
    })
    // Away from the arm that turns
    const head = fire.path[fire.path.length - 1]
    fire.path = fire.path.map(([x, y, z]) => [x - 0.75 * Math.max(0, y - head[1]), y, z])
    return [fire]
  }

  glow() {
    return {
      amount: sat(Math.max(1.2 * this.charge, 0.7 * this.at.effort.x ** 2)),
      muscles: ['front_delts', 'side_delts', 'forearms'],
    }
  }

  place() {
    const wide = this.radius * 2
    const { stage } = this
    stage.place(JAR, this.jarFrame, [wide, wide, this.height])
    stage.place(LID, this.lidFrame, [wide, wide, this.lidHeight])
    this.pickles.forEach(({ out, p, turn }, k) => {
      const c = Math.cos(turn)
      const s = Math.sin(turn)
      const size = 0.9 + 0.9 * this.big.x
      const frame: Frame = { x: [c, 0, s], y: [0, 1, 0], z: [-s, 0, c], o: p }
      stage.place(FIRST_PICKLE + k, out ? frame : null, [size, size, size])
    })
  }
}
