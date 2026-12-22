#!/usr/bin/env python3
"""Deterministic kinematic synthesis for warmup/core clips with no honest TricksUp match, and the TRX row.

Pure analytic kinematics on Manny's measured bone lengths (goblet.wfm), reusing the rig,
IK and encode/verify pipeline in generate-gaps.py. No TricksUp data is read here.
"""

import argparse
import importlib.util
import json
import math
from pathlib import Path
import subprocess

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('gaps', HERE / 'generate-gaps.py')
g = importlib.util.module_from_spec(spec)
spec.loader.exec_module(g)

lower_spec = importlib.util.spec_from_file_location('lower', HERE / 'build-lower-plyo-custom.py')
lower = importlib.util.module_from_spec(lower_spec)
lower_spec.loader.exec_module(lower)

V, Pose, SIDES, FRONT, X, Y, Z = g.V, g.Pose, g.SIDES, g.FRONT, g.X, g.Y, g.Z
mix, smooth, wave, clamp, rotate = g.mix, g.smooth, g.wave, g.clamp, g.rotate
ROOT, FPS, TAU, KEY = g.ROOT, g.FPS, g.TAU, g.KEY
BALL_R = .325


def anchored(rig, anchor, target, **kw):
    """Build a pose whose joint `anchor` (or shoulder midpoint) lands exactly on `target`."""
    p0 = Pose(rig, V(0, 0, 0), **kw)
    at = (p0.j['upperarm_l'] + p0.j['upperarm_r']) * .5 if anchor == 'shoulders' else p0.j[anchor]
    return Pose(rig, target - at, **kw)


def arm_len(rig):
    return rig.length['lowerarm_l'] + rig.length['hand_l']


def leg_len(rig):
    return rig.length['calf_l'] + rig.length['foot_l']


def toes_back(p, rig, side, sign, width=.11, reach=.975, pitch=1.13):
    hip = p.j['thigh_' + side]
    dz = hip.z - .11
    y = hip.y + math.sqrt(max(.01, (reach * leg_len(rig)) ** 2 - dz * dz))
    p.sole(side, sign * width, y, .003, pitch, pole=V(sign * .07, -.71, -1))


def lifted_hand(p, side, sign, lift):
    shoulder = p.j['upperarm_' + side]
    planted = V(shoulder.x * .95, shoulder.y - .03, .037)
    reach = shoulder + V(sign * .03, -.57, .04)
    wrist = mix(planted, reach, lift)
    pole = mix(V(.22 * sign, .75, -.33), V(sign * .35, .1, -1), lift)
    palm = mix(-Z, V(-sign, 0, -.2), lift)
    p.hand(side, wrist, pole, FRONT, palm, .03 + .25 * lift)


SHIN_RISE = math.radians(52)


def knee_plank_pose(rig, pitch, breathe):
    """Forearms down with elbows under the shoulders, knees down, shins lifted behind."""
    a = rig.length['lowerarm_l']
    p = anchored(rig, 'shoulders', V(0, 0, .063 + .995 * a + breathe), pitch=pitch, arch=-.015,
                 look=pitch - .12)
    for side, sign in SIDES:
        p.forearm_support(side, V(.06 * sign, -1, 0), forearm_yaw=-.12 * sign)
        knee = p.knee_at_height(side, .063, V(.09 * sign, 1, 0))
        shin = V(-.10 * sign, math.cos(SHIN_RISE), math.sin(SHIN_RISE)).unit()
        ankle = knee + shin * rig.length['foot_' + side]
        # Toes point back along the shin, ankle relaxed a little toward neutral.
        p.leg_points(side, knee, ankle, -math.pi + SHIN_RISE - .30)
    return p


def knee_plank(rig, breathe):
    """Hold the body pitch that puts shoulders, hips and knees on one straight line."""
    if not hasattr(rig, 'knee_plank_pitch'):
        rig.knee_plank_pitch = straight_board_pitch(rig)
    return knee_plank_pose(rig, rig.knee_plank_pitch, breathe)


