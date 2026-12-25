#!/usr/bin/env python3
"""Synthesize the gap motions from measured WFM proportions and analytic kinematics."""

import argparse
import json
import math
from pathlib import Path
import subprocess
from typing import NamedTuple

ROOT = Path(__file__).resolve().parents[2]
MANIFEST = Path(__file__).with_name('manifest-gaps.json')
# One stride each, on Manny's rig. sprint is the approved Max sprint stride, in gallery axes (+X forward, +Y left).
# jog and skip are real people's strides, in the app's own axes; see THIRD_PARTY_NOTICES.md.
RECORDED = {slug: Path(__file__).with_name(f'{slug}-cycle.json') for slug in ('sprint', 'jog', 'skip')}
KEY = .35
FPS = 30
TAU = math.tau
BALL_TO_SOLE = .0075

DECODE_REFERENCE = """
import { decodeMotion, createFrameInputs, sampleMotion } from './lib/exerciseFigure/motion'
import { JOINT_ORDER, JOINT_NAMES, PARENT } from './scripts/exercise-figure/motion-codec.mjs'
const bytes = new Uint8Array(await Bun.file(process.argv[1]).arrayBuffer())
const motion = decodeMotion(bytes)
const frame = createFrameInputs(motion)
sampleMotion(motion, 0, frame)
if (JSON.stringify(motion.consts.jointNames) !== JSON.stringify(JOINT_NAMES)) {
  throw Error('Reference skeleton differs from the codec skeleton')
}
console.log(JSON.stringify({ order: JOINT_ORDER, parents: PARENT, ...frame }))
"""

ENCODE_AND_VERIFY = """
import { mkdirSync, writeFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { base64Module, defaultPlan, dot, cross, encodeMotion, fingerJoints, JOINT_ORDER, MODE, PARENT, norm, sub } from './scripts/exercise-figure/motion-codec.mjs'
import { createFigurePlayer } from './lib/exerciseFigure/figurePlayer'
import { createFrameInputs, sampleMotion } from './lib/exerciseFigure/motion'

const out = process.argv[1]
const clips = JSON.parse(await Bun.stdin.text())
const pending = []
const core = JOINT_ORDER.filter(j => PARENT[j])
for (const clip of clips) {
  const { name, frames } = clip
  let best
  const plan = defaultPlan(clip)
  // A shared hand group bypasses Manny's fixed-length forearm track on the second arm.
  if (plan.groups[0]?.members.includes('hand_r')) {
    plan.groups = ['l', 'r'].map(side => ({ anchor: 'hand_' + side, members: fingerJoints(side) }))
    plan.modes.hand_r = { mode: MODE.DIR }
    plan.groups.forEach(({ members }, group) => {
      for (const j of members) plan.modes[j] = { mode: MODE.RIGID, group }
    })
    if (clip.consts.prop) plan.prop = { mode: 'own' }
  }
  for (const tol of [.00035, .00050, .00065, .00078, .00088]) {
    const { bytes } = encodeMotion(clip, { tol, plan })
    const player = createFigurePlayer(bytes)
    const sample = createFrameInputs(player.motion)
    let maxJointMm = 0
    let minSoleZMm = Infinity
    let loopSeamMm = 0
    const boneMin = new Float64Array(core.length).fill(Infinity)
    const boneMax = new Float64Array(core.length).fill(-Infinity)
    sampleMotion(player.motion, 0, sample)
    const start = structuredClone(sample.joints)
    for (let i = 0; i <= 4 * (frames.length - 1); i++) {
      const time = i / (4 * clip.consts.fps)
      sampleMotion(player.motion, time, sample)
      if (!player.packed(time).every(Number.isFinite)) throw Error(name + ': non-finite packed frame ' + i)
      const [headX, headY, headUp] = sample.headR
      if ([sample.footUpL, sample.footUpR, headX, headY, headUp].some(v => Math.abs(norm(v) - 1) > 1e-8) ||
          dot(cross(headX, headY), headUp) < 1 - 1e-8) {
        throw Error(name + ': invalid foot or head orientation at sample ' + i)
      }
      if (i % 4 === 0) {
        const source = frames[i / 4].joints
        for (const j of JOINT_ORDER) {
          maxJointMm = Math.max(maxJointMm, 1000 * norm(sub(source[j], sample.joints[j])))
        }
      }
      if (i === 4 * (frames.length - 1)) {
        for (const j of JOINT_ORDER) {
          loopSeamMm = Math.max(loopSeamMm, 1000 * norm(sub(start[j], sample.joints[j])))
        }
      }
      minSoleZMm = Math.min(minSoleZMm, 1000 * (sample.joints.ball_l[2] - sample.footUpL[2] * .0075),
                                      1000 * (sample.joints.ball_r[2] - sample.footUpR[2] * .0075))
      for (let b = 0; b < core.length; b++) {
        const j = core[b]
        const length = norm(sub(sample.joints[j], sample.joints[PARENT[j]]))
        boneMin[b] = Math.min(boneMin[b], length)
        boneMax[b] = Math.max(boneMax[b], length)
      }
    }
    const maxBoneDriftMm = 1000 * Math.max(...boneMax.map((v, i) => v - boneMin[i]))
    const report = { clip: name, bytes: bytes.length, maxJointMm, loopSeamMm, minSoleZMm, maxBoneDriftMm }
    if (!best || bytes.length < best.bytes) best = report
    if (bytes.length <= 3072 && maxJointMm < 1 && loopSeamMm <= 8 &&
        minSoleZMm >= -25 && maxBoneDriftMm <= 5) {
      pending.push({ name, bytes, report })
      best = null
      break
    }
  }
  if (best) {
    console.error('FAILED ' + JSON.stringify(best))
    process.exitCode = 1
  }
}
if (process.exitCode) process.exit(process.exitCode)
mkdirSync(join(out, 'assets'), { recursive: true })
for (const { name, bytes } of pending) {
  writeFileSync(join(out, 'assets', name + '.wfm'), bytes)
  writeFileSync(join(out, 'assets', name + '.wfm.ts'), base64Module(name, bytes))
}
console.log(JSON.stringify(pending.map(({ report }) => report)))
"""


class V(NamedTuple):
    x: float
    y: float
    z: float

    def __add__(self, other):
        return V(*(a + b for a, b in zip(self, other)))

    def __sub__(self, other):
        return V(*(a - b for a, b in zip(self, other)))

    def __mul__(self, scale):
        return V(*(a * scale for a in self))

    def __neg__(self):
        return self * -1

    def dot(self, other):
        return sum(a * b for a, b in zip(self, other))

    def cross(self, other):
        return V(self.y * other.z - self.z * other.y,
                 self.z * other.x - self.x * other.z,
                 self.x * other.y - self.y * other.x)

    def length(self):
        return math.hypot(*self)

    def unit(self):
        return self * (1 / self.length())


X, Y, Z = V(1, 0, 0), V(0, 1, 0), V(0, 0, 1)
ZERO = V(0, 0, 0)
FRONT = -Y
SIDES = (('l', 1), ('r', -1))
FINGERS = ('thumb', 'index', 'middle', 'ring', 'pinky')


def mix(a, b, weight):
    return a * (1 - weight) + b * weight


def clamp(value, low, high):
    return min(high, max(low, value))


def smooth(value):
    x = clamp(value, 0, 1)
    return x * x * (3 - 2 * x)


