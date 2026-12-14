"""Build upper-body, medicine-ball, and loaded-carry motion dumps in Blender.

Run batch-encode with manifest-upper-mb.json and a scratch --work directory first.
Use that same directory here. The optional second argument overrides the source ZIP.

Only deterministic geometry is used. Coordinates are metres and Manny faces -Y.
"""
import copy
import json
import math
from pathlib import Path
import runpy
import sys
from zipfile import ZipFile

import numpy as np

HERE = Path(__file__).resolve().parent
ARGS = sys.argv[sys.argv.index("--") + 1:]
WORK = Path(ARGS[0]).resolve()
ZIP = Path(ARGS[1]).resolve() if len(ARGS) > 1 else Path.home() / "Downloads/ultsportsanimbundle.zip"
SOURCE = WORK / "dumps"
OUT = WORK / "prepared"
MANIFEST = json.loads((HERE / "manifest-upper-mb.json").read_text())
# Reuse the extractor's exact FBX loader, framing and unrounded kinematic gates.
sys.argv = [sys.argv[0], "--", str(SOURCE / "close_grip_bench_press.job.json")]
EXTRACT = runpy.run_path(str(HERE / "extract-fbx.py"))
NAMES = EXTRACT["ALL_JOINT_NAMES"]
UP = np.array([0., 0., 1.])
FRONT = np.array([0., -1., 0.])
ACROSS = np.array([1., 0., 0.])
IDENTITY = np.eye(3)
SIDES = (("l", 1), ("r", -1))
FINGERS = {
    s: [name for name in NAMES if name.endswith("_" + s) and
        name.split("_")[0] in EXTRACT["FINGERS"]]
    for s, _ in SIDES
}


def vector(values):
    return np.array(values, dtype=float)


def unit(v):
    return v / np.linalg.norm(v)


def rot_x(a):
    c, s = math.cos(a), math.sin(a)
    return vector([[1, 0, 0], [0, c, -s], [0, s, c]])


def rot_z(a):
    c, s = math.cos(a), math.sin(a)
    return vector([[c, -s, 0], [s, c, 0], [0, 0, 1]])


def rigid(t, r=IDENTITY):
    m = np.eye(4)
    m[:3, :3], m[:3, 3] = r, t
    return m


def at_grip(kind, centre, r=IDENTITY):
    return rigid(centre - r @ EXTRACT["PROP_GRIP_LOCAL"][kind], r)


def basis_along(x, z):
    x = unit(x)
    y = unit(np.cross(z, x))
    return np.column_stack((x, y, np.cross(x, y)))


def smooth(t):
    t = max(0., min(1., t))
    return t * t * (3 - 2 * t)


def track(t, keys):
    for (a, p), (b, q) in zip(keys, keys[1:]):
        if t <= b:
            u = smooth((t - a) / (b - a))
            return (1 - u) * vector(p) + u * vector(q)
    return vector(keys[-1][1])


def extract_retarget_sources():
    """Extract source clips whose animated bone scaling needs correction."""
    with ZipFile(ZIP) as archive:
        for entry in MANIFEST["retargetSources"]:
            clip = entry["clip"]
            raw = WORK / "fbx" / entry["body"]
            out = SOURCE / clip
            if not raw.exists():
                archive.extract(entry["body"], WORK / "fbx")
            job = dict(entry, body=str(raw), out_dir=str(out))
            job_file = SOURCE / (clip + ".job.json")
            job_file.write_text(json.dumps(job))
            sys.argv = [sys.argv[0], "--", str(job_file)]
            runpy.run_path(str(HERE / "extract-fbx.py"), run_name="__main__")


def source(clip):
    directory = SOURCE / clip
    meta = json.loads((directory / "clip.json").read_text())
    frames = []
    for raw in json.loads((directory / "inputs.json").read_text())["frames"].values():
        frames.append({
            k: {name: vector(p) for name, p in v.items()} if k == "joints"
            else vector(v) if v is not None else None
            for k, v in raw.items()
        })
    return meta, frames