def straight_board_pitch(rig):
    def bend(pitch):
        p = knee_plank_pose(rig, pitch, 0)
        sh = (p.j['upperarm_l'] + p.j['upperarm_r']) * .5
        hip = (p.j['thigh_l'] + p.j['thigh_r']) * .5
        knee = (p.j['calf_l'] + p.j['calf_r']) * .5
        u, v = (sh - hip).unit(), (knee - hip).unit()
        return abs(u.dot(v) + 1)
    lo, hi = 1.0, 1.6
    for _ in range(40):  # golden-section search; the bend is unimodal in pitch here
        m1, m2 = hi - (hi - lo) / 1.618, lo + (hi - lo) / 1.618
        lo, hi = (lo, m2) if bend(m1) < bend(m2) else (m1, hi)
    return (lo + hi) / 2


def plank_hold(rig, slug, theta):
    breathe = .004 * math.sin(theta)
    a = rig.length['lowerarm_l']
    if slug == 'knee_plank':
        return knee_plank(rig, breathe)
    # single_arm_plank: straight-arm plank, alternate one arm reaching forward.
    lift_l = smooth((math.cos(theta) - .15) / .6)
    lift_r = smooth((-math.cos(theta) - .15) / .6)
    shift = .025 * (lift_r - lift_l)
    p = anchored(rig, 'shoulders', V(shift, 0, .037 + .955 * arm_len(rig) + breathe), pitch=1.39,
                 bank=.04 * (lift_l - lift_r), arch=-.02, look=1.25)
    for (side, sign), lift in zip(SIDES, (lift_l, lift_r)):
        lifted_hand(p, side, sign, lift)
        toes_back(p, rig, side, sign, width=.14)
    return p


def stability_ball_plank(rig, slug, theta):
    breathe = .004 * math.sin(theta)
    a = rig.length['lowerarm_l']
    elbow_z = .655
    p = anchored(rig, 'shoulders', V(0, -.02, elbow_z + .975 * a + breathe), pitch=.86, arch=-.02, look=.86)
    for side, sign in SIDES:
        p.forearm_support(side, V(-.25 * sign, -1, 0), elbow_z=elbow_z, forearm_yaw=-.62 * sign, gap=.035)
        toes_back(p, rig, side, sign, width=.13, reach=.985)
    by = -.02 - .07
    return p, ('stability_ball', g.transform(g.rz(0), V(0, by, 0)), [BALL_R, 0, 0, 0])


def hollow_body_hold(rig, slug, theta):
    rock = .025 * math.sin(theta)
    p = Pose(rig, V(0, 0, .105), -1.13 + rock, arch=.10, look=-1.0 + rock)
    for side, sign in SIDES:
        hip = p.j['thigh_' + side]
        rise = .36 + rock
        L = .99 * leg_len(rig)
        p.leg(side, hip + V(sign * .01, -math.cos(rise) * L, math.sin(rise) * L), V(0, -.2, 1), pitch=-.35 - rise)
        shoulder = p.j['upperarm_' + side]
        p.hand(side, shoulder + V(-sign * .02, .53, .14), V(sign, 0, .2), Y, X * -sign, .15)
    return p


def reverse_plank(rig, slug, theta):
    breathe = .005 * math.sin(theta)
    p = anchored(rig, 'shoulders', V(0, 0, .037 + .955 * arm_len(rig) + breathe), pitch=-1.20, arch=.02, look=-.85)
    for side, sign in SIDES:
        shoulder = p.j['upperarm_' + side]
        p.hand(side, V(shoulder.x * 1.05, shoulder.y + .05, .037), V(sign * .25, .8, .3), -FRONT, -Z, .05)
        hip = p.j['thigh_' + side]
        dz = hip.z - .075
        y = hip.y - math.sqrt(max(.01, (.985 * leg_len(rig)) ** 2 - dz * dz))
        p.leg(side, V(sign * .10, y, .075), V(0, -.3, 1), pitch=-1.15)
    return p


