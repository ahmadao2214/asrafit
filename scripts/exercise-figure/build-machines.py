#!/usr/bin/env python3
"""Script the conditioning-machine demos (#497). The body leads and the machine follows.

Legs, trunk and arms are set from the technique checklist in
docs/exercise-figure/machine-demos-spec.md. The seat and handle are then placed where the body
puts them. Limb lengths come from a shipped clip and the solver from generate-gaps.py.

    python3 scripts/exercise-figure/build-machines.py --out /tmp/machines

lib/__tests__/exerciseFigureMachines.test.ts checks the shipped files.
"""

import argparse
import importlib.util
import json
import math
from pathlib import Path
import subprocess

_spec = importlib.util.spec_from_file_location('gaps', Path(__file__).with_name('generate-gaps.py'))
gaps = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(gaps)
V, X, Y, Z, ZERO, FRONT, SIDES = (getattr(gaps, n) for n in ('V', 'X', 'Y', 'Z', 'ZERO', 'FRONT', 'SIDES'))
Pose, rotate, rx, rz, transform, mix = (getattr(gaps, n) for n in ('Pose', 'rotate', 'rx', 'rz', 'transform', 'mix'))

MANIFEST = Path(__file__).with_name('manifest-machines.json')
FPS = 30
rad = math.radians


def ease(value):
    """Quintic step: no speed and no acceleration at either end."""
    x = gaps.clamp(value, 0, 1)
    return x * x * x * (x * (x * 6 - 15) + 10)


# --------------------------------------------------------------------------------------- rower
# Metres in the machine's frame (rig/constants.ts ROWER): athlete facing -Y, floor at z = 0.
SEAT_TOP = .434
HIP_OVER_SEAT = .076          # the hip joint sits this far above the seat (as on the lat machine)
# A bar's centre inside the closed fist: this far past the wrist, and this far out of the palm.
PALM_ALONG, PALM_DEPTH = .075, .030
FOOT_X = .13
BALL = V(0, -.228, .336)      # where the ball of the foot meets the plate
PLATE_PITCH, HEEL_LIFT = 45, 15
GRIP_X = .21
DRIVE = .336                  # share of the stroke spent driving
CATCH_LEAN, FINISH_LEAN = 25, -15
CATCH_ELBOW, FINISH_KNEE = 161, 168
CATCH_HANDLE_Z, FINISH_HANDLE_UP, FINISH_HANDLE_OUT = .66, .235, .128
CHAIN_EXIT = V(0, -.725, .645)


def stroke(phase):
    """How far through their travel the legs, trunk and arms are: 0 at the catch, 1 at the finish."""
    if phase <= DRIVE:
        p = phase / DRIVE
        return ease(p / .70), ease((p - .32) / .50), ease((p - .60) / .40)
    q = (phase - DRIVE) / (1 - DRIVE)
    return 1 - ease((q - .35) / .65), 1 - ease((q - .12) / .38), 1 - ease(q / .30)


def third_side(a, b, degrees):
    return math.sqrt(a * a + b * b - 2 * a * b * math.cos(rad(degrees)))


def hand_directions(slope):
    """Overhand on a level bar with flat wrists: along the hand, and out of the palm."""
    return rotate(rx(-slope), FRONT), rotate(rx(-slope), -Z)


def forearm_slope(shoulder, wrist, pole, upper, fore):
    elbow, wrist = gaps.ik(shoulder, wrist, pole, upper, fore)
    return math.atan2(wrist.z - elbow.z, elbow.y - wrist.y)


def wrist_from_grip(shoulder, grip, pole, upper, fore):
    """From the bar's centre in the closed fist to the wrist, with the hand on the forearm's line."""
    back = V(0, PALM_ALONG, 0)
    for _ in range(12):
        along, palm = hand_directions(forearm_slope(shoulder, grip + back, pole, upper, fore))
        back = -(along * PALM_ALONG + palm * PALM_DEPTH)
    return back