# Read lengths directly from Manny's rest armature, in world metres.
job = json.loads((SOURCE / "close_grip_bench_press.job.json").read_text())
arm = next(o for o in EXTRACT["import_fbx"](job["body"]) if o.type == "ARMATURE")
REST = {name: vector(arm.matrix_world @ arm.data.bones[name].head_local) for name in NAMES}
LENGTH = {
    (a, b, s): np.linalg.norm(REST[a + "_" + s] - REST[b + "_" + s])
    for a, b in (("upperarm", "lowerarm"), ("lowerarm", "hand"),
                 ("thigh", "calf"), ("calf", "foot"))
    for s, _ in SIDES
}


def bend(origin, target, pole, a, b):
    """Two-bone IK, with a constant length for each segment."""
    delta = target - origin
    axis = unit(delta)
    d = np.clip(np.linalg.norm(delta), abs(a - b) + .001, a + b - .001)
    p = pole - np.dot(pole, axis) * axis
    if np.linalg.norm(p) < 1e-6:
        p = ACROSS - np.dot(ACROSS, axis) * axis
    along = (a * a - b * b + d * d) / (2 * d)
    return origin + axis * along + unit(p) * math.sqrt(max(0, a * a - along * along)), origin + d * axis


def hand_basis(j, s):
    x = unit(j["middle_01_" + s] - j["hand_" + s])
    y_hint = j["index_01_" + s] - j["pinky_01_" + s]
    return basis_along(x, np.cross(x, y_hint))


def hand_template(j, s):
    r = hand_basis(j, s)
    return {name: r.T @ (j[name] - j["hand_" + s]) for name in FINGERS[s]}


_, dumbbell_source = source("db_lateral_raise")
_, pushup_source = source("incline_push_up")
_, pullup_source = source("negative_pull_up")
HAND_TEMPLATES = {
    kind: {s: hand_template(j, s) for s, _ in SIDES}
    for kind, j in (("open", pushup_source[0]["joints"]),
                    ("fist", dumbbell_source[0]["joints"]),
                    ("bar", pullup_source[0]["joints"]))
}


def new_pose(pelvis, tilt=0., yaw=0., hip_yaw=None):
    rotation = rot_z(yaw) @ rot_x(tilt)
    hip_rotation = rotation if hip_yaw is None else rot_z(hip_yaw)
    origin = vector(pelvis)
    joints = {
        n: origin + (hip_rotation if n.startswith("thigh_") else rotation)
        @ (rest - REST["pelvis"])
        for n, rest in REST.items()
    }
    return dict(joints=joints, foot_up_l=UP, foot_up_r=UP, head_R=rotation,
                prop_M=None, prop2_M=None)


def place_leg(f, s, ankle, bend_hint=FRONT, pitch=0., yaw=0.):
    j = f["joints"]
    knee, ankle = bend(j["thigh_" + s], vector(ankle), bend_hint,
                       LENGTH["thigh", "calf", s], LENGTH["calf", "foot", s])
    r = rot_z(yaw) @ rot_x(pitch)
    j["calf_" + s], j["foot_" + s] = knee, ankle
    j["ball_" + s] = ankle + r @ (REST["ball_" + s] - REST["foot_" + s])
    f["foot_up_" + s] = r @ UP


def place_arm(f, s, target, pole, fingers=None, across=None, style="fist"):
    j = f["joints"]
    elbow, wrist = bend(j["upperarm_" + s], vector(target), vector(pole),
                        LENGTH["upperarm", "lowerarm", s], LENGTH["lowerarm", "hand", s])
    j["lowerarm_" + s], j["hand_" + s] = elbow, wrist
    x = unit(wrist - elbow if fingers is None else vector(fingers))
    y = vector(across if across is not None else FRONT)
    r = basis_along(x, np.cross(x, y))
    for name, local in HAND_TEMPLATES[style][s].items():
        j[name] = wrist + r @ local
    return wrist + .075 * x