def glute_bridge_march(rig, slug, theta):
    lift_l = max(0, math.cos(theta)) ** 2
    lift_r = max(0, -math.cos(theta)) ** 2
    p = anchored(rig, 'shoulders', V(0, .30, .085), pitch=-2.20, arch=-.06, look=-1.62,
                 bank=.03 * (lift_l - lift_r))
    for (side, sign), lift in zip(SIDES, (lift_l, lift_r)):
        hip = p.j['thigh_' + side]
        p.sole(side, sign * .13, hip.y - .40 + .22 * lift, .003 + .30 * lift, -.55 * lift, pole=V(0, -1, .6))
        shoulder = p.j['upperarm_' + side]
        p.hand(side, V(sign * .26, shoulder.y - .40, .035), V(sign, .2, .4), FRONT, -Z, .08)
    return p


def bear_crawl_hold(rig, slug, theta):
    return g.quadruped(rig, 'quadruped_belly_lift', theta)


def side_plank_hold(rig, slug, theta):
    """Forearm side plank on the left elbow; knees bent (knee_side_plank) or legs straight and stacked."""
    breathe = .004 * math.sin(theta)
    a = rig.length['lowerarm_l']
    bank = 1.20 if slug == 'knee_side_plank' else 1.27
    p0 = Pose(rig, V(0, 0, 0), bank=bank)
    p = Pose(rig, V(0, 0, .063 + .965 * a + breathe) - p0.j['upperarm_l'], bank=bank + 3 * breathe)
    p.forearm_support('l', V(.05, -1, 0))
    p.hand('r', p.j['thigh_r'] + V(.03, -.06, .10), V(-.2, .3, 1), V(-.3, -.3, -.9), V(0, -1, 0), .2)
    if slug == 'knee_side_plank':
        g.reach_knee_on_floor(p, 'l', -1, .35)
    else:
        hip = p.j['thigh_l']
        dz = hip.z - .075
        p.leg('l', V(hip.x - math.sqrt((.985 * leg_len(rig)) ** 2 - dz * dz), hip.y + .02, .075), FRONT,
              pitch=0, roll=1.25)
    shift = p.j['thigh_r'] - p.j['thigh_l']
    p.leg_points('r', p.j['calf_l'] + shift, p.j['foot_l'] + shift,
                 -math.pi + .10 if slug == 'knee_side_plank' else 0,
                 roll=0 if slug == 'knee_side_plank' else 1.25)
    return p


def side_plank_hip_dip(rig, slug, theta):
    """The straight-leg side plank, with the hips dipping toward the floor and lifting back up.

    The elbow and both feet stay planted. The pelvis keeps its angle, so both hips travel on the
    same arc around the ankles and both legs keep one length; the waist does the bending.
    """
    dip = wave(theta)
    a = rig.length['lowerarm_l']
    elbow = V(0, -.07, .063)
    hip_bank, reach = 1.36, .9925 * leg_len(rig)
    ankle = V(-1.335, .02, .075)

    def pose(x):
        shoulder = V(x, 0, elbow.z + math.sqrt(a * a - elbow.y ** 2 - x * x))
        kw = dict(bank=mix(1.40, .94, dip), hip_bank=hip_bank)
        return Pose(rig, shoulder - Pose(rig, V(0, 0, 0), **kw).j['upperarm_l'], **kw)

    # The shoulder rocks a little over the planted elbow, just enough to keep the legs straight.
    lo, hi = -.15, .15
    for _ in range(50):
        x = (lo + hi) / 2
        lo, hi = (lo, x) if (pose(x).j['thigh_l'] - ankle).length() > reach else (x, hi)
    p = pose((lo + hi) / 2)
    p.forearm_support('l', elbow - p.j['upperarm_l'] + Z * (p.j['upperarm_l'].z - elbow.z))
    p.hand('r', p.j['thigh_r'] + V(.03, -.06, .10), V(-.2, .3, 1), V(-.3, -.3, -.9), V(0, -1, 0), .2)
    p.leg('l', ankle, FRONT, pitch=0, roll=1.25)
    shift = p.j['thigh_r'] - p.j['thigh_l']
    p.leg_points('r', p.j['calf_l'] + shift, p.j['foot_l'] + shift, 0, roll=1.25)
    return p