def wave(theta):
    return .5 + .5 * math.cos(theta)


def matrix(columns):
    return tuple(V(*r) for r in zip(*columns))


def rotate(r, v):
    return V(*(row.dot(v) for row in r))


def mm(a, b):
    return tuple(V(*(row.dot(col) for col in matrix(b))) for row in a)


def rx(a):
    c, s = math.cos(a), math.sin(a)
    return X, V(0, c, -s), V(0, s, c)


def ry(a):
    c, s = math.cos(a), math.sin(a)
    return V(c, 0, s), Y, V(-s, 0, c)


def rz(a):
    c, s = math.cos(a), math.sin(a)
    return V(c, -s, 0), V(s, c, 0), Z


def body_rotation(pitch, yaw, bank=0, twist=0):
    return mm(mm(mm(rz(yaw), ry(bank)), rx(pitch)), rz(twist))


def transform(r, offset):
    return [(*row, value) for row, value in zip(r, offset)] + [(0, 0, 0, 1)]


def hand_axes(along, across):
    long = along.unit()
    wide = (across - long * across.dot(long)).unit()
    return wide, long, wide.cross(long)


def ik(origin, target, pole, first, second):
    """Two-bone reach with an anatomical bend direction and a soft extension limit."""
    direction = (target - origin).unit()
    distance = clamp((target - origin).length(), abs(first - second) + .008, first + second - .003)
    along = (first * first - second * second + distance * distance) / (2 * distance)
    bend = (pole - direction * pole.dot(direction)).unit()
    joint = origin + direction * along + bend * math.sqrt(max(0, first * first - along * along))
    return joint, origin + direction * distance


class Manny:
    def __init__(self, frame):
        self.order = frame['order']
        self.parents = frame['parents']
        assert len(self.order) == 55 and len(set(self.order)) == 55
        joints = {name: V(*p) for name, p in frame['joints'].items()}
        self.offset = {j: joints[j] - joints[p] for j, p in self.parents.items() if p}
        self.length = {j: d.length() for j, d in self.offset.items()}
        assert all(abs(V(*frame[k]).length() - 1) < 1e-8 for k in ('footUpL', 'footUpR'))
        head = tuple(V(*row) for row in frame['headR'])
        assert all(abs(row.length() - 1) < 1e-8 for row in head)
        assert (head[0].cross(head[1]) - head[2]).length() < 1e-8
        assert rotate(head, FRONT).dot(FRONT) > .98
        self.hand = {}
        self.shoe = {}
        for side, sign in SIDES:
            wrist = joints['hand_' + side]
            knuckles = (joints['middle_01_' + side] + joints['ring_01_' + side]) * .5
            axes = hand_axes(knuckles - wrist, joints['index_01_' + side] - joints['pinky_01_' + side])
            self.hand[side] = {}
            for finger in FINGERS:
                for i in (1, 2, 3):
                    j = f'{finger}_0{i}_{side}'
                    self.hand[side][j] = rotate(axes, joints[j] - wrist)
            # Remove reference stance toe-out, while retaining the measured ankle-to-ball offset.
            ball = self.offset['ball_' + side]
            self.shoe[side] = V(0, -math.hypot(ball.x, ball.y), ball.z)


class Pose:
    def __init__(self, rig, root, pitch=0, yaw=0, bank=0, hip_twist=0, chest_twist=0,
                 arch=0, look=None, neck_yaw=0, hip_bank=None):
        self.rig = rig
        self.yaw = yaw
        self.j = {'pelvis': root}
        self.prop = None
        self.up = {}
        # A separate hip bank side-bends the spine evenly from the pelvis up to the chest.
        hip_bank = bank if hip_bank is None else hip_bank
        self.hips = body_rotation(pitch, yaw, hip_bank, hip_twist)
        self.chest = body_rotation(pitch - .05 + arch, yaw, bank, chest_twist)
        self.head = body_rotation(pitch - .05 + arch if look is None else look,
                                  yaw + neck_yaw, bank, chest_twist * .7)
        parent = root
        for i, alignment in enumerate((-.11, .05, .09, .02, -.06, -.09), 1):
            name = f'spine_0{i}' if i <= 5 else 'neck_01'
            flex = arch * (1 - 1.9 * (i - 1) / 5)
            orient = body_rotation(pitch + alignment + flex, yaw, bank + (hip_bank - bank) * (6 - i) / 5,
                                   mix(hip_twist, chest_twist, (i - 1) / 5))
            parent = parent + rotate(orient, Z) * rig.length[name]
            self.j[name] = parent
        for name in ('neck_02', 'head'):
            direction = rotate(self.head, V(0, -.11, 1).unit())
            parent = parent + direction * rig.length[name]
            self.j[name] = parent
        for side, _ in SIDES:
            for joint, parent_name, rotation in (
                ('thigh_', 'pelvis', self.hips),
                ('clavicle_', 'spine_05', self.chest),
                ('upperarm_', 'clavicle_' + side, self.chest),
            ):
                name = joint + side
                self.j[name] = self.j[parent_name] + rotate(rotation, rig.offset[name])

    def hand(self, side, wrist, pole, along=None, palm=None, grip=.35):
        shoulder = self.j['upperarm_' + side]
        elbow, wrist = ik(shoulder, wrist, pole, self.rig.length['lowerarm_' + side],
                          self.rig.length['hand_' + side])
        self.arm_points(side, elbow, wrist, along, palm, grip)

    def arm_points(self, side, elbow, wrist, along=None, palm=None, grip=.35):
        self.j['lowerarm_' + side] = elbow
        self.j['hand_' + side] = wrist
        long = (wrist - elbow).unit() if along is None else along.unit()
        palm = rotate(rz(self.yaw), FRONT) if palm is None else palm
        sign = 1 if side == 'l' else -1
        wide = palm.cross(long) * sign
        if wide.length() < .02:
            wide = (Z if abs(long.z) < .8 else X).cross(long) * sign
        axes = matrix(hand_axes(long, wide))
        for f in FINGERS:
            j1, j2, j3 = (f'{f}_0{i}_{side}' for i in (1, 2, 3))
            a, b, c = (self.rig.hand[side][name] for name in (j1, j2, j3))
            # Keep the open thumb close to the palm and preserve every phalanx length.
            spread = .20 if f == 'index' else -.13 if f == 'pinky' else .02
            direction = V(.27 if f == 'thumb' else spread, 1, -.026 * sign).unit()
            b_dir, c_dir = (b - a).unit(), (c - b).unit()
            b = a + mix(direction, b_dir, grip).unit() * self.rig.length[j2]
            c = b + mix(direction, c_dir, grip).unit() * self.rig.length[j3]
            for name, point in ((j1, a), (j2, b), (j3, c)):
                self.j[name] = wrist + rotate(axes, point)

    def forearm_support(self, side, direction=FRONT, elbow_z=.063, forearm_yaw=0, gap=.02):
        shoulder = self.j['upperarm_' + side]
        a = self.rig.length['lowerarm_' + side]
        b = self.rig.length['hand_' + side]
        drop = clamp(shoulder.z - elbow_z, -.85 * a, .99 * a)
        elbow = shoulder + direction.unit() * math.sqrt(a*a - drop*drop) - Z * drop
        forward = rotate(rz(forearm_yaw), FRONT)
        wrist = elbow + forward * math.sqrt(b*b - gap*gap) - Z * gap
        self.arm_points(side, elbow, wrist, forward, -Z, .03)

    def shoe(self, side, pitch=0, yaw=None, roll=0):
        rotation = body_rotation(pitch, self.yaw if yaw is None else yaw, roll)
        return rotate(rotation, self.rig.shoe[side]), rotate(rotation, Z)

    def sole(self, side, x, y, z=0, pitch=0, yaw=None, roll=0, pole=FRONT):
        offset, up = self.shoe(side, pitch, yaw, roll)
        # Raise a heel-strike pose enough to keep the rear shoe near the floor.
        heel = max(0, -(math.sin(pitch)) * .16) if abs(pitch) < 1.35 else 0
        ankle = V(x, y, z + heel - offset.z + BALL_TO_SOLE * up.z)
        self.leg(side, ankle, pole, pitch, yaw, roll)

    def leg(self, side, ankle, pole=FRONT, pitch=0, yaw=None, roll=0):
        hip = self.j['thigh_' + side]
        knee, ankle = ik(hip, ankle, pole, self.rig.length['calf_' + side],
                         self.rig.length['foot_' + side])
        self.leg_points(side, knee, ankle, pitch, yaw, roll)

    def leg_points(self, side, knee, ankle, pitch=0, yaw=None, roll=0):
        self.j['calf_' + side] = knee
        self.j['foot_' + side] = ankle
        offset, up = self.shoe(side, pitch, yaw, roll)
        self.j['ball_' + side] = ankle + offset
        self.up[side] = up

    def knee_at_height(self, side, z, horizontal):
        hip = self.j['thigh_' + side]
        length = self.rig.length['calf_' + side]
        dz = clamp(z - hip.z, -.999 * length, .999 * length)
        return hip + horizontal.unit() * math.sqrt(length*length - dz*dz) + Z * dz

    def frame(self):
        assert set(self.j) == set(self.rig.order)
        for name, length in self.rig.length.items():
            assert abs((self.j[name] - self.j[self.rig.parents[name]]).length() - length) < 1e-8, name
        return dict(joints=self.j, headR=self.head, footUpL=self.up['l'],
                    footUpR=self.up['r'], propM=self.prop)