def preserve_limb_lengths(f):
    """Correct FBX animation scale drift while preserving contact endpoints where reachable."""
    j = f["joints"]
    for s, _ in SIDES:
        for root, mid, end in (("upperarm", "lowerarm", "hand"), ("thigh", "calf", "foot")):
            a, b, c = (name + "_" + s for name in (root, mid, end))
            elbow, tip = bend(j[a], j[c], j[b] - j[a], LENGTH[root, mid, s], LENGTH[mid, end, s])
            delta = tip - j[c]
            j[b], j[c] = elbow, tip
            ends = FINGERS[s] if end == "hand" else ["ball_" + s]
            for name in ends:
                j[name] += delta


def write_clip(clip, frames, *, prop=None, prop2=None, env=None, matrix=None,
               dims=None, az=55, aspect=1., fill=.79, fps=30, key=.35):
    u0, u1, top = EXTRACT["frame_bounds_for_az"](frames, az, prop, prop2, env, matrix, dims)
    angle = math.radians(az)
    ortho = max(u1 - u0, top * aspect) / fill
    meta = dict(clip=clip, first=0, last=len(frames) - 1, fps=fps, prop=prop,
                prop2=prop2, env=env, env_M=matrix, env_dims=dims, key_phase=key,
                joint_names=NAMES, gates=EXTRACT["check_gates"](frames, prop, prop2, env, matrix, dims),
                camera=dict(right=[math.cos(angle), math.sin(angle), 0.],
                            dir=[math.sin(angle), -math.cos(angle), 0.], up=[0., 0., 1.],
                            uc=(u0 + u1) / 2, zc=top / 2, ortho=ortho, aspect=aspect,
                            az_deg=az))
    directory = OUT / clip
    directory.mkdir(parents=True, exist_ok=True)
    encode_arrays = lambda value: value.tolist()
    (directory / "clip.json").write_text(json.dumps(meta, default=encode_arrays))
    (directory / "inputs.json").write_text(
        json.dumps({"frames": dict(enumerate(frames))}, default=encode_arrays))


def procedural(clip, fn, *, frames=60, **metadata):
    samples = [fn(n / frames) for n in range(frames)]
    samples.append(copy.deepcopy(samples[0]))
    write_clip(clip, samples, **metadata)