PALM = .075  # wrist to the middle of a closed fist
STRAP_X, STRAP_LENGTH = .20, 1.15


def trx_row(rig, slug, theta):
    """Lean back on straight arms, then row the chest to handles that hang still on their straps.

    The athlete faces +y with the heels planted, so the left side is at -x. The whole body turns
    around the ankles in one line, and each arm is solved from the shoulder to its own handle.
    """
    def body(lean):
        kw = dict(pitch=-lean, yaw=math.pi, arch=-.02, look=.10 - lean)
        ankle = V(0, .02, .0826)
        hip = ankle + V(0, -math.sin(lean), math.cos(lean)) * (.995 * leg_len(rig))
        p0 = Pose(rig, V(0, 0, 0), **kw)
        return Pose(rig, hip - (p0.j['thigh_l'] + p0.j['thigh_r']) * .5, **kw)

    low, high = .96, .60
    start = body(low).j['upperarm_l']
    # At the bottom the arm hangs straight along the strap.
    side_gap = abs(start.x) - STRAP_X
    pull = math.radians(25)
    reach = math.sqrt((.994 * (arm_len(rig) + PALM)) ** 2 - side_gap ** 2)
    handle = V(0, start.y + reach * math.cos(pull), start.z + reach * math.sin(pull))

    p = body(mix(low, high, wave(theta)))
    for side, sign in SIDES:
        p.sole(side, -sign * .11, .02, .003, pole=Y)
        shoulder = p.j['upperarm_' + side]
        elbow, grip = g.ik(shoulder, handle + X * (-sign * STRAP_X), V(-sign * .12, -.8, -.75),
                           rig.length['lowerarm_' + side], rig.length['hand_' + side] + PALM)
        forearm = (grip - elbow).unit()
        p.arm_points(side, elbow, grip - forearm * PALM, forearm, V(sign, 0, 0), .93)

    # The lowbar primitive upside down: its two thin uprights run from the anchor to the handles.
    tilt = math.radians(42)
    down = V(0, -math.cos(tilt), -math.sin(tilt))
    straps = (X, V(0, down.z, down.y), V(0, -down.y, down.z))
    return p, ('lowbar', g.transform(straps, handle - down * STRAP_LENGTH), [STRAP_X, STRAP_LENGTH, .001, .012])


def knee_hug_pose(sign, hug):
    lift = dict(root=V(.02 * sign, 0, .91), pitch=.04, arch=0, look=.03, twist=0,
                hl=V(.06 * sign + .07, -.30, .62), hr=V(.06 * sign - .07, -.30, .62),
                fl=V(.13, 0, .003), fr=V(-.13, 0, .003), fpl=0, fpr=0)
    side = 'fl' if sign > 0 else 'fr'
    lift[side] = V(.12 * sign, -.10, .42)
    lift['fpl' if sign > 0 else 'fpr'] = .55
    return lift


# ---- keyframed dynamic drills: blend pose *parameters*, re-solve IK each frame (bone lengths exact)

def lerp_keys(keys, u):
    """keys: list of (u, dict). Smooth piecewise blend of numeric / V values, looping."""
    n = len(keys)
    for i in range(n):
        u0, k0 = keys[i]
        u1, k1 = keys[(i + 1) % n]
        if i == n - 1:
            u1 += 1
        uu = u if u >= u0 else u + 1
        if u0 <= uu < u1:
            w = smooth((uu - u0) / (u1 - u0))
            return {name: mix(k0[name], k1[name], w) for name in k0}
    return keys[0][1]


def build_full(rig, k):
    p = Pose(rig, k['root'], k['pitch'], arch=k['arch'], look=k['look'], chest_twist=k.get('twist', 0))
    for side, sign in SIDES:
        s = 1 if side == 'l' else 0
        hand = k['hl'] if s else k['hr']
        foot = k['fl'] if s else k['fr']
        fp = k['fpl'] if s else k['fpr']
        # Keep palm smoothly oriented forward/down so fingers stay flat on the floor during contact
        # without introducing a step discontinuity in the hand spline.
        p.hand(side, hand, V(sign * .45, .35, -.35), FRONT, -Z, .08)
        p.sole(side, foot.x, foot.y, foot.z, fp, pole=V(sign * .1, -.7, .4 if fp < .6 else -1))
    return p