def planted_hand(p, side, x, y, z=.037, forward=FRONT, pole=None):
    sign = 1 if side == 'l' else -1
    p.hand(side, V(x, y, z), V(.22 * sign, .75, -.33) if pole is None else pole, forward, -Z, .03)


def reach_knee_on_floor(p, side, x, y, tucked=False):
    knee = p.knee_at_height(side, .063, V(x, y, 0))
    if tucked:
        pitch = 1.18
        offset, up = p.shoe(side, pitch)
        ankle_z = .005 - offset.z + BALL_TO_SOLE * up.z
    else:
        pitch, ankle_z = -math.pi + .10, .066
    shin = p.rig.length['foot_' + side]
    dz = ankle_z - knee.z
    ankle = knee + Y * math.sqrt(shin*shin - dz*dz) + Z * dz
    p.leg_points(side, knee, ankle, pitch)


def extend_leg_back(p, side, knee_z, direction, ankle_z, pitch, yaw=0):
    knee = p.knee_at_height(side, knee_z, direction)
    length = p.rig.length['foot_' + side]
    rise = ankle_z - knee_z
    ankle = knee + direction.unit() * math.sqrt(length*length - rise*rise) + Z * rise
    p.leg_points(side, knee, ankle, pitch, yaw)


def quadruped(rig, slug, theta):
    cat = slug == 'cat_cow'
    hover = slug == 'quadruped_belly_lift'
    crawl = slug in ('bear_crawl', 'reverse_bear_crawl')
    bird = slug.startswith('bird_dog')
    crunch = slug == 'bird_dog_crunch'
    brace = wave(theta) if hover else 0
    cat_motion = math.cos(theta) if cat else 0
    z = .449 + .029 * bird + .056 * hover + .013 * brace + .055 * crawl + .005 * cat_motion
    arch = -.40 * cat_motion - .027 - .041 * brace
    pitch = 1.37 - .085 * cat_motion + .07 * bird + .14 * (crawl or hover)
    look = 1.24 + .37 * cat_motion
    p = Pose(rig, V(.012 * math.sin(theta), .235 + .025 * cat_motion, z), pitch, arch=arch, look=look)
    for side, sign in SIDES:
        q = theta if sign > 0 else theta + math.pi
        if crawl:
            travel = -1 if slug == 'reverse_bear_crawl' else 1
            leg_lift = max(0, math.sin(q) * travel) ** 2
            arm_lift = max(0, -math.sin(q) * travel) ** 2
            p.sole(side, sign * .121, .50 - .135 * math.cos(q), .005 + .068 * leg_lift, 1.05 - .35 * leg_lift,
                   pole=V(.10 * sign, -.66, -1))
            planted_hand(p, side, sign * .220, -.266 + .155 * math.cos(q), .036 + .075 * arm_lift)
            continue

        wrist = V(sign * .218, -.255, .037)
        if hover:
            p.sole(side, sign * .115, .557, .003, 1.13, pole=V(sign * .07, -.71, -1))
        else:
            reach_knee_on_floor(p, side, .072 * sign, .74 if bird else -.74, tucked=True)
        pole = V(sign * .14, .84, -.23)
        along = FRONT
        if bird:
            phase = q + (.72 if crunch else 0)
            arm = max(0, math.cos(phase))
            leg = max(0, -math.cos(phase))
            if slug.endswith('band'):
                arm, leg = smooth(arm / .84), smooth(leg / .84)
            else:
                arm, leg = arm**2, leg**2
            tuck = smooth((math.sin(2 * phase) - .14) / .79) if crunch else 0
            arm_reach, leg_reach = arm * (1 - tuck), leg * (1 - tuck)
            arm_tuck, leg_tuck = arm * tuck, leg * tuck
            hip = p.j['thigh_' + side]
            knee, ankle = p.j['calf_' + side], p.j['foot_' + side]
            thigh_dir = mix((knee - hip).unit(), V(sign * .02, 1, -.045).unit(), leg_reach)
            shin_dir = mix((ankle - knee).unit(), V(sign * .025, 1, .015).unit(), leg_reach)
            thigh_dir = mix(thigh_dir, V(-sign * .56, -1, -.51).unit(), leg_tuck)
            shin_dir = mix(shin_dir, V(sign * .24, .22, .95).unit(), leg_tuck)
            knee = hip + thigh_dir.unit() * rig.length['calf_' + side]
            ankle = knee + shin_dir.unit() * rig.length['foot_' + side]
            p.leg_points(side, knee, ankle, 1.18 - 1.30 * leg_reach - .98 * leg_tuck)
            shoulder = p.j['upperarm_' + side]
            wrist = mix(wrist, shoulder + V(sign * .014, -.544, .025), arm_reach)
            wrist = mix(wrist, shoulder + V(-sign * .124, .26, -.26), arm_tuck)
            pole = V(sign * .14, .84 * (1 - arm_reach), -.24 - .81 * arm_tuck)
            along = mix(FRONT, V(-sign * .23, .85, .23), arm_tuck)
        planted_hand(p, side, *wrist, along, pole)
    return p


