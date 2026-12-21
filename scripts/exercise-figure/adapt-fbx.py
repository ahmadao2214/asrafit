"""
Deterministic adapted-pose synthesizer for AsraFit gym lifts that have no matching TricksUp clip.

No AI/ML anywhere. The Manny skeleton (exact segment lengths, torso/finger/foot offsets) is
read from a deterministic extract-fbx.py dump (default: the bench_press dump made by
batch-encode.mjs). Each lift is a set of keyframed effector targets; limbs are solved with
analytic two-bone IK, so every bone keeps its exact rest length. Camera, key phase and gates
come from extract-fbx.py's own helpers, so framing and gate maths match every other clip.

Usage (Blender's Python, or any Python 3 with numpy):
  Blender -b --factory-startup --python-exit-code 1 -P scripts/exercise-figure/adapt-fbx.py -- \
      <template_dump_dir> <manifest-adapt.json> <out_dumps_dir> [clip,clip...]
"""
import json
import math
import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
TEMPLATE_DIR, MANIFEST, OUT_ROOT = argv[0], argv[1], argv[2]
ONLY = set(argv[3].split(',')) if len(argv) > 3 and argv[3] else None

# Reuse extract-fbx.py's pure-numpy helpers (camera scoring, bounds, gates, key phase)
_src = open(os.path.join(HERE, 'extract-fbx.py')).read()
_start = _src.index("FINGERS = ['thumb'")
_end = _src.index('def main():')
XF = {'np': np, 'math': math, 'json': json, 'os': os, 'sys': sys, 'JOB': {}}
exec(compile(_src[_start:_end], 'extract-fbx-helpers', 'exec'), XF)
ALL = XF['ALL_JOINT_NAMES']

# ------------------------------------------------------------------ math
Z = np.array([0.0, 0.0, 1.0])


def unit(v):
    v = np.asarray(v, dtype=np.float64)
    return v / np.linalg.norm(v)


def frame_from(x, y):
    x = unit(x)
    y = unit(np.asarray(y, float) - x * float(np.dot(y, x)))
    return np.column_stack([x, y, np.cross(x, y)])


def rot_axis(axis, ang):
    a = unit(axis)
    K = np.array([[0, -a[2], a[1]], [a[2], 0, -a[0]], [-a[1], a[0], 0]])
    return np.eye(3) + math.sin(ang) * K + (1 - math.cos(ang)) * K @ K


def basis_map(src_a, src_b, dst_a, dst_b):
    """Rotation taking orthonormal frame (a, b) onto (a', b')."""
    return frame_from(dst_a, dst_b) @ frame_from(src_a, src_b).T


def ik2(root, target, l1, l2, pole):
    """Analytic two-bone IK: returns (mid, end) with exact lengths."""
    root = np.asarray(root, float)
    d = np.asarray(target, float) - root
    L = float(np.linalg.norm(d))
    L = min(max(L, abs(l1 - l2) + 1e-4), (l1 + l2) * 0.9995)
    u = unit(d)
    p = np.asarray(pole, float) - u * float(np.dot(pole, u))
    p = unit(p) if np.linalg.norm(p) > 1e-6 else unit(np.cross(u, [0.3, 0.2, 0.9]))
    a = (l1 * l1 - l2 * l2 + L * L) / (2 * L)
    h = math.sqrt(max(l1 * l1 - a * a, 0.0))
    mid = root + u * a + p * h
    end = mid + unit(root + u * L - mid) * l2
    return mid, end


def ease(t):
    t = min(max(t, 0.0), 1.0)
    return t * t * (3 - 2 * t)


def cyc(phi, hold=0.12):
    """0 -> 1 -> 0 over one loop with short holds at both ends (C1 smooth)."""
    x = phi % 1.0
    if x < 0.5:
        return ease((x - hold * 0.5) / (0.5 - hold))
    return ease((1.0 - x - hold * 0.5) / (0.5 - hold))


def lerp(a, b, s):
    return np.asarray(a, float) * (1 - s) + np.asarray(b, float) * s


# ------------------------------------------------------------------ template skeleton
_raw = json.load(open(os.path.join(TEMPLATE_DIR, 'inputs.json')))['frames']
_tclip = json.load(open(os.path.join(TEMPLATE_DIR, 'clip.json')))
T = _raw[sorted(_raw, key=int)[0]]
TJ = {k: np.array(v, float) for k, v in T['joints'].items()}

PELVIS_GROUP = ['pelvis', 'spine_01', 'spine_02', 'thigh_l', 'thigh_r']
CHEST_GROUP = ['spine_03', 'spine_04', 'spine_05', 'neck_01', 'neck_02', 'head',
               'clavicle_l', 'clavicle_r', 'upperarm_l', 'upperarm_r']
FING = [f'{f}_0{i}' for f in XF['FINGERS'] for i in (1, 2, 3)]