SNAP_SECONDS = 3.6


def snap_down(rig, slug, theta):
    """Tall on the toes, arms overhead; snap the arms down and drop into a quarter squat with the
    feet flat; stick it; stand up and reset. The feet never leave the floor (seedData: "Don't jump").

    Each frame is solved from coaching parameters (knee bend, trunk lean, hip shift, heel raise,
    arm angle), so bone lengths stay exact and the balls of the feet stay planted.
    """
    time = ((theta / TAU + KEY) % 1) * SNAP_SECONDS

    def ease_out(x):
        return 1 - (1 - clamp(x, 0, 1)) ** 3

    def channel(*keys):
        """(time, value[, easing into this key]) keys; smooth easing unless one is given."""
        for k0, k1 in zip(keys, keys[1:]):
            a, start, b, end = k0[0], k0[1], k1[0], k1[1]
            if time <= b:
                ease = k1[2] if len(k1) > 2 else smooth
                return mix(start, end, ease((time - a) / (b - a)))
        return keys[-1][1]

    # 0-.35 top hold, .35-.60 snap (fast, settling into the catch), .60-2.35 stick (the seed cue
    # is "Stick it for 2 seconds"), 2.35-2.90 stand up, 2.90-3.40 rise to the toes as the arms
    # sweep back up, 3.40-3.60 hold.
    top, snap, stick, stand, rise = .35, .60, 2.35, 2.90, 3.40
    knee = channel((0, 176), (top, 176), (snap, 131, ease_out), (stick, 131), (stand, 176), (rise, 176),
                   (SNAP_SECONDS, 176))
    lean = channel((0, .02), (top, .02), (snap, .52, ease_out), (stick, .52), (stand, .03), (rise, .02),
                   (SNAP_SECONDS, .02))
    hips_back = channel((0, 0), (top, 0), (snap, .11, ease_out), (stick, .11), (stand, .0), (rise, 0),
                        (SNAP_SECONDS, 0))
    heel = channel((0, .62), (top, .62), (top + .12, 0), (stick, 0), (stand, 0), (rise, .62),
                   (SNAP_SECONDS, .62))
    # Arm angle from straight up, through the front, to down and a little behind the hips. The arms
    # lead the drop and finish just after the catch, eased both ways, so the hands peak near 5 m/s
    # (a quarter of the cubic ease-out's speed) and don't jump across frames at 30 fps.
    swing = channel((0, .08), (top - .05, .08), (snap + .10, math.pi + .42), (stick, math.pi + .42),
                    (stand, math.pi + .05), (rise, .08), (SNAP_SECONDS, .08))

    thigh, shin = rig.length['calf_l'], rig.length['foot_l']
    reach = math.sqrt(thigh * thigh + shin * shin - 2 * thigh * shin * math.cos(math.radians(knee)))
    ball_y, width = -.13, .15
    p0 = Pose(rig, V(0, 0, 0), lean)
    ankle_l = None
    for side, sign in SIDES:
        offset, up = p0.shoe(side, heel)
        ankle = V(sign * width, ball_y - offset.y, .003 - offset.z + g.BALL_TO_SOLE * up.z)
        if side == 'l':
            ankle_l = ankle
    hip0 = p0.j['thigh_l']
    hip_y = hips_back
    dx, dy = hip0.x - ankle_l.x, hip_y - ankle_l.y
    hip_z = ankle_l.z + math.sqrt(max(.01, reach * reach - dx * dx - dy * dy))
    root = V(0, hip_y - hip0.y, hip_z - hip0.z)
    p = Pose(rig, root, lean, arch=-.04 * smooth(lean / .52), look=.45 * lean)
    for side, sign in SIDES:
        offset, _ = p.shoe(side, heel)
        # Knees track out over the toes, never caving in.
        p.sole(side, sign * width, ball_y - offset.y, .003, heel, pole=V(sign * .32, -1, .05))
        shoulder = p.j['upperarm_' + side]
        arm = rig.length['lowerarm_' + side] + rig.length['hand_' + side]
        direction = V(sign * .10, -math.sin(swing), math.cos(swing)).unit()
        p.hand(side, shoulder + direction * (.96 * arm), V(sign * .5, .8, 0),
               palm=V(-sign, 0, 0), grip=.35)
    return p