def foam_roll(rig, slug, theta):
    roll = .11 * math.cos(theta)
    env = ZERO
    rotation = rz(0)
    if slug == 'foam_roll_quads':
        env = V(0, .288, 0)
        p = Pose(rig, V(0, roll, .264), 1.43, arch=.05, look=1.17)
        for side, sign in SIDES:
            p.forearm_support(side, V(.12 * sign, -1, 0), forearm_yaw=-.12 * sign)
            extend_leg_back(p, side, .191, V(sign * .035, 1, 0), .156, .51)
    elif slug in ('foam_roll_calves', 'foam_roll_hamstrings'):
        calves = slug.endswith('calves')
        env = V(0, -.20 if calves else .015, 0)
        p = Pose(rig, V(0, (.35 if calves else .25) + roll, .221 if calves else .244),
                 -.91 if calves else -.84, arch=-.045, look=-.35)
        for side, sign in SIDES:
            planted_hand(p, side, sign * .25, (.814 if calves else .685) + roll * .84,
                         forward=V(sign * .32, -1, 0))
            extend_leg_back(p, side, .217 if calves else .229, V(sign * .085, -1, 0),
                            .177 if calves else .103, -.20 if calves else -.09)
    elif slug == 'foam_roll_glutes':
        env = V(-.04, 0, 0)
        p = Pose(rig, V(-.023, roll * .58, .263), -.76, bank=-.29, look=-.16)
        planted_hand(p, 'r', -.37, .397 + roll * .52, forward=V(-.35, -1, 0))
        p.sole('l', .215, -.52, .003, yaw=.18, pole=V(.17, -.6, .8))
        support_knee = p.j['calf_l']
        crossed = support_knee + V(-.067, -.035, .082)
        p.leg('r', crossed, V(-1, -.5, .43), pitch=-.13, yaw=1.21, roll=-.24)
        p.hand('l', p.j['calf_r'] + V(.04, -.015, .09), V(.55, .56, -.74),
               V(-.63, -.7, -.1), -Z, .12)
    elif slug == 'foam_roll_thoracic':
        env = V(0, .095, 0)
        p = Pose(rig, V(0, -.38 + roll, .23 + .015 * math.sin(theta)),
                 -1.63 + .11 * math.cos(theta), arch=.21, look=-1.28 + .13 * math.cos(theta))
        for side, sign in SIDES:
            p.sole(side, sign * .153, -.89, .003, yaw=.12 * sign, pole=V(sign * .1, -.24, 1))
            ear = p.j['head'] + V(sign * .09, .040, -.038)
            p.hand(side, ear, V(sign, -.34, .21), V(-sign, .18, -.03), Z, .06)
    elif slug in ('foam_roll_lats', 'foam_roll_it_band'):
        lats = slug.endswith('lats')
        env = V(0, -.37 if lats else .24, 0)
        z = .224 if lats else .305
        p = Pose(rig, V(0, roll * .87, z), 1.30 if lats else 1.23, hip_twist=1.41, chest_twist=1.43,
                 arch=.08, look=1.34 if lats else 1.11, neck_yaw=-.29)
        if lats:
            shoulder = p.j['upperarm_r']
            p.hand('r', shoulder + V(-.011, -.531, -.111), V(-.33, -.04, .91), FRONT, X, .08)
            planted_hand(p, 'l', .214, -.473 + roll * .76, forward=V(.08, -1, 0), pole=V(0, 1, 0))
            p.leg('r', V(-.08, .73 + roll, .092), V(.75, .1, .18), pitch=.40, yaw=2.95, roll=-1.22)
            p.sole('l', .37, .42 + roll * .6, .002, yaw=-.54, pole=V(.93, .14, .77))
        else:
            p.forearm_support('r', V(.15, -1, 0), forearm_yaw=-.72)
            p.hand('l', p.j['thigh_l'] + V(.12, -.07, .08), V(.38, .09, .83), Y, X, .15)
            p.leg('r', V(-.042, .77 + roll, .112), V(.81, .06, .04), pitch=.32, yaw=2.91, roll=-1.24)
            p.sole('l', .34, .33 + roll * .52, .001, yaw=-.55, pole=V(.66, .09, 1))
    else:
        env = V(.315, .28, 0)
        rotation = rz(math.pi / 2)
        p = Pose(rig, V(roll * .75 - .044, .01, .224), 1.42, bank=-.04, look=1.16)
        for side, sign in SIDES:
            p.forearm_support(side, V(sign * .14, -1, 0), forearm_yaw=-.20 * sign)
        knee = p.knee_at_height('l', .190, V(.98, .20, 0))
        ankle = knee + V(.07, .978, -.196).unit() * rig.length['foot_l']
        p.leg_points('l', knee, ankle, .30, yaw=2.6, roll=.45)
        extend_leg_back(p, 'r', .13, V(-.10, 1, 0), .145, .42)
    return p, ('foam_roller', transform(rotation, env), [.24, .075, 0, 0])


def idle_arm(p, side, sign, rise=0):
    shoulder = p.j['upperarm_' + side]
    p.hand(side, shoulder + V(sign * (.046 + .24 * rise), -.054 - .06 * rise, -.514 + .13 * rise),
           V(sign * .45, .14, -.12), V(sign * .16, -.18, -1), X * -sign, .2)


