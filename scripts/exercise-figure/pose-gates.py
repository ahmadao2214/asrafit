#!/usr/bin/env python3
"""Code-level pose gates for synthesized clips: run before looking at a render.

Each gate measures the pose a coach would check by eye (joint angles, contacts, alignment)
on every frame of the loop. Usage:
  python3 scripts/exercise-figure/pose-gates.py knee_plank snap_down drop_landing
"""

import importlib.util
import json
import math
from pathlib import Path
import subprocess
import sys

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('custom', HERE / 'build-warmups-core-custom.py')
c = importlib.util.module_from_spec(spec)
spec.loader.exec_module(c)
g = c.g
V = g.V
lower_spec = importlib.util.spec_from_file_location('lower', HERE / 'build-lower-plyo-custom.py')
lower = importlib.util.module_from_spec(lower_spec)
lower_spec.loader.exec_module(lower)


def angle(a, b, c_):
    """Inner angle at b, degrees."""
    u, v = (a - b).unit(), (c_ - b).unit()
    return math.degrees(math.acos(max(-1, min(1, u.dot(v)))))


def elevation(a, b):
    """Degrees the segment a->b rises above the floor."""
    d = b - a
    return math.degrees(math.atan2(d.z, math.hypot(d.x, d.y)))


def mid(j, name):
    return (j[name + '_l'] + j[name + '_r']) * .5


def knee_plank(clip):
    rows = []
    for f in clip['frames']:
        j = f['joints']
        sh, hip, knee, ank = mid(j, 'upperarm'), mid(j, 'thigh'), mid(j, 'calf'), mid(j, 'foot')
        elbow = mid(j, 'lowerarm')
        rows.append(dict(
            line_deg=angle(sh, hip, knee),            # shoulders-hips-knees: one straight board
            knee_flex_deg=angle(hip, knee, ank),      # bent knee, feet off the floor
            shin_rise_deg=elevation(knee, ank),
            elbow_under_shoulder_cm=100 * abs(elbow.y - sh.y),
            elbow_z_cm=100 * elbow.z, knee_z_cm=100 * knee.z,
            feet_z_cm=100 * min(j['ball_l'].z, j['ball_r'].z),
            min_z_cm=100 * min(p.z for p in j.values()),
            torso_rise_deg=elevation(knee, sh),
        ))
    return rows, [
        ('shoulder-hip-knee line within 8 deg of straight', lambda r: abs(180 - r['line_deg']) <= 8),
        ('knee bent 80-125 deg', lambda r: 80 <= r['knee_flex_deg'] <= 125),
        ('shins lifted 30-70 deg off the floor', lambda r: 30 <= r['shin_rise_deg'] <= 70),
        ('elbows within 6 cm of under the shoulders', lambda r: r['elbow_under_shoulder_cm'] <= 6),
        ('elbows and knees on the floor (< 9 cm)', lambda r: r['elbow_z_cm'] < 9 and r['knee_z_cm'] < 9),
        ('feet clear of the floor by 10 cm', lambda r: r['feet_z_cm'] >= 10),
        ('nothing below the floor', lambda r: r['min_z_cm'] >= -1),
        ('torso inclined 10-25 deg from knees', lambda r: 10 <= r['torso_rise_deg'] <= 25),
    ]


def snap_down(clip):
    rows = []
    fps = clip['consts']['fps']
    for i, f in enumerate(clip['frames']):
        j = f['joints']
        hip, knee, ank = j['thigh_l'], j['calf_l'], j['foot_l']
        rows.append(dict(
            t=i / fps,
            knee_flex_deg=angle(hip, knee, ank),
            # Each gate takes the worse hand or foot, so one limb out of place fails it.
            wrist_over_head_cm=100 * (min(j['hand_l'].z, j['hand_r'].z) - j['head'].z),
            wrist_high_over_head_cm=100 * (max(j['hand_l'].z, j['hand_r'].z) - j['head'].z),
            sole_max_z_cm=100 * max(j['ball_l'].z, j['ball_r'].z),
            ankle_low_z_cm=100 * min(j['foot_l'].z, j['foot_r'].z),
            ankle_high_z_cm=100 * max(j['foot_l'].z, j['foot_r'].z),
            knee_over_toe_cm=100 * (j['ball_l'].y - j['calf_l'].y),
            knee_width_cm=100 * (j['calf_l'].x - j['calf_r'].x),
            feet_width_cm=100 * (j['ball_l'].x - j['ball_r'].x),
            pelvis_z=j['pelvis'].z,
        ))
    top = max(rows, key=lambda r: r['pelvis_z'])
    low = min(rows, key=lambda r: r['pelvis_z'])
    stick = [r for r in rows if r['pelvis_z'] < low['pelvis_z'] + .01]
    summary = dict(top=top, low=low, stick_seconds=len(stick) / fps)
    return rows, summary