# Canonical frame: standing, spine +Z, facing -Y, athlete's left on +X.
_t_spine = unit(TJ['spine_05'] - TJ['pelvis'])
_t_left = unit(TJ['thigh_l'] - TJ['thigh_r'])
R0 = basis_map(_t_spine, _t_left, Z, [1.0, 0.0, 0.0])
CAN = {k: R0 @ (TJ[k] - TJ['pelvis']) for k in PELVIS_GROUP + CHEST_GROUP}
HEAD_R0 = R0 @ np.array(T['head_R'], float)
L_UA = {s: float(np.linalg.norm(TJ[f'lowerarm_{s}'] - TJ[f'upperarm_{s}'])) for s in 'lr'}
L_FA = {s: float(np.linalg.norm(TJ[f'hand_{s}'] - TJ[f'lowerarm_{s}'])) for s in 'lr'}
L_TH = {s: float(np.linalg.norm(TJ[f'calf_{s}'] - TJ[f'thigh_{s}'])) for s in 'lr'}
L_CA = {s: float(np.linalg.norm(TJ[f'foot_{s}'] - TJ[f'calf_{s}'])) for s in 'lr'}

# Hand frame: x = forearm dir, y = index->pinky knuckle line. Fingers and grip point ride on it.
HAND = {}
_bar = np.array(T['prop_M'], float)
_bc = _bar[:3, :3] @ np.array([0.0, 0.0, 0.202]) + _bar[:3, 3]
_bax = unit(_bar[:3, :3] @ np.array([1.0, 0.0, 0.0]))
for s in 'lr':
    F = frame_from(TJ[f'hand_{s}'] - TJ[f'lowerarm_{s}'], TJ[f'pinky_01_{s}'] - TJ[f'index_01_{s}'])
    fing = {n: F.T @ (TJ[f'{n}_{s}'] - TJ[f'hand_{s}']) for n in FING}
    v = TJ[f'hand_{s}'] - _bc
    grip_w = _bc + _bax * float(np.dot(v, _bax))
    HAND[s] = {'fing': fing, 'grip': F.T @ (grip_w - TJ[f'hand_{s}'])}

# Foot frame: x = horizontal heading, z = foot_up. Template feet are planted flat.
FOOT = {}
for s in 'lr':
    up = np.array(T[f'foot_up_{s}'], float)
    head = TJ[f'ball_{s}'] - TJ[f'foot_{s}']
    F = frame_from(head - up * float(np.dot(head, up)), np.cross(up, head))
    FOOT[s] = {'ball': F.T @ head, 'up': F.T @ up}
ANKLE_Z = float(TJ['foot_l'][2])  # flat-foot ankle height (sole ~0 mm)


# ------------------------------------------------------------------ pose builder
def pose(P, Rp, Rc=None, arms=None, legs=None, head_tilt=0.0):
    """P: pelvis world pos. Rp: canonical->world rotation of pelvis. Rc: extra chest rotation
    (canonical, about spine_02). arms/legs: dict side -> spec."""
    Rc = np.eye(3) if Rc is None else Rc
    J = {}
    piv = CAN['spine_02']
    for k in PELVIS_GROUP:
        J[k] = P + Rp @ CAN[k]
    for k in CHEST_GROUP:
        J[k] = P + Rp @ (piv + Rc @ (CAN[k] - piv))
    Rchest = Rp @ Rc
    fu = {}
    for s in 'lr':
        a = arms[s]
        sh = J[f'upperarm_{s}']
        wrist = a['wrist'](J, Rchest) if callable(a['wrist']) else np.asarray(a['wrist'], float)
        pole = a['pole'](J, Rchest) if callable(a['pole']) else np.asarray(a['pole'], float)
        el, wr = ik2(sh, wrist, L_UA[s], L_FA[s], pole)
        J[f'lowerarm_{s}'], J[f'hand_{s}'] = el, wr
        kn = a['knuckle'](J, Rchest) if callable(a['knuckle']) else np.asarray(a['knuckle'], float)
        Fh = frame_from(wr - el, kn)
        for n, off in HAND[s]['fing'].items():
            J[f'{n}_{s}'] = wr + Fh @ off
        a['_grip'] = wr + Fh @ HAND[s]['grip']
        a['_Fh'] = Fh
        g = legs[s]
        hip = J[f'thigh_{s}']
        ank = np.asarray(g['ankle'], float)
        kn_, an_ = ik2(hip, ank, L_TH[s], L_CA[s], np.asarray(g['pole'], float))
        J[f'calf_{s}'], J[f'foot_{s}'] = kn_, an_
        up = np.asarray(g.get('up', Z), float)
        Ff = frame_from(np.asarray(g['heading'], float) - up * float(np.dot(g['heading'], up)),
                        np.cross(up, g['heading']))
        J[f'ball_{s}'] = an_ + Ff @ FOOT[s]['ball']
        fu[s] = Ff @ FOOT[s]['up']
    Rh = Rchest @ rot_axis([1, 0, 0], head_tilt)
    return {
        'joints': {k: [float(x) for x in J[k]] for k in ALL},
        'foot_up_l': [float(x) for x in fu['l']],
        'foot_up_r': [float(x) for x in fu['r']],
        'head_R': (Rh @ HEAD_R0).tolist(),
    }, arms


