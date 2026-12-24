#!/usr/bin/env python3
"""Build basketball_dunk.wfm.ts on the shipped Manny skeleton with analytic IK.

Reuses the rig, IK and codec of build-lower-plyo-custom.py. Metres, z up, the athlete faces -Y. The clip lands on the exact frame 52
(the bottom) of the shipped bodyweight_squat.wfm, so dunk(2.00 s) -> squat is seamless.

The performance is t in [0, 2.00 s] (frames 0..60 at 30 fps). The codec's curves are periodic, so
frames 61..62 hold the landing and 63..83 return to frame 0; the engine never plays those.
"""
import importlib.util
import json
import math
from pathlib import Path
import subprocess
import sys

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
REPO = HERE.parents[1]
spec = importlib.util.spec_from_file_location('plyo', HERE / 'build-lower-plyo-custom.py')
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
V, X, Y, Z, FRONT, SIDES, mix, clamp, smooth, rotate = (
    m.V, m.X, m.Y, m.Z, m.FRONT, m.SIDES, m.mix, m.clamp, m.smooth, m.rotate)

FPS, PLAY, HOLD, TOTAL = 30, 60, 62, 84
SQUAT_BOTTOM = 52 / 30
CATCH, PLANT, TAKEOFF, SLAM, TOUCH, END = 1 / 3, .82, .95, 1.50, 1.78, 2.0
HANG = 12.0       # flight gravity: a touch above 9.81 so the hang fits 0.83 s
BALL_R = .12
Z_OFF, Z_LAND = 1.0, .90

DECODE = m.DECODE_REFERENCE.replace('sampleMotion(motion, 0, frame)', 'sampleMotion(motion, Number(process.argv[2]), frame)')


def decode(path, t):
    out = subprocess.check_output(['bun', '-e', DECODE, path, str(t)], cwd=REPO)
    return json.loads(out)


def flow(t, *keys):
    """Catmull-Rom (time-aware) through the keys: no stop at each key, flat at both ends."""
    if t <= keys[0][0]:
        return keys[0][1]
    if t >= keys[-1][0]:
        return keys[-1][1]
    i = next(k for k in range(len(keys) - 1) if t <= keys[k + 1][0])
    (a, p), (b, q) = keys[i], keys[i + 1]
    zero = p * 0
    tp = (q - keys[i - 1][1]) * (1 / (b - keys[i - 1][0])) if i else zero
    tq = (keys[i + 2][1] - p) * (1 / (keys[i + 2][0] - a)) if i + 2 < len(keys) else zero
    h = b - a
    u = (t - a) / h
    return (p * (2 * u**3 - 3 * u * u + 1) + tp * (h * (u**3 - 2 * u * u + u))
            + q * (3 * u * u - 2 * u**3) + tq * (h * (u**3 - u * u)))


def hermite(u, h, p, v, q, w):
    return (p * (2 * u**3 - 3 * u * u + 1) + v * h * (u**3 - 2 * u * u + u)
            + q * (3 * u * u - 2 * u**3) + w * h * (u**3 - u * u))


V0 = (Z_LAND - Z_OFF + .5 * HANG * (TOUCH - TAKEOFF) ** 2) / (TOUCH - TAKEOFF)
V1 = V0 - HANG * (TOUCH - TAKEOFF)


def slerp(a, b, w):
    a, b = a.unit(), b.unit()
    ang = math.acos(clamp(a.dot(b), -1, 1))
    if ang < 1e-6:
        return b if w > .5 else a
    if math.pi - ang < 1e-3:
        return mix(a, b, w).unit()
    return (a * math.sin((1 - w) * ang) + b * math.sin(w * ang)) * (1 / math.sin(ang))


def ortho(rows):
    x, y, z = m.matrix(rows)
    z = z.unit()
    x = (x - z * x.dot(z)).unit()
    return m.matrix((x, z.cross(x), z))