def squat_thrust(rig, slug, theta):
    time = ((theta / TAU + KEY) % 1) * 1.8
    def channel(*keys):
        for (a, start), (b, end) in zip(keys, keys[1:]):
            if time <= b:
                return mix(start, end, smooth((time - a) / (b - a)))
        return keys[-1][1]

    # Drop over the planted feet, kick back as a pair, recoil, and drive back to standing.
    root = channel((0, V(0, 0, .928)), (.21, V(0, .12, .548)),
                   (.34, V(0, .095, .486)), (.47, V(0, .235, .581)),
                   (.56, V(0, .318, .485)), (.67, V(0, .308, .459)),
                   (.78, V(0, .286, .497)), (.91, V(0, .145, .614)),
                   (1.01, V(0, .098, .472)), (1.16, V(0, .104, .598)),
                   (1.48, V(0, 0, .928)))
    pitch = channel((0, .068), (.21, .79), (.34, 1.10), (.56, 1.43), (.68, 1.40),
                    (.78, 1.44), (1.01, 1.10), (1.16, .75), (1.48, .068))
    travel = channel((0, 0), (.34, 0), (.56, 1), (.78, 1), (1.01, 0))
    foot_lift = channel((0, 0), (.33, 0), (.44, .175), (.56, 0), (.78, 0),
                        (.90, .154), (1.01, 0))
    toe = channel((0, 0), (.25, .20), (.34, .38), (.56, 1.13), (.78, 1.13),
                  (1.01, .27), (1.14, .09), (1.28, 0))
    support = channel((0, 0), (.14, .15), (.34, 1), (1.04, 1), (1.25, .25), (1.46, 0))
    p = Pose(rig, root, pitch, arch=-.028, look=.07 + .68 * pitch)
    for side, sign in SIDES:
        free = p.j['upperarm_' + side] + V(sign * .095, -.045 - .11 * support, -.52 + .10 * support)
        # Reach down outside and in front of the knees so the hands never cut through the thighs.
        wrist = mix(free, V(sign * .24, -.50, .042), support) + V(sign * .13, -.12, 0) * math.sin(math.pi * support)
        p.hand(side, wrist, V(sign * .53, .35, -.22), mix(-Z, FRONT, support),
               mix(-X * sign, -Z, support), .28 - .25 * support)
        # Kick back to a long-legged plank: feet land at a near-straight leg's reach behind the hip.
        hip = p.j['thigh_' + side]
        dz = hip.z - .11
        plank_y = hip.y + .05 + math.sqrt(max(.01, (.985 * leg_len(rig)) ** 2 - dz * dz))
        p.sole(side, sign * mix(.147, .122, travel), mix(.036, plank_y, travel),
               .005 + foot_lift + .072 * math.sin(toe), toe,
               pole=V(sign * .17, -.92, -.42 * travel))
    return p