def rower(rig, phase):
    legs, trunk, arms = stroke(phase)
    thigh, shin = rig.length['calf_l'], rig.length['foot_l']
    hip_z = SEAT_TOP + HIP_OVER_SEAT

    def ankle(pitch):
        """Ankle centre with the ball on the plate and the sole `pitch` degrees up from level."""
        r = rx(rad(-pitch))
        return BALL + rotate(r, Z) * gaps.BALL_TO_SOLE - rotate(r, rig.shoe['l'])

    # Seat travel, from the two ends: shins vertical at the catch, knees nearly straight at the finish.
    # The feet sit wider than the hips, so work with the part of each length in the side view.
    spread = FOOT_X - abs(rig.offset['thigh_l'].x)
    a0, a1 = ankle(PLATE_PITCH - HEEL_LIFT), ankle(PLATE_PITCH)
    knee_z = a0.z + shin
    catch_y = a0.y + math.sqrt(thigh ** 2 - spread ** 2 - (knee_z - hip_z) ** 2)
    reach = third_side(thigh, shin, FINISH_KNEE)
    finish_y = a1.y + math.sqrt(reach ** 2 - spread ** 2 - (hip_z - a1.z) ** 2)
    hip = V(0, catch_y + (finish_y - catch_y) * legs, hip_z)
    foot_pitch = PLATE_PITCH - HEEL_LIFT * (1 - ease(legs / .5))

    lean = CATCH_LEAN + (FINISH_LEAN - CATCH_LEAN) * trunk
    thighs = (rig.offset['thigh_l'] + rig.offset['thigh_r']) * .5

    def seated(pitch):
        return Pose(rig, hip - rotate(rx(pitch), thighs), pitch, look=.1 * pitch)

    def measured(p):
        s = (p.j['upperarm_l'] + p.j['upperarm_r']) * .5 - hip
        return math.atan2(-s.y, s.z)
    # `lean` is the hip-to-shoulder line. The spine's own curve offsets the pose's pitch from it.
    pitch = rad(lean)
    pitch += rad(lean) - measured(seated(pitch))
    p = seated(pitch)

    for side, sign in SIDES:
        target = ankle(foot_pitch)
        # Knees track just inside the feet, clear of the arms at the catch.
        p.leg(side, V(sign * FOOT_X, target.y, target.z), V(-sign * .07, -.2, 1), rad(-foot_pitch))

    # The handle: on straight arms until they pull, then to the ribs along the leaning trunk.
    up, out = rotate(rx(rad(lean)), Z), rotate(rx(rad(lean)), FRONT)
    ribs = hip + up * FINISH_HANDLE_UP + out * FINISH_HANDLE_OUT
    shoulder = p.j['upperarm_l']
    upper, fore = rig.length['lowerarm_l'], rig.length['hand_l']
    # Elbows point out past the knees while the arms are straight, and tuck down and back to pull.
    pole = mix(V(1, .05, -.45), V(.45, .35, -1), arms)
    # Her narrower shoulders straighten the arm further, so ease off a little as the trunk opens.
    straight = third_side(upper, fore, CATCH_ELBOW - 5 * trunk)
    pulled = (ribs + X * GRIP_X + wrist_from_grip(shoulder, ribs + X * GRIP_X, pole, upper, fore)
              - shoulder).length()
    arm = straight + (pulled - straight) * arms
    # Rise early with the legs, so the handle clears the knees, and settle at the ribs.
    lift = 1 - (1 - arms) * (1 - .55 * legs)
    grip = V(GRIP_X, ribs.y, CATCH_HANDLE_Z + (ribs.z - CATCH_HANDLE_Z) * lift)
    for _ in range(40):
        to_wrist = wrist_from_grip(shoulder, grip, pole, upper, fore)
        wrist = grip + to_wrist
        across, down = wrist.x - shoulder.x, wrist.z - shoulder.z
        wrist_y = shoulder.y - math.sqrt(arm ** 2 - across ** 2 - down ** 2)
        grip = V(grip.x, wrist_y - to_wrist.y, grip.z)
    slope = forearm_slope(shoulder, grip + to_wrist, pole, upper, fore)
    along, palm = hand_directions(slope)
    for side, sign in SIDES:
        p.hand(side, V(sign * wrist.x, wrist.y, wrist.z), V(sign * pole.x, pole.y, pole.z), along, palm, .93)
    handle = V(0, grip.y, grip.z)

    # The handle hangs on its chain; the seat follows the hips.
    chain = CHAIN_EXIT - handle
    p.prop = transform(rx(-math.atan2(chain.z, -chain.y)), handle)
    frame = p.frame()
    frame['prop2M'] = transform(rx(0), V(0, hip.y + .02, SEAT_TOP))
    return frame


MACHINES = {
    'rower': dict(
        pose=rower, prop='rower_handle', prop2='rower_seat', env='rower',
        envDims=[SEAT_TOP, -BALL.y, BALL.z, FOOT_X],
    ),
}


def make_clip(rig, slug, seconds, camera):
    m = MACHINES[slug]
    count = round(seconds * FPS)
    frames = [m['pose'](rig, i / count) for i in range(count)]
    frames.append(frames[0])
    a = rad(camera['yaw'])
    view = dict(right=V(math.cos(a), math.sin(a), 0), dir=V(math.sin(a), -math.cos(a), 0), up=Z,
                uc=camera['uc'], zc=camera['zc'], ortho=camera['width'], aspect=camera['aspect'])
    consts = dict(clip=slug, fps=FPS, camera=view, envM=transform(rz(0), ZERO),
                  **{k: m[k] for k in ('prop', 'prop2', 'env', 'envDims')})
    return dict(name=slug, consts=consts, frames=frames)


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--out', type=Path, default=Path('/tmp/machines'))
    parser.add_argument('--only', nargs='+', choices=sorted(MACHINES))
    args = parser.parse_args()
    manifest = json.loads(MANIFEST.read_text())
    measured = subprocess.check_output(['bun', '-e', gaps.DECODE_REFERENCE, manifest['reference']], cwd=gaps.ROOT)
    rig = gaps.Manny(json.loads(measured))
    clips = [make_clip(rig, slug, entry['seconds'], entry['camera'])
             for slug, entry in manifest['clips'].items() if not args.only or slug in args.only]
    result = subprocess.run(['bun', '-e', gaps.ENCODE_AND_VERIFY, str(args.out.resolve())],
                            input=json.dumps(clips, allow_nan=False), text=True, cwd=gaps.ROOT,
                            stdout=subprocess.PIPE)
    if result.returncode:
        raise SystemExit(result.returncode)
    print(result.stdout.strip())


if __name__ == '__main__':
    main()