def mobility(rig, slug, theta):
    if slug in ('cat_cow', 'quadruped_belly_lift') or slug.startswith('bird_dog'):
        return quadruped(rig, slug, theta)
    if slug == 'scorpion_stretch':
        s = math.cos(theta)
        p = Pose(rig, V(0, .15, .154 + .065 * s*s), 1.65, hip_twist=s*.77,
                 chest_twist=s*.055, arch=-.035, look=1.47, neck_yaw=-.42)
        for side, sign in SIDES:
            p.hand(side, V(sign * .725, -.234, .039), V(sign * .12, .48, .28),
                   X * sign, -Z, .04)
            swing = max(0, sign * s) ** 2
            ankle = mix(V(sign * .116, 1.026, .073), V(-sign * .49, .29, .221), swing)
            p.leg(side, ankle, V(sign * (.13 + .91 * swing), -.21, -.32 + 1.34 * swing), pitch=mix(-3.01, -.53, swing),
                  yaw=sign * .33 * swing, roll=-sign * .7 * swing)
        return p

    rock = math.cos(theta)
    if slug == 'ankle_circles':
        p = Pose(rig, V(-.092, .025, .891), .045, bank=.04, look=.09)
        p.sole('r', -.192, .046, .001, yaw=-.13)
        p.sole('l', .041 + .015 * rock, -.165 + .021 * math.sin(theta), .169 + .018 * rock,
               .23 + .34 * math.sin(theta), yaw=.18 + .30 * rock, roll=-.27 * rock)
        for side, sign in SIDES:
            idle_arm(p, side, sign, .16)
    elif slug == 'arm_cross_body_stretch':
        p = Pose(rig, V(0, .025, .893), .04, chest_twist=.10 * math.sin(theta), look=.025)
        for side, sign in SIDES:
            p.sole(side, sign * .135, sign * .013, .001, yaw=sign * .09)
        stretch = wave(theta)
        wrist = V(mix(.40, -.293, stretch), mix(-.40, -.286, stretch), 1.33 - .025 * stretch)
        p.hand('l', wrist, V(.26, -.53, -.57), palm=-Z, grip=.07)
        elbow = p.j['lowerarm_l']
        brace = elbow + V(-.065, -.061, -.038)
        p.hand('r', mix(V(-.21, -.22, 1.07), brace, stretch), V(-.65, .15, -.51),
               V(.23, -.4, .63), Y, .2)
    elif slug == 'shoulder_pass_through':
        p = Pose(rig, V(0, .028, .901), .026, arch=.035, look=.015)
        for side, sign in SIDES:
            p.sole(side, sign * .146, 0, .001, yaw=sign * .1)
        a = .66 + (TAU - .88 - .66) * wave(theta + math.pi / 2)
        radial = V(0, -math.sin(a), -math.cos(a))
        hand_direction = V(0, -math.sin(a + .19), -math.cos(a + .19))
        mid = (p.j['upperarm_l'] + p.j['upperarm_r']) * .5 + radial * .464
        palm = V(0, -hand_direction.z, hand_direction.y)
        for side, sign in SIDES:
            p.hand(side, mid + X * (.438 * sign), radial + X * (-.22 * sign),
                   hand_direction, palm, .97)
        bar = mid + hand_direction * .092 + palm * .038
        p.prop = transform(rz(0), bar)
    else:
        quad = slug == 'walking_quad_stretch'
        bias = math.sin(theta)
        p = Pose(rig, V(-.107*rock, .014 * bias, .891 if quad else .867),
                 .045 if quad else .125, bank=.09*rock, look=.025)
        for side, sign in SIDES:
            active = max(0, rock * sign) ** 2
            other = max(0, -rock * sign) ** 2
            x = sign * .129
            if quad:
                ankle = V(x + .033 * sign * active, .012 + .278 * active,
                          .083 + .705 * active + .073 * other)
                p.leg(side, ankle, V(sign * .16, -.95 + .8 * active, -.52 * active),
                      pitch=.54 * other - .69 * active, yaw=.10 * sign)
                shoulder = p.j['upperarm_' + side]
                relaxed = shoulder + V(sign * .08, -.03, -.508)
                grip = p.j['foot_' + side] + V(sign * .040, .010, .099)
                overhead = shoulder + V(sign * .14, -.10, .528)
                wrist = mix(mix(relaxed, grip, smooth(active * 1.4)), overhead, smooth(other * 1.4))
                hand_axis = rotate(rx(-math.pi * smooth(other)), -Z)
                p.hand(side, wrist, V(sign * .8, .53, -.14), hand_axis, -X * sign, .46)
            else:
                ankle = V(x - sign * .274 * active, .008 - .389 * active, .083 + .806 * active)
                p.leg(side, ankle, V(sign * (.21 + .86 * active), -1, .72 * active),
                      pitch=-.15 * active, yaw=-sign * .83 * active, roll=-.55 * sign * active)
        if not quad:
            lead = 'l' if rock >= 0 else 'r'
            activation = rock*rock
            shin, ankle = p.j['calf_' + lead], p.j['foot_' + lead]
            for side, sign in SIDES:
                shoulder = p.j['upperarm_' + side]
                release = shoulder + V(sign * .048, -.11, -.487)
                cradle = mix(shin, ankle, .26 if side == lead else .82) + V(0, .025, .041)
                p.hand(side, mix(release, cradle, smooth(activation * 1.45)),
                       V(sign * .57, .41, -.74), mix(V(sign * .14, 0, -.20), FRONT, .38 + .62 * activation), Z, .46)
    return p


def gait_arm(p, side, sign, phase, swing, reach, wide):
    """Swing a bent arm front to back beside the ribs, in the chest's frame.

    The joints are set by angle. Aiming the hand instead leaves the elbow free to swing out
    to the side whenever the hand comes close to the shoulder.
    """
    pump = -math.cos(phase)  # 1 with the hand furthest forward, -1 with the elbow furthest back
    flexion = reach + swing * pump
    elbow_bend = mix(1.70, 1.75, wide)
    out = mix(.22, .30, wide)
    inward = mix(.18, .10, wide) + mix(.20, .26, wide) * pump

    def direction(angle, sideways):
        ahead = (FRONT * math.sin(angle) - Z * math.cos(angle)) * math.cos(sideways)
        return rotate(p.chest, ahead + X * (sign * math.sin(sideways)))

    forearm = direction(flexion + elbow_bend, -inward)
    elbow = p.j['upperarm_' + side] + direction(flexion, out) * p.rig.length['lowerarm_' + side]
    p.arm_points(side, elbow, elbow + forearm * p.rig.length['hand_' + side], forearm,
                 rotate(p.chest, X * -sign), .62)


GAITS = {
    # hip height, lean, stride, swing clearance, aerial lift, then the arms: swing (radians each
    # way), middle of the swing, lead (how much earlier the arms go, to keep up with the high
    # knees), and 1 to carry the hands wide of a raised thigh.
    # Only the arms of the shipped files come from this version. Their legs were encoded earlier,
    # and a rerun moves them by up to 7 mm (#520).
    'a_skip': (.906, .043, .19, .51, .062, .66, -.08, .88, 1),
    'b_skip': (.900, .06, .25, .48, .062, .66, -.08, .88, 1),
    'power_skip': (.915, .11, .31, .59, .135, .86, .06, .88, 1),
    'butt_kicks': (.881, .095, .207, .55, .027, .46, -.22, 0, 0),
}


def sagittal_gait(rig, slug, theta):
    hip, lean, stride, clearance, flight, swing_arm, reach, lead, wide = GAITS[slug]
    phase = theta - {'b_skip': 1.55, 'butt_kicks': 1.35}.get(slug, 1.34)
    aerial = abs(math.sin(phase)) ** 4
    root = V(.031 * math.cos(phase), .017 * math.sin(2 * phase), hip + aerial * flight)
    p = Pose(rig, root, lean + .035 * math.cos(2 * phase), bank=-.039 * math.cos(phase),
             hip_twist=.12 * math.cos(phase), chest_twist=-.155 * math.cos(phase), look=.037)
    for side, sign in SIDES:
        q = phase + (0 if sign > 0 else math.pi)
        swing = max(0, -math.sin(q)) ** 2
        y = -stride * math.cos(q)
        if slug == 'b_skip':
            y -= .79 * swing * (.54 + .46 * math.cos(q + 1.38))
        elif slug == 'butt_kicks':
            y += .40 * swing
        elif slug in ('a_skip', 'power_skip'):
            y -= .145 * swing
        z = .001 + clearance * swing + .56 * flight * aerial
        foot_pitch = .26 - .33 * math.cos(q) + .73 * swing
        if slug in ('a_skip', 'b_skip', 'power_skip'):
            foot_pitch -= 1.00 * swing
        p.sole(side, sign * (.119 + .013 * swing), y, z, foot_pitch, yaw=sign * .075,
               pole=V(sign * .19, -.24 if slug == 'butt_kicks' else -.95, -.819 if slug == 'butt_kicks' else 0))
        gait_arm(p, side, sign, q + lead, swing_arm, reach, wide)
    return p


