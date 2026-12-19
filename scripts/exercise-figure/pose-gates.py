#!/usr/bin/env python3
"""Code-level pose gates for synthesized clips: run before looking at a render.

Each gate measures the pose a coach would check by eye (joint angles, contacts, alignment)
on every frame of the loop. Usage: python3 scripts/exercise-figure/pose-gates.py knee_plank snap_down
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


if __name__ == '__main__':
    root = g.ROOT
    rig = g.Manny(json.loads(subprocess.check_output(
        ['bun', '-e', g.DECODE_REFERENCE, 'assets/exercise-figure/goblet.wfm'], cwd=root)))
    failed = False
    for name in sys.argv[1:]:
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
    sys.exit(1 if failed else 0)