def keyed(rig, slug, theta):
    u = (theta / TAU + KEY) % 1
    A = arm_len(rig)
    stand = dict(root=V(0, 0, .90), pitch=.03, arch=0, look=.03, twist=0,
                 hl=V(.24, .01, .37), hr=V(-.24, .01, .37),
                 fl=V(.13, 0, .003), fr=V(-.13, 0, .003), fpl=0, fpr=0)
    if slug == 'burpee':
        crouch = dict(root=V(0, .10, .38), pitch=.98, arch=-.05, look=.6, twist=0,
                      hl=V(.20, -.38, .014), hr=V(-.20, -.38, .014),
                      fl=V(.14, .02, .003), fr=V(-.14, .02, .003), fpl=.25, fpr=.25)
        plank = dict(root=V(0, .30, .43), pitch=1.38, arch=-.02, look=1.2, twist=0,
                     hl=V(.20, -.38, .014), hr=V(-.20, -.38, .014),
                     fl=V(.11, .98, .006), fr=V(-.11, .98, .006), fpl=1.13, fpr=1.13)
        jump = dict(root=V(0, 0, 1.10), pitch=.0, arch=0, look=0, twist=0,
                    hl=V(.17, -.02, 1.85), hr=V(-.17, -.02, 1.85),
                    fl=V(.13, 0, .20), fr=V(-.13, 0, .20), fpl=-.5, fpr=-.5)
        keys = [(0.0, stand), (.15, crouch), (.29, plank), (.37, plank), (.51, crouch), (.66, stand),
                (.76, jump), (.86, stand)]
        return build_full(rig, lerp_keys(keys, u))
    if slug == 'walking_knee_hug':
        keys = [(0.0, stand), (.14, knee_hug_pose(1, 1)), (.34, knee_hug_pose(1, 1)), (.50, stand),
                (.64, knee_hug_pose(-1, 1)), (.84, knee_hug_pose(-1, 1))]
        return build_full(rig, lerp_keys(keys, u))
    if slug == 'inchworm':
        fold = dict(root=V(0, .06, .78), pitch=1.55, arch=-.10, look=1.9, twist=0,
                    hl=V(.17, -.30, .014), hr=V(-.17, -.30, .014),
                    fl=V(.12, 0, .003), fr=V(-.12, 0, .003), fpl=0, fpr=0)
        mid = dict(root=V(0, -.20, .64), pitch=1.45, arch=-.04, look=1.5, twist=0,
                   hl=V(.20, -.80, .014), hr=V(-.20, -.80, .014),
                   fl=V(.12, 0, .003), fr=V(-.12, 0, .003), fpl=.5, fpr=.5)
        plank = dict(root=V(0, -.40, .43), pitch=1.40, arch=-.02, look=1.2, twist=0,
                     hl=V(.20, -1.08, .014), hr=V(-.20, -1.08, .014),
                     fl=V(.11, .28, .006), fr=V(-.11, .28, .006), fpl=1.13, fpr=1.13)
        keys = [(0.0, stand), (.16, fold), (.32, mid), (.46, plank), (.56, plank), (.70, mid), (.84, fold)]
        return build_full(rig, lerp_keys(keys, u))
    # walking_spiderman: lunge, hands down inside lead foot, lead-side arm rotates to ceiling.
    low = dict(root=V(0, 0, .37), pitch=1.20, arch=-.03, look=1.1, twist=0,
               hl=V(.04, -.62, .014), hr=V(-.24, -.60, .014),
               fl=V(.26, -.58, .003), fr=V(-.10, .70, .006), fpl=0, fpr=1.10)
    reach = dict(root=V(0, 0, .39), pitch=1.12, arch=-.02, look=.9, twist=-1.25,
                 hl=V(.30, -.42, 1.0), hr=V(-.24, -.60, .014),
                 fl=V(.26, -.58, .003), fr=V(-.10, .70, .006), fpl=0, fpr=1.10)
    keys = [(0.0, low), (.30, reach), (.62, reach), (.85, low)]
    return build_full(rig, lerp_keys(keys, u))


CLIPS = {
    # clip: (maker, seconds, azimuth, aspect)
    'knee_plank': (plank_hold, 3.0, 76, 2),
    'single_arm_plank': (plank_hold, 3.2, 58, 2),
    'stability_ball_plank': (stability_ball_plank, 3.0, 64, 2),
    'hollow_body_hold': (hollow_body_hold, 3.0, 70, 2),
    'reverse_plank': (reverse_plank, 3.0, 66, 2),
    'glute_bridge_march': (glute_bridge_march, 2.6, 84, 2),
    'bear_crawl_hold': (bear_crawl_hold, 3.0, 64, 2),
    'knee_side_plank': (side_plank_hold, 3.0, 22, 2),
    'side_plank': (side_plank_hold, 3.0, 22, 2),
    'side_plank_hip_dip': (side_plank_hip_dip, 3.0, 22, 2),
    'trx_row': (trx_row, 2.4, 50, 1),
    'burpee': (keyed, 2.4, 64, 1.2),
    'walking_knee_hug': (keyed, 3.2, 40, 1),
    'squat_thrust': (squat_thrust, 1.8, 64, 1.25),
    'snap_down': (snap_down, SNAP_SECONDS, 48, 1),
    'inchworm': (keyed, 4.4, 66, 2),
    'walking_spiderman': (keyed, 3.4, 40, 2),
}

