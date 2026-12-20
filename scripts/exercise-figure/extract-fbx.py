#!/usr/bin/env python3
"""
Lightweight headless Blender FBX motion extractor for AsraFit exercise figures.
No OpenVDB meshing required (~1-2 s per clip).

Extracts:
  - 55 skeleton joints (UE5 Manny/Quinn skeleton id 1)
  - foot_up_l, foot_up_r, head_R (matching exp_3d/scripts/build_scene.py exactly)
  - Primary moving prop (prop_M), optional secondary moving prop (prop2_M),
    and optional static environment prop (env_M, env_dims)
  - Auto-scored coaching camera azimuth, aspect ratio, orthographic framing, and keyPhase
  - Automated kinematic feasibility gate telemetry

Run:
  Blender -b --factory-startup --python-exit-code 1 -P extract-fbx.py -- <job.json>
"""

import bpy
import json
import math
import os
import sys
import time
import numpy as np

# ------------------------------------------------------------------ CLI
argv = sys.argv[sys.argv.index('--') + 1:]
if len(argv) < 1:
    raise SystemExit('usage: extract-fbx.py -- <job.json>')

JOB = json.load(open(argv[0], 'r'))
OUT_DIR = os.path.abspath(JOB['out_dir'])
os.makedirs(OUT_DIR, exist_ok=True)

FINGERS = ['thumb', 'index', 'middle', 'ring', 'pinky']
CHECK_JOINTS = [
    'pelvis', 'spine_05', 'neck_01', 'head',
    'upperarm_l', 'lowerarm_l', 'hand_l', 'middle_01_l',
    'upperarm_r', 'lowerarm_r', 'hand_r', 'middle_01_r',
    'thigh_l', 'calf_l', 'foot_l', 'ball_l',
    'thigh_r', 'calf_r', 'foot_r', 'ball_r',
]
ALL_JOINT_NAMES = sorted(
    set(CHECK_JOINTS)
    | {'spine_01', 'spine_02', 'spine_03', 'spine_04', 'neck_02', 'clavicle_l', 'clavicle_r'}
    | {f'{f}_0{i}_{s}' for s in ('l', 'r') for f in FINGERS for i in (1, 2, 3)}
)
assert len(ALL_JOINT_NAMES) == 55, f'expected 55 joints, got {len(ALL_JOINT_NAMES)}'

HEAD_H = 0.30
BALL_TO_SOLE = 0.0075
Z_UP = np.array([0.0, 0.0, 1.0], dtype=np.float64)

# Analytic prop bounding extents in bind-pose space (metres): list of (point, radius)
PROP_EXTENTS = {
    'kettlebell': [
        (np.array([0.0, 0.0, 0.083]), 0.115),
        (np.array([0.0, 0.0, 0.215]), 0.115),
    ],
    'cable_bar': [(np.array([x, 0., -.07]), .02) for x in (-.6, .6)],
    'barbell': [
        (np.array([-0.812, 0.0, 0.202]), 0.155),
        (np.array([0.812, 0.0, 0.202]), 0.155),
    ],
    'dumbbell': [
        (np.array([-0.169, 0.0, 0.062]), 0.072),
        (np.array([0.169, 0.0, 0.062]), 0.072),
    ],
    'medball': [
        (np.array([0.0, 0.0, 0.125]), 0.128),
    ],
    'trapbar': [
        (np.array([-0.74, 0.0, 0.0]), 0.155),
        (np.array([0.74, 0.0, 0.0]), 0.155),
        (np.array([0.0, -0.31, 0.0]), 0.03),
        (np.array([0.0, 0.31, 0.0]), 0.03),
    ],
}

# Measured bind-pose bone centers for grip-distance checks
PROP_GRIP_LOCAL = {
    'kettlebell': np.array([0.0, 0.0, 0.210]),
    'barbell': np.array([0.0, 0.0, 0.202]),  # line along X at z=0.202
    'dumbbell': np.array([0.0, 0.0, 0.062]),
    'medball': np.array([0.0, 0.0, 0.125]),
    'trapbar': np.array([0.0, 0.0, 0.0]),
}


def unit(v):
    n = float(np.linalg.norm(v))
    return v / (n + 1e-12)


def clear_scene():
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    for a in list(bpy.data.actions):
        bpy.data.actions.remove(a)


def import_fbx(filepath):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.fbx(filepath=filepath)
    return [o for o in bpy.data.objects if o not in before]


def action_frame_range(arm):
    if arm.animation_data and arm.animation_data.action:
        r0, r1 = arm.animation_data.action.frame_range
        return int(round(r0)), int(round(r1))
    return 1, 1


def bake(armature, f0, f1):
    """FBX keeps a still bone as 2 keys: bake every frame before reading poses."""
    for o in bpy.data.objects:
        if o is not None and o.name in bpy.context.view_layer.objects:
            o.select_set(False)
    bpy.context.view_layer.objects.active = armature
    armature.select_set(True)
    bpy.ops.object.mode_set(mode='POSE')
    bpy.ops.pose.select_all(action='SELECT')
    bpy.ops.nla.bake(
        frame_start=f0,
        frame_end=f1,
        only_selected=False,
        visual_keying=True,
        clear_constraints=False,
        use_current_action=True,
        bake_types={'POSE'},
    )
    bpy.ops.object.mode_set(mode='OBJECT')