def lateral_gait(rig, slug, theta):
    carioca = slug == 'carioca'
    phase = theta + (0 if carioca else -.65)
    cross = math.cos(phase)
    drift = .15 * math.sin(phase)
    yaw = .37 * cross if carioca else .11 * cross
    p = Pose(rig, V(drift, .017 * math.sin(2*phase), .857 + .046 * cross*cross),
             .13 if carioca else .073, yaw, bank=.13 * cross, hip_twist=.45 * cross if carioca else .17 * cross,
             chest_twist=-.19 * cross, look=.058, neck_yaw=-yaw*.51)
    for side, sign in SIDES:
        q = phase + (0 if sign > 0 else math.pi)
        lift = max(0, math.cos(q)) ** 2
        if carioca:
            x = drift + sign * .19 - sign * .39 * lift
            y = -.105 * sign - .212 * math.sin(q + .35) * (lift + .23)
            z = .002 + .23 * lift
        else:
            x = drift + sign * (.22 + .20 * math.sin(q))
            y = -.042 * sign - .09 * lift
            z = .005 + .37 * lift
        p.sole(side, x, y, z, .32 * lift, yaw=yaw + sign * .13, pole=V(.16 * sign, -1, .03))
        shoulder = p.j['upperarm_' + side]
        p.hand(side, shoulder + V(sign * (.20 + .155 * lift), -.21 + .16 * math.sin(q), -.33 + .16 * lift),
               V(sign * .82, .39, -.46), palm=-Z, grip=.41)
    return p


def heel_toe_walk(rig, theta):
    phase = theta - .38
    p = Pose(rig, V(.024 * math.sin(phase), 0, .892 + .015 * math.cos(2*phase)),
             .057, bank=-.038 * math.sin(phase), chest_twist=.08 * math.cos(phase), look=.16)
    for side, sign in SIDES:
        q = phase + (0 if sign > 0 else math.pi)
        lift = max(0, -math.sin(q)) ** 2
        p.sole(side, sign * (.025 + .034 * lift), -.192 * math.cos(q), .003 + .083 * lift,
               -.32 * math.cos(q) + .07, yaw=sign * .027, pole=V(sign * .12, -1, 0))
        shoulder = p.j['upperarm_' + side]
        p.hand(side, shoulder + V(sign * .463, -.069 - .10 * math.cos(q), -.235 + .056 * math.sin(q)),
               V(sign * .23, .2, -1), V(sign, -.28, -.13), -Z, .07)
    return p


def unit_rows(x, y):
    x = x.unit()
    z = x.cross(y).unit()
    return x, z.cross(x), z


def hand_basis(j, side):
    knuckles = (j['middle_01_' + side] + j['ring_01_' + side]) * .5
    return hand_axes(knuckles - j['hand_' + side], j['index_01_' + side] - j['pinky_01_' + side])


def blend_frames(rig, a, b, weight):
    """Blend two frames bone by bone, so every segment keeps Manny's exact length."""
    ja, jb = a['joints'], b['joints']
    j = {'pelvis': mix(ja['pelvis'], jb['pelvis'], weight)}
    for name in rig.order[1:]:
        parent = rig.parents[name]
        da, db = (ja[name] - ja[parent]).unit(), (jb[name] - jb[parent]).unit()
        j[name] = j[parent] + mix(da, db, weight).unit() * rig.length[name]
    # Fingers move as one rigid hand shape (the second frame's), so the codec keeps them in its hand groups.
    for side, _ in SIDES:
        wrist = 'hand_' + side
        axes_a, axes_b = hand_basis(ja, side), hand_basis(jb, side)
        along = mix(axes_a[1], axes_b[1], weight)
        across = mix(axes_a[0], axes_b[0], weight)
        axes = matrix(hand_axes(along, across))
        for finger in FINGERS:
            for i in (1, 2, 3):
                name = f'{finger}_0{i}_{side}'
                j[name] = j[wrist] + rotate(axes, rotate(axes_b, jb[name] - jb[wrist]))
    ha, hb = a['headR'], b['headR']
    return dict(joints=j, headR=unit_rows(mix(ha[0], hb[0], weight), mix(ha[1], hb[1], weight)),
                footUpL=mix(a['footUpL'], b['footUpL'], weight).unit(),
                footUpR=mix(a['footUpR'], b['footUpR'], weight).unit(), propM=None)


def app_axes(v):
    # Gallery +X forward, +Y left becomes the app's -Y forward, +X left.
    return V(v[1], -v[0], v[2])


def load_cycle(rig, slug):
    source = json.loads(RECORDED[slug].read_text())
    frames = []
    for f in source['frames']:
        if source.get('axes') == 'app':
            frame = dict(joints={k: V(*v) for k, v in f['joints'].items()},
                         headR=unit_rows(V(*f['headR'][0]), V(*f['headR'][1])),
                         footUpL=V(*f['footUpL']).unit(), footUpR=V(*f['footUpR']).unit(), propM=None)
            assert set(frame['joints']) == set(rig.order)
            frames.append(blend_frames(rig, frame, frame, 1))
            continue
        head = [app_axes(row) for row in zip(*f['headR'])]
        head = unit_rows(*matrix(head)[:2])
        frame = dict(joints={k: app_axes(v) for k, v in f['joints'].items()}, headR=head,
                     footUpL=app_axes(f['footUpL']).unit(), footUpR=app_axes(f['footUpR']).unit(), propM=None)
        assert set(frame['joints']) == set(rig.order)
        assert rotate(head, FRONT).dot(FRONT) > .9
        # Rebuild on Manny's lengths (the source rounds to a micron).
        frames.append(blend_frames(rig, frame, frame, 1))
    return source['fps'], frames


def sprint_at(rig, cycle, u):
    """The Max stride at cycle fraction u, blended between neighbouring 60 fps frames."""
    f = (u % 1) * len(cycle)
    i = int(f)
    return blend_frames(rig, cycle[i % len(cycle)], cycle[(i + 1) % len(cycle)], f - i)


def place(frame, yaw, offset):
    r = rz(yaw)
    return dict(frame, joints={k: rotate(r, v) + offset for k, v in frame['joints'].items()},
                headR=mm(r, frame['headR']), footUpL=rotate(r, frame['footUpL']),
                footUpR=rotate(r, frame['footUpR']))


def shuttle(rig, theta):
    # One side-to-side turnaround loop, including a planted low reach at both ends.
    lateral = math.cos(theta)
    travel = -math.sin(theta)
    brake = lateral ** 6
    y = .06 * math.sin(2 * theta)
    hip = .868 - .317 * brake
    yaw = 1.13 * travel
    bank = .31 * travel + .24 * lateral * brake
    p = Pose(rig, V(.45 * lateral, y, hip), .19 + 1.31 * brake, yaw, bank=bank,
             chest_twist=-.14 * travel, look=.10 + .54 * brake, neck_yaw=-.28 * travel)
    stride_phase = theta * 2 - .65
    for side, sign in SIDES:
        q = stride_phase + (0 if sign > 0 else math.pi)
        swing = max(0, -math.sin(q)) ** 2 * (1 - brake)
        foot = V(sign * (.142 + .105 * brake), -.29 * math.cos(q) * (1 - brake) - .20 * (1 + lateral * sign) * brake, 0)
        foot = V(.45 * lateral, y, 0) + rotate(rz(yaw), foot)
        p.sole(side, foot.x, foot.y, .004 + .285 * swing, .39 * swing, yaw=yaw + sign * .14,
               pole=rotate(rz(yaw), FRONT + X * (.18 * sign)))
        weight = brake * (1 + sign * lateral) / 2
        shoulder = p.j['upperarm_' + side]
        pump = shoulder + rotate(rz(yaw), V(sign * .086, -.12 + .33 * math.cos(q),
                                           -.30 + .17 * max(0, -math.cos(q))))
        touch = V(.45 * lateral + .405 * sign, -.43 + y, .116)
        p.hand(side, mix(pump, touch, weight), V(sign * .45, .25, -.91),
               mix(FRONT, -Z, .40 * weight), -X * sign, .36)
    # Between the low touches the athlete runs with the Max sprint stride, turned to the travel line.
    run = 1 - smooth(brake * 1.35)
    # One stride per crossing. Slow it into the reach, then drive out of the turn.
    stride = sprint_at(rig, rig.cycles['sprint'][1], (2 * theta - .16 * math.sin(2 * theta)) / TAU + .12)
    # Blending the bent legs straightens the stance knee. Lift the hips
    # slightly through the push to keep the rolling toe on the floor.
    clearance = .004 + (.018 + .011 * math.sin(2 * theta)) * (4 * run * (1 - run))
    frame = blend_frames(rig, p.frame(), place(stride, yaw, V(.45 * lateral, y, 0)), run)
    frame['joints'] = {k: v + Z * clearance for k, v in frame['joints'].items()}
    return frame