def M4(R, t):
    M = np.eye(4)
    M[:3, :3] = R
    M[:3, 3] = t
    return M.tolist()


def barbell_M(arms):
    c = 0.5 * (arms['l']['_grip'] + arms['r']['_grip'])
    ax = unit(arms['l']['_grip'] - arms['r']['_grip'])
    y = unit(np.cross(Z, ax))
    R = np.column_stack([ax, y, np.cross(ax, y)])
    return M4(R, c - R @ np.array([0.0, 0.0, 0.202]))


def dumbbell_M(arm):
    Fh = arm['_Fh']
    ax = Fh[:, 1]                      # handle runs along the knuckle line
    zz = -Fh[:, 0]                     # local z back toward the forearm
    R = frame_from(ax, zz)
    R = np.column_stack([R[:, 0], -R[:, 2], R[:, 1]])  # (x, y, z) right-handed with z ~ zz
    return M4(R, arm['_grip'] - R @ np.array([0.0, 0.0, 0.0621]))


# ------------------------------------------------------------------ orientations
def R_face(spine, face):
    """Canonical (spine +Z, face -Y) -> world."""
    s = unit(spine)
    f = unit(np.asarray(face, float) - s * float(np.dot(face, s)))
    return basis_map(Z, [0, -1.0, 0], s, f)


SUPINE = R_face([0, 1, 0], [0, 0, 1])          # head +Y, face up
PRONE = R_face([0, 1, 0], [0, 0, -1])          # head +Y, face down
STAND = np.eye(3)


def standing_legs(stance=0.13, stagger=0.0, bend_pole=(0, -1, 0.0)):
    return {
        'l': {'ankle': [stance, -stagger, ANKLE_Z], 'pole': list(bend_pole), 'heading': [0.12, -1, 0]},
        'r': {'ankle': [-stance, stagger, ANKLE_Z], 'pole': list(bend_pole), 'heading': [-0.12, -1, 0]},
    }


STAND_Z = 0.925


def side_off(J, R, s, v):
    """Shoulder + offset given in canonical coordinates mirrored for side (x is outward)."""
    sgn = 1.0 if s == 'l' else -1.0
    return J[f'upperarm_{s}'] + R @ np.array([sgn * v[0], v[1], v[2]])


# ------------------------------------------------------------------ lifts
BENCH_FLAT_Y = (np.array([[0, -1.0, 0, 0], [1.0, 0, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]]), [0.564, 0.185, 0.42, 0.055])
BENCH_FLAT_X = (np.eye(4), [0.564, 0.185, 0.42, 0.055])


def incline_env(angle, seat=0.34):
    M = np.array([[0, -1.0, 0, 0], [1.0, 0, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]])
    return M, [seat, 0.78, 0.165, angle]


def supine_bench_legs():
    return {
        'l': {'ankle': [0.27, -0.62, ANKLE_Z], 'pole': [0.3, 0, 1], 'heading': [0.25, -1, 0]},
        'r': {'ankle': [-0.27, -0.62, ANKLE_Z], 'pole': [-0.3, 0, 1], 'heading': [-0.25, -1, 0]},
    }


def lift_db_bench(phi, mode):
    s = cyc(phi)  # 0 = top (lockout), 1 = bottom
    P = np.array([0.0, -0.126, 0.535])
    rot = 0.0
    arms = {}
    for sd in 'lr':
        sgn = 1.0 if sd == 'l' else -1.0
        top = lambda J, R, sgn=sgn, sd=sd: J[f'upperarm_{sd}'] + np.array([-sgn * 0.03, -0.04, 0.52])
        bot = lambda J, R, sgn=sgn, sd=sd: J[f'upperarm_{sd}'] + np.array([sgn * 0.12, -0.05, 0.12])
        arms[sd] = {
            'wrist': (lambda J, R, top=top, bot=bot, s=s: lerp(top(J, R), bot(J, R), s)),
            'pole': [sgn * 0.8, -0.2, -1.0],
            'knuckle': [-sgn, 0, 0],
        }
    if mode in ('single', 'rot'):
        # left arm braces on the bench edge beside the hip
        arms['l'] = {'wrist': [0.25, -0.02, 0.43], 'pole': [1, 0.2, 0.2], 'knuckle': [0, -1, 0]}
    if mode == 'rot':
        rot = -0.22 * (1 - s)  # reach across at lockout, small torso rotation
        arms['r']['wrist'] = (lambda J, R, s=s: lerp(J['upperarm_r'] + np.array([0.20, -0.04, 0.48]),
                                                      J['upperarm_r'] + np.array([-0.12, -0.05, 0.12]), s))
    Rc = rot_axis([0, 0, 1], rot)
    fr, arms = pose(P, SUPINE, Rc, arms, supine_bench_legs())
    if mode == 'dual':
        fr['prop_M'] = dumbbell_M(arms['l'])
        fr['prop2_M'] = dumbbell_M(arms['r'])
    else:
        fr['prop_M'] = dumbbell_M(arms['r'])
        fr['prop2_M'] = None
    return fr