def load_prop_rig(anim_path, mesh_path, bone_name, f0, f1):
    """Load an animated prop FBX + its bind-pose SKM armature (no meshing)."""
    new = import_fbx(anim_path)
    p_arm = [o for o in new if o.type == 'ARMATURE'][0]
    for o in new:
        if o.type == 'MESH':
            bpy.data.objects.remove(o, do_unlink=True)
    bake(p_arm, f0, f1)

    if mesh_path:
        src_new = import_fbx(mesh_path)
        src_arm = [o for o in src_new if o.type == 'ARMATURE'][0]
        bpy.context.view_layer.update()
        rest_bone = np.array(src_arm.matrix_world @ src_arm.data.bones[bone_name].matrix_local, dtype=np.float64)
        for o in src_new:
            bpy.data.objects.remove(o, do_unlink=True)
    else:
        bpy.context.view_layer.update()
        rest_bone = np.array(p_arm.matrix_world @ p_arm.data.bones[bone_name].matrix_local, dtype=np.float64)

    return {
        'arm': p_arm,
        'bone': bone_name,
        'rest_inv': np.linalg.inv(rest_bone),
    }


def eval_prop_matrix(prop_rig):
    pa = prop_rig['arm']
    posed = np.array(pa.matrix_world @ pa.pose.bones[prop_rig['bone']].matrix, dtype=np.float64)
    return posed @ prop_rig['rest_inv']


def eval_dipbars(anim_path, mesh_path, f0, f1):
    """Extract static DipBars transform and half-spacing from DipBars_NNN.FBX."""
    new = import_fbx(anim_path)
    p_arm = [o for o in new if o.type == 'ARMATURE'][0]
    for o in new:
        if o.type == 'MESH':
            bpy.data.objects.remove(o, do_unlink=True)
    bake(p_arm, f0, f1)
    bpy.context.scene.frame_set(f0)
    bpy.context.view_layer.update()
    aw = p_arm.matrix_world
    b1_name = 'FirstHandle' if 'FirstHandle' in p_arm.pose.bones else 'FirstBar'
    b2_name = 'SecondHandle' if 'SecondHandle' in p_arm.pose.bones else 'SecondBar'
    b1 = np.array(aw @ p_arm.pose.bones[b1_name].head, dtype=np.float64)
    b2 = np.array(aw @ p_arm.pose.bones[b2_name].head, dtype=np.float64)
    mid = 0.5 * (b1 + b2)
    sep = b2 - b1
    sep_xy = np.array([sep[0], sep[1], 0.0], dtype=np.float64)
    hx = 0.5 * float(np.linalg.norm(sep_xy))
    if hx < 0.05:
        ax_x = np.array([1.0, 0.0, 0.0], dtype=np.float64)
        hx = 0.35
    else:
        ax_x = sep_xy / float(np.linalg.norm(sep_xy))
    ax_z = Z_UP
    ax_y = np.cross(ax_z, ax_x)
    hz = float(0.5 * (b1[2] + b2[2]))
    env_M = np.eye(4, dtype=np.float64)
    env_M[:3, 0] = ax_x
    env_M[:3, 1] = ax_y
    env_M[:3, 2] = ax_z
    env_M[:3, 3] = [mid[0], mid[1], 0.0]
    # [half_sep_x, half_len_y, bar_z, rail_radius]
    env_dims = [hx, 0.525, hz, 0.022]
    return env_M, env_dims, b1, b2


def derive_box_env(frames, job):
    """Derive a clean plyo box seated on z=0 from elevated foot soles (or explicit override)."""
    if job.get('env_dims') and job.get('env_M'):
        return np.array(job['env_M'], dtype=np.float64), [float(x) for x in job['env_dims']]

    # Gather all sole points that sit stably above z = 0.16 m
    soles = []
    for side in ('l', 'r'):
        pts = np.array([
            np.array(f['joints'][f'ball_{side}']) - np.array(f[f'foot_up_{side}']) * BALL_TO_SOLE
            for f in frames
        ])
        heels = np.array([
            np.array(f['joints'][f'foot_{side}']) - np.array(f[f'foot_up_{side}']) * (BALL_TO_SOLE + 0.03)
            for f in frames
        ])
        vz = np.abs(np.gradient(pts[:, 2]))
        # Elevated + nearly stationary vertical motion (planted contact on box top)
        mask = (pts[:, 2] > 0.18) & (vz < 0.008)
        if np.any(mask):
            soles.append(pts[mask])
            soles.append(heels[mask])
    if not soles:
        all_pts = np.vstack([
            [np.array(f['joints']['ball_l']) - np.array(f['foot_up_l']) * BALL_TO_SOLE for f in frames],
            [np.array(f['joints']['ball_r']) - np.array(f['foot_up_r']) * BALL_TO_SOLE for f in frames],
        ])
        hi = all_pts[all_pts[:, 2] > np.percentile(all_pts[:, 2], 75)]
        soles = [hi]
    S = np.vstack(soles)
    # Use the lower quartile of planted sole heights (not heels, which tilt up on BSS/step-up)
    sole_z_only = np.concatenate([s[:, 2] for s in soles[::2]]) if len(soles) >= 2 else S[:, 2]
    top_z = float(np.percentile(sole_z_only, 50))
    top_z = max(0.20, min(0.75, top_z))
    cx = float(0.5 * (S[:, 0].min() + S[:, 0].max()))
    cy = float(0.5 * (S[:, 1].min() + S[:, 1].max()))
    hx = max(0.24, 0.5 * float(S[:, 0].max() - S[:, 0].min()) + 0.12)
    hy = max(0.24, 0.5 * float(S[:, 1].max() - S[:, 1].min()) + 0.12)
    # Apply optional manifest overrides
    if job.get('env_box_size'):
        hx, hy, top_z = [float(v) for v in job['env_box_size']]
    env_M = np.eye(4, dtype=np.float64)
    env_M[0, 3] = cx
    env_M[1, 3] = cy
    env_M[2, 3] = 0.0
    # [half_x, half_y, height_z, bevel_r]
    return env_M, [hx, hy, top_z, 0.018]


