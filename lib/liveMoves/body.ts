/** The app's athlete posed from numbers: any pose, at any moment. */
import type { FrameInputs } from '../exerciseFigure/types'
import { HAND, LENGTH, OFFSET, SHOE } from './rigData'
import {
  add,
  clamp,
  cross,
  dot,
  ik,
  len,
  lerp,
  mix,
  mm,
  mul,
  rot,
  rx,
  ry,
  rz,
  slerp,
  sub,
  unit,
  type Mat,
  type Vec3,
} from './space'

export type Side = 'l' | 'r'
/** Each side of the athlete, and which way along x it is. */
export const SIDES: readonly (readonly [Side, 1 | -1])[] = [
  ['l', 1],
  ['r', -1],
]
const FINGERS = ['thumb', 'index', 'middle', 'ring', 'pinky'] as const
/** How the back curves, from the lowest joint to the neck. */
const CURVE = [-0.11, 0.05, 0.09, 0.02, -0.06, -0.09]

/** pitch leans forward, bank leans to the athlete's left, twist turns about the spine. */
const turned = (pitch: number, bank: number, twist: number) =>
  mm(mm(ry(bank), rx(pitch)), rz(twist))

/** An arm by its directions, with x away from the body. */
export interface ArmWay {
  upper: Vec3
  fore: Vec3
  hand: Vec3
  palm: Vec3
}

export class Body {
  readonly joints: Record<string, Vec3> = {}
  private footUp: Record<Side, Vec3> = { l: [0, 0, 1], r: [0, 0, 1] }
  private head: Mat
  chest: Mat

  /** `pelvis` is where it stands; the chest can turn against the hips. */
  constructor(
    pelvis: Vec3,
    {
      pitch = 0,
      bank = 0,
      hip = 0,
      chest = 0,
      arch = -0.03,
    }: { pitch?: number; bank?: number; hip?: number; chest?: number; arch?: number }
  ) {
    const hips = turned(pitch, bank, hip)
    this.chest = turned(pitch - 0.05 + arch, bank, chest)
    this.head = turned(pitch - 0.05 + arch, bank, chest * 0.7)
    const { joints } = this
    joints.pelvis = pelvis
    let at = pelvis
    CURVE.forEach((bend, i) => {
      const name = i < 5 ? `spine_0${i + 1}` : 'neck_01'
      const q = turned(pitch + bend + arch * (1 - (1.9 * i) / 5), bank, lerp(hip, chest, i / 5))
      at = add(at, mul([q[0][2], q[1][2], q[2][2]], LENGTH[name]))
      joints[name] = at
    })
    this.placeHead()
    const hang = (name: string, parent: string, r: Mat) => {
      joints[name] = add(joints[parent], rot(r, OFFSET[name]))
    }
    for (const [side] of SIDES) {
      hang(`thigh_${side}`, 'pelvis', hips)
      hang(`clavicle_${side}`, 'spine_05', this.chest)
      hang(`upperarm_${side}`, `clavicle_${side}`, this.chest)
    }
  }

  private placeHead() {
    const up = rot(this.head, unit([0, -0.11, 1]))
    this.joints.neck_02 = add(this.joints.neck_01, mul(up, LENGTH.neck_02))
    this.joints.head = add(this.joints.neck_02, mul(up, LENGTH.head))
  }

  /** Turns the head: yaw to the athlete's left, pitch down. */
  gaze(yaw: number, pitch: number, bank = 0) {
    this.head = turned(pitch, bank, yaw)
    this.placeHead()
  }

  shrug(side: Side, angle: number) {
    const s = side === 'l' ? 1 : -1
    const root = this.joints[`clavicle_${side}`]
    const name = `upperarm_${side}`
    this.joints[name] = add(root, rot(ry(-s * angle), sub(this.joints[name], root)))
  }

  /** An arm by its directions, in the frame `turn`. */
  armAlong(side: Side, way: ArmWay, grip: number, turn: Mat) {
    const s = side === 'l' ? 1 : -1
    const out = (v: Vec3) => unit(rot(turn, [v[0] * s, v[1], v[2]]))
    const elbow = add(
      this.joints[`upperarm_${side}`],
      mul(out(way.upper), LENGTH[`lowerarm_${side}`])
    )
    const wrist = add(elbow, mul(out(way.fore), LENGTH[`hand_${side}`]))
    this.placeArm(side, elbow, wrist, out(way.hand), out(way.palm), grip)
  }