def transform_source(clip):
    """Keep source timing except where the FBX combines two different lifts."""
    c, frames = source(clip)
    matrix = vector(c["env_M"]) if c["env_M"] else None
    dims = c["env_dims"]
    prop, prop2, env = c["prop"], c["prop2"], c["env"]
    az, aspect, key = c["camera"]["az_deg"], c["camera"]["aspect"], .35

    if clip in ("explosive_pushup", "diamond_pushup", "decline_push_up"):
        for f in frames:
            preserve_limb_lengths(f)
        key = .46
        if clip == "explosive_pushup":
            aspect, az = 2., 63
        if clip == "diamond_pushup":
            aspect, az = 2., 35
        if clip == "decline_push_up":
            matrix, dims = rigid([0, .526, 0]), [.27, .16, .689, .018]  # box top just under the resting shoes
            aspect, az = 2., 66

    if clip == "incline_push_up":
        env = "bench"
        matrix, dims = rigid([0, -.558, 0]), [.56, .188, .392, .048]  # chest clears the pad's near edge
        aspect, az, key = 2., 105, .38
        # With the chamfered pad at the hands, stop the descent with the chest above its near edge.
        # The source travels below the pad. Ease into the shallower turning point in source time.
        descent = frames
        frames = []
        for i in range(61):
            at = 16.6 * math.sin(math.pi * i / 60) ** 2
            idx = int(at)
            a, b, w = descent[idx], descent[idx + 1], at - idx
            f = copy.deepcopy(a)
            for name in NAMES:
                f["joints"][name] = (1 - w) * a["joints"][name] + w * b["joints"][name]
            for side, sign in SIDES:
                place_arm(f, side, [sign * .455, -.400, .420], [sign * .9, .3, -.35],
                          FRONT, [sign, 0, 0], "open")
            preserve_limb_lengths(f)
            frames.append(f)
    elif clip == "wall_handstand_push_up":
        # Place each shoe against the wall throughout the press, and enforce exact arm bone lengths.
        matrix, dims = rigid([0, .19, 0]), [.48, .05, 2.27, 0]
        for f in frames:
            j = f["joints"]
            for s, _ in SIDES:
                a, b, c = ("thigh_" + s, "calf_" + s, "foot_" + s)
                target = j[c].copy()
                target[1] = .116 - (j["ball_" + s][1] - j[c][1])
                knee, ankle = bend(j[a], target, j[b] - j[a], LENGTH["thigh", "calf", s], LENGTH["calf", "foot", s])
                j["ball_" + s] += ankle - j[c]
                j[b], j[c] = knee, ankle
                ua, la, ha = ("upperarm_" + s, "lowerarm_" + s, "hand_" + s)
                elbow, wrist = bend(j[ua], j[ha], j[la] - j[ua], LENGTH["upperarm", "lowerarm", s], LENGTH["lowerarm", "hand", s])
                delta = wrist - j[ha]
                for fn in ("index", "middle", "ring", "pinky", "thumb"):
                    for k in ("01", "02", "03"):
                        jn = f"{fn}_{k}_{s}"
                        if jn in j:
                            j[jn] = j[jn] + delta
                j[la], j[ha] = elbow, wrist
        az, key = 72, .42
    elif clip == "close_grip_bench_press":
        key = .62
    elif clip == "ez_curl_skullcrusher":
        env, az, aspect, key = "bench", 63, 2., .44
        matrix, dims = rigid([0, .24, 0], rot_z(math.pi / 2)), [.55, .19, .42, .055]
        for f in frames:
            j = f["joints"]
            for p in j.values():
                p[2] += .412
            f["prop_M"][2, 3] += .412
            for s, sign in SIDES:
                place_leg(f, s, [sign * .21, -.48, .0824], [0, -.7, 1])
    elif clip == "db_lateral_raise":
        # The first 21 samples isolate the side-raise before the front-raise transition.
        frames = frames[:21] + frames[19::-1]
        az, key = 23, .47
    elif clip == "sa_db_floor_press":
        frames = frames[:43] + copy.deepcopy(frames[41::-1])
        prop2, az, key = None, -57, .46
        # Keep the working right arm/implement track. Set the free arm on the floor.
        for f in frames:
            f["prop_M"], f["prop2_M"] = f["prop2_M"], None
            place_arm(f, "l", [.51, .43, .047], [0., -.8, -.5],
                      [.9, -.4, 0], [0, -1, 0], "open")
    elif clip == "scapular_pull_up":
        az, key = 29, .52
    elif clip == "negative_pull_up":
        key = .44
    elif clip == "bar_row":
        key = .34
    elif clip == "pike_pushup":
        key = .50

    write_clip(clip, frames, prop=prop, prop2=prop2, env=env, matrix=matrix,
               dims=dims, az=az, aspect=aspect, key=key)


def wall_push(t):
    rep = math.sin(math.pi * t) ** 2
    f = new_pose([0, .63 - .13 * rep, .937 - .048 * rep], .23 + .19 * rep)
    for s, sign in SIDES:
        place_leg(f, s, [sign * .125, .77, .0824])
        place_arm(f, s, [sign * .205, .075, 1.35],
                  [sign * .6, .50, -.8], UP, -sign * ACROSS, "open")
    return f


def half_kneeling_legs(f):
    place_leg(f, "l", [.165, -.50, .0824], [0., -.6, 1.])
    place_leg(f, "r", [-.13, .62, .091], [0., -.45, -1.], pitch=-.20)