def synthesize_trapbar_matrices(frames, prop1_mats=None, prop2_mats=None):
    """Build rigid 4x4 trap bar world matrices from dual-hand or dual-dumbbell grips."""
    mats = []
    for i, f in enumerate(frames):
        if prop1_mats is not None and prop2_mats is not None:
            # Handle center of SKM_Dummbell is at local (0, 0, 0.0621)
            loc = np.array([0.0, 0.0, 0.0621, 1.0])
            pl = (prop1_mats[i] @ loc)[:3]
            pr = (prop2_mats[i] @ loc)[:3]
        else:
            pl = np.array(f['joints']['hand_l'], dtype=np.float64)
            pr = np.array(f['joints']['hand_r'], dtype=np.float64)
        c = 0.5 * (pl + pr)
        ax_x = unit(pl - pr)
        # Keep bar horizontal in local roll: project world Z onto plane perp to ax_x
        ax_z = unit(Z_UP - float(Z_UP @ ax_x) * ax_x)
        ax_y = np.cross(ax_z, ax_x)
        M = np.eye(4, dtype=np.float64)
        M[:3, 0] = ax_x
        M[:3, 1] = ax_y
        M[:3, 2] = ax_z
        M[:3, 3] = c
        mats.append(M)
    return mats


def env_extents(env_kind, env_M, env_dims):
    """Return list of (world_point, radius) samples for camera bounding of static env."""
    if not env_kind or env_M is None or env_dims is None:
        return []
    pts = []
    if env_kind == 'lat_machine':
        for y in (-.82, .33):
            for x in (-.30, .30):
                pts.append((np.array([x, y, .02]), .04))
        for y in (-.82, 0.):
            pts.append((np.array([0., y, env_dims[2] + .10]), .05))
    elif env_kind == 'bench':
        hx, hy, hz, _ = env_dims
        for sx in (-1, 1):
            for sy in (-1, 1):
                for z in (0.0, hz):
                    pts.append((np.array([sx * hx, sy * hy, z]), 0.03))
    elif env_kind == 'box':
        hx, hy, hz, _ = env_dims
        for sx in (-1, 1):
            for sy in (-1, 1):
                for z in (0.0, hz):
                    pts.append((np.array([sx * hx, sy * hy, z]), 0.02))
    elif env_kind in ('highbar', 'lowbar'):
        hx, bar_z, bar_r, post_r = env_dims
        for sx in (-1, 1):
            pts.append((np.array([sx * hx, 0.0, 0.0]), post_r + 0.02))
            pts.append((np.array([sx * hx, 0.0, bar_z + 0.06]), post_r + 0.02))
    elif env_kind == 'dipbars':
        hx, hy, hz, r = env_dims
        for sx in (-1, 1):
            for sy in (-1, 1):
                pts.append((np.array([sx * hx, sy * hy, 0.0]), r + 0.03))
                pts.append((np.array([sx * hx, sy * hy, hz]), r + 0.03))
    elif env_kind == 'incline_bench':
        sl, bl, hy, ang = env_dims
        ca, sa = math.cos(ang), math.sin(ang)
        top_x = bl * ca
        top_z = 0.42 + bl * sa
        for sy in (-1, 1):
            pts.append((np.array([-sl, sy * hy, 0.0]), 0.06))
            pts.append((np.array([-sl, sy * hy, 0.44]), 0.06))
            pts.append((np.array([top_x, sy * hy, 0.0]), 0.06))
            pts.append((np.array([top_x, sy * hy, top_z]), 0.08))
    elif env_kind == 'foam_roller':
        hl, r, _, _ = env_dims
        for sx in (-1, 1):
            pts.append((np.array([sx * hl, 0.0, r]), r + 0.02))
    elif env_kind == 'stability_ball':
        r, _, _, _ = env_dims
        pts.append((np.array([0.0, 0.0, r]), r + 0.02))
    elif env_kind == 'wall':
        hx, hy, hz, _ = env_dims
        for sx in (-1, 1):
            for sy in (-1, 1):
                for z in (0.0, hz):
                    pts.append((np.array([sx * hx, sy * hy, z]), 0.03))
    out = []
    R = env_M[:3, :3]
    t = env_M[:3, 3]
    for q, rad in pts:
        out.append((R @ q + t, rad))
    return out