def incline_body(angle):
    d = np.array([0.0, math.cos(angle), math.sin(angle)])
    n = np.array([0.0, -math.sin(angle), math.cos(angle)])
    P = np.array([0, 0, 0.40]) + n * (0.028 + 0.112) + d * 0.04
    return P, R_face(d, n), d, n


def lift_incline(phi, prop, angle):
    s = cyc(phi)
    P, Rp, d, n = incline_body(angle)
    arms = {}
    for sd in 'lr':
        sgn = 1.0 if sd == 'l' else -1.0
        wide = 0.10 if prop == 'barbell' else 0.12

        def wrist(J, R, sd=sd, sgn=sgn, wide=wide, s=s):
            sh = J[f'upperarm_{sd}']
            bot = sh + n * 0.13 + np.array([sgn * wide, 0, 0])
            top = bot.copy()
            hz = 0.52 ** 2 - float(np.sum((bot[:2] - sh[:2]) ** 2))
            top[2] = sh[2] + math.sqrt(max(hz, 0.01))
            return lerp(top, bot, s)
        arms[sd] = {'wrist': wrist, 'pole': [sgn * 1.0, 0.2, -0.8], 'knuckle': [-sgn, 0, 0]}
    legs = {
        'l': {'ankle': [0.24, -0.58, ANKLE_Z], 'pole': [0.2, -1, 0.6], 'heading': [0.25, -1, 0]},
        'r': {'ankle': [-0.24, -0.58, ANKLE_Z], 'pole': [-0.2, -1, 0.6], 'heading': [-0.25, -1, 0]},
    }
    fr, arms = pose(P, Rp, None, arms, legs)
    if prop == 'barbell':
        fr['prop_M'] = barbell_M(arms)
        fr['prop2_M'] = None
    else:
        fr['prop_M'] = dumbbell_M(arms['l'])
        fr['prop2_M'] = dumbbell_M(arms['r'])
    return fr


def lift_db_row(phi):
    s = cyc(phi)  # 0 = hang, 1 = row to hip
    Rp = R_face([0, 1, -0.10], [0, 0, -1])
    P = np.array([0.06, -0.20, 0.905])
    legs = {
        # left (world -X) knee on the bench, shin along the pad, toes back
        'l': {'ankle': [-0.04, -0.62, 0.50], 'pole': [0, 0.2, -1], 'heading': [0, -1, 0], 'up': [0, 0, -1]},
        'r': {'ankle': [0.40, -0.24, ANKLE_Z], 'pole': [0.1, 1, 0], 'heading': [0.2, -1, 0]},
    }
    arms = {
        'l': {'wrist': [-0.10, 0.38, 0.49], 'pole': [-0.3, -1, 0.3], 'knuckle': [0, -1, 0]},
        'r': {'wrist': (lambda J, R: lerp(J['upperarm_r'] + np.array([0.06, 0.0, -0.52]),
                                          J['upperarm_r'] + np.array([0.08, -0.26, -0.18]), s)),
              'pole': [0.2, -0.6, 1.0], 'knuckle': [0, 1, 0]},
    }
    fr, arms = pose(P, Rp, None, arms, legs)
    fr['prop_M'] = dumbbell_M(arms['r'])
    fr['prop2_M'] = None
    return fr


def lift_chest_supported(phi, angle):
    s = cyc(phi)
    d = np.array([0.0, math.cos(angle), math.sin(angle)])
    n = np.array([0.0, -math.sin(angle), math.cos(angle)])
    P = np.array([0, 0, 0.40]) + n * (0.028 + 0.118) + d * 0.46
    Rp = R_face(d, -n)
    legs = {
        'l': {'ankle': [0.30, -0.20, ANKLE_Z], 'pole': [0.3, -1, 0], 'heading': [0.2, 1, 0]},
        'r': {'ankle': [-0.30, -0.20, ANKLE_Z], 'pole': [-0.3, -1, 0], 'heading': [-0.2, 1, 0]},
    }
    arms = {}
    for sd in 'lr':
        sgn = 1.0 if sd == 'l' else -1.0
        arms[sd] = {
            'wrist': (lambda J, R, sd=sd, sgn=sgn: lerp(J[f'upperarm_{sd}'] + np.array([sgn * 0.05, 0.04, -0.53]),
                                                        J[f'upperarm_{sd}'] + np.array([sgn * 0.10, -0.22, -0.22]), s)),
            'pole': [sgn * 0.3, -0.6, 1.0],
            'knuckle': [0, 1, 0],
        }
    fr, arms = pose(P, Rp, None, arms, legs)
    fr['prop_M'] = dumbbell_M(arms['l'])
    fr['prop2_M'] = dumbbell_M(arms['r'])
    return fr


