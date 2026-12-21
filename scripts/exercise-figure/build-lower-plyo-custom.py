#!/usr/bin/env python3
"""Build lower-body WFM assets from the shipped Manny reference using analytic IK.

Run with Python 3 and Bun from this worktree. The manifest sets the sample count,
timing, framing, and slug aliases. No FBX inputs are read.
"""

import argparse
import json
import math
from pathlib import Path
import subprocess
from typing import NamedTuple

ROOT = Path(__file__).resolve().parents[2]
MANIFEST = Path(__file__).with_name('manifest-lower-plyo-custom.json')
KEY = .35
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
const rigidTrunks = ['broad_jump', 'consecutive_broad_jumps', 'depth_jump', 'drop_landing', 'deceleration_skater_jump', 'squat_thrust']
const trunk = [
  'spine_01', 'spine_02', 'spine_03', 'spine_04', 'spine_05', 'neck_01',
  'thigh_l', 'thigh_r', 'clavicle_l', 'clavicle_r', 'upperarm_l', 'upperarm_r',
]
function addGroup(plan, anchor, members) {
  const group = plan.groups.length
  plan.groups.push({ anchor, members })
  for (const joint of members) plan.modes[joint] = { mode: MODE.RIGID, group }
}
for (const clip of clips) {
  const { name, frames } = clip
  let best
  const plan = defaultPlan(clip)
  // A shared hand group bypasses Manny's fixed-length forearm track on the second arm.
  if (plan.groups[0]?.members.includes('hand_r')) {
    plan.groups = []
    plan.modes.hand_r = { mode: MODE.DIR }
    for (const side of ['l', 'r']) addGroup(plan, 'hand_' + side, fingerJoints(side))
  }
  // These clips rotate their fixed torso geometry as a single piece.
  if (rigidTrunks.includes(name)) addGroup(plan, 'pelvis', trunk)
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
    if (player.motion.loopFrames !== frames.length - 1) throw Error(name + ': repeated endpoint was not trimmed')
    sampleMotion(player.motion, player.period * (1 - 1e-9), sample)
    for (const j of JOINT_ORDER) {
      loopSeamMm = Math.max(loopSeamMm, 1000 * norm(sub(start[j], sample.joints[j])))
    }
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
    const report = { clip: name, frames: frames.length, bytes: bytes.length, maxJointMm, loopSeamMm, minSoleZMm, maxBoneDriftMm }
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


def body_rotation(pitch, bank, twist):
    return mm(mm(ry(bank), rx(pitch)), rz(twist))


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
    def __init__(self, rig, root, pitch=0, bank=0, hip_twist=0, chest_twist=0, arch=0, look=None):
        self.rig = rig
        self.j = {'pelvis': root}
        self.up = {}
        hips = body_rotation(pitch, bank, hip_twist)
        chest = body_rotation(pitch - .05 + arch, bank, chest_twist)
        self.head = body_rotation(pitch - .05 + arch if look is None else look,
                                  bank, chest_twist * .7)
        parent = root
        for i, alignment in enumerate((-.11, .05, .09, .02, -.06, -.09), 1):
            name = f'spine_0{i}' if i <= 5 else 'neck_01'
            flex = arch * (1 - 1.9 * (i - 1) / 5)
            orient = body_rotation(pitch + alignment + flex, bank,
                                   mix(hip_twist, chest_twist, (i - 1) / 5))
            parent = parent + rotate(orient, Z) * rig.length[name]
            self.j[name] = parent
        for name in ('neck_02', 'head'):
            direction = rotate(self.head, V(0, -.11, 1).unit())
            parent = parent + direction * rig.length[name]
            self.j[name] = parent
        for side, _ in SIDES:
            for joint, parent_name, rotation in (
                ('thigh_', 'pelvis', hips),
                ('clavicle_', 'spine_05', chest),
                ('upperarm_', 'clavicle_' + side, chest),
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
        palm = FRONT if palm is None else palm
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

    def shoe(self, side, pitch=0, yaw=0):
        rotation = mm(rz(yaw), rx(pitch))
        return rotate(rotation, self.rig.shoe[side]), rotate(rotation, Z)

    def sole(self, side, x, y, z, pitch, yaw, pole):
        offset, up = self.shoe(side, pitch, yaw)
        # Lift the toe in a heel strike while keeping the heel close to the floor.
        heel = max(0, -math.sin(pitch) * .16)
        target = V(x, y, z + heel - offset.z + BALL_TO_SOLE * up.z)
        hip = self.j['thigh_' + side]
        knee, ankle = ik(hip, target, pole, self.rig.length['calf_' + side],
                         self.rig.length['foot_' + side])
        self.leg_points(side, knee, ankle, pitch, yaw)

    def leg_points(self, side, knee, ankle, pitch, yaw):
        self.j['calf_' + side] = knee
        self.j['foot_' + side] = ankle
        offset, up = self.shoe(side, pitch, yaw)
        self.j['ball_' + side] = ankle + offset
        self.up[side] = up

    def frame(self):
        assert set(self.j) == set(self.rig.order)
        for name, length in self.rig.length.items():
            assert abs((self.j[name] - self.j[self.rig.parents[name]]).length() - length) < 1e-8, name
        return dict(joints=self.j, headR=self.head, footUpL=self.up['l'],
                    footUpR=self.up['r'], propM=None)


def track(t, *keys):
    """Interpolate a keyed channel, retaining explicit holds and planted contacts."""
    for (a, x), (b, y) in zip(keys, keys[1:]):
        if t <= b:
            return mix(x, y, smooth((t - a) / (b - a)))
    return keys[-1][1]


def step(t, first, last, start, end, clearance):
    u = clamp((t - first) / (last - first), 0, 1)
    return mix(start, end, smooth(u)) + Z * (clearance * math.sin(math.pi * u) ** 2)


def stance(p, side, foot, pitch=0, toe_out=.12, knee_out=.16):
    sign = 1 if side == 'l' else -1
    p.sole(side, *foot, pitch, yaw=sign * toe_out, pole=V(sign * knee_out, -1, 0))


def arm(p, side, upper, bend, spread=.075, wrist_in=.14):
    """Upper-arm angle from vertical, with forward elbow flexion."""
    sign = 1 if side == 'l' else -1
    upper_dir = V(sign * spread, -math.sin(upper), -math.cos(upper)).unit()
    lower = upper + bend
    lower_dir = V(-sign * wrist_in, -math.sin(lower), -math.cos(lower)).unit()
    elbow = p.j['upperarm_' + side] + upper_dir * p.rig.length['lowerarm_' + side]
    wrist = elbow + lower_dir * p.rig.length['hand_' + side]
    p.arm_points(side, elbow, wrist, palm=-X * sign, grip=.42)


def box(x, y, width, depth, height):
    return 'box', transform(rz(0), V(x, y, 0)), [width / 2, depth / 2, height, .018]


def walking_lunge(rig, t):
    # Two forward steps with alternating heel strikes, followed by a short walk back to start.
    time = t * 3
    stride = .60
    left = V(.135, 0, .004)
    right = V(-.135, 0, .004)
    lunge = bank = 0
    pitches = {'l': 0, 'r': 0}
    if time < 1.84:
        second = time >= .92
        q = (time % .92) / .92
        lead = -1 if second else 1
        lunge = track(q, (0, 0), (.26, .11), (.60, 1), (.69, .96), (1, 0))
        bank = .035 * lead * lunge
        if not second:
            left = step(q, .015, .30, left, V(left.x, -stride, left.z), .085)
            pitches['l'] = track(q, (0, 0), (.25, -.24), (.32, -.18), (.43, 0))
        else:
            left = V(left.x, -stride, left.z)
            right = step(q, .015, .30, right, V(right.x, -2 * stride, right.z), .105)
            pitches['r'] = track(q, (0, 0), (.25, -.23), (.32, -.16), (.43, 0))
        trail = 'l' if second else 'r'
        pitches[trail] += .60 * lunge
        y = track(q, (0, -.50 * stride if second else 0),
                  (.30, -.90 * stride if second else -.23 * stride),
                  (.67, -1.52 * stride if second else -.56 * stride),
                  (1, -1.50 * stride if second else -.50 * stride))
    else:
        q = (time - 1.84) / 1.16
        left = step(q, .16, .48, V(left.x, -stride, left.z), left, .064)
        right = step(q, 0, .23, V(right.x, -2 * stride, right.z), V(right.x, -.72, right.z), .079)
        right = step(q, .46, .78, right, V(right.x, -.22, right.z), .067)
        right = step(q, .82, 1, right, V(right.x, 0, right.z), .044)
        y = (left.y + right.y) * .5
    p = Pose(rig, V(bank, y + .065 * lunge, .925 - .353 * lunge),
             .085 + .15 * lunge, bank=bank, look=.09)
    for side, sign in SIDES:
        jump_sole(p, side, left if sign > 0 else right, pitches[side], toe_out=.05)
        p.hand(side, p.j['thigh_' + side] + V(sign * .265, -.026, .063),
               V(sign * .8, .7, .15), V(sign * -.07, -.72, -.62), -X * sign, .28)
    return p


def lateral_lunge(rig, t):
    q = t
    stride = track(q, (0, 0), (.08, 0), (.26, 1), (.72, 1), (.94, 0))
    lower = track(q, (0, 0), (.25, .24), (.46, 1), (.56, 1), (.76, .25), (.97, 0))
    p = Pose(rig, V(.45 * lower + .10 * stride, .035 + .195 * lower, .943 - .338 * lower),
             .10 + .46 * lower, bank=.08 * lower, look=.12 + .15 * lower)
    for side, sign in SIDES:
        inner = V(sign * .162, .02, .002)
        outer = V(.665, -.055, .002)
        if sign > 0:
            move = step(q, .08, .26, inner, outer, .062) if q < .72 else step(q, .72, .94, outer, inner, .071)
        else:
            move = inner
        stance(p, side, move, toe_out=.15 + .14 * lower)
        arm(p, side, .11 + .42 * lower, .28 + .84 * lower)
    return p


def alternating_lunge_jump(rig, t):
    lead = 1 if t < .5 else -1
    q = (2 * t) % 1
    u = clamp((q - .22) / .48, 0, 1)
    air = 4 * u * (1 - u)
    split = lead * (1 - 2 * smooth(u))
    base = track(q, (0, .56), (.09, .65), (.22, .85), (.70, .77), (.90, .55), (1, .56))
    p = Pose(rig, V(.032 * split, -.025, base + .24 * air),
             .13 + .04 * (1 - air), hip_twist=-.14 * split, chest_twist=.16 * split, look=.10)
    for side, sign in SIDES:
        frontness = split * sign
        y = -.067 - .410 * frontness
        pitch = .74 * max(0, -frontness) + .17 * air
        stance(p, side, V(sign * .132, y, .003 + (.28 + .08 * frontness) * air), pitch, .07)
        arm(p, side, -.59 * frontness + .18 * air, .65 + .65 * air)
    return p


def assisted_squat(rig, t):
    q = t
    depth = track(q, (0, 0), (.12, 0), (.49, 1), (.59, 1), (.90, 0), (1, 0))
    p = Pose(rig, V(0, .020 + .125 * depth, .945 - .433 * depth),
             .055 + .17 * depth, look=.08)
    bar_y, bar_z = -.379, 1.135
    for side, sign in SIDES:
        stance(p, side, V(sign * .225, .002, .002), toe_out=.22, knee_out=.27)
        wrist = V(sign * .255, bar_y + .071, bar_z + .018)
        p.hand(side, wrist, V(sign * .53, .16, -1), FRONT, -Z, .98)
    return p, ('lowbar', transform(rz(0), V(0, bar_y, 0)), [.48, bar_z, .022, .027])


def single_leg_hip_thrust(rig, t):
    lift = track(t, (0, 0), (.12, 0), (.47, 1), (.60, 1), (.92, 0))
    pitch = mix(-.83, -1.53, lift)
    p = Pose(rig, ZERO, pitch, arch=.035, look=mix(-.55, -1.04, lift))
    # Keep the upper back fixed on the front edge of the bench during the hinge.
    anchor = V(0, .066, .505)
    delta = anchor - p.j['spine_05']
    p.j = {j: point + delta for j, point in p.j.items()}
    stance(p, 'l', V(.139, -.819, .003), toe_out=.067)
    side = 'r'
    hip = p.j['thigh_r']
    direction = V(-.026, -1, mix(.15, .028, lift)).unit()
    knee = hip + direction * rig.length['calf_r']
    ankle = knee + V(-.018, -1, mix(.18, .050, lift)).unit() * rig.length['foot_r']
    p.leg_points(side, knee, ankle, pitch=-1.08, yaw=-.065)
    for side, sign in SIDES:
        shoulder = p.j['upperarm_' + side]
        wrist = shoulder + V(sign * .18, -.30, -.078)
        p.hand(side, wrist, V(sign * .91, -.11, -.47), FRONT, -Z, .32)
    return p, ('bench', transform(rz(0), V(0, .241, 0)), [.49, .22, .42, .055])


GRAVITY = 9.81


def air_height(seconds, duration):
    return .5 * GRAVITY * seconds * (duration - seconds)


def jump_sole(p, side, foot, pitch=0, toe_out=.10):
    # Keep the shoe's forward edge above the support plane during a toe-off.
    stance(p, side, foot + Z * (.074 * max(0, math.sin(pitch))), pitch, toe_out)


def pogo_hops(rig, t):
    contact, flight = .12, .34
    time = (t * 3 % 1) * (contact + flight)
    a = clamp(time - contact, 0, flight)
    arc = air_height(a, flight)
    spring = math.sin(math.pi * min(time / contact, 1))
    toes = .49 - .42 * spring - .16 * math.sin(math.pi * a / flight)
    p = Pose(rig, V(0, .008 + .018 * spring, .975 - .062 * spring + arc), .066 + .035 * spring,
             look=.065)
    for side, sign in SIDES:
        jump_sole(p, side, V(sign * .126, .016, .004 + arc), toes)
        arm(p, side, .13 + 1.5 * arc - .18 * spring, 1.49 - .23 * spring)
    return p


def bound_pose(rig, y, z, foot_y, foot_z, tilt, swing, toes, arm_bend):
    p = Pose(rig, V(0, y, z), tilt, look=.075 + .43 * tilt)
    for side, sign in SIDES:
        jump_sole(p, side, V(sign * .152, foot_y, foot_z + .004), toes)
        arm(p, side, swing, arm_bend, spread=.31, wrist_in=-.11)
    return p


def load_bound(rig, time, origin, duration, reactive=False):
    # Load over the fixed stance, then extend over the last 180 ms (90 ms between bounds).
    q = time / duration
    return bound_pose(
        rig,
        origin + track(q, (0, .115 if reactive else .015), (.55, .145), (1, -.094)),
        track(q, (0, .889 if reactive else .937), (.55, .716 if reactive else .650), (1, .974)),
        origin, 0,
        track(q, (0, .36 if reactive else .085), (.55, .61), (1, .235)),
        track(q, (0, .78 if reactive else .07), (.51, -.64), (1, 1.16)),
        track(q, (0, -.10 if reactive else 0), (.64, 0), (1, .62)),
        track(q, (0, .71 if reactive else .43), (.55, .37), (1, .66)),
    )


def fly_bound(rig, time, origin, distance, duration):
    u = time / duration
    arc = air_height(time, duration)
    tuck = math.sin(math.pi * u)
    foot_y = origin - distance * smooth(u) - .13 * tuck
    return bound_pose(
        rig, origin - .094 - (distance - .209) * u, .974 - .085 * u + arc,
        foot_y, arc + .122 * tuck,
        track(u, (0, .235), (.53, .31), (1, .36)),
        track(u, (0, 1.16), (.25, 1.37), (1, .78)),
        track(u, (0, .62), (.42, .23), (1, -.10)),
        track(u, (0, .66), (.53, .82), (1, .71)),
    )


def stick_bound(rig, time, origin):
    return bound_pose(
        rig, origin + track(time, (0, .115), (.16, .035), (.34, .066)),
        track(time, (0, .889), (.16, .655), (.34, .672)), origin, 0,
        track(time, (0, .36), (.16, .63), (.34, .55)),
        track(time, (0, .78), (.16, .58), (.34, .41)),
        track(time, (0, -.10), (.12, 0)), track(time, (0, .71), (.34, .43)),
    )


def walk_back(rig, q, distance):
    """Alternating recovery steps with a planted support foot."""
    left = V(.152, -distance, .004)
    right = V(-.152, -distance, .004)
    for a, b, foot, y in ((.11, .30, 'l', -.65 * distance), (.29, .49, 'r', -.45 * distance),
                          (.48, .69, 'l', -.18 * distance), (.68, .86, 'r', 0),
                          (.84, .99, 'l', 0)):
        if foot == 'l':
            left = step(q, a, b, left, V(left.x, y, left.z), .070)
        else:
            right = step(q, a, b, right, V(right.x, y, right.z), .067)
    z = track(q, (0, .672), (.16, .88), (.27, .928), (.96, .932), (1, .937))
    tilt = track(q, (0, .55), (.20, .17), (.75, .10), (1, .085))
    swing = track(q, (0, .41), (.22, .10), (1, .07))
    offset = track(q, (0, .066), (.20, .026), (1, .015))
    p = Pose(rig, V(0, (left.y + right.y) * .5 + offset, z), tilt, look=.075 + .43 * tilt)
    for side, sign in SIDES:
        jump_sole(p, side, left if sign > 0 else right)
        arm(p, side, swing + sign * (left.y - right.y) * .67, .43, spread=.31, wrist_in=-.11)
    return p


def broad_jump(rig, t):
    time = t * 2.6
    if time < .40:
        return load_bound(rig, time, 0, .40)
    if time < .82:
        return fly_bound(rig, time - .40, 0, 1.06, .42)
    if time < 1.16:
        return stick_bound(rig, time - .82, -1.06)
    return walk_back(rig, (time - 1.16) / 1.44, 1.06)


def consecutive_broad_jumps(rig, t):
    time = t * 2.8
    if time < .36:
        return load_bound(rig, time, 0, .36)
    if time < .72:
        return fly_bound(rig, time - .36, 0, .74, .36)
    if time < .90:
        return load_bound(rig, time - .72, -.74, .18, reactive=True)
    if time < 1.26:
        return fly_bound(rig, time - .90, -.74, .74, .36)
    if time < 1.60:
        return stick_bound(rig, time - 1.26, -1.48)
    return walk_back(rig, (time - 1.60) / 1.20, 1.48)


def platform_step(q, home, top):
    """Foot clears the vertical face before it travels across the box edge."""
    lift = V(home.x, home.y, top.z + .052)
    over = V(top.x, top.y, top.z + .040)
    return track(q, (0, home), (.39, lift), (.77, over), (1, top))


def depth_jump(rig, t):
    height, rebound = .40, .40
    fall = math.sqrt(2 * height / GRAVITY)
    drop, contact = .38, .38 + fall
    jump, land = contact + .16, contact + .16 + rebound
    time = t * 3.2
    top = V(.145, .082, height + .006)
    floor = V(.145, -.45, .006)
    if time < drop:
        # Step to the edge on one leg, then let both feet clear the lip before the drop.
        left = step(time, .04, .27, top, V(top.x, -.154, top.z), .049)
        right = step(time, .14, drop, top, V(top.x, -.145, top.z), .068)
        y = track(time, (0, .09), (.14, .072), (drop, -.174))
        z = track(time, (0, 1.337), (.15, 1.30), (drop, 1.298))
        tilt, swing, toes = .09 + .08 * time / drop, .10 - .63 * smooth(time / drop), 0
    elif time < contact:
        a = time - drop
        u = a / fall
        left = V(top.x, mix(-.154, floor.y, u), top.z - .5 * GRAVITY * a * a)
        right = V(top.x, mix(-.145, floor.y, u), left.z)
        y, z = mix(-.174, -.404, u), 1.298 - .5 * GRAVITY * a * a
        tilt, swing, toes = mix(.17, .28, u), mix(-.53, -.72, u), .05 * math.sin(math.pi * u)
    elif time < jump:
        q = (time - contact) / .16
        left = right = floor
        y = track(q, (0, -.404), (.53, -.385), (1, -.46))
        z = track(q, (0, .898), (.53, .735), (1, .972))
        tilt = track(q, (0, .28), (.53, .49), (1, .14))
        swing = track(q, (0, -.72), (.32, -.53), (1, 1.23))
        toes = .56 * smooth((q - .52) / .48)
    elif time < land:
        a = time - jump
        u = a / rebound
        h = air_height(a, rebound)
        left = right = floor + Z * (h + .098 * math.sin(math.pi * u))
        y, z = -.46, .972 - .079 * u + h
        tilt, swing = mix(.14, .27, u), track(u, (0, 1.23), (.34, 1.49), (1, .64))
        toes = .56 * (1 - smooth(u))
    else:
        a = time - land
        left = step(a, .35, .57, floor, V(top.x, -.275, floor.z), .047)
        right = step(a, .53, .76, floor, V(top.x, -.276, floor.z), .052)
        left = platform_step(clamp((a - .72) / .46, 0, 1), left, top)
        right = platform_step(clamp((a - 1.13) / .53, 0, 1), right, top)
        y = track(a, (0, -.46), (.21, -.426), (.70, -.256), (1.12, -.225), (1.44, .05), (1.72, .09))
        z = track(a, (0, .893), (.17, .731), (.45, .916), (1.07, .927), (1.45, 1.325), (1.72, 1.337))
        tilt = track(a, (0, .27), (.17, .53), (.46, .14), (1.16, .25), (1.72, .09))
        swing = track(a, (0, .64), (.19, .47), (.47, .24), (1.72, .10))
        toes = 0
    p = Pose(rig, V(0, y, z), tilt, look=.075 + .36 * tilt)
    for side, sign in SIDES:
        foot = left if sign > 0 else right
        jump_sole(p, side, V(sign * foot.x, foot.y, foot.z), toes)
        arm(p, side, swing + sign * .45 * (left.z - right.z),
            .48 + .28 * math.sin(math.pi * clamp((time - jump) / rebound, 0, 1)),
            spread=.32, wrist_in=-.12)
    return p, box(0, .17, .62, .56, height)


DROP_HEIGHT = .30
DROP_STEP, DROP_ABSORB, DROP_STICK, DROP_STAND, DROP_RESET = .38, .22, 2.0, .45, 1.72
DROP_FALL = math.sqrt(2 * DROP_HEIGHT / GRAVITY)
DROP_SECONDS = DROP_STEP + DROP_FALL + DROP_ABSORB + DROP_STICK + DROP_STAND + DROP_RESET
# Quarter-squat stick (seedData: "land on both feet at once in a quarter squat. Stick it for 2 seconds").
DROP_STICK_Z, DROP_STICK_Y, DROP_STICK_TILT, DROP_STICK_ARMS = .875, -.38, .36, .62


def drop_landing(rig, t):
    """Step off a 30 cm box (the top of the seed's 15-30 cm range), land on both feet at once in a
    quarter squat, stick it for 2 s with no rebound, stand, and step back up onto the box.

    The step-off and the backward step-up reuse depth_jump's contacts (the same box, edge and
    floor marks); only the rebound is replaced by the stick.
    """
    height = DROP_HEIGHT
    stand_z = .937
    fall = DROP_FALL
    contact = DROP_STEP + fall
    settled = contact + DROP_ABSORB
    stuck = settled + DROP_STICK
    up = stuck + DROP_STAND
    time = t * DROP_SECONDS
    top = V(.145, .082, height + .006)
    floor = V(.145, -.45, .006)
    arm_bend = .48
    if time < DROP_STEP:
        # Step to the edge on one leg, then let both feet clear the lip before the drop.
        left = step(time, .04, .27, top, V(top.x, -.154, top.z), .049)
        right = step(time, .14, DROP_STEP, top, V(top.x, -.145, top.z), .068)
        y = track(time, (0, .09), (.14, .072), (DROP_STEP, -.174))
        z = track(time, (0, stand_z + height), (.15, stand_z + height - .037),
                  (DROP_STEP, stand_z + height - .039))
        tilt, swing, toes = .09 + .08 * time / DROP_STEP, .10 - .40 * smooth(time / DROP_STEP), 0
    elif time < contact:
        # Both feet fall together: a step, not a jump, so no rise and no tuck.
        a = time - DROP_STEP
        u = a / fall
        left = V(top.x, mix(-.154, floor.y, smooth(u)), top.z - .5 * GRAVITY * a * a)
        right = V(top.x, mix(-.145, floor.y, smooth(u)), left.z)
        y = mix(-.174, -.404, smooth(u))
        z = stand_z + height - .039 - .5 * GRAVITY * a * a
        tilt, swing, toes = mix(.17, .24, u), mix(-.30, -.10, u), 0
    elif time < stuck:
        # Absorb through hips, knees and ankles in about 0.2 s, then hold still: no rebound.
        q = clamp((time - contact) / DROP_ABSORB, 0, 1)
        e = 1 - (1 - q) ** 2
        left = right = floor
        y = mix(-.404, DROP_STICK_Y, e)
        z = mix(stand_z - .039, DROP_STICK_Z, e)
        tilt = mix(.24, DROP_STICK_TILT, e)
        swing = mix(-.10, DROP_STICK_ARMS, e)
        toes = 0
    elif time < up:
        q = (time - stuck) / DROP_STAND
        left = right = floor
        y = track(q, (0, DROP_STICK_Y), (1, -.43))
        z = track(q, (0, DROP_STICK_Z), (1, stand_z))
        tilt = track(q, (0, DROP_STICK_TILT), (1, .12))
        swing = track(q, (0, DROP_STICK_ARMS), (1, .12))
        toes = 0
    else:
        # Walk back to the box and step up backwards, as depth_jump does after its landing.
        a = time - up
        left = step(a, .15, .37, floor, V(top.x, -.275, floor.z), .047)
        right = step(a, .33, .56, floor, V(top.x, -.276, floor.z), .052)
        left = platform_step(clamp((a - .62) / .46, 0, 1), left, top)
        right = platform_step(clamp((a - 1.03) / .53, 0, 1), right, top)
        y = track(a, (0, -.43), (.50, -.256), (1.02, -.225), (1.40, .05), (DROP_RESET, .09))
        z = track(a, (0, stand_z), (.25, stand_z - .012), (.97, stand_z - .010),
                  (1.40, stand_z + height - .012), (DROP_RESET, stand_z + height))
        tilt = track(a, (0, .12), (.30, .14), (1.06, .25), (DROP_RESET, .09))
        swing = track(a, (0, .12), (.40, .14), (DROP_RESET, .10))
        toes = 0
    p = Pose(rig, V(0, y, z), tilt, look=.075 + .36 * tilt)
    for side, sign in SIDES:
        foot = left if sign > 0 else right
        jump_sole(p, side, V(sign * foot.x, foot.y, foot.z), toes)
        arm(p, side, swing + sign * .45 * (left.z - right.z), arm_bend + .25 * max(0, swing),
            spread=.30, wrist_in=-.10)
    return p, box(0, .17, .62, .56, height)


# One landing per half loop, timed in seconds from the manifest's frame count and rate.
SKATER = json.loads(MANIFEST.read_text())['clips']['deceleration_skater_jump']
SKATER_HALF = (SKATER['frames'] - 1) / SKATER['fps'] / 2


def deceleration_skater_jump(rig, t):
    direction = 1 if t < .5 else -1
    time = (2 * t % 1) * SKATER_HALF
    takeoff, flight = .25, .35
    u = clamp((time - takeoff) / flight, 0, 1)
    a = u * flight
    air = air_height(a, flight)
    switch = smooth(u)
    lead = direction * (2 * switch - 1)
    # Reach flight speed through the push, then brake over the planted shoe.
    # The pelvis travels at constant lateral speed between the two contacts.
    reach, balance = .37, .53
    brake = (balance - reach) * flight / reach
    travel = reach * (2 * u - 1)
    if time < takeoff:
        q = time / takeoff
        z = track(q, (0, .67), (.32, .62), (1, .879))
        hinge = track(q, (0, .55), (.39, .66), (1, .26))
        travel = -balance + (balance - reach) * max(0, 1 - (takeoff - time) / brake) ** 2
    elif time < takeoff + flight:
        z = mix(.879, .832, u) + air
        hinge = mix(.26, .38, u)
    else:
        stun = time - takeoff - flight
        travel = balance - (balance - reach) * max(0, 1 - stun / brake) ** 2
        z = track(stun, (0, .832), (.176, .647), (.40, .67))
        hinge = track(stun, (0, .38), (.176, .61), (.40, .55))
    # Start the arm exchange with the push. Reach furthest in flight, then
    # lower the forward hand toward the landing knee as the hips settle.
    drive = smooth(time / .54)
    extension = smooth(time / .42) - smooth((time - .42) / .38)
    sweep = direction * (2 * drive - 1)
    p = Pose(rig, V(direction * travel, .071 + .125 * hinge, z), hinge, bank=.09 * sweep, look=.18)
    for side, sign in SIDES:
        # Fold the trailing leg behind the hips, keeping the support shoe fixed.
        support = (1 + sign * lead) / 2
        fx = mix(direction * travel + sign * .17, sign * .57, support)
        fy = mix(.46 - .12 * extension, -.037, support)
        fz = .004 + air + .125 * (1 - support)
        jump_sole(p, side, V(fx, fy, fz), .42 * (1 - support), toe_out=.10)
        back = (1 + sign * sweep) / 2
        arm(p, side, .33 - 1.30 * back + .40 * extension * (1 - back),
            .76 - .25 * back + .26 * extension,
            spread=-.12 + .72 * back, wrist_in=.95 - 1.24 * back)
    return p


def lateral_shuffle(rig, t):
    # Lead foot reaches, trailing foot closes, then reverse without crossing the feet.
    q = t
    start_l, start_r = V(-.215, -.018, .002), V(-.555, .042, .002)
    mid_l, mid_r = V(.215, -.018, .002), V(-.125, .042, .002)
    end_l, end_r = V(.555, -.018, .002), V(.215, .042, .002)
    if q < .50:
        left = step(q, .012, .135, start_l, mid_l, .080) if q < .255 else step(q, .255, .374, mid_l, end_l, .066)
        right = step(q, .120, .250, start_r, mid_r, .064) if q < .37 else step(q, .37, .496, mid_r, end_r, .070)
    else:
        right = step(q, .510, .629, end_r, mid_r, .078) if q < .745 else step(q, .745, .866, mid_r, start_r, .078)
        left = step(q, .616, .746, end_l, mid_l, .067) if q < .856 else step(q, .856, .99, mid_l, start_l, .066)
    center = (left.x + right.x) / 2
    cadence = math.sin(math.tau * 4 * (q + .045))
    drive = math.sin(math.tau * q)
    p = Pose(rig, V(center + .046 * drive, .115, .745 + .027 * cadence),
             .37, bank=.12 * drive, chest_twist=.13 * drive, look=.15)
    for side, sign in SIDES:
        stance(p, side, left if sign > 0 else right, .08 * (1 + sign * cadence), .16, .24)
        arm(p, side, .24 + sign * .20 * drive, 1.23 + sign * .16 * cadence, spread=.20)
    return p


def lateral_step_up_clean(rig, t):
    height = .325
    home_l, home_r = V(-.338, -.055, .003), V(-.630, .035, .003)
    top_l, top_r = V(.158, -.055, height + .003), V(-.102, .035, height + .003)
    left = step(t, .07, .29, home_l, top_l, .195) if t < .73 else step(t, .73, .97, top_l, home_l, .194)
    right = step(t, .30, .50, home_r, top_r, .174) if t < .57 else step(t, .57, .75, top_r, home_r, .172)
    x = track(t, (0, -.49), (.11, -.52), (.30, -.278), (.49, .023), (.57, .023),
              (.76, -.38), (.97, -.49))
    z = track(t, (0, .940), (.12, .875), (.28, .854), (.51, 1.257), (.57, 1.257),
              (.77, .865), (.98, .940))
    tilt = track(t, (0, .09), (.29, .27), (.51, .10), (.57, .10), (.76, .24), (1, .09))
    p = Pose(rig, V(x, .028, z), tilt, bank=.11 * math.sin(math.tau * t), look=.12)
    for side, sign in SIDES:
        stance(p, side, left if sign > 0 else right, toe_out=.11, knee_out=.17)
        arm(p, side, .27 - .16 * sign * math.sin(math.tau * t), .37 + .66 * tilt)
    return p, box(.098, .03, .65, .57, height)


def single_leg_squat_box_clean(rig, t):
    height = .425
    depth = track(t, (0, 0), (.10, 0), (.46, 1), (.58, 1), (.91, 0))
    p = Pose(rig, V(.131, .025 + .229 * depth, .941 - .414 * depth),
             .10 + .48 * depth, bank=.035, look=.12 + .14 * depth)
    stance(p, 'l', V(.157, -.022, .002), toe_out=.094, knee_out=.21)
    hip = p.j['thigh_r']
    direction = V(-.09, mix(-.37, -1, depth), mix(-.93, .035, depth)).unit()
    knee = hip + direction * rig.length['calf_r']
    ankle = knee + direction * rig.length['foot_r']
    p.leg_points('r', knee, ankle, pitch=mix(-.16, -1.04, depth), yaw=-.093)
    for side, _ in SIDES:
        arm(p, side, .63 + .81 * depth, .50 + .33 * depth)
    return p, box(.085, .435, .62, .35, height)


def assisted_pistol_squat(rig, t):
    depth = track(t, (0, 0), (.10, 0), (.46, 1), (.58, 1), (.91, 0), (1, 0))
    p = Pose(rig, V(.09, .025 + .145 * depth, .941 - .455 * depth),
             .08 + .22 * depth, bank=.03, look=.10 + .10 * depth)
    stance(p, 'l', V(.115, .020, .002), toe_out=.10, knee_out=.20)
    hip = p.j['thigh_r']
    direction = V(-.08, mix(-.28, -1, depth), mix(-.95, .04, depth)).unit()
    knee = hip + direction * rig.length['calf_r']
    ankle = knee + direction * rig.length['foot_r']
    p.leg_points('r', knee, ankle, pitch=mix(-.16, -1.02, depth), yaw=-.08)
    bar_y, bar_z = -.379, 1.05
    for side, sign in SIDES:
        wrist = V(sign * .245, bar_y + .068, bar_z + .016)
        p.hand(side, wrist, V(sign * .52, .16, -1), FRONT, -Z, .98)
    return p, ('lowbar', transform(rz(0), V(0, bar_y, 0)), [.48, bar_z, .022, .027])


def forward_step_up(rig, t, height):
    """Lead up, follow onto the platform, then descend in the opposite order."""
    tall = height - .24
    home_y = .247 + .22 * tall
    home_l, home_r = V(.135, home_y, .004), V(-.135, home_y, .004)
    top_l, top_r = V(.135, -.155, height + .008), V(-.135, -.155, height + .008)

    def travel(home, top, begin, planted, descent, down):
        rise = clamp((t - begin) / (planted - begin), 0, 1)
        fall = clamp((down - t) / (down - descent), 0, 1)
        return platform_step(min(rise, fall), home, top)

    left = travel(home_l, top_l, .025, .279, .75, .978)
    right = travel(home_r, top_r, .321, .548, .584, .811)
    y = track(t, (0, home_y), (.13, home_y - .014), (.28, .120 + .21 * tall), (.54, -.148), (.61, -.145),
              (.78, .105 + .38 * tall), (.98, home_y))
    z = track(t, (0, .938), (.11, .906), (.28, .875), (.54, .933 + height),
              (.59, .933 + height), (.81, .869 + .29 * tall), (.98, .938))
    tilt = track(t, (0, .08), (.29, .30), (.54, .08), (.60, .08), (.79, .24), (1, .08))
    transfer = track(t, (0, 0), (.10, -.065), (.34, .058), (.55, 0), (.74, .058), (.89, -.047), (1, 0))
    p = Pose(rig, V(transfer, y, z), tilt, bank=.75 * transfer, look=.10)
    for side, sign in SIDES:
        stance(p, side, left if sign > 0 else right, toe_out=.05, knee_out=.14)
        arm(p, side, .11 + 2.5 * tilt + sign * 3.4 * transfer, .52 + 1.2 * tilt)
    return p, box(0, -.25, .58, .50, height)


def step_up(rig, t):
    return forward_step_up(rig, t, .36)


def low_box_step_up(rig, t):
    return forward_step_up(rig, t, .24)


def deficit_reverse_lunge(rig, t):
    # Stand on a 12 cm deficit box; step back cleanly behind the rear edge to the floor.
    height = .12
    top_l = V(.135, -.05, height + .003)
    top_r = V(-.135, -.05, height + .003)
    back_r = V(-.135, .64, .003)
    right = step(t, .05, .26, top_r, back_r, .16) if t < .66 else step(t, .66, .92, back_r, top_r, .18)
    drop = track(t, (0, 0), (.22, 0), (.46, 1), (.58, 1), (.78, 0), (1, 0))
    y = track(t, (0, -.03), (.26, .20), (.46, .23), (.58, .23), (.82, -.03), (1, -.03))
    z = track(t, (0, .940 + height), (.24, .910 + height * .5), (.46, .625), (.58, .625),
              (.82, .940 + height), (1, .940 + height))
    tilt = .08 + .16 * drop
    p = Pose(rig, V(0, y, z), tilt, look=.09 + .10 * drop)
    stance(p, 'l', top_l, toe_out=.07, knee_out=.15)
    stance(p, 'r', right, pitch=.82 * drop, toe_out=.06, knee_out=.12)
    for side, sign in SIDES:
        arm(p, side, .22 + sign * .26 * drop, .48 + .35 * drop)
    return p, box(0, -.05, .58, .44, height)


def box_jump_warmup(rig, t):
    # Athletic jump up onto a 45 cm box with clean front-edge clearance, then step back down.
    height = .45
    home_l, home_r = V(.14, .20, .003), V(-.14, .20, .003)
    top_l, top_r = V(.14, -.54, height + .003), V(-.14, -.54, height + .003)
    if t < .48:
        u = clamp((t - .18) / .24, 0, 1)
        air = 4 * u * (1 - u)
        # Keep feet rising steeply above box height before crossing the y = -.32 front edge.
        fy = mix(.20, -.54, smooth(u))
        fz = mix(.003, height + .003, smooth(min(1, u * 1.45))) + .28 * air
        left, right = V(.14, fy, fz), V(-.14, fy, fz)
        y = track(t, (0, .20), (.12, .26), (.18, .12), (.30, -.24), (.42, -.52), (.48, -.52))
        z = track(t, (0, .940), (.12, .670), (.18, .920), (.30, 1.38), (.42, .80 + height), (.48, .940 + height))
        tilt = track(t, (0, .08), (.12, .56), (.18, .22), (.30, .28), (.42, .44), (.48, .10))
        swing = track(t, (0, .08), (.12, -.55), (.28, 1.25), (.42, .55), (.48, .10))
        toes = .48 * air
    else:
        left = step(t, .56, .75, top_l, home_l, .38)
        right = step(t, .74, .93, top_r, home_r, .38)
        y = track(t, (.48, -.52), (.56, -.52), (.74, -.16), (.93, .20), (1, .20))
        z = track(t, (.48, .940 + height), (.56, .940 + height), (.74, .950), (.93, .940), (1, .940))
        tilt = track(t, (.48, .10), (.74, .18), (.93, .08), (1, .08))
        swing, toes = .12, 0
    p = Pose(rig, V(0, y, z), tilt, look=.08 + .35 * tilt)
    for side, sign in SIDES:
        stance(p, side, left if sign > 0 else right, toes, toe_out=.08, knee_out=.16)
        arm(p, side, swing, .42 + .3 * tilt)
    return p, box(0, -.58, .62, .52, height)


MAKERS = {
    maker.__name__: maker for maker in (
        walking_lunge, lateral_lunge, alternating_lunge_jump, assisted_squat,
        single_leg_hip_thrust, pogo_hops, broad_jump, consecutive_broad_jumps,
        depth_jump, drop_landing, deceleration_skater_jump, lateral_shuffle, lateral_step_up_clean,
        single_leg_squat_box_clean, assisted_pistol_squat, step_up, low_box_step_up,
        deficit_reverse_lunge, box_jump_warmup,
    )
}


def camera(frames, azimuth, aspect, env):
    a = math.radians(azimuth)
    right, direction = V(math.cos(a), math.sin(a), 0), V(math.sin(a), -math.cos(a), 0)
    points = [(p, .105) for f in frames for p in f['joints'].values()]
    for f in frames:
        points.append((f['joints']['head'] + rotate(f['headR'], Z) * .09, .13))
        points.extend((f['joints']['ball_' + side], .14) for side, _ in SIDES)
    if env:
        kind, mat, dims = env
        center = V(*(row[3] for row in mat[:3]))
        dx, dy, dz, _ = dims
        if kind == 'lowbar':
            dy, dz = .24, dy + .08
        points.extend((center + V(x, y, z), .033)
                      for x in (-dx, dx) for y in (-dy, dy) for z in (0, dz))
    lo = min(p.dot(right) - radius for p, radius in points)
    hi = max(p.dot(right) + radius for p, radius in points)
    top = max(p.z + radius for p, radius in points)
    return dict(right=right, dir=direction, up=Z, uc=(lo + hi) / 2, zc=(top - .055) / 2,
                ortho=max((hi - lo) * 1.13, (top + .09) * aspect * 1.06), aspect=aspect)


def make_clip(rig, name, settings):
    count, fps = settings['frames'] - 1, settings['fps']
    maker = MAKERS[name]
    frames = []
    env = None
    for i in range(count):
        t = (i / count + settings['pose_phase'] - KEY) % 1
        made = maker(rig, t)
        pose, env = made if isinstance(made, tuple) else (made, None)
        frames.append(pose.frame())
    frames.append(frames[0])
    consts = dict(clip=name, fps=fps, prop=None, camera=camera(frames, settings['azimuth'], settings['aspect'], env))
    if env:
        consts.update(zip(('env', 'envM', 'envDims'), env))
    return dict(name=name, consts=consts, frames=frames)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--out', type=Path, default=Path('/tmp/wf-swarm/lower-plyo-b'))
    parser.add_argument('--only', nargs='+', choices=sorted(MAKERS))
    args = parser.parse_args()
    manifest = json.loads(MANIFEST.read_text())
    specs = manifest['clips']
    assert set(specs) == set(MAKERS)
    seed = (ROOT / 'convex/seedData.ts').read_text()
    mapping = {}
    for name, settings in specs.items():
        assert 2 <= settings['frames'] <= 110, name
        for slug in settings['slugs']:
            assert f"slug: '{slug}'" in seed and slug not in mapping, slug
            mapping[slug] = dict(clip=name, keyPhase=KEY)
    assert len(mapping) == 22
    sample = subprocess.check_output(['bun', '-e', DECODE_REFERENCE, manifest['reference']], cwd=ROOT)
    rig = Manny(json.loads(sample))
    clips = [make_clip(rig, n, s) for n, s in specs.items() if not args.only or n in args.only]
    result = subprocess.run(['bun', '-e', ENCODE_AND_VERIFY, str(args.out.resolve())],
                            input=json.dumps(clips, allow_nan=False), text=True, cwd=ROOT,
                            stdout=subprocess.PIPE)
    if result.returncode:
        raise SystemExit(result.returncode)
    if not args.only:
        (args.out / 'mapping.json').write_text(json.dumps(dict(sorted(mapping.items())), indent=2) + '\n')
    print(result.stdout.strip())


if __name__ == '__main__':
    main()