def kneeling_press(t):
    rep = math.sin(math.pi * t) ** 2
    f = new_pose([0, 0, .50], .015)
    half_kneeling_legs(f)
    grip = place_arm(f, "r", [-.30 + .08 * rep, -.19 + .16 * rep, 1.03 + .43 * rep],
                     [-1., .25, -.8], across=FRONT)
    place_arm(f, "l", [.27, -.22, .56], [.5, .25, -.8], across=FRONT)
    f["prop_M"] = at_grip("dumbbell", grip, rot_z(.18))
    return f


def landmine(t):
    rep = math.sin(math.pi * t) ** 2
    f = new_pose([0, -.055 * rep, .929 + .014 * rep], .12 + .09 * rep)
    place_leg(f, "l", [.15, -.13, .0824])
    place_leg(f, "r", [-.15, .15, .0824])
    anchor = vector([-.245, -1.30, .012])
    a = .81 + .36 * rep
    axis = vector([0., math.cos(a), math.sin(a)])
    grip = anchor + 1.61 * axis
    place_arm(f, "r", grip + [.01, .025, -.069], [-.72, .3, -1],
              [0., -.32, .89], FRONT)
    place_arm(f, "l", [.29, -.15, .92], [.5, .15, -1], across=FRONT)
    f["prop_M"] = at_grip("barbell", anchor + .812 * axis, basis_along(axis, UP))
    return f


def elevated_row(t):
    rep = math.sin(math.pi * t) ** 2
    f = new_pose([0, -.415 - .039 * rep, .45 + .245 * rep], -1.53 + .16 * rep)
    for s, sign in SIDES:
        place_leg(f, s, [sign * .12, -1.285, .53], [0, .15, 1], pitch=-.85)
        place_arm(f, s, [sign * .235, -.105, 1.00], [sign * .72, -.65, -.35],
                  [0, .25, 1], -sign * ACROSS, "bar")
    f["prop_M"] = at_grip("barbell", vector([0, -.08, 1.067]))
    return f


def assisted_pull(t):
    # Both feet provide upward assistance through the rep, reaching tiptoe at the top.
    rep = math.sin(math.pi * t) ** 2
    f = new_pose([0, .09 - .065 * rep, .704 + .31 * rep], .04 + .01 * rep)
    for s, sign in SIDES:
        pitch = .55 * rep
        toe = rot_x(pitch) @ (REST["ball_" + s] - REST["foot_" + s])
        place_leg(f, s, [sign * .13, .063 - toe[1], .008 - toe[2]], FRONT, pitch)
        place_arm(f, s, [sign * .235, -.08, 1.68], [sign * .48, .70, -1.],
                  [0, .15, 1], -sign * ACROSS, "bar")
    return f


def suspension_row(t):
    rep = math.sin(math.pi * t) ** 2
    f = new_pose([0, -.60 + .066 * rep, .59 + .19 * rep], -.72 + .16 * rep, math.pi)
    for s, sign in SIDES:
        place_leg(f, s, [sign * .14, .025, .0826], [0, 1., .4], yaw=math.pi)
        place_arm(f, s, [sign * .225, -.45, 1.125], [sign * .42, -.78, -.65],
                  [0, .44, 1], sign * ACROSS)
    return f