def seated_legs():
    return {
        'l': {'ankle': [0.17, -0.50, ANKLE_Z], 'pole': [0.1, -1, 0.3], 'heading': [0.15, -1, 0]},
        'r': {'ankle': [-0.17, -0.50, ANKLE_Z], 'pole': [-0.1, -1, 0.3], 'heading': [-0.15, -1, 0]},
    }


SEAT_P = np.array([0.0, 0.04, 0.42 + 0.10])


def lift_pulldown(phi, grip):
    # Pull straight down from the pulley to the upper chest. Keep the pelvis planted
    # and allow a little thoracic extension as the elbows drive down.
    s = cyc(phi)
    wide = grip == 'wide'
    bar_z = (1.58 if wide else 1.63) * (1 - s) + 1.015 * s
    x = .48 if wide else .115
    drop = (x - .42) * .07 / .18 if wide else 0  # slope of the angled grips
    arms = {}
    legs = seated_legs()
    for side, sign in (('l', 1), ('r', -1)):
        target = np.array([sign * x, 0, bar_z - drop])
        pole = [sign * (.8 if wide else .36), .20 if wide else -.30, -1]
        # Solve to the grip first, then back up the forearm by the wrist-to-bar offset.
        def wrist(J, R, side=side, target=target, pole=pole):
            offset = HAND[side]['grip'][0]
            elbow, palm = ik2(J['upperarm_' + side], target, L_UA[side], L_FA[side] + offset, pole)
            return palm - unit(palm - elbow) * offset
        arms[side] = {'wrist': wrist, 'pole': pole, 'knuckle': [-sign, 0, .39 if wide else 0]}
        legs[side]['ankle'][1] = -.39
    fr, _ = pose(np.array([0., .085, .52]), STAND, rot_axis([1, 0, 0], -.10 - .06 * s),
                 arms, legs)
    fr['prop_M'] = M4(STAND, [0, 0, bar_z])
    fr['prop2_M'] = None
    return fr


def lift_straight_arm(phi):
    s = cyc(phi)  # 0 = arms up/forward, 1 = bar at thighs
    hinge = 0.42
    Rp = rot_axis([1, 0, 0], hinge * 0.55)
    Rc = rot_axis([1, 0, 0], hinge * 0.35)
    P = np.array([0.0, 0.10, 0.90])
    th = math.radians(lerp(118, 22, s))  # arm angle from torso line toward head
    arms = {}
    for sd in 'lr':
        sgn = 1.0 if sd == 'l' else -1.0

        def wrist(J, R, sgn=sgn, sd=sd):
            sh = J[f'upperarm_{sd}']
            down = -(R @ Z)
            fwd = R @ np.array([0, -1.0, 0])
            v = down * math.cos(th) + fwd * math.sin(th)
            return sh + v * 0.535 + np.array([sgn * 0.02, 0, 0])
        arms[sd] = {'wrist': wrist, 'pole': [sgn * 0.3, 1.0, 0.0], 'knuckle': [-sgn, 0, 0]}
    legs = standing_legs(0.14, 0.0, (0, -1, 0))
    fr, arms = pose(P, Rp, Rc, arms, legs)
    fr['prop_M'] = barbell_M(arms)
    fr['prop2_M'] = None
    return fr


def lift_face_pull(phi):
    s = cyc(phi)  # 0 = arms forward, 1 = hands by ears
    P = np.array([0.0, 0.02, STAND_Z])
    Rp = rot_axis([1, 0, 0], -0.05)
    arms = {}
    for sd in 'lr':
        sgn = 1.0 if sd == 'l' else -1.0
        arms[sd] = {
            'wrist': (lambda J, R, sd=sd, sgn=sgn: lerp(J[f'upperarm_{sd}'] + np.array([-sgn * 0.08, -0.50, 0.06]),
                                                        J[f'upperarm_{sd}'] + np.array([sgn * 0.08, -0.06, 0.22]), s)),
            'pole': [sgn * 1.0, 0.3, 0.9], 'knuckle': [0, 0, -1],
        }
    fr, arms = pose(P, Rp, None, arms, standing_legs(0.15, 0.10))
    fr['prop_M'] = None
    fr['prop2_M'] = None
    return fr


def lift_cable_row(phi):
    s = cyc(phi)  # 0 = reach, 1 = handle to torso
    lean = 0.22 * (1 - s)
    Rp = rot_axis([1, 0, 0], lean * 0.6)
    Rc = rot_axis([1, 0, 0], lean * 0.4)
    arms = {}
    for sd in 'lr':
        sgn = 1.0 if sd == 'l' else -1.0
        arms[sd] = {
            'wrist': (lambda J, R, sd=sd, sgn=sgn: lerp(J[f'upperarm_{sd}'] + np.array([-sgn * 0.10, -0.52, -0.08]),
                                                        np.array([sgn * 0.09, J['pelvis'][1] - 0.12, J['pelvis'][2] + 0.24]), s)),
            'pole': [sgn * 0.4, 1.0, -0.6], 'knuckle': [0, 0, -1],
        }
    fr, arms = pose(SEAT_P, Rp, Rc, arms, seated_legs())
    fr['prop_M'] = None
    fr['prop2_M'] = None
    return fr