def frame_bounds_for_az(frames, az_deg, prop_kind, prop2_kind, env_kind, env_M, env_dims):
    """Compute (u0, u1, z_top) along camera RIGHT for a given azimuth, matching build_scene.py."""
    az = math.radians(az_deg)
    right = np.array([math.cos(az), math.sin(az), 0.0], dtype=np.float64)
    U = []
    Z = []
    # Wedge-aware per-joint pad (matching build_scene.py's mesh thickness without OpenVDB)
    PAD_BY_JOINT = {
        'pelvis': 0.16, 'spine_05': 0.22, 'neck_01': 0.09, 'head': 0.13,
        'upperarm_l': 0.11, 'upperarm_r': 0.11, 'lowerarm_l': 0.07, 'lowerarm_r': 0.07,
        'hand_l': 0.07, 'hand_r': 0.07, 'middle_01_l': 0.07, 'middle_01_r': 0.07,
        'thigh_l': 0.12, 'thigh_r': 0.12, 'calf_l': 0.09, 'calf_r': 0.09,
        'foot_l': 0.11, 'foot_r': 0.11, 'ball_l': 0.11, 'ball_r': 0.11,
    }
    for f in frames:
        j = f['joints']
        for name in CHECK_JOINTS:
            p = np.array(j[name], dtype=np.float64)
            pad = PAD_BY_JOINT.get(name, 0.08)
            u = float(p @ right)
            U.extend([u - pad, u + pad])
            Z.append(float(p[2] + pad))
        # Head egg
        Rd = np.array(f['head_R'], dtype=np.float64)
        hup = unit(Rd @ Z_UP)
        hfw = unit(Rd @ np.array([0.0, -1.0, 0.0]))
        c = np.array(j['head'], dtype=np.float64) + hup * (HEAD_H / 2 - 0.068) + hfw * 0.02
        cu = float(c @ right)
        U.extend([cu - 0.125, cu + 0.125])
        Z.append(float((c + hup * 0.15)[2]))

        for pkind, pkey in ((prop_kind, 'prop_M'), (prop2_kind, 'prop2_M')):
            if pkind and f.get(pkey) is not None:
                Mp = np.array(f[pkey], dtype=np.float64)
                R = Mp[:3, :3]
                t = Mp[:3, 3]
                for q, rad in PROP_EXTENTS.get(pkind, []):
                    w = R @ q + t
                    wu = float(w @ right)
                    U.extend([wu - rad, wu + rad])
                    Z.append(float(w[2] + rad))

    for w, rad in env_extents(env_kind, env_M, env_dims):
        wu = float(w @ right)
        U.extend([wu - rad, wu + rad])
        Z.append(float(w[2] + rad))

    return min(U), max(U), max(Z)


def score_azimuths(frames, prop_kind, prop2_kind, env_kind, env_M, env_dims):
    """
    Automatic viewpoint-goodness scorer across front/three-quarter azimuths (-75..+75 in 5 deg steps).
    Balances:
      1. Motion-plane readability (primary displacement projected onto camera right/up)
      2. Bilateral limb separation (avoids exact 90 deg stacking where far limbs vanish)
      3. Front-facing coaching convention (athlete faces toward viewer, slight 3/4 preference)
    """
    N = len(frames)
    # Compute mean torso facing direction in XY
    fwds = []
    for f in frames:
        j = f['joints']
        sh = np.array(j['upperarm_l']) - np.array(j['upperarm_r'])
        up = np.array(j['neck_01']) - np.array(j['pelvis'])
        fwd = np.cross(sh, up)
        fwd[2] = 0.0
        if np.linalg.norm(fwd) > 1e-4:
            fwds.append(unit(fwd))
    mean_fwd = unit(np.mean(fwds, axis=0)) if fwds else np.array([0.0, -1.0, 0.0])

    # Key moving joints for motion-plane variance
    key_names = ['pelvis', 'spine_05', 'hand_l', 'hand_r', 'calf_l', 'calf_r', 'foot_l', 'foot_r']
    P = np.array([[f['joints'][k] for k in key_names] for f in frames], dtype=np.float64)  # (N, K, 3)
    dP = P - P.mean(axis=0, keepdims=True)
    # XY covariance of motion
    cov_xy = np.einsum('nki,nkj->ij', dP[:, :, :2], dP[:, :, :2])
    total_xy_var = float(np.trace(cov_xy)) + 1e-6

    # Detect horizontal body posture (head-to-foot span mostly in XY, low max Z)
    mean_body_span_xy = np.mean([
        np.array(f['joints']['head'])[:2] - 0.5 * (np.array(f['joints']['foot_l'])[:2] + np.array(f['joints']['foot_r'])[:2])
        for f in frames
    ], axis=0)
    body_horiz_len = float(np.linalg.norm(mean_body_span_xy))
    body_horiz_dir = mean_body_span_xy / (body_horiz_len + 1e-12)
    is_horizontal = body_horiz_len > 0.75

    # Bilateral pairs for 2D separation
    pairs = [('hand_l', 'hand_r'), ('lowerarm_l', 'lowerarm_r'), ('calf_l', 'calf_r'), ('foot_l', 'foot_r')]

    best_az = 35.0
    best_score = -1e9
    scores = []
    # Candidate angles: -75..+75 every 5 deg (front & 3/4 views; >75 stacks bilateral limbs)
    for az_deg in range(-75, 76, 5):
        az = math.radians(az_deg)
        dirv = np.array([math.sin(az), -math.cos(az), 0.0], dtype=np.float64)
        right = np.array([math.cos(az), math.sin(az), 0.0], dtype=np.float64)

        # 1. Facing score: prefer camera looking at the front/3-quarter of the athlete
        facing = float(dirv[:2] @ mean_fwd[:2])
        if not is_horizontal and facing < 0.05:
            continue

        # 2. Motion plane visibility: fraction of horizontal motion visible along camera RIGHT
        vis_var = float(right[:2] @ cov_xy @ right[:2]) / total_xy_var
        if is_horizontal:
            # For horizontal floor/bench clips, prioritize seeing the full body length along camera RIGHT
            body_vis = abs(float(right[:2] @ body_horiz_dir))
            vis_var = 0.35 * vis_var + 0.65 * body_vis

        # 3. Bilateral separation: how well left & right limbs separate in camera (right, z)
        seps = []
        sample_idx = np.linspace(0, N - 1, min(N, 12), dtype=int)
        for fi in sample_idx:
            j = frames[fi]['joints']
            for jl, jr in pairs:
                diff = np.array(j[jl]) - np.array(j[jr])
                du = float(diff @ right)
                dz = float(diff[2])
                seps.append(math.hypot(du, dz))
        sep_score = float(np.mean([min(s, 0.30) / 0.30 for s in seps]))

        # 4. Coaching 3/4 prior: gentle preference for +20..+65 (our established right-3/4 house style)
        center_az = 58.0 if is_horizontal else 42.0
        three_q_bonus = 0.14 * math.exp(-((az_deg - center_az) / 24.0) ** 2)

        # 5. Depth clarity for barbell/pull-up/bench: avoid seeing a horizontal bar dead-on end-to-end
        bar_penalty = 0.0
        if prop_kind == 'barbell' or env_kind in ('highbar', 'lowbar'):
            bar_cos = abs(float(dirv[0]))
            if bar_cos > 0.85:
                bar_penalty = 0.4 * (bar_cos - 0.85) / 0.15

        score = 0.48 * vis_var + 0.36 * sep_score + 0.12 * max(facing, 0.0) + three_q_bonus - bar_penalty
        scores.append((az_deg, score))
        if score > best_score:
            best_score = score
            best_az = float(az_deg)

    return best_az, scores