def locomotion(rig, slug, theta):
    if slug == 'shuttle_sprint':
        return shuttle(rig, theta)
    if slug in GAITS:
        return sagittal_gait(rig, slug, theta)
    if slug in ('carioca', 'lateral_skip'):
        return lateral_gait(rig, slug, theta)
    if slug == 'heel_toe_walk':
        return heel_toe_walk(rig, theta)
    return quadruped(rig, slug, theta)


# The middle of a closed fist from the wrist: along the hand, and towards the palm.
FIST = (.068, .03)


def sled(rig, slug, theta):
    pull = slug.endswith('pull')
    tank = slug.startswith('tank')
    # A push walks forward and a pull walks backward, facing the sled: the same stride, played in reverse.
    phase = -theta - .70 if pull else theta + .65
    p = Pose(rig, V(.026 * math.sin(phase), (.028 if pull else .07) + .023 * math.cos(2 * phase),
                    (.734 if pull else .766) + .025 * math.sin(phase)**2),
             -.16 if pull else .96 if tank else 1.07, bank=.04 * math.sin(phase),
             hip_twist=.11 * math.sin(phase), chest_twist=-.025 * math.sin(phase), look=.11 if pull else .68)
    for side, sign in SIDES:
        q = phase + (0 if sign > 0 else math.pi)
        # The foot on the floor travels from front to back of a push. It lifts on the way to its next step.
        lift = max(0, -math.sin(q)) ** 2
        pitch, yaw = (.055 if pull else .61) + .35 * lift, sign * .12
        y = (.12 if pull else .24) - (.36 if pull else .38) * math.cos(q)
        if pull:
            # Behind the body only the ball of the foot is down. The heel comes down as the body passes over
            # it. The ball stays where a flat foot would have it.
            flat = p.shoe(side, pitch, yaw)[0]
            pitch += .62 * ((1 - math.cos(q)) / 2) ** 1.5
            y += (flat - p.shoe(side, pitch, yaw)[0]).y
        p.sole(side, sign * (.153 if tank else .132), y, .003 + .155 * lift, pitch, yaw=yaw,
               pole=V(sign * .16, -1, -.03))
    if pull:
        # A strap from the front of the sled ends in two handles. Straight arms carry on its line.
        shoulder, hook = V(.16, .095, 1.222), V(0, -1.02 if tank else -1., .2 if tank else .13)
        along = (hook - shoulder).unit()
        reach = .5 if tank else .535
        middle = V(0, hook.y - (.36 if tank else .34), 0)
        grip = shoulder + along * (reach + FIST[0])
        for side, sign in SIDES:
            line = V(sign * along.x, along.y, along.z)
            palm = V(-sign, 0, 0)
            wrist = V(sign * grip.x, grip.y, grip.z) - line * FIST[0] - palm * FIST[1]
            p.hand(side, wrist, V(sign * .35, .3, -1), line, palm, .95)
        return p, ('tank' if tank else 'sled', transform(rz(math.pi), middle), [grip.x, grip.z, grip.y - middle.y, 1.05])
    pole = V(.25 if tank else .22, -.89 if tank else -.92, .96 if tank else .9)
    for side, sign in SIDES:
        palm = V(-sign, 0, 0)
        wrist = V(sign * pole.x, pole.y, pole.z) - FRONT * FIST[0] - palm * FIST[1]
        p.hand(side, wrist, V(sign * .35, .3, -1), FRONT, palm, .95)
    return p, ('tank' if tank else 'sled', transform(rz(0), V(0, pole.y - .3, 0)), [0, 0, 0, pole.z + .16])


def strength(rig, slug, theta):
    if slug == 'aggressive_dribble':
        return dribble(rig, theta)
    if slug == 'nordic_curl':
        lower = wave(theta + .90)
        pitch = .06 + 1.20 * lower
        knee_y = -.355
        hip_center = V(0, knee_y, .057) + rotate(rx(pitch), Z) * (rig.length['calf_l'] + rig.length['calf_r']) * .5
        hip_offset = (rig.offset['thigh_l'] + rig.offset['thigh_r']) * .5
        root = hip_center - rotate(rx(pitch), hip_offset)
        p = Pose(rig, root, pitch, arch=-.035, look=pitch * .83)
        for side, sign in SIDES:
            direction = rotate(rx(pitch), -Z)
            knee = p.j['thigh_' + side] + direction * rig.length['calf_' + side]
            ankle = knee + V(0, .999, .0447).unit() * rig.length['foot_' + side]
            p.leg_points(side, knee, ankle, -3.04)
            shoulder = p.j['upperarm_' + side]
            wrist = mix(shoulder + V(-sign * .052, -.18, -.19),
                        V(sign * .197, knee_y - .86, .058), smooth((lower - .56) / .44))
            p.hand(side, wrist, V(sign * .7, .39, -1), FRONT, -Z, .17)
        return p
    kneeling = slug == 'tall_kneeling_pallof_hold'
    march = slug.endswith('march')
    side_shift = math.cos(theta)
    root = V(-.092 * side_shift if march else 0, .07 if kneeling else .008,
             .504 if kneeling else .869 if march else .842)
    p = Pose(rig, root, .087 if kneeling else .066, bank=.071 * side_shift if march else 0,
             chest_twist=.019 * math.sin(theta), look=.024)
    press = .97 if march or kneeling else wave(theta)
    mid = V(root.x, -.196 - .351 * press, root.z + .411 + .013 * math.sin(theta))
    for side, sign in SIDES:
        if kneeling:
            reach_knee_on_floor(p, side, sign * .06, -.90)
        else:
            lift = max(0, side_shift * sign) ** 2 if march else 0
            p.sole(side, sign * (.138 if march else .211), .017 - .355 * lift,
                   .002 + .421 * lift, -.29 * lift, yaw=sign * .10)
        p.hand(side, mid + V(sign * .067, sign * .012, sign * .019),
               V(sign * .70, .34, -.84), V(-sign * .69, -.53, .29), V(-sign, .03, -.22), .93)
    # Visible lateral resistance band anchored to a vertical post on the athlete's right (-X)
    anchor_x, anchor_y = -1.16, -.35
    anchor = V(anchor_x, anchor_y, mid.z)
    ax = (anchor - mid).unit()
    ay = Z.cross(ax).unit()
    az = ax.cross(ay).unit()
    # One dowel end sits right at the hands (mid); the far end stays anchored inside the post even during march sway
    p.prop = transform([V(ax.x, ay.x, az.x), V(ax.y, ay.y, az.y), V(ax.z, ay.z, az.z)], mid + ax * .64)
    post_h = 1.45 if kneeling else 1.85
    return p, ('wall', transform(rz(0), V(anchor_x - .02, anchor_y, 0)), [.04, .04, post_h, 0])