def walk_pose(t):
    # Paired stance and swing tracks in place. Ankle trajectories and exact
    # Manny limb lengths give toe clearance, leg exchange and a stable load.
    omega = math.tau * t
    f = new_pose([.035 * math.sin(omega), .025 * math.sin(2 * omega),
                  .939 - .019 * math.cos(2 * omega)], .035,
                 yaw=.065 * math.sin(omega), hip_yaw=-.085 * math.sin(omega))
    for s, sign in SIDES:
        p = (t + (0. if s == "l" else .5)) % 1.
        y, h, pitch = track(p, [(0., [-.27, 0., -.15]), (.12, [-.19, 0., 0.]),
                                (.45, [.17, 0., .09]), (.59, [.24, .032, .38]),
                                (.75, [.05, .16, .18]), (.89, [-.19, .08, -.22]),
                                (1., [-.27, 0., -.15])])
        # Rotate the foot about the toe for plantar flexion, or the heel
        # for dorsiflexion, before adding swing height.
        toe = rot_x(pitch) @ (REST["ball_" + s] - REST["foot_" + s])
        ankle_z = max(.080, .009 - toe[2]) + h
        place_leg(f, s, [sign * .105, y, ankle_z], FRONT, pitch, sign * .035)
    return f


def carry(t, variant):
    f = walk_pose(t)
    j = f["joints"]
    p = j["pelvis"]
    chest = j["spine_05"]
    swing = math.sin(math.tau * t)
    for s, sign in SIDES:
        wrist = p + [sign * .278, -.04 + sign * .105 * swing, -.04]
        pole, fingers, across = [sign * .6, .2, -1.], [0, -.14, -1], -FRONT
        style = "fist"
        if variant == "trap_bar":
            wrist = p + [sign * .303, -.01, -.049]
        elif variant == "goblet":
            wrist = chest + [sign * .114, -.224, -.13]
            pole, fingers, across = [sign * .8, .20, -1], [-sign * .61, -.39, .76], UP
        elif variant == "front_rack":
            wrist = chest + [sign * .206, -.215, -.008]
            pole, fingers, across = [sign * .6, -.42, -1], [0, -.16, 1], FRONT
        elif variant == "zercher":
            wrist = chest + [sign * .167, -.316, -.08]
            pole, fingers, across = [0., -.72, -1.], [0, -.18, 1], -sign * ACROSS
        elif variant == "overhead_plate":
            wrist = chest + [sign * .134, -.12, .593]
            pole, fingers, across = [sign * .8, -.1, .25], [-sign * .38, -.18, 1], FRONT
            style = "open"
        elif variant == "double_overhead" or (variant == "single_overhead" and s == "r"):
            wrist = chest + [sign * .248, -.06, .611]
            pole, fingers, across = [sign * .6, .25, .1], [.02, -.05, 1], -sign * ACROSS
        grip = place_arm(f, s, wrist, pole, fingers, across, style)

        if variant in ("farmers", "suitcase", "single_overhead", "double_overhead", "front_rack"):
            if s == "l" and variant in ("suitcase", "single_overhead"):
                continue
            kind = "kettlebell" if variant == "front_rack" else "dumbbell"
            rotation = rot_x(2.08) if variant == "front_rack" else rot_z(math.pi / 2)
            if "overhead" in variant:
                rotation = rot_z(sign * .15)
            slot = "prop2_M" if s == "l" else "prop_M"
            f[slot] = at_grip(kind, grip, rotation)

    if variant == "goblet":
        f["prop_M"] = at_grip("kettlebell", chest + [0, -.272, -.075])
    elif variant == "trap_bar":
        midpoint = (j["hand_l"] + j["hand_r"]) / 2 + [0, -.012, -.075]
        f["prop_M"] = at_grip("trapbar", midpoint)
    elif variant == "zercher":
        elbows = (j["lowerarm_l"] + j["lowerarm_r"]) / 2
        f["prop_M"] = at_grip("barbell", elbows + [0, -.035, .052])
    elif variant == "overhead_plate":
        midpoint = (j["hand_l"] + j["hand_r"]) / 2 + [0, -.022, .074]
        f["prop_M"] = at_grip("medball", midpoint)
    return f