  /** The wrist at a place, the elbow towards `pole`. The hand never bends further than `bend`. */
  reach(side: Side, wrist: Vec3, pole: Vec3, along: Vec3, palm: Vec3, grip: number, bend: number) {
    const [elbow, hand] = ik(
      this.joints[`upperarm_${side}`],
      wrist,
      pole,
      LENGTH[`lowerarm_${side}`],
      LENGTH[`hand_${side}`]
    )
    const fore = unit(sub(hand, elbow))
    let way = unit(along)
    const angle = Math.acos(clamp(dot(fore, way), -1, 1))
    if (angle > bend) way = slerp(fore, way, bend / angle)
    this.placeArm(side, elbow, hand, way, palm, grip)
  }

  private placeArm(side: Side, elbow: Vec3, wrist: Vec3, along: Vec3, palm: Vec3, grip: number) {
    const { joints } = this
    joints[`lowerarm_${side}`] = elbow
    joints[`hand_${side}`] = wrist
    const s = side === 'l' ? 1 : -1
    const long = unit(along)
    let wide = mul(cross(palm, long), s)
    if (len(wide) < 0.02)
      wide = mul(cross(Math.abs(long[2]) < 0.8 ? [0, 0, 1] : [1, 0, 0], long), s)
    wide = unit(sub(wide, mul(long, dot(wide, long))))
    const third = cross(wide, long)
    const put = (p: Vec3): Vec3 => [
      wrist[0] + wide[0] * p[0] + long[0] * p[1] + third[0] * p[2],
      wrist[1] + wide[1] * p[0] + long[1] * p[1] + third[1] * p[2],
      wrist[2] + wide[2] * p[0] + long[2] * p[1] + third[2] * p[2],
    ]
    for (const finger of FINGERS) {
      const [n1, n2, n3] = [1, 2, 3].map((i) => `${finger}_0${i}_${side}`)
      const rest = HAND[side]
      const spread =
        finger === 'thumb' ? 0.27 : finger === 'index' ? 0.2 : finger === 'pinky' ? -0.13 : 0.02
      const straight = unit([spread, 1, -0.026 * s])
      const second = unit(sub(rest[n2], rest[n1]))
      const last = unit(sub(rest[n3], rest[n2]))
      const b = add(rest[n1], mul(unit(mix(straight, second, grip)), LENGTH[n2]))
      const c = add(b, mul(unit(mix(straight, last, grip)), LENGTH[n3]))
      joints[n1] = put(rest[n1])
      joints[n2] = put(b)
      joints[n3] = put(c)
    }
  }

  /** A foot with its ball at `ball`: `pitch` lifts the heel, the knee goes towards `bend`. */
  stand(side: Side, ball: Vec3, pitch: number, yaw: number, bend: Vec3) {
    const { joints } = this
    const r = mm(rz(yaw), rx(pitch))
    const shoe = rot(r, SHOE[side])
    const up: Vec3 = [r[0][2], r[1][2], r[2][2]]
    const at: Vec3 = [ball[0], ball[1], ball[2] + 0.004 + 0.0075 * up[2]]
    const [knee, ankle] = ik(
      joints[`thigh_${side}`],
      sub(at, shoe),
      bend,
      LENGTH[`calf_${side}`],
      LENGTH[`foot_${side}`]
    )
    joints[`calf_${side}`] = knee
    joints[`foot_${side}`] = ankle
    joints[`ball_${side}`] = add(ankle, shoe)
    this.footUp[side] = up
  }

  /** Turns the whole pose about an upright line at `from`, and stands it at `to`. */
  spin(angle: number, from: readonly [number, number], to: readonly [number, number]) {
    const r = rz(angle)
    for (const name in this.joints) {
      const q = this.joints[name]
      const v = rot(r, [q[0] - from[0], q[1] - from[1], q[2]])
      this.joints[name] = [v[0] + to[0], v[1] + to[1], v[2]]
    }
    this.head = mm(r, this.head)
    this.chest = mm(r, this.chest)
    this.footUp = { l: rot(r, this.footUp.l), r: rot(r, this.footUp.r) }
    return this
  }

  frame(): FrameInputs {
    return {
      joints: this.joints,
      headR: this.head,
      footUpL: this.footUp.l,
      footUpR: this.footUp.r,
      propM: null,
    }
  }
}