def lift_single_cable_row(phi):
    s = cyc(phi)
    P = np.array([0.0, 0.02, STAND_Z - 0.03])
    Rp = rot_axis([1, 0, 0], 0.12)
    arms = {
        'l': {'wrist': (lambda J, R: J['pelvis'] + np.array([0.21, -0.02, 0.06])), 'pole': [1, 0.6, 0], 'knuckle': [0, 0, -1]},
        'r': {'wrist': (lambda J, R: lerp(J['upperarm_r'] + np.array([0.10, -0.52, -0.06]),
                                          np.array([-0.24, J['pelvis'][1] + 0.04, J['pelvis'][2] + 0.22]), s)),
              'pole': [-0.5, 1.0, -0.5], 'knuckle': [0, 0, -1]},
    }
    legs = standing_legs(0.13, 0.17, (0, -1, 0))
    fr, arms = pose(P, Rp, None, arms, legs)
    fr['prop_M'] = None
    fr['prop2_M'] = None
    return fr


def lift_band_row(phi):
    s = cyc(phi)
    P = np.array([0.0, 0.03, STAND_Z - 0.04])
    Rp = rot_axis([1, 0, 0], 0.08)
    arms = {}
    for sd in 'lr':
        sgn = 1.0 if sd == 'l' else -1.0
        arms[sd] = {
            'wrist': (lambda J, R, sd=sd, sgn=sgn: lerp(J[f'upperarm_{sd}'] + np.array([-sgn * 0.02, -0.52, -0.10]),
                                                        np.array([sgn * 0.22, J['pelvis'][1] + 0.02, J['pelvis'][2] + 0.30]), s)),
            'pole': [sgn * 0.6, 1.0, -0.3], 'knuckle': [0, 0, -1],
        }
    fr, arms = pose(P, Rp, None, arms, standing_legs(0.16, 0.0, (0, -1, 0)))
    fr['prop_M'] = None
    fr['prop2_M'] = None
    return fr


def lift_hip_flexor(phi):
    s = cyc(phi)  # 0 = tall half-kneel, 1 = pelvis pushed forward
    K = np.array([-0.11, 0.20, 0.075])  # right knee on the floor
    a = math.radians(lerp(8, 34, s))
    hip_r = K + L_TH['r'] * np.array([0, -math.sin(a), math.cos(a)])
    Rp = rot_axis([1, 0, 0], -0.06 - 0.06 * s)
    P = hip_r - Rp @ CAN['thigh_r']
    legs = {
        'l': {'ankle': [0.12, -0.50 + 0.0, ANKLE_Z], 'pole': [0, -1, 0.2], 'heading': [0.1, -1, 0]},
        'r': {'ankle': [-0.11, 0.20 + L_CA['r'] * 0.97, 0.14], 'pole': [0, 0, -1], 'heading': [0, 1, -0.35], 'up': [0, 0.35, 1]},
    }
    arms = {}
    for sd in 'lr':
        sgn = 1.0 if sd == 'l' else -1.0
        arms[sd] = {'wrist': (lambda J, R, sgn=sgn: J['pelvis'] + R @ np.array([sgn * 0.20, -0.02, 0.07])),
                    'pole': [sgn * 1.0, 0.8, 0], 'knuckle': [0, 0, -1]}
    fr, arms = pose(P, Rp, None, arms, legs)
    fr['prop_M'] = None
    fr['prop2_M'] = None
    return fr


# Support hand for the quadruped rotation: wrist pinned over a palm laid flat on the floor.
THOR_WRIST = np.array([-0.17, 0.30, 0.032])
THOR_REACH = 0.975  # shoulder-to-wrist as a share of the arm: a soft, never locked, support elbow


def _thor_chest(P, Rp, rot):
    """Axial rotation as authored, plus the thoracic flexion (+) or extension (-) that keeps the
    support shoulder at THOR_REACH from the planted wrist, so the arm never has to stretch."""
    piv = CAN['spine_02']
    Rr = rot_axis([0, 0, 1], rot)
    reach = THOR_REACH * (L_UA['l'] + L_FA['l'])

    def gap(flex):
        Rc = rot_axis([1, 0, 0], flex) @ Rr
        sh = P + Rp @ (piv + Rc @ (CAN['upperarm_l'] - piv))
        return float(np.linalg.norm(sh - THOR_WRIST)) - reach

    lo, hi = -0.6, 0.9  # gap shrinks as the chest rounds toward the floor
    for _ in range(60):
        mid = 0.5 * (lo + hi)
        lo, hi = (mid, hi) if gap(mid) > 0 else (lo, mid)
    return rot_axis([1, 0, 0], 0.5 * (lo + hi)) @ Rr