def choose_key_phase(frames):
    """Pick normalized loop phase (0..1) of peak teaching pose (max excursion from frame 0)."""
    N = len(frames)
    if N <= 1:
        return 0.0
    track = ['pelvis', 'hand_l', 'hand_r', 'foot_l', 'foot_r']
    P = np.array([[f['joints'][k] for k in track] for f in frames], dtype=np.float64)
    # Peak distance from frame 0, or if frame 0 is already the bottom (like goblet squat),
    # compare pelvis height: lowest pelvis is usually the teaching pose for squats/lunges/hinges,
    # highest hands for overhead press, etc.
    d0 = np.linalg.norm(P - P[0:1], axis=2).mean(axis=1)
    max_d = float(d0.max())
    if max_d < 0.04:
        # Isometric hold (plank, side plank): 0.25
        return 0.25
    best_i = int(np.argmax(d0))
    return round(best_i / N, 3)


def check_gates(frames, prop_kind, prop2_kind, env_kind, env_M, env_dims):
    """Run automated kinematic feasibility checks and return telemetry dict."""
    N = len(frames)
    # 1. Loop seam
    f0, f1 = frames[0], frames[-1]
    seam = max(
        float(np.linalg.norm(np.array(f0['joints'][j]) - np.array(f1['joints'][j])))
        for j in ALL_JOINT_NAMES
    )

    # 2. Floor penetration (minimum sole/ball/hand Z)
    min_sole_z = min(
        min(
            float((np.array(f['joints'][f'ball_{s}']) - np.array(f[f'foot_up_{s}']) * BALL_TO_SOLE)[2])
            for s in ('l', 'r')
        )
        for f in frames
    )
    min_joint_z = min(
        min(float(f['joints'][j][2]) for j in CHECK_JOINTS)
        for f in frames
    )

    # 3. Bone length drift on major limbs
    bones = [
        ('thigh_l', 'calf_l'), ('calf_l', 'foot_l'),
        ('thigh_r', 'calf_r'), ('calf_r', 'foot_r'),
        ('upperarm_l', 'lowerarm_l'), ('lowerarm_l', 'hand_l'),
        ('upperarm_r', 'lowerarm_r'), ('lowerarm_r', 'hand_r'),
    ]
    max_bone_drift = 0.0
    for a, b in bones:
        lens = [float(np.linalg.norm(np.array(f['joints'][a]) - np.array(f['joints'][b]))) for f in frames]
        max_bone_drift = max(max_bone_drift, max(lens) - min(lens))

    # 4. Max frame-to-frame second-difference acceleration jitter on core joints
    max_jitter = 0.0
    if N >= 4:
        for jn in ('pelvis', 'hand_l', 'hand_r', 'foot_l', 'foot_r'):
            P = np.array([f['joints'][jn] for f in frames], dtype=np.float64)
            acc = np.linalg.norm(P[2:] - 2 * P[1:-1] + P[:-2], axis=1)
            # 99th percentile vs max to spot single-frame pops
            max_jitter = max(max_jitter, float(np.max(acc)))

    # 5. Hand-to-grip distance (when prop present)
    hand_to_grip_mm = None
    if prop_kind and frames[0].get('prop_M') is not None:
        dists = []
        for f in frames:
            hl = np.array(f['joints']['hand_l'], dtype=np.float64)
            hr = np.array(f['joints']['hand_r'], dtype=np.float64)
            Mp = np.array(f['prop_M'], dtype=np.float64)
            R, t = Mp[:3, :3], Mp[:3, 3]
            if prop_kind == 'barbell':
                # Distance from each hand to bar centerline (local y=0, z=0.202)
                c = R @ np.array([0.0, 0.0, 0.202]) + t
                ax = R @ np.array([1.0, 0.0, 0.0])
                for h in (hl, hr):
                    v = h - c
                    dists.append(float(np.linalg.norm(v - float(v @ ax) * ax)))
            elif prop_kind == 'dumbbell' and prop2_kind == 'dumbbell' and f.get('prop2_M') is not None:
                c1 = R @ np.array([0.0, 0.0, 0.062]) + t
                Mp2 = np.array(f['prop2_M'], dtype=np.float64)
                c2 = Mp2[:3, :3] @ np.array([0.0, 0.0, 0.062]) + Mp2[:3, 3]
                # Pair closest hand to each dumbbell
                d_a = max(float(np.linalg.norm(hl - c1)), float(np.linalg.norm(hr - c2)))
                d_b = max(float(np.linalg.norm(hl - c2)), float(np.linalg.norm(hr - c1)))
                dists.append(min(d_a, d_b))
            elif prop_kind in ('kettlebell', 'dumbbell', 'medball'):
                c = R @ PROP_GRIP_LOCAL[prop_kind] + t
                dists.append(min(float(np.linalg.norm(hl - c)), float(np.linalg.norm(hr - c))))
            elif prop_kind == 'trapbar':
                # Handles sit at x=+-0.30ish along bar X
                ax = R @ np.array([1.0, 0.0, 0.0])
                for h in (hl, hr):
                    v = h - t
                    dists.append(float(np.linalg.norm(v - float(v @ ax) * ax)))
        if dists:
            hand_to_grip_mm = float(np.median(dists)) * 1000.0

    # Keep unrounded floats so downstream gate comparisons never round a failing metric into passing
    return {
        'frames': N,
        'loopSeamMm': seam * 1000.0,
        'minSoleZMm': min_sole_z * 1000.0,
        'minJointZMm': min_joint_z * 1000.0,
        'maxBoneDriftMm': max_bone_drift * 1000.0,
        'maxJitterMm': max_jitter * 1000.0,
        'handToGripMm': hand_to_grip_mm,
    }