def blend_dirs(rig, a, b, w, names=None):
    """Turn each bone of pose a toward pose b. Lengths never change."""
    out = {'pelvis': a['pelvis']}
    for j in rig.order[1:]:
        p = rig.parents[j]
        da, db = a[j] - a[p], b[j] - b[p]
        k = w if names is None or j in names else 0
        out[j] = out[p] + slerp(da, db, k) * rig.length[j]
    return out


# Contacts: ankle x, y on the floor.
PLANT_L, PLANT_R = V(.185, .955, .004), V(-.175, .870, .004)


def feet(t, sq):
    """(sole position under the ankle, pitch, toe-out) per side while grounded or running."""
    l0, l1 = V(.09, 2.50, .004), PLANT_L
    r0, r1, r2 = V(-.10, 3.18, .30), V(-.10, 1.86, .004), PLANT_R
    if t < .22:
        left, pl = l0, m.track(t, (0, 0), (.08, 0), (.22, .75))
    else:
        left = m.step(t, .22, .62, l0, l1, .27)
        pl = m.track(t, (.22, .75), (.36, .95), (.54, -.12), (.62, -.10), (.68, 0), (.85, 0), (TAKEOFF, .72))
    if t < .24:
        u = smooth(t / .24)
        right = mix(r0, r1, u) + Z * (.10 * math.sin(math.pi * u))
        pr = m.track(t, (0, 1.05), (.20, -.08), (.24, 0))
    elif t < .46:
        right, pr = r1, m.track(t, (.24, 0), (.32, 0), (.46, .72))
    else:
        right = m.step(t, .46, .68, r1, r2, .16)
        pr = m.track(t, (.46, .72), (.62, -.05), (.68, -.05), (.72, 0), (.86, 0), (TAKEOFF, .66))
    return {'l': (left, pl, .14), 'r': (right, pr, .16)}


def pelvis_at(t, sq):
    end = sq['pelvis']
    if t <= TAKEOFF:
        y = flow(t, (-.2, 3.29), (0, 2.72), (.22, 2.12), (.44, 1.55), (.66, 1.20), (PLANT, 1.03), (TAKEOFF, .82), (1.10, .62))
        z = m.track(t, (0, .865), (.12, .845), (.24, .885), (.34, .850), (.47, .865), (PLANT, .615))
        if t > PLANT:
            u = (t - PLANT) / (TAKEOFF - PLANT)
            z = hermite(u, TAKEOFF - PLANT, .615, 0, Z_OFF, V0)
        x = m.track(t, (0, 0), (.24, -.03), (.45, .02), (.66, .0))
    elif t <= TOUCH:
        a = t - TAKEOFF
        z = Z_OFF + V0 * a - .5 * HANG * a * a
        y = flow(t, (.82, 1.03), (TAKEOFF, .82), (1.15, .52), (1.35, .24), (SLAM, .105), (1.62, .085), (TOUCH, .115), (1.9, .15))
        x = flow(t, (TAKEOFF, 0), (1.3, .03), (SLAM, .04), (TOUCH, 0))
    else:
        u = clamp((t - TOUCH) / (END - TOUCH), 0, 1)
        z = hermite(u, END - TOUCH, Z_LAND, V1, end.z, 0)
        y = flow(t, (1.62, .085), (TOUCH, .115), (1.9, .15), (END, end.y), (2.1, end.y))
        x = end.x * u
    return V(x, y, z)