def quarter_squat_held(knees):
    """Check both knee angles throughout the hold, including the limits.

    >>> quarter_squat_held([(115, 150), (130, 130)])
    True
    >>> [quarter_squat_held([(130, 130), bad, (130, 130)])
    ...  for bad in [(100, 130), (130, 100), (160, 130), (130, 160)]]
    [False, False, False, False]
    """
    return all(115 <= left <= 150 and 115 <= right <= 150 for left, right in knees)


def drop_landing(rig):
    """Sample the rep in time order (frame 0 = standing on the box) at 20 fps."""
    fps = 20
    count = round(lower.DROP_SECONDS * fps)
    height = lower.DROP_HEIGHT
    contact = lower.DROP_STEP + lower.DROP_FALL
    stuck = contact + lower.DROP_ABSORB + lower.DROP_STICK
    rows = []
    for i in range(count):
        t = i / count
        pose, (_, mat, dims) = lower.drop_landing(rig, t)
        f = pose.frame()
        j = f['joints']
        edge = mat[1][3] - dims[1]  # the box's front edge (the athlete faces -y)
        trunk = mid(j, 'upperarm') - j['pelvis']
        rows.append(dict(
            t=t * lower.DROP_SECONDS,
            knees_deg=(angle(j['thigh_l'], j['calf_l'], j['foot_l']),
                       angle(j['thigh_r'], j['calf_r'], j['foot_r'])),
            sole_l_z_cm=100 * j['ball_l'].z, sole_r_z_cm=100 * j['ball_r'].z,
            ankle_high_z_cm=100 * max(j['foot_l'].z, j['foot_r'].z),
            # Lowest point of any shoe that is over the box top (inf when none is).
            min_sole_over_box_cm=min([100 * min(j['ball_' + s].z, j['foot_' + s].z) for s in 'lr'
                                      if max(j['ball_' + s].y, j['foot_' + s].y) > edge + .02] or [math.inf]),
            knee_width_cm=100 * (j['calf_l'].x - j['calf_r'].x),
            feet_width_cm=100 * (j['ball_l'].x - j['ball_r'].x),
            hips_behind_heels_cm=100 * (j['pelvis'].y - (j['foot_l'].y + j['foot_r'].y) / 2),
            trunk_lean_deg=math.degrees(math.atan2(-trunk.y, trunk.z)),
            pelvis=j['pelvis'],
        ))
    land = lambda key: next(r['t'] for r in rows if r['t'] > lower.DROP_STEP and r[key] < 1.5)
    stick = [r for r in rows if contact + lower.DROP_ABSORB <= r['t'] <= stuck]
    knees = [r['knees_deg'] for r in stick]
    left, right = zip(*knees)
    planted = [r for r in rows if contact + .05 <= r['t'] <= stuck + lower.DROP_STAND]
    drift = max((a['pelvis'] - b['pelvis']).length() for a in stick for b in stick)
    still = [r for r in rows if (r['pelvis'] - stick[len(stick) // 2]['pelvis']).length() < .01]
    s0 = stick[len(stick) // 2]
    return [
        ('starts standing on the box (both soles at box height)',
         abs(rows[0]['sole_l_z_cm'] - 100 * height) < 1.5 and abs(rows[0]['sole_r_z_cm'] - 100 * height) < 1.5),
        ('lands on both feet at once (within one frame)', abs(land('sole_l_z_cm') - land('sole_r_z_cm')) <= 1 / fps + 1e-9),
        ('stick: quarter squat, both knees 115-150 deg', quarter_squat_held(knees)),
        ('stick: feet flat (both ankles within 1.5 cm of flat-foot height)', all(r['ankle_high_z_cm'] < 9.6 for r in stick)),
        ('stick: knees no narrower than feet', all(r['knee_width_cm'] >= r['feet_width_cm'] - 2 for r in stick)),
        ('stick: hips back behind the heels', all(r['hips_behind_heels_cm'] > 3 for r in stick)),
        ('stick: chest up (trunk within 35 deg of vertical)', all(r['trunk_lean_deg'] <= 35 for r in stick)),
        ('stick: held still for about 2 s (pelvis within 1 cm, >= 1.9 s)', drift < .01 and len(still) / fps >= 1.9),
        ('no rebound: feet stay on the floor from landing until the walk back', all(max(r['sole_l_z_cm'], r['sole_r_z_cm']) < 1.5 for r in planted)),
        ('feet never inside the box', all(r['min_sole_over_box_cm'] >= 100 * height - 1.5 for r in rows)),
    ], dict(left_knee_deg=(round(min(left), 1), round(max(left), 1)),
            right_knee_deg=(round(min(right), 1), round(max(right), 1)),
            hips_back_cm=round(s0['hips_behind_heels_cm'], 1),
            trunk_deg=round(s0['trunk_lean_deg'], 1), still_s=round(len(still) / fps, 2),
            land_l=land('sole_l_z_cm'), land_r=land('sole_r_z_cm'))


if __name__ == '__main__':
    root = g.ROOT
    rig = g.Manny(json.loads(subprocess.check_output(
        ['bun', '-e', g.DECODE_REFERENCE, 'assets/exercise-figure/goblet.wfm'], cwd=root)))
    failed = False
    for name in sys.argv[1:]:
        if name == 'drop_landing':
            # Built by build-lower-plyo-custom.py, on that builder's own rig and vectors.
            lower_rig = lower.Manny(json.loads(subprocess.check_output(
                ['bun', '-e', lower.DECODE_REFERENCE, 'assets/exercise-figure/goblet.wfm'], cwd=root)))
            gates, summary = drop_landing(lower_rig)
            print('stick', summary)
            for label, ok in gates:
                failed |= not ok
                print(('PASS ' if ok else 'FAIL ') + label)
            continue
        clip = c.make_clip(rig, name)
        if name == 'knee_plank':
            rows, gates = knee_plank(clip)
            for key in rows[0]:
                vals = [r[key] for r in rows]
                print(f'  {key:28s} {min(vals):8.2f} .. {max(vals):8.2f}')
            for label, ok in gates:
                passed = all(ok(r) for r in rows)
                failed |= not passed
                print(('PASS ' if passed else 'FAIL ') + label)
        elif name == 'snap_down':
            rows, summary = snap_down(clip)
            for k in ('top', 'low'):
                print(k, {a: round(b, 3) for a, b in summary[k].items()})
            print('stick seconds', round(summary['stick_seconds'], 2))
            gates = [
                ('top: up on the toes (both ankles 5 cm above flat-foot height)', summary['top']['ankle_low_z_cm'] > 13),
                ('top: hands above the head', summary['top']['wrist_over_head_cm'] > 5),
                ('low: quarter squat, knee 115-145 deg', 115 <= summary['low']['knee_flex_deg'] <= 145),
                ('low: feet flat (both ankles within 1 cm of flat-foot height)', summary['low']['ankle_high_z_cm'] < 9.2),
                ('low: hands below the shoulders (arms snapped down)', summary['low']['wrist_high_over_head_cm'] < -45),
                ('low: knees no narrower than feet', summary['low']['knee_width_cm'] >= summary['low']['feet_width_cm'] - 2),
                ('never leaves the floor (both soles < 6 cm)', all(r['sole_max_z_cm'] < 6 for r in rows)),
                ('sticks the landing for about 2 s, as the seed cue says (>= 1.8 s)', summary['stick_seconds'] >= 1.8),
            ]
            for label, ok in gates:
                failed |= not ok
                print(('PASS ' if ok else 'FAIL ') + label)
        else:
            print('unknown clip ' + name)
            failed = True
    sys.exit(1 if failed else 0)