def ball_hands(f, centre, yaw=0., overhead=False):
    rotation = rot_z(yaw)
    side = rotation @ ACROSS
    front = rotation @ FRONT
    for s, sign in SIDES:
        desired = centre + sign * .123 * side - .082 * front - .04 * UP
        pole = (sign * side * .45 + front * .85 - UP * .15) if overhead else (sign * side * .68 - UP * .76 - front * .3)
        place_arm(f, s, desired, pole,
                  .75 * front - .3 * sign * side + .26 * UP,
                  -sign * side + .25 * UP, "open")


def medicine_ball(t, variant):
    ball = None
    yaw, tilt, dip = 0., .03, 0.
    if variant == "chest":
        grip = track(t, [(0., [0, -.255, 1.23]), (.17, [0, -.255, 1.21]),
                         (.34, [0, -.55, 1.31]), (.51, [0, -.62, 1.31]),
                         (.65, [0, -.55, 1.31]), (.89, [0, -.255, 1.22]),
                         (1., [0, -.255, 1.23])])
        flight = track(t, [(0., [0, 0, 0]), (.34, [0, 0, 0]),
                           (.49, [0, -.43, -.018]), (.65, [0, 0, 0]), (1., [0, 0, 0])])
        ball = grip + flight
        tilt = .06 + .13 * math.sin(math.pi * t) ** 4
        dip = .044 * math.sin(2 * math.pi * t) ** 2
    elif variant == "overhead":
        grip = track(t, [(0., [0, -.25, 1.31]), (.22, [0, .14, 1.92]),
                         (.35, [0, -.36, 1.91]), (.46, [0, -.61, 1.65]),
                         (.66, [0, -.54, 1.58]), (.82, [0, -.29, 1.37]),
                         (1., [0, -.25, 1.31])])
        flight = track(t, [(0., [0, 0, 0]), (.35, [0, 0, 0]),
                           (.49, [0, -.46, .07]), (.56, [0, -.48, .01]),
                           (.68, [0, 0, 0]), (1., [0, 0, 0])])
        ball = grip + flight
        tilt = float(track(t, [(0., .04), (.23, -.12), (.45, .20), (1., .04)]))
    elif variant == "rotation":
        yaw = float(track(t, [(0., -.73), (.18, -.73), (.39, 1.05),
                             (.56, 1.13), (.71, .97), (1., -.73)]))
        depth = float(track(t, [(0., .30), (.18, .30), (.39, .59),
                               (.71, .59), (1., .30)]))
        grip = rot_z(yaw) @ [0., -depth, 1.22]
        flight = float(track(t, [(0., 0.), (.39, 0.), (.55, .56),
                                (.71, 0.), (1., 0.)]))
        ball = grip + flight * vector([.93, -.37, -.035])
        tilt = .075
    elif variant == "kneeling":
        yaw = .78 * math.cos(math.tau * t)
        grip = rot_z(yaw) @ [0., -.42, .84]
    else:
        rotational = variant == "rotation_slam"
        warmup = variant == "warmup_slam"
        yaw = float(track(t, [(0., -.64), (.19, -.88), (.41, .79), (.62, .92), (1., -.64)])) if rotational else 0.
        grip = track(t, [(0., [0, -.29, 1.16]), (.20, [0, -.03, 2.04]),
                         (.35, [0, -.40, 1.46]), (.49, [0, -.53, .58]),
                         (.65, [0, -.56, .44]), (.78, [0, -.37, .74]),
                         (1., [0, -.29, 1.16])])
        if warmup:
            grip[2] += .045 * math.sin(math.tau * t)
        grip = rot_z(yaw) @ grip
        ball_drop = track(t, [(0., 0.), (.36, 0.), (.50, -.454),
                              (.57, -.14), (.65, 0.), (1., 0.)])
        ball = grip + ball_drop * UP
        ball[2] = max(.126, ball[2])
        tilt = float(track(t, [(0., .06), (.2, -.09), (.48, .73),
                               (.65, .79), (1., .06)]))
        dip = float(track(t, [(0., 0), (.2, -.02), (.51, .265),
                              (.65, .275), (1., 0)]))
    kneeling = variant == "kneeling"
    pelvis = [0, .12 * (dip / .275), (.475 if kneeling else .94) - dip]
    f = new_pose(pelvis, tilt, yaw, hip_yaw=0. if kneeling else yaw * .40)
    for s, sign in SIDES:
        if kneeling:
            place_leg(f, s, [sign * .13, .44, .105], [0, -.35, -1], pitch=-.22)
        else:
            stagger = .09 if variant in ("chest", "warmup_slam") else .0
            place_leg(f, s, [sign * .185, sign * stagger, .0824], FRONT, yaw=yaw * .30)
    ball_hands(f, grip, yaw, overhead=(variant == "overhead"))
    f["prop_M"] = at_grip("medball", grip if ball is None else ball)
    return f