def dunk(rig, t, squat):
    sq = {k: V(*p) for k, p in squat['joints'].items()}
    root = pelvis_at(t, sq)
    pitch = flow(t, (0, .46), (.33, .56), (.55, .36), (PLANT, .62), (TAKEOFF, .10), (1.15, -.13), (1.34, -.10),
                 (SLAM, .27), (1.62, .24), (TOUCH, .30), (END, .42))
    arch = flow(t, (0, 0), (TAKEOFF, 0), (1.15, .10), (1.34, .09), (SLAM, -.05), (TOUCH, 0))
    run = math.sin(math.tau * (t + .02) / .92)
    hip_twist = flow(t, (0, .16), (.24, -.16), (.46, .10), (PLANT, 0), (TAKEOFF, 0), (1.2, -.16), (SLAM, .02), (TOUCH, 0))
    # + twist turns the chest toward the athlete's left, bringing the right (dunking) side forward.
    chest = flow(t, (0, -.20), (.24, .16), (.46, -.12), (PLANT, -.06), (TAKEOFF, -.10), (1.2, -.42), (1.34, -.34),
                 (SLAM, .26), (1.62, .22), (TOUCH, 0))
    bank = flow(t, (0, 0), (TAKEOFF, 0), (1.25, .13), (SLAM, .17), (1.62, .10), (TOUCH, 0))
    look = flow(t, (0, .02), (.4, .0), (PLANT, .08), (TAKEOFF, -.42), (1.25, -.40), (SLAM, .02), (TOUCH, .28), (END, .20))
    p = m.Pose(rig, root, pitch, bank=bank, hip_twist=hip_twist, chest_twist=chest, arch=arch, look=look)

    # Legs. In flight the ankles are placed from the pelvis; the ends meet the contacts exactly.
    land = {'l': sq['foot_l'], 'r': sq['foot_r']}
    for side, sign in SIDES:
        if t <= TAKEOFF:
            foot, toe, yaw = feet(t, sq)[side]
            m.jump_sole(p, side, foot, toe, yaw)
        else:
            f0, toe0, yaw0 = feet(TAKEOFF, sq)[side]
            rel0 = f0 + Z * (.074 * math.sin(toe0)) - pelvis_at(TAKEOFF, sq)
            floor = V(land[side].x, land[side].y, .004)
            rel1 = floor - pelvis_at(TOUCH, sq)
            if t < TOUCH:
                midkeys = ((1.10, V(.13, .12, -.80)), (1.26, V(.15, -.10, -.60)), (1.40, V(.16, -.10, -.55)), (SLAM, V(.17, -.06, -.62)), (1.63, V(.21, -.09, -.76))) \
                    if side == 'l' else \
                    ((1.10, V(-.12, .24, -.80)), (1.26, V(-.12, .36, -.62)), (1.40, V(-.13, .37, -.56)), (SLAM, V(-.15, .20, -.63)), (1.63, V(-.21, -.01, -.77)))
                foot = root + flow(t, (TAKEOFF, rel0), *midkeys, (TOUCH, rel1), (TOUCH + .14, rel1 + Z * .3))
                toe = flow(t, (TAKEOFF, toe0), (1.12, .85), (1.40, .62), (1.63, .52), (TOUCH, .34)) if side == 'l' else \
                    flow(t, (TAKEOFF, toe0), (1.12, .95), (1.40, 1.05), (1.63, .60), (TOUCH, .34))
                yaw = mix(sign * yaw0, sign * .41, smooth((t - TAKEOFF) / (TOUCH - TAKEOFF)))
                p.sole(side, *foot, toe, yaw=yaw, pole=V(sign * .20, -1, 0))
            else:
                k = clamp((t - TOUCH) / .09, 0, 1)
                w = smooth((t - TOUCH) / (END - TOUCH))
                toe = .34 * (1 - k)
                offset = sq['ball_' + side] - sq['foot_' + side]
                yaw = math.atan2(offset.x, -offset.y)
                pole = mix(V(sign * .20, -1, 0), (sq['calf_' + side] - sq['thigh_' + side]).unit(), w)
                target = floor + Z * (.074 * math.sin(toe) * (1 - k))
                p.sole(side, *target, toe, yaw=yaw, pole=pole)

    # Dunking arm (right). The wrist is keyed from the shoulder; the ball rides in the palm.
    sr, sl = p.j['upperarm_r'], p.j['upperarm_l']
    wrist = sr + flow(
        t, (0, V(-.10, -.20, -.40)), (.10, V(-.11, -.24, -.46)), (.22, V(-.11, -.25, -.40)), (CATCH, V(-.09, -.27, -.36)),
        (.50, V(.06, -.31, -.26)), (.66, V(.09, -.29, -.20)), (PLANT, V(.05, -.33, -.13)), (TAKEOFF, V(.03, -.34, .17)),
        (1.10, V(-.05, -.12, .43)), (1.24, V(-.07, .07, .455)), (1.36, V(-.03, .02, .52)), (1.43, V(.0, -.12, .515)),
        (SLAM, V(.02, -.215, .475)), (1.58, V(.02, -.31, .37)), (1.68, V(-.03, -.38, .15)), (TOUCH, V(-.05, -.38, -.10)), (END, V(.05, -.30, -.12)))
    along = flow(
        t, (0, V(0, -.90, -.45)), (CATCH, V(.05, -.90, -.40)), (.50, V(.25, -.90, .20)), (PLANT, V(.20, -.75, .62)),
        (TAKEOFF, V(.05, -.30, .95)), (1.10, V(-.02, .10, 1)), (1.24, V(0, .42, .90)), (1.36, V(0, .05, 1)), (1.43, V(0, -.60, .80)),
        (SLAM, V(0, -.97, -.12)), (1.58, V(0, -.70, -.72)), (TOUCH, V(.1, -.90, -.10)), (END, V(.3, -.8, .3))).unit()
    normal = flow(
        t, (0, V(.12, .45, -.90)), (CATCH, V(.35, .35, -.85)), (.50, V(.95, -.10, -.10)), (PLANT, V(.95, -.30, .0)),
        (TAKEOFF, V(.65, -.75, .10)), (1.10, V(.15, -1, .18)), (1.24, V(0, -.85, .50)), (1.36, V(0, -1, .10)), (1.43, V(0, -.80, -.60)),
        (SLAM, V(0, .10, -1)), (1.58, V(0, .70, -.70)), (TOUCH, V(.4, 0, -.9)), (END, V(.8, .2, -.3)))
    normal = (normal - along * normal.dot(along)).unit()
    pole = flow(t, (0, V(-.35, 1, -.2)), (CATCH, V(-.45, 1, -.2)), (.55, V(-.9, .6, -.5)), (PLANT, V(-1, .2, -.6)), (TAKEOFF, V(-.9, -.3, -.6)),
                (1.10, V(-.75, -.75, -.1)), (1.36, V(-.8, -.65, 0)), (SLAM, V(-.8, -.2, -.5)), (1.68, V(-.8, .3, -.6)), (END, V(-.8, .1, -.7)))
    p.hand('r', wrist, pole, along, normal, .30)
    wrist = p.j['hand_r']
    ball = wrist + along * .088 + normal * (BALL_R + .020)
    axes = m.matrix((normal.cross(along), along, normal))
    axes = m.matrix((along.cross(normal), along, normal))

    # Off arm (left): counter-swing, guide hand on the gather, then wide for balance.
    free = sl + flow(
        t, (-.1, V(.10, .10, -.42)), (0, V(.10, .02, -.42)), (.24, V(.08, -.30, -.24)), (.46, V(.14, .0, -.36)), (.62, V(.05, -.30, -.18)), (PLANT, V(.05, -.33, -.12)),
        (TAKEOFF, V(.05, -.36, .14)), (1.12, V(.24, -.32, .16)), (1.32, V(.38, -.26, .06)), (SLAM, V(.40, -.10, -.16)),
        (1.64, V(.40, -.16, -.10)), (TOUCH, V(.30, -.32, -.10)), (END, V(-.05, -.30, -.12)))
    guide = ball - axes[0] * 0 + V(1, -.05, .10).unit() * (BALL_R + .022)
    on = smooth((t - .46) / .16) * (1 - smooth((t - .93) / .12))
    guide_along = V(-.10, -.55, .85).unit()
    guide_wrist = guide - guide_along * .085
    target = mix(free, guide_wrist, on)
    off_along = mix((target - sl).unit(), guide_along, on)
    p.hand('l', target, V(.8, .55, -.6), off_along, mix(V(-.7, -.4, -.6), V(-1, 0, 0), on), .30)

    frame = p.frame()
    if t > 1.60:
        # Settle onto the shipped squat's bottom frame: same skeleton, so the end is that frame.
        w = smooth((t - 1.60) / (END - 1.60))
        body = blend_dirs(rig, p.j, sq, w)
        for side, sign in SIDES:
            # feet keep their contacts: solve the knee again under the turned pelvis
            hip, ankle = body['thigh_' + side], p.j['foot_' + side]
            knee, ankle = m.ik(hip, mix(ankle, sq['foot_' + side], w if t > TOUCH else 0),
                               mix((p.j['calf_' + side] - p.j['thigh_' + side]).unit(), (sq['calf_' + side] - sq['thigh_' + side]).unit(), w),
                               rig.length['calf_' + side], rig.length['foot_' + side])
            body['calf_' + side], body['foot_' + side] = knee, ankle
            body['ball_' + side] = ankle + slerp(p.j['ball_' + side] - p.j['foot_' + side],
                                                 sq['ball_' + side] - sq['foot_' + side], w if t > TOUCH else 0) * rig.length['ball_' + side]
        frame['joints'] = body
        frame['headR'] = ortho([mix(a, V(*b), w) for a, b in zip(frame['headR'], squat['headR'])])
        for key in ('footUpL', 'footUpR'):
            frame[key] = slerp(frame[key], V(*squat[key]), w if t > TOUCH else 0)
    return frame, ball, axes


