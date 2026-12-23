#!/usr/bin/env python3
"""Script the conditioning-machine demos (#497). The body leads and the machine follows.

Legs, trunk and arms are set from the technique checklist in
docs/exercise-figure/machine-demos-spec.md. The seat and handle are then placed where the body
puts them. Limb lengths come from a shipped clip and the solver from generate-gaps.py.

    python3 scripts/exercise-figure/build-machines.py --out e2e-artifacts/machines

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
Pose, rotate, rx, rz, transform, matrix, mix = (
    getattr(gaps, n) for n in ('Pose', 'rotate', 'rx', 'rz', 'transform', 'matrix', 'mix'))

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


# -------------------------------------------------------------------------------------- ski erg
# Metres in the machine's frame (rig/constants.ts SKI_ERG): athlete facing -Y, floor at z = 0.
DECK = .02                    # the platform the athlete stands on
SKI_FOOT = V(.135, .06, 0)    # ankle, seen from above
PULLEY = V(.25, -.70, 2.06)
PULL = .36                    # share of the loop spent pulling
SKI_LEAN = (7, 45, 33)        # hip-to-shoulder line at the top, at its lowest and at the finish
SKI_KNEE = (171, 139, 146)     # at the same three points, like the next line
SKI_HIP_BACK = (-.045, .175, .115)
# At the top and at the finish: the upper arm against the trunk, the elbow, how wide the wrists are,
# and how far the wrist gives towards the cord. The elbow tucks in by SKI_TUCK halfway down.
SKI_SHOULDER = (105, -20)
SKI_ELBOW = (110, 130)
SKI_TUCK = 46
SKI_WRIST_X = (.20, .31)
SKI_WRIST = (-20, 8)
ELBOW_OUT = .085              # each elbow sits this far outside its shoulder
HANDLE_TILT = (48, -8)        # how far the handle's top leans to the knuckles as it swivels in the fist


def crunch(phase):
    """How far down the trunk is and how far it has eased back up, then the knees, then the arms."""
    if phase <= PULL:
        p = phase / PULL
        return ease(p / .62), ease((p - .60) / .40), ease((p - .10) / .55), ease((p - .12) / .85), ease((p - .42) / .56)
    q = (phase - PULL) / (1 - PULL)
    up = 1 - ease(q / .74)
    return up, up, 1 - ease(q / .68), 1 - ease((q - .06) / .88), 1 - ease((q - .02) / .84)


def three(values, down, eased):
    top, low, finish = values
    return top + (low - top) * down + (finish - low) * eased


def ski_erg(rig, phase):
    down, eased, knees, swing, reach = crunch(phase)
    thigh, shin = rig.length['calf_l'], rig.length['foot_l']
    thighs = (rig.offset['thigh_l'] + rig.offset['thigh_r']) * .5
    ankle = V(SKI_FOOT.x, SKI_FOOT.y, DECK + gaps.BALL_TO_SOLE - rig.shoe['l'].z)

    # Flat feet; the knee angle and how far the hips sit back give the hip's height.
    leg = third_side(thigh, shin, three(SKI_KNEE, knees, eased))
    spread = SKI_FOOT.x - abs(rig.offset['thigh_l'].x)
    back = three(SKI_HIP_BACK, down, eased)
    hip = V(0, ankle.y + back, ankle.z + math.sqrt(leg ** 2 - spread ** 2 - back ** 2))

    lean = three(SKI_LEAN, down, eased)

    def standing(pitch):
        return Pose(rig, hip - rotate(rx(pitch), thighs), pitch, look=.1 * pitch)

    def measured(p):
        s = (p.j['upperarm_l'] + p.j['upperarm_r']) * .5 - hip
        return math.atan2(-s.y, s.z)
    pitch = rad(lean)
    for _ in range(3):
        pitch += rad(lean) - measured(standing(pitch))
    p = standing(pitch)
    for side, sign in SIDES:
        p.leg(side, V(sign * ankle.x, ankle.y, ankle.z), V(sign * .12, -1, .1))

    # Arms as joint angles, so the hands travel in arcs. The shoulder angle is the upper arm's, from
    # hanging along the trunk (0) to straight ahead of it (90).
    shoulder = p.j['upperarm_l']
    upper, fore = rig.length['lowerarm_l'], rig.length['hand_l']
    swing_deg = SKI_SHOULDER[0] + (SKI_SHOULDER[1] - SKI_SHOULDER[0]) * swing
    dip = math.sin(math.pi * swing) ** 2
    elbow_deg = SKI_ELBOW[0] + (SKI_ELBOW[1] - SKI_ELBOW[0]) * reach - SKI_TUCK * dip * (1 - reach)
    wrist_x = SKI_WRIST_X[0] + (SKI_WRIST_X[1] - SKI_WRIST_X[0]) * swing

    def side_view(angle):
        """0 points down, 90 ahead, 180 up."""
        return V(0, -math.sin(rad(angle)), -math.cos(rad(angle)))
    raised = swing_deg - lean
    elbow = shoulder + X * ELBOW_OUT + side_view(raised) * math.sqrt(upper ** 2 - ELBOW_OUT ** 2)
    inward = wrist_x - elbow.x
    # Flex the forearm until the real angle at the elbow is the one asked for.
    flex = 180 - elbow_deg
    for _ in range(12):
        fore_dir = X * inward + side_view(raised + flex) * math.sqrt(fore ** 2 - inward ** 2)
        got = math.degrees(math.acos(gaps.clamp((shoulder - elbow).unit().dot(fore_dir.unit()), -1, 1)))
        flex += got - elbow_deg
    wrist = elbow + fore_dir
    # The wrist gives a little towards the cord at each end of the pull.
    bend = SKI_WRIST[0] + (SKI_WRIST[1] - SKI_WRIST[0]) * swing
    along = side_view(raised + flex + bend)
    tilt = rad(HANDLE_TILT[0] + (HANDLE_TILT[1] - HANDLE_TILT[0]) * swing)
    grips = {}
    for side, sign in SIDES:
        def flip(v):
            return V(sign * v.x, v.y, v.z)
        # The rig's two arms differ by a hair, so build each on its own shoulder and lengths.
        at_elbow = p.j['upperarm_' + side] + flip(elbow - shoulder).unit() * rig.length['lowerarm_' + side]
        at_wrist = at_elbow + flip(fore_dir).unit() * rig.length['hand_' + side]
        p.arm_points(side, at_elbow, at_wrist, along, -X * sign, .93)
        thumb = (-X * sign).cross(along) * sign
        axis = thumb * math.cos(tilt) + along * math.sin(tilt)
        at = at_wrist + along * PALM_ALONG - X * sign * PALM_DEPTH
        grips[side] = transform(matrix((X, axis.cross(X), axis)), at)
    p.prop = grips['l']
    frame = p.frame()
    frame['prop2M'] = grips['r']
    return frame


# ------------------------------------------------------------------------------------- air bike
# Metres in the machine's frame (rig/constants.ts AIR_BIKE): athlete facing -Y, origin on the floor
# under the crank axle.
BIKE_SEAT = V(0, .19, .99)
AXLE_Z, CRANK, PEDAL_X, PEDAL_R = .29, .17, .155, .014
BIKE_LEAN = 20
SOLE_PITCH, SOLE_SWING = 20, 10  # toes down by this much on average, most on the way up
ARM_PIVOT = V(0, -.55, .493)
ARM_GRIP = V(.31, .49, .612)  # the grip's middle from the pivot, with the handle fully back
ARM_SWING = 36
HANDLE_BACK = 3 / 8           # of a turn past the top: the pedal is 45 degrees below straight ahead


def air_bike(rig, phase):
    thighs = (rig.offset['thigh_l'] + rig.offset['thigh_r']) * .5
    hip = BIKE_SEAT + Z * HIP_OVER_SEAT
    turn = {'l': phase, 'r': phase + .5}  # 0 with the pedal at the top, turning forward
    # 0 with the handle fully back, 1 fully forward.
    forward = {side: .5 - .5 * math.cos(2 * math.pi * (at - HANDLE_BACK)) for side, at in turn.items()}

    def seated(pitch):
        return Pose(rig, hip - rotate(rx(pitch), thighs), pitch, look=.1 * pitch)

    def measured(p):
        s = (p.j['upperarm_l'] + p.j['upperarm_r']) * .5 - hip
        return math.atan2(-s.y, s.z)
    pitch = rad(BIKE_LEAN)
    for _ in range(3):
        pitch += rad(BIKE_LEAN) - measured(seated(pitch))
    p = seated(pitch)

    arms = {}
    for side, sign in SIDES:
        a = 2 * math.pi * turn[side]
        pedal = V(sign * PEDAL_X, -CRANK * math.sin(a), AXLE_Z + CRANK * math.cos(a))
        sole = rad(SOLE_PITCH + SOLE_SWING * math.cos(a - rad(290)))
        offset, up = p.shoe(side, sole)
        ball = pedal + up * (PEDAL_R + gaps.BALL_TO_SOLE)
        p.leg(side, ball - offset, V(sign * .04, -1, .5), sole)

        arms[side] = rx(rad(ARM_SWING) * forward[side])
        grip = ARM_PIVOT + rotate(arms[side], V(sign * ARM_GRIP.x, ARM_GRIP.y, ARM_GRIP.z))
        shoulder, pole = p.j['upperarm_' + side], V(sign * .55, .6, -1)
        upper, fore = rig.length['lowerarm_' + side], rig.length['hand_' + side]
        wrist = grip + wrist_from_grip(shoulder, grip, pole, upper, fore)
        along, palm = hand_directions(forearm_slope(shoulder, wrist, pole, upper, fore))
        p.hand(side, wrist, pole, along, palm, .93)
    p.prop = transform(arms['l'], ARM_PIVOT)
    frame = p.frame()
    frame['prop2M'] = transform(arms['r'], ARM_PIVOT)
    return frame


MACHINES = {
    'rower': dict(
        pose=rower, prop='rower_handle', prop2='rower_seat', env='rower',
        envDims=[SEAT_TOP, -BALL.y, BALL.z, FOOT_X],
    ),
    'ski_erg': dict(
        pose=ski_erg, prop='ski_handle', prop2='ski_handle', env='ski_erg',
        envDims=[PULLEY.z, -PULLEY.y, PULLEY.x, DECK],
    ),
    'air_bike': dict(
        pose=air_bike, prop='air_bike_arm', prop2='air_bike_arm', env='air_bike',
        envDims=[BIKE_SEAT.z, AXLE_Z, CRANK, PEDAL_X],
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
    parser.add_argument('--out', type=Path, required=True)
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