# Clips whose teaching pose in lib/exerciseFigure/clips.ts isn't at KEY: the bottom of the dip, the top of the row.
KEY_PHASE = {'side_plank_hip_dip': .441, 'trx_row': .41}


def camera(frames, azimuth, aspect, env):
    cam = g.camera(frames, azimuth, aspect, None, None)
    if env and env[0] == 'stability_ball':
        m = env[1]
        c = V(m[0][3], m[1][3], BALL_R)
        right = cam['right']
        pts = [(p, .10) for f in frames for p in f['joints'].values()] + [(c, BALL_R + .02)]
        lo = min(p.dot(right) - r for p, r in pts)
        hi = max(p.dot(right) + r for p, r in pts)
        top = max(p.z + r for p, r in pts)
        cam.update(uc=(lo + hi) / 2, zc=(top - .08) / 2, ortho=max((hi - lo) * 1.12, (top + .13) * aspect * 1.07))
    if env and env[0] == 'lowbar':
        _, m, (dx, height, _, _) = env
        rows, at = [V(*row[:3]) for row in m[:3]], V(*(row[3] for row in m[:3]))
        pts = [(p, .10) for f in frames for p in f['joints'].values()]
        pts += [(rotate(rows, V(x, y, z)) + at, .04)
                for x in (-dx, dx) for y, z in ((-.24, 0), (.24, 0), (0, height))]
        lo = min(p.dot(cam['right']) - r for p, r in pts)
        hi = max(p.dot(cam['right']) + r for p, r in pts)
        top = max(p.z + r for p, r in pts)
        cam.update(uc=(lo + hi) / 2, zc=(top - .08) / 2, ortho=max((hi - lo) * 1.12, (top + .13) * aspect * 1.07))
    return cam


def make_clip(rig, name):
    maker, seconds, azimuth, aspect = CLIPS[name]
    fps = 20 if name == "squat_thrust" else FPS
    count = round(seconds * fps)
    frames, env = [], None
    for i in range(count):
        theta = TAU * (i / count - KEY_PHASE.get(name, KEY))
        made = maker(rig, name, theta)
        pose, env = made if isinstance(made, tuple) else (made, None)
        frames.append(pose.frame())
    frames.append(frames[0])
    consts = dict(clip=name, fps=fps, prop=None, camera=camera(frames, azimuth, aspect, env))
    if env:
        consts.update(zip(('env', 'envM', 'envDims'), env))
    return dict(name=name, consts=consts, frames=frames)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--out', type=Path, default=Path('/tmp/wf-swarm/warmups-core/custom'))
    parser.add_argument('--only', nargs='+')
    args = parser.parse_args()
    names = [n for n in CLIPS if not args.only or n in args.only]
    seed = (ROOT / 'convex/seedData.ts').read_text()
    assert all(f"slug: '{n}'" in seed for n in names)
    rig = g.Manny(json.loads(subprocess.check_output(['bun', '-e', g.DECODE_REFERENCE, 'assets/exercise-figure/goblet.wfm'], cwd=ROOT)))
    clips = [make_clip(rig, n) for n in names]
    for code, batch in (
        (g.ENCODE_AND_VERIFY, [clip for clip in clips if clip['name'] != 'squat_thrust']),
        (lower.ENCODE_AND_VERIFY, [clip for clip in clips if clip['name'] == 'squat_thrust']),
    ):
        if batch:
            res = subprocess.run(['bun', '-e', code, str(args.out.resolve())],
                                 input=json.dumps(batch, allow_nan=False), text=True, cwd=ROOT,
                                 stdout=subprocess.PIPE, check=True)
            print(res.stdout)



if __name__ == '__main__':
    main()