def main():
    t0 = time.time()
    clear_scene()
    sc = bpy.context.scene
    fps = int(JOB.get('fps', 30))
    sc.render.fps = fps

    # 1. Import & bake body
    new = import_fbx(JOB['body'])
    arm = [o for o in new if o.type == 'ARMATURE'][0]
    for o in new:
        if o.type == 'MESH':
            bpy.data.objects.remove(o, do_unlink=True)

    r0, r1 = action_frame_range(arm)
    # Build-scene convention: recording frame i is Blender frame i + 1
    first = int(JOB['first']) if JOB.get('first') is not None else max(0, r0 - 1)
    last = int(JOB['last']) if JOB.get('last') is not None else max(first, r1 - 1)
    bake(arm, first + 1, last + 1)

    # Rest-pose matrices for head and feet (exact build_scene.py formulas)
    rest_head = np.array(arm.data.bones['head'].matrix_local.to_3x3(), dtype=np.float64)
    rest_foot_up = {}
    for s in ('l', 'r'):
        rf = np.array(arm.data.bones[f'foot_{s}'].matrix_local.to_3x3(), dtype=np.float64)
        rest_foot_up[s] = rf.T @ Z_UP

    # 2. Load primary & secondary moving props
    prop_kind = JOB.get('prop')
    prop2_kind = JOB.get('prop2')
    prop_rig = None
    prop2_rig = None

    if prop_kind and JOB.get('prop_anim'):
        prop_rig = load_prop_rig(
            JOB['prop_anim'],
            JOB.get('prop_mesh'),
            JOB.get('prop_bone', 'Handle'),
            first + 1,
            last + 1,
        )
    if prop2_kind and JOB.get('prop2_anim'):
        prop2_rig = load_prop_rig(
            JOB['prop2_anim'],
            JOB.get('prop2_mesh'),
            JOB.get('prop2_bone', 'Handle'),
            first + 1,
            last + 1,
        )

    # 3. Load optional static environment prop
    env_kind = JOB.get('env')
    env_M = None
    env_dims = None
    dip_b1 = None
    dip_b2 = None
    if env_kind == 'bench':
        if JOB.get('env_anim'):
            bench_rig = load_prop_rig(
                JOB['env_anim'],
                JOB.get('env_mesh'),
                JOB.get('env_bone') or 'Handle',
                first + 1,
                last + 1,
            )
            sc.frame_set(first + 1)
            bpy.context.view_layer.update()
            env_M = eval_prop_matrix(bench_rig)
        else:
            env_M = np.eye(4, dtype=np.float64)
        env_dims = JOB.get('env_dims') or [0.564, 0.185, 0.420, 0.055]
    elif env_kind == 'highbar':
        env_M = np.eye(4, dtype=np.float64)
        env_dims = JOB.get('env_dims') or [0.855, 2.3165, 0.017, 0.032]
    elif env_kind == 'lowbar':
        env_M = np.eye(4, dtype=np.float64)
        env_dims = JOB.get('env_dims') or [0.931, 0.9235, 0.017, 0.032]
    elif env_kind == 'dipbars':
        if JOB.get('env_anim'):
            env_M, env_dims, dip_b1, dip_b2 = eval_dipbars(JOB['env_anim'], JOB.get('env_mesh'), first + 1, last + 1)
        else:
            env_M = np.eye(4, dtype=np.float64)
            env_dims = JOB.get('env_dims') or [0.35, 0.525, 1.02, 0.022]
    elif env_kind == 'incline_bench':
        env_M = np.array(JOB['env_M'], dtype=np.float64) if JOB.get('env_M') else np.eye(4, dtype=np.float64)
        env_dims = JOB.get('env_dims') or [0.36, 0.78, 0.165, 0.5236]  # 30 deg default
    elif env_kind == 'foam_roller':
        env_M = np.array(JOB['env_M'], dtype=np.float64) if JOB.get('env_M') else np.eye(4, dtype=np.float64)
        env_dims = JOB.get('env_dims') or [0.24, 0.075, 0.0, 0.0]
    elif env_kind == 'stability_ball':
        env_M = np.array(JOB['env_M'], dtype=np.float64) if JOB.get('env_M') else np.eye(4, dtype=np.float64)
        env_dims = JOB.get('env_dims') or [0.325, 0.0, 0.0, 0.0]
    elif env_kind == 'wall':
        env_M = np.array(JOB['env_M'], dtype=np.float64) if JOB.get('env_M') else np.eye(4, dtype=np.float64)
        env_dims = JOB.get('env_dims') or [0.75, 0.06, 2.25, 0.0]
    if JOB.get('env_M') and env_M is not None and env_kind in ('bench', 'highbar', 'lowbar', 'dipbars'):
        env_M = np.array(JOB['env_M'], dtype=np.float64)

    # 4. Sample every frame
    PB = arm.pose.bones
    AW = arm.matrix_world
    frames_list = []
    raw_prop1_mats = [] if prop_rig is not None else None
    raw_prop2_mats = [] if prop2_rig is not None else None

    for fi in range(first, last + 1):
        sc.frame_set(fi + 1)
        bpy.context.view_layer.update()
        joints = {
            n: [float(x) for x in np.array(AW @ PB[n].head, dtype=np.float64)]
            for n in ALL_JOINT_NAMES
        }
        foot_up = {}
        for s in ('l', 'r'):
            R = np.array(PB[f'foot_{s}'].matrix.to_3x3(), dtype=np.float64)
            foot_up[s] = unit(R @ rest_foot_up[s]).tolist()
        head_R = (np.array(PB['head'].matrix.to_3x3(), dtype=np.float64) @ rest_head.T).tolist()

        p1 = eval_prop_matrix(prop_rig) if prop_rig is not None else None
        p2 = eval_prop_matrix(prop2_rig) if prop2_rig is not None else None
        if raw_prop1_mats is not None:
            raw_prop1_mats.append(p1)
        if raw_prop2_mats is not None:
            raw_prop2_mats.append(p2)

        frames_list.append({
            'fi': fi,
            'joints': joints,
            'foot_up_l': foot_up['l'],
            'foot_up_r': foot_up['r'],
            'head_R': head_R,
            'prop_M': p1.tolist() if p1 is not None else None,
            'prop2_M': p2.tolist() if p2 is not None else None,
        })

    # Optional synthetic trap bar driven by dual dumbbells or hands
    if prop_kind == 'trapbar' and (prop_rig is None or JOB.get('trapbar_from_dual_db')):
        tb_mats = synthesize_trapbar_matrices(frames_list, raw_prop1_mats, raw_prop2_mats)
        for i, f in enumerate(frames_list):
            f['prop_M'] = tb_mats[i].tolist()
            f['prop2_M'] = None
        prop2_kind = None

    # Optional derived plyo box seated on z=0
    if env_kind == 'box':
        env_M, env_dims = derive_box_env(frames_list, JOB)

    # For dipbars clips where both hands grip a single bar (e.g. Toes_To_Bar on one low bar),
    # snap to a clean lowbar centered on the hands at bar height so no unused second bar floats off-axis.
    if env_kind == 'dipbars' and dip_b1 is not None and dip_b2 is not None:
        hl0 = np.array(frames_list[0]['joints']['hand_l'], dtype=np.float64)
        hr0 = np.array(frames_list[0]['joints']['hand_r'], dtype=np.float64)
        hmid = 0.5 * (hl0 + hr0)
        d1 = float(np.linalg.norm(hmid[:2] - dip_b1[:2]))
        d2 = float(np.linalg.norm(hmid[:2] - dip_b2[:2]))
        if min(d1, d2) < 0.25 and max(d1, d2) > 0.55:
            # Athlete is gripping a single bar along the hand-to-hand axis!
            ax_x = unit(np.array([hl0[0] - hr0[0], hl0[1] - hr0[1], 0.0]))
            ax_z = Z_UP
            ax_y = np.cross(ax_z, ax_x)
            bar_z = float(0.5 * (hl0[2] + hr0[2]) + 0.04)
            env_kind = 'lowbar'
            env_M = np.eye(4, dtype=np.float64)
            env_M[:3, 0] = ax_x
            env_M[:3, 1] = ax_y
            env_M[:3, 2] = ax_z
            env_M[:3, 3] = [hmid[0], hmid[1], 0.0]
            env_dims = [0.56, bar_z, 0.020, 0.024]

    # Optional synthetic bench under supine/elevated clips without a bench FBX (e.g., DB bench press if on floor -> skip)
    if env_kind == 'bench' and JOB.get('env_auto_under_body'):
        # Seat bench under pelvis/spine_05 along spine axis
        pel = np.mean([f['joints']['pelvis'] for f in frames_list], axis=0)
        sp5 = np.mean([f['joints']['spine_05'] for f in frames_list], axis=0)
        ax_x = unit(np.array([sp5[0] - pel[0], sp5[1] - pel[1], 0.0]))
        ax_y = np.cross(Z_UP, ax_x)
        mid = 0.5 * (pel + sp5)
        env_M = np.eye(4, dtype=np.float64)
        env_M[:3, 0] = ax_x
        env_M[:3, 1] = ax_y
        env_M[:3, 2] = Z_UP
        env_M[:3, 3] = [mid[0], mid[1], 0.0]

    # Optional cyclic seam closure when raw FBX has a small wrap gap (2..35 mm):
    # apply a C2 quintic ease over the last W frames so frame[-1] matches frame[0] smoothly.
    if JOB.get('blend_seam', True) and len(frames_list) >= 16:
        f0, flast = frames_list[0], frames_list[-1]
        raw_seam = max(
            float(np.linalg.norm(np.array(f0['joints'][j]) - np.array(flast['joints'][j])))
            for j in ALL_JOINT_NAMES
        )
        if 0.002 < raw_seam < 0.04:
            W = min(12, len(frames_list) // 5)
            N = len(frames_list)
            for k in range(1, W + 1):
                u = k / W
                w = u * u * u * (u * (u * 6.0 - 15.0) + 10.0)  # quintic smoothstep 0..1
                idx = N - 1 - W + k
                f = frames_list[idx]
                for jn in ALL_JOINT_NAMES:
                    delta = np.array(f0['joints'][jn]) - np.array(flast['joints'][jn])
                    f['joints'][jn] = (np.array(f['joints'][jn]) + delta * w).tolist()
                for pkey in ('prop_M', 'prop2_M'):
                    if f.get(pkey) is not None and f0.get(pkey) is not None and flast.get(pkey) is not None:
                        for r in range(3):
                            d = f0[pkey][r][3] - flast[pkey][r][3]
                            f[pkey][r][3] += d * w

    # Optional floor-offset snap if requested (keeps whole clip seated cleanly on z=0)
    z_shift = float(JOB.get('z_shift', 0.0))
    if z_shift != 0.0:
        for f in frames_list:
            for jn in ALL_JOINT_NAMES:
                f['joints'][jn][2] += z_shift
            if f['prop_M'] is not None:
                f['prop_M'][2][3] += z_shift
            if f['prop2_M'] is not None:
                f['prop2_M'][2][3] += z_shift
        if env_M is not None:
            env_M[2, 3] += z_shift

    # 5. Camera azimuth + aspect + framing
    auto_az, _ = score_azimuths(frames_list, prop_kind, prop2_kind, env_kind, env_M, env_dims)
    cam_az = float(JOB['az']) if JOB.get('az') is not None else auto_az

    u0, u1, zt = frame_bounds_for_az(frames_list, cam_az, prop_kind, prop2_kind, env_kind, env_M, env_dims)
    if JOB.get('aspect') is not None:
        aspect = float(JOB['aspect'])
    else:
        # Horizontal floor / bench clips get 2:1 frame so the figure isn't a thin strip
        aspect = 2.0 if (zt < 1.05 and (u1 - u0) / max(zt, 0.30) > 1.45) else 1.0
    fill = float(JOB['fill']) if JOB.get('fill') is not None else (0.86 if aspect >= 1.8 else 0.80)

    res_x = 720
    res_y = int(round(res_x / aspect / 2)) * 2
    ortho = max(u1 - u0, zt * res_x / res_y) / fill
    uc = 0.5 * (u0 + u1)
    zc = 0.5 * zt
    az_rad = math.radians(cam_az)
    right = [math.cos(az_rad), math.sin(az_rad), 0.0]
    dirv = [math.sin(az_rad), -math.cos(az_rad), 0.0]
    px_per_m = res_x / ortho
    floor_row = res_y / 2 + zc * px_per_m

    key_phase = float(JOB['key_phase']) if JOB.get('key_phase') is not None else choose_key_phase(frames_list)
    gates = check_gates(frames_list, prop_kind, prop2_kind, env_kind, env_M, env_dims)

    # 6. Write clip.json + inputs.json
    clip_meta = {
        'clip': JOB['clip'],
        'first': first,
        'last': last,
        'fps': fps,
        'prop': prop_kind,
        'prop2': prop2_kind,
        'env': env_kind,
        'env_M': env_M.tolist() if env_M is not None else None,
        'env_dims': [float(x) for x in env_dims] if env_dims is not None else None,
        'key_phase': key_phase,
        'camera': {
            'right': right,
            'dir': dirv,
            'up': [0.0, 0.0, 1.0],
            'uc': uc,
            'zc': zc,
            'ortho': ortho,
            'aspect': res_x / res_y,
            'az_deg': cam_az,
            'auto_az_deg': auto_az,
            'fill': fill,
            'px_per_m_720': px_per_m,
            'floor_row_720': floor_row,
            'res': [res_x, res_y],
        },
        'joint_names': ALL_JOINT_NAMES,
        'gates': gates,
    }
    frames_out = {}
    for f in frames_list:
        frames_out[str(f['fi'])] = {
            'joints': f['joints'],
            'foot_up_l': f['foot_up_l'],
            'foot_up_r': f['foot_up_r'],
            'head_R': f['head_R'],
            'prop_M': f['prop_M'],
            'prop2_M': f['prop2_M'],
        }

    with open(os.path.join(OUT_DIR, 'clip.json'), 'w') as fp:
        json.dump(clip_meta, fp, indent=2)
    with open(os.path.join(OUT_DIR, 'inputs.json'), 'w') as fp:
        json.dump({'frames': frames_out}, fp)

    dt = time.time() - t0
    print(
        f"EXTRACTED {JOB['clip']}: {len(frames_list)}f in {dt:.2f}s | "
        f"az={cam_az:.0f} (auto={auto_az:.0f}) aspect={aspect:.1f} ortho={ortho:.3f}m | "
        f"seam={gates['loopSeamMm']}mm soleZ={gates['minSoleZMm']}mm grip={gates['handToGripMm']}mm",
        flush=True,
    )


if __name__ == '__main__':
    main()