extract_retarget_sources()
for entry in MANIFEST["clips"] + MANIFEST["retargetSources"]:
    transform_source(entry["clip"])

procedural("wall_push_up", wall_push, env="wall", matrix=rigid([0, -.048, 0]),
           dims=[.43, .050, 1.78, 0], az=110, key=.45)
procedural("half_kneeling_press", kneeling_press, prop="dumbbell", az=-49, key=.45)
procedural("landmine_press", landmine, prop="barbell", az=-65, key=.45)
procedural("assisted_pull_up", assisted_pull, env="highbar", matrix=rigid([0, -.072, 0]),
           dims=[.65, 1.75, .017, .028], az=45, key=.40)
procedural("feet_elevated_inverted_row", elevated_row, prop="barbell", env="box",
           matrix=rigid([0, -1.31, 0]), dims=[.29, .24, .478, .018], az=78, aspect=2., key=.42)
# Use the lowbar primitive inverted. Its thin uprights descend from ceiling
# mounts to the athlete's neutral-grip position like suspension straps.
procedural("trx_row", suspension_row, env="lowbar",
           matrix=rigid([0, -.071, 2.00], rot_x(math.pi - .43)),
           dims=[.225, .92, .001, .012], az=50, key=.41)

for clip, variant, prop, prop2, az in (
    ("goblet_carry", "goblet", "kettlebell", None, 48),
    ("farmers_carry", "farmers", "dumbbell", "dumbbell", 47),
    ("trap_bar_carry", "trap_bar", "trapbar", None, 60),
    ("suitcase_carry", "suitcase", "dumbbell", None, -70),
    ("single_arm_overhead_carry", "single_overhead", "dumbbell", None, -68),
    ("double_overhead_carry", "double_overhead", "dumbbell", "dumbbell", 48),
    ("overhead_plate_carry", "overhead_plate", "medball", None, 46),
    ("front_rack_carry", "front_rack", "kettlebell", "kettlebell", 52),
    ("zercher_carry", "zercher", "barbell", None, 53),
):
    procedural(clip, lambda t: carry(t, variant), prop=prop, prop2=prop2,
               frames=36, az=az, key=.35)

for clip, variant, az, key in (
    ("med_ball_chest_pass", "chest", 104, .42),
    ("med_ball_overhead_pass", "overhead", 68, .44),
    ("med_ball_overhead_throw_warmup", "warmup_slam", 63, .43),
    ("med_ball_slam", "slam", 62, .46),
    ("rotational_med_ball_slam", "rotation_slam", -37, .40),
    ("med_ball_rotational_throw", "rotation", -39, .44),
    ("kneeling_med_ball_rotation", "kneeling", 47, .40),
):
    wall = variant in ("chest", "rotation")
    matrix = (rigid([0, -1.22, 0]) if variant == "chest"
              else rigid([1.235, -.35, 0], rot_z(math.pi / 2))) if wall else None
    procedural(clip, lambda t: medicine_ball(t, variant), prop="medball",
               env="wall" if wall else None, matrix=matrix, dims=[.49, .047, 1.75, 0] if wall else None,
               az=az, frames=60, key=key)