def _flat_hand(J, sd, W, fwd, out):
    """Palm and fingers flat on the floor, fingers along `fwd`, `out` toward the pinky. Knuckles
    keep their template spread and distance from the wrist; every finger bone keeps its length."""
    fwd, out = unit(fwd), unit(out)
    hz = (0.016, 0.012, 0.010)  # joint-centre heights: about one finger radius above the floor
    for f in XF['FINGERS']:
        o = HAND[sd]['fing'][f'{f}_01']
        dirs = (unit(fwd * o[0] + out * o[1]), unit(fwd - out) if f == 'thumb' else fwd)
        prev, prev_t = W, TJ[f'hand_{sd}']
        for i in (1, 2, 3):
            seg = float(np.linalg.norm(TJ[f'{f}_0{i}_{sd}'] - prev_t))
            dz = hz[i - 1] - prev[2]
            run = math.sqrt(max(seg * seg - dz * dz, 0.0))
            prev = prev + dirs[min(i - 1, 1)] * run + Z * dz
            prev_t = TJ[f'{f}_0{i}_{sd}']
            J[f'{f}_0{i}_{sd}'] = prev


def lift_thoracic(phi):
    s = cyc(phi)  # 0 = right side open to the ceiling, 1 = right elbow tucked toward the floor
    Rp = R_face([0, 1, 0.10], [0, 0, -1])
    P = np.array([0.0, -0.18, 0.50])
    Rc = _thor_chest(P, Rp, lerp(-0.35, 0.95, s))  # canonical spine axis, as authored
    legs = {
        'l': {'ankle': [-0.11, -0.60, 0.075], 'pole': [0, 0.3, -1], 'heading': [0, -1, 0], 'up': [0, 0, -1]},
        'r': {'ankle': [0.11, -0.60, 0.075], 'pole': [0, 0.3, -1], 'heading': [0, -1, 0], 'up': [0, 0, -1]},
    }
    arms = {
        # athlete's left (world -X) braces on the floor; the elbow folds back, never sideways
        'l': {'wrist': THOR_WRIST, 'pole': [-0.3, -1, 0], 'knuckle': [-1, 0, 0]},
        # right hand behind the head, rides with the chest
        'r': {'wrist': (lambda J, R: J['head'] + R @ np.array([-0.11, 0.07, -0.02])),
              'pole': (lambda J, R: R @ np.array([-1.0, 0.3, 0.2])),
              'knuckle': (lambda J, R: R @ np.array([0, 0, 1.0]))},
    }
    fr, arms = pose(P, Rp, Rc, arms, legs)
    J = {k: np.array(v) for k, v in fr['joints'].items()}
    _flat_hand(J, 'l', np.array(fr['joints']['hand_l']), [0, 1, 0], [-1, 0, 0])
    fr['joints'] = {k: [float(x) for x in J[k]] for k in ALL}
    fr['prop_M'] = None
    fr['prop2_M'] = None
    return fr


def lift_arm_circles(phi):
    th = 2 * math.pi * 2 * phi  # two circles per loop
    P = np.array([0.0, 0.0, STAND_Z])
    arms = {}
    for sd in 'lr':
        sgn = 1.0 if sd == 'l' else -1.0
        arms[sd] = {
            'wrist': (lambda J, R, sd=sd, sgn=sgn: J[f'upperarm_{sd}'] + np.array([sgn * 0.50, 0.13 * math.cos(th), 0.03 + 0.13 * math.sin(th)])),
            'pole': [0, 0.4, -1], 'knuckle': [0, 1, 0],
        }
    fr, arms = pose(P, STAND, None, arms, standing_legs(0.15))
    fr['prop_M'] = None
    fr['prop2_M'] = None
    return fr


def lift_ham_curl(phi):
    s = cyc(phi)  # 0 = legs long, 1 = heels to glutes
    P = np.array([0.0, -0.30, 0.535])
    Rp = PRONE
    k = math.radians(lerp(8, 118, s))
    legs = {}
    for sd in 'lr':
        sgn = 1.0 if sd == 'l' else -1.0
        x = -sgn * 0.10  # prone: athlete's left is world -X
        knee = np.array([x, -0.30 - 0.44, 0.50])
        ank = knee + L_CA[sd] * 0.999 * np.array([0, -math.cos(k), math.sin(k)])
        legs[sd] = {'ankle': ank, 'pole': [0, -1, -0.3], 'heading': [0, -math.sin(k), -math.cos(k)] if s > 0 else [0, 0.05, -1],
                    'up': [0, math.cos(k), -math.sin(k)] if s > 0 else [0, -1, 0]}
        legs[sd]['heading'] = [0, -math.sin(k), -math.cos(k)]
        legs[sd]['up'] = [0, -math.cos(k), math.sin(k)]
    arms = {}
    for sd in 'lr':
        sgn = 1.0 if sd == 'l' else -1.0
        arms[sd] = {'wrist': [-sgn * 0.21, 0.42, 0.38], 'pole': [-sgn * 1.0, -0.3, 0.3], 'knuckle': [0, 1, 0]}
    fr, arms = pose(P, Rp, None, arms, legs)
    fr['prop_M'] = None
    fr['prop2_M'] = None
    return fr