def dribble(rig, theta):
    t = theta + .22
    side = math.cos(t)
    air = side * side
    x = .403 * side
    ball = V(x, -.40 + .08 * air, .125 + .422 * air)
    p = Pose(rig, V(.107*side, .11, .671 + .032 * air), .43 + .08 * (1 - air),
             bank=.18 * side, hip_twist=.08 * side, chest_twist=.17 * side, look=.29)
    p.prop = transform(rz(0), ball - Z * .125)
    for name, sign in SIDES:
        p.sole(name, sign * .34, -.079 * sign, .002, yaw=sign * .18, pole=V(.26 * sign, -1, 0))
        active = max(0, sign * side) ** 2
        hover = V(sign * .49, -.157, .793)
        wrist = ball + V(.012 * sign, .073, .135)
        release = .34 + .66 * smooth((air - .18) / .50)
        p.hand(name, mix(hover, wrist, active * release), V(sign * .8, .10, -.58),
               V(-sign * .12, -.94, -.26), -Z, .10)
    return p


MAKERS = {
    'foam': foam_roll,
    'mobility': mobility,
    'locomotion': locomotion,
    'sled': sled,
    'strength': strength,
}


def camera(frames, azimuth, aspect, env, prop):
    a = math.radians(azimuth)
    right, direction = V(math.cos(a), math.sin(a), 0), V(math.sin(a), -math.cos(a), 0)
    points = [(p, .10) for f in frames for p in f['joints'].values()]
    for f in frames:
        points.append((f['joints']['head'] + rotate(f['headR'], Z) * .09, .13))
        points.extend((f['joints']['ball_' + side], .13) for side, _ in SIDES)
        if prop:
            m = f['propM']
            offsets = (
                (V(-.81, 0, .202), V(.81, 0, .202)) if prop == 'barbell'
                else (V(-.68, 0, 0), V(.68, 0, 0)) if prop == 'dowel'
                else (V(0, 0, .125),)
            )
            rad = .164 if prop == 'barbell' else .03 if prop == 'dowel' else .128
            points.extend((rotate([V(*row[:3]) for row in m[:3]], offset) + V(*(row[3] for row in m[:3])),
                           rad) for offset in offsets)
    if env:
        kind, m, dims = env
        r, v = [V(*row[:3]) for row in m[:3]], V(*(row[3] for row in m[:3]))
        if kind in ('box', 'wall'):
            points.extend((rotate(r, V(x, y, z)) + v, .045)
                          for x in (-dims[0], dims[0]) for y in (-dims[1], dims[1]) for z in (0, dims[2]))
        elif kind in ('sled', 'tank'):
            points.extend((rotate(r, V(x, y, z)) + v, .045)
                          for x in (-.27, .27) for y in (-.34, .32) for z in (0, dims[3] if y > 0 else .2))
        else:
            points.extend((rotate(r, V(x, 0, dims[1])) + v, dims[1]) for x in (-dims[0], dims[0]))
    lo = min(p.dot(right) - radius for p, radius in points)
    hi = max(p.dot(right) + radius for p, radius in points)
    top = max(p.z + radius for p, radius in points)
    ortho = max((hi - lo) * 1.12, (top + .13) * aspect * 1.07)
    return dict(right=right, dir=direction, up=Z, uc=(lo + hi) / 2, zc=(top - .08) / 2,
                ortho=ortho, aspect=aspect)


def make_clip(rig, slug, family, seconds, azimuth, aspect):
    # The shuttle stores fewer control poses. The periodic cubic curves are
    # evaluated at display refresh rate, including between the turnaround poses.
    fps = 16 if slug == 'shuttle_sprint' else FPS
    frames = []
    env = None
    if slug in RECORDED:
        # Its key frame is the front knee drive.
        fps, cycle = rig.cycles[slug]
        count = len(cycle)
        assert round(seconds * fps) == count
        drive = max(range(count), key=lambda i: cycle[i]['joints']['calf_l'].z)
        start = drive - round(KEY * count)
        frames = [cycle[(start + i) % count] for i in range(count)]
    else:
        count = round(seconds * fps)
        for i in range(count):
            theta = TAU * (i / count - KEY)
            made = MAKERS[family](rig, slug, theta)
            pose, env = made if isinstance(made, tuple) else (made, None)
            frames.append(pose if isinstance(pose, dict) else pose.frame())
    frames.append(frames[0])
    prop = {
        'shoulder_pass_through': 'dowel',
        'pallof_press': 'dowel',
        'pallof_press_march': 'dowel',
        'tall_kneeling_pallof_hold': 'dowel',
        'aggressive_dribble': 'medball',
    }.get(slug)
    consts = dict(clip=slug, fps=fps, prop=prop, camera=camera(frames, azimuth, aspect, env, prop))
    if env:
        consts.update(zip(('env', 'envM', 'envDims'), env))
    return dict(name=slug, consts=consts, frames=frames)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--out', type=Path, default=Path('/tmp/wf-swarm/gaps'))
    parser.add_argument('--only', nargs='+', help='Regenerate selected clips without changing the full mapping.')
    args = parser.parse_args()
    manifest = json.loads(MANIFEST.read_text())
    groups = manifest['groups']
    entries = [(slug, family, settings) for family, group in groups.items() for slug, settings in group.items()]
    slugs = {s for s, _, _ in entries}
    assert len(entries) == len(slugs) == 41
    seed = (ROOT / 'convex/seedData.ts').read_text()
    assert all(f"slug: '{s}'" in seed for s in slugs)
    if args.only and set(args.only) - slugs:
        parser.error('Unknown slugs: ' + ', '.join(sorted(set(args.only) - slugs)))
    measured = subprocess.check_output(['bun', '-e', DECODE_REFERENCE, manifest['reference']], cwd=ROOT)
    rig = Manny(json.loads(measured))
    rig.cycles = {slug: load_cycle(rig, slug) for slug in RECORDED
                  if not args.only or slug in args.only or (slug == 'sprint' and 'shuttle_sprint' in args.only)}
    selected = [make_clip(rig, slug, family, **settings) for slug, family, settings in entries
                if not args.only or slug in args.only]
    result = subprocess.run(['bun', '-e', ENCODE_AND_VERIFY, str(args.out.resolve())],
                            input=json.dumps(selected, allow_nan=False), text=True, cwd=ROOT,
                            stdout=subprocess.PIPE)
    if result.returncode:
        raise SystemExit(result.returncode)
    rows = json.loads(result.stdout)
    if not args.only:
        assert len(rows) == len(entries)
        mapping = {slug: {'clip': slug, 'keyPhase': KEY} for slug in sorted(slugs)}
        (args.out / 'mapping.json').write_text(json.dumps(mapping, indent=2) + '\n')
    print(json.dumps(rows))


if __name__ == '__main__':
    main()