def spin(axes, angle):
    return m.mm(m.rx(angle), axes)


def build(rig, squat):
    held = lambda t: dunk(rig, t, squat)
    _, rim, slam_axes = held(SLAM)
    b0, b1 = held(0)[1], held(CATCH)
    frames = []
    for i in range(PLAY + 1):
        t = i / FPS
        frame, ball, axes = held(t)
        if t < CATCH:
            s = abs(t - CATCH / 2) / (CATCH / 2)
            top = b0 if t < CATCH / 2 else b1[1]
            ball = V(mix(b0.x, b1[1].x, t / CATCH) - .05 * (1 - s), mix(b0.y, b1[1].y, t / CATCH),
                     BALL_R + (top.z - BALL_R) * (1.25 * s - .25 * s * s))
            axes = spin(b1[2], 5 * (CATCH - t))
        elif t > SLAM:
            a = t - SLAM
            # down through the net (it takes off a little speed), drifting toward the baseline
            ball = rim + V(0, -.9 * max(0, a - .10), -(3.1 * a + .5 * 9.81 * a * a))
            ball = V(ball.x, ball.y, max(BALL_R, ball.z))
            axes = spin(slam_axes, -6 * a)
        frame['propM'] = m.transform(axes, ball)
        frames.append(frame)
    last, first = frames[-1], frames[0]
    for i in range(PLAY + 1, TOTAL):
        w = smooth((i - HOLD) / (TOTAL - HOLD))
        a = {k: V(*q) for k, q in last['joints'].items()}
        body = blend_dirs(rig, a, first['joints'], w)
        shift = (first['joints']['pelvis'] - a['pelvis']) * w + Z * (.35 * math.sin(math.pi * w))
        body = {k: q + shift for k, q in body.items()}
        rot = ortho([mix(V(*p[:3]), V(*q[:3]), w) for p, q in zip(last['propM'][:3], first['propM'][:3])])
        ca, cb = (V(*(r[3] for r in f['propM'][:3])) for f in (last, first))
        frames.append(dict(joints=body, headR=ortho([mix(p, q, w) for p, q in zip(last['headR'], first['headR'])]),
                           footUpL=slerp(last['footUpL'], first['footUpL'], w),
                           footUpR=slerp(last['footUpR'], first['footUpR'], w),
                           propM=m.transform(rot, mix(ca, cb, w) + Z * (.3 * math.sin(math.pi * w)))))
    frames.append(frames[0])
    return frames, rim