LIFTS = {
    'db_bench_press': lambda p: lift_db_bench(p, 'dual'),
    'sa_db_bench_press': lambda p: lift_db_bench(p, 'single'),
    'sa_rotational_bench_press': lambda p: lift_db_bench(p, 'rot'),
    'incline_db_press': lambda p: lift_incline(p, 'dumbbell', 0.56),
    'incline_bench_press': lambda p: lift_incline(p, 'barbell', 0.56),
    'db_row': lift_db_row,
    'chest_supported_row': lambda p: lift_chest_supported(p, 0.70),
    'lat_pulldown': lambda p: lift_pulldown(p, 'wide'),
    'close_grip_lat_pulldown': lambda p: lift_pulldown(p, 'close'),
    'straight_arm_pulldown': lift_straight_arm,
    'face_pull': lift_face_pull,
    'cable_row': lift_cable_row,
    'single_arm_cable_row': lift_single_cable_row,
    'band_row': lift_band_row,
    'hip_flexor_stretch': lift_hip_flexor,
    'thoracic_rotation': lift_thoracic,
    'arm_circles': lift_arm_circles,
    'hamstring_curl': lift_ham_curl,
}

ENVS = {
    'bench_y': BENCH_FLAT_Y,
    'bench_x': BENCH_FLAT_X,
    # Seat top, roller centre, pulley centre, roller distance forward of pulley (metres).
    'lat_machine': (np.eye(4), [.42, .62, 1.90, .23]),
    'incline_056': incline_env(0.56),
    'incline_070': incline_env(0.70),
}


def build(c):
    lift = LIFTS[c['lift']]
    N = int(c.get('frames', 90))
    frames = []
    for i in range(N):
        f = lift(i / (N - 1))
        f['fi'] = i
        frames.append(f)
    prop_kind = c.get('prop')
    prop2_kind = c.get('prop2')
    env_kind = c.get('env')
    env_M, env_dims = (None, None)
    if c.get('env_preset'):
        M, dims = ENVS[c['env_preset']]
        env_M, env_dims = np.array(M, float), list(dims)
    auto_az, _ = XF['score_azimuths'](frames, prop_kind, prop2_kind, env_kind, env_M, env_dims)
    cam_az = float(c['az']) if c.get('az') is not None else auto_az
    u0, u1, zt = XF['frame_bounds_for_az'](frames, cam_az, prop_kind, prop2_kind, env_kind, env_M, env_dims)
    aspect = float(c['aspect']) if c.get('aspect') is not None else (
        2.0 if (zt < 1.05 and (u1 - u0) / max(zt, 0.30) > 1.45) else 1.0)
    fill = 0.86 if aspect >= 1.8 else 0.80
    res_x = 720
    res_y = int(round(res_x / aspect / 2)) * 2
    ortho = max(u1 - u0, zt * res_x / res_y) / fill
    az = math.radians(cam_az)
    key_phase = float(c['key_phase']) if c.get('key_phase') is not None else XF['choose_key_phase'](frames)
    gates = XF['check_gates'](frames, prop_kind, prop2_kind, env_kind, env_M, env_dims)
    meta = {
        'clip': c['clip'], 'first': 0, 'last': N - 1, 'fps': 30,
        'prop': prop_kind, 'prop2': prop2_kind, 'env': env_kind,
        'env_M': env_M.tolist() if env_M is not None else None,
        'env_dims': env_dims,
        'key_phase': key_phase,
        'camera': {
            'right': [math.cos(az), math.sin(az), 0.0], 'dir': [math.sin(az), -math.cos(az), 0.0],
            'up': [0.0, 0.0, 1.0], 'uc': 0.5 * (u0 + u1), 'zc': 0.5 * zt, 'ortho': ortho,
            'aspect': res_x / res_y, 'az_deg': cam_az, 'auto_az_deg': auto_az, 'fill': fill,
            'px_per_m_720': res_x / ortho, 'floor_row_720': res_y / 2 + 0.5 * zt * res_x / ortho,
            'res': [res_x, res_y],
        },
        'joint_names': ALL,
        'gates': gates,
    }
    out = os.path.join(OUT_ROOT, c['clip'])
    os.makedirs(out, exist_ok=True)
    json.dump(meta, open(os.path.join(out, 'clip.json'), 'w'), indent=2)
    fo = {str(f['fi']): {k: f[k] for k in ('joints', 'foot_up_l', 'foot_up_r', 'head_R', 'prop_M', 'prop2_M')} for f in frames}
    json.dump({'frames': fo}, open(os.path.join(out, 'inputs.json'), 'w'))
    print(f"ADAPTED {c['clip']}: {N}f az={cam_az:.0f} asp={res_x / res_y:.1f} key={key_phase} "
          f"seam={gates['loopSeamMm']:.3f} sole={gates['minSoleZMm']:.1f} drift={gates['maxBoneDriftMm']:.4f} "
          f"minJointZ={gates['minJointZMm']:.1f}", flush=True)


def main():
    man = json.load(open(MANIFEST))
    for c in man['clips']:
        if ONLY and c['clip'] not in ONLY:
            continue
        build(c)


main()