ENCODE = """
import { writeFileSync } from 'node:fs'
import { base64Module, defaultPlan, dot, cross, encodeMotion, fingerJoints, JOINT_ORDER, MODE, PARENT, norm, sub } from './scripts/exercise-figure/motion-codec.mjs'
import { createChalkPlayer } from './lib/exerciseFigure/chalk/player'
import { base64ToBytes, decodeMotion, createFrameInputs, sampleMotion } from './lib/exerciseFigure/motion'
const [out, squatPath] = process.argv.slice(1)
const clip = JSON.parse(await Bun.stdin.text())
const { frames } = clip
const plan = defaultPlan(clip)
if (plan.groups[0]?.members.includes('hand_r')) {
  plan.groups = []
  plan.modes.hand_r = { mode: MODE.DIR }
}
const { bytes } = encodeMotion(clip, { tol: .0005, plan })
const b64 = Buffer.from(bytes).toString('base64')
const motion = decodeMotion(base64ToBytes(b64))
const s = createFrameInputs(motion)
const core = JOINT_ORDER.filter(j => PARENT[j])
const lo = {}, hi = {}
let maxJointMm = 0, minSoleMm = Infinity, groundedSole = [Infinity, -Infinity], orthoErr = 0, nonFinite = 0, maxBallMm = 0
const last = 2.0
for (let i = 0; i <= 4 * (frames.length - 1); i++) {
  const t = i / 120
  sampleMotion(motion, t, s)
  if (i % 4 === 0) {
    for (const j of JOINT_ORDER) maxJointMm = Math.max(maxJointMm, 1000 * norm(sub(frames[i / 4].joints[j], s.joints[j])))
    maxBallMm = Math.max(maxBallMm, 1000 * norm(sub(frames[i / 4].propM.slice(0, 3).map(r => r[3]), s.propM.slice(0, 3).map(r => r[3]))))
  }
  for (const j of core) {
    const l = norm(sub(s.joints[j], s.joints[PARENT[j]]))
    lo[j] = Math.min(lo[j] ?? l, l); hi[j] = Math.max(hi[j] ?? l, l)
  }
  for (const [ball, up] of [[s.joints.ball_l, s.footUpL], [s.joints.ball_r, s.footUpR]]) {
    const z = 1000 * (ball[2] - up[2] * .0075)
    if (t <= last) minSoleMm = Math.min(minSoleMm, z)
    if ((t > .74 && t < .84) || (t > 1.9 && t <= 2)) groundedSole = [Math.min(groundedSole[0], z), Math.max(groundedSole[1], z)]
    orthoErr = Math.max(orthoErr, Math.abs(norm(up) - 1))
  }
  const [a, b, c] = s.headR
  orthoErr = Math.max(orthoErr, norm(sub(cross(a, b), c)), Math.abs(norm(a) - 1), Math.abs(norm(b) - 1), Math.abs(dot(a, b)))
}
let tailReach = [Infinity, -Infinity], tailStep = 0
for (const athlete of ['standard', 'female']) {
  const player = createChalkPlayer('basketball_dunk', b64, { athlete })
  let prev
  for (let i = 0; i <= 120; i++) {
    const p = player.packed(i / 60)
    if (!p.every(Number.isFinite)) nonFinite++
    if (athlete === 'female') {
      const o = 55 * 16 + 72, h = 10 * 16 + 12
      const pts = Array.from({ length: 10 }, (_, k) => [0, 1, 2].map(c => p[o + k * 4 + c]))
      const len = pts.slice(1).reduce((q, v, k) => q + norm(sub(v, pts[k])), 0)
      tailReach = [Math.min(tailReach[0], len), Math.max(tailReach[1], len)]
      const tie = [0, 1, 2].map(r => p[160 + r] * 0 + p[164 + r] * .046 + p[168 + r] * .798 + p[h + r])
      const tip = sub(pts[9], tie)
      if (prev) tailStep = Math.max(tailStep, norm(sub(tip, prev)))
      prev = tip
    }
  }
}
const sq = decodeMotion(base64ToBytes((await import(squatPath)).default))
const a = sampleMotion(motion, 2), q = sampleMotion(sq, 52 / 30)
const bridgeMm = Math.max(...JOINT_ORDER.map(j => 1000 * norm(sub(a.joints[j], q.joints[j]))))
const drift = Object.entries(hi).map(([j, v]) => [1000 * (v - lo[j]), j]).sort((x, y) => y[0] - x[0])[0]
const report = { bytes: bytes.length, loopFrames: motion.loopFrames, maxJointMm, maxBallMm, maxBoneDriftMm: drift, minSoleMm, groundedSole, orthoErr, nonFinite, landingVsSquatMm: bridgeMm, tailLengthM: tailReach, tailTipMaxStepM: tailStep }
console.log(JSON.stringify(report, null, 1))
if (drift[0] > 6 || minSoleMm < -25 || nonFinite || orthoErr > 1e-6 || maxJointMm > 2) throw Error('dunk failed its checks')
writeFileSync(out, base64Module('basketball_dunk', bytes).replace('scripts/exercise-figure/encode-motion.mjs', 'scripts/exercise-figure/build-basketball-dunk.py'))
writeFileSync(out.replace(/\\.ts$/, ''), bytes)
"""


def main():
    path = 'assets/exercise-figure/bodyweight_squat.wfm'
    rig = m.Manny(decode(path, 0))
    squat = decode(path, SQUAT_BOTTOM)
    # Landing on that exact frame needs its exact lengths.
    for j, p in rig.parents.items():
        if p:
            rig.length[j] = (V(*squat['joints'][j]) - V(*squat['joints'][p])).length()
            rig.offset[j] = rig.offset[j].unit() * rig.length[j]
    frames, rim = build(rig, squat)
    cam = dict(right=(0, -1, 0), dir=(-1, 0, 0), up=(0, 0, 1), uc=-1.1, zc=1.4, ortho=4.4, aspect=1)
    clip = dict(name='basketball_dunk', consts=dict(clip='basketball_dunk', fps=FPS, prop='medball', camera=cam), frames=frames)
    for t in (0, .35, .5, .667, .82, .95, 1.1, 1.35, 1.433, 1.5, 1.6, 1.8, 2.0):
        f = frames[round(t * FPS)]
        j = f['joints']
        print(f"{t:.2f} pelvis {j['pelvis'].y:.2f},{j['pelvis'].z:.2f} shR {j['upperarm_r'].z:.2f} handR {j['hand_r'].y:.2f},{j['hand_r'].z:.2f}"
              f" ball {f['propM'][0][3]:.2f},{f['propM'][1][3]:.2f},{f['propM'][2][3]:.2f} feet {j['ball_l'].z:.3f},{j['ball_r'].z:.3f}")
    # HOOP.rim in lib/exerciseFigure/rig/constants.ts
    print('RIM', [round(c, 5) for c in rim])
    subprocess.run(['bun', '-e', ENCODE, str(REPO / 'assets/exercise-figure/basketball_dunk.wfm.ts'), str(REPO / 'assets/exercise-figure/bodyweight_squat.wfm.ts')],
                   input=json.dumps(clip, allow_nan=False), text=True, cwd=REPO, check=True)


if __name__ == '__main__':
    main()
