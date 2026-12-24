#!/usr/bin/env python3
"""Build the sport payoff motions (soccer_strike.wfm.ts and friends) on the shipped Manny skeleton.

    PAYOFF_SOURCE=/path/to/gallery python3 scripts/exercise-figure/build-sport-payoffs.py [clip ...]

Most sports are retargeted from the website's reels, which were posed on this skeleton at 60 Hz
(metres, z up, the target along +X). PAYOFF_SOURCE is the folder that holds them; it is only read.
`gridiron_catch`, `block_start` and `clean_and_jerk` are posed here: football's reel ends face down
in a dive, track's has no block start and weightlifting's has no clean. The runs take their strides
from the shipped `sprint` motion.

What the retarget does to each reel:
  1. picks a window and turns it so the finish faces -Y, like every shipped motion;
  2. moves it so the foot that stays down at the finish stands where the base motion's does;
  3. rebuilds each bone at the base motion's length and solves the legs back to their contacts;
  4. settles onto the *moving* base motion, one foot step at a time, so the clip runs into the
     base with no hitch. From `land` seconds on it is that motion, for as long as the player blends.
     A run with an `exit` skips this: the athlete is out of the picture before the base fades in;
  5. returns to its first frame (the codec's curves are periodic). The player never shows that part.
Equipment is saved as `prop` (what is held, or the ball) and `prop2` (the ball that is hit).
"""
import importlib.util
import json
import math
import os
from pathlib import Path
import subprocess
import sys
import types

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
REPO = HERE.parents[1]
SOURCE = Path(os.environ.get('PAYOFF_SOURCE', '/Volumes/OWC Express 1M2/wanderfit-redesign/gallery'))
FPS = 60
TAIL = .45     # the base motion's own frames after the landing, for the player's blend
AWAY = 2.08    # when a run has left the picture
AFTER = .1     # its frames after that
CLOSE = 26     # frames of the way back to frame 0
GOLF_FROM, GOLF_FRAMES = 84, 332   # the recording's frames that are used


def load(name, file):
    spec = importlib.util.spec_from_file_location(name, HERE / file)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


# ---------------------------------------------------------------- reading a reel

def dump(name):
    """Runs in its own process: the reels' modules read files by relative path and share names."""
    sys.modules['PIL'] = types.SimpleNamespace(Image=None)
    folder = {'soccer': 'asrafit-20/source', 'baseball': 'asrafit-25/source'}.get(name, 'asrafit-33/source/sports')
    os.chdir(SOURCE / folder)
    sys.path.insert(0, os.getcwd())
    out = []

    def add(p, prop=None, ball=None):
        out.append(dict(joints=p.j, footUpL=p.up['l'], footUpR=p.up['r'], headR=p.head, prop=prop, ball=ball))

    if name == 'golf':
        # The recording itself, by its own 120 Hz frame, with the shaft read off the club's markers.
        import common as m
        marks = m.take.load('64_04markers')
        for f in range(GOLF_FRAMES + 8):
            a, b, c = (m.V(*marks['WEP' + k][f][:3]) for k in '123')
            d = c - a if marks['WEP3'][f][3] >= 0 else b - a
            p = m.take.pose('64_04', f, m.pi, 110)
            add(p, ((p.j['hand_l'] + p.j['hand_r']) * .5, m.V(-d.x, -d.y, d.z).unit(), m.X))
    elif name in ('soccer', 'baseball'):
        import moves as m
        if name == 'baseball' and not hasattr(m, 'swing25'):
            exec(open('baseball.py').read(), m.__dict__)
        if name == 'soccer':
            for f in range(-10, 190):
                add(m.athlete(m.seconds(f)), ball=(m.seconds(f), 0, 0))
        else:
            for f in range(m.N):
                p, g, d = m.swing25(f)
                add(p, (g, d, m.axis(m.capture(f))[1]))
    else:
        m = __import__(name)
        if name == 'volley':
            _, w, fo = m.pose(m.HIT)
            mark = w + fo * .12 + m.X * .07 + m.Z * .035
            for f in range(m.N):
                add(m.pose(f)[0], ball=m.path(f, mark))
        elif name == 'pickleball':
            for f in range(-8, m.FRAMES):
                p, g, d, n = m.pose(f)
                add(p, (g, d, n), m.ball_pos(f))
        elif name == 'tennis':
            _, g, d, n = m.pose(m.HIT)
            mark = g + d * m.HEAD + n * (m.RAD + .012)
            for f in range(m.N):
                p, g, d, n = m.pose(f)
                add(p, (g, d, n), m.path(f, mark))
        elif name == 'badminton':
            _, g, d = m.pose(m.HIT)
            n = m.face(d)
            mark = g + d * .455 + n * (-.03 if n.x < 0 else .03)
            for f in range(m.N):
                p, g, d = m.pose(f)
                add(p, (g, d, m.face(d)), (*m.flight(f, mark), *m.heading(f, mark)))
        elif name == 'softball':
            for f in range(m.N):
                p, g, d = m.swing25(f)
                add(p, (g, d, m.axis(m.capture(f))[1]))
    sys.stdout.write(json.dumps(out))


if len(sys.argv) > 2 and sys.argv[1] == '--dump':
    dump(sys.argv[2])
    sys.exit()

m = load('plyo', 'build-lower-plyo-custom.py')
dunk = load('dunk', 'build-basketball-dunk.py')
V, X, Y, Z, FRONT, SIDES, mix, clamp, smooth, rotate = (
    m.V, m.X, m.Y, m.Z, m.FRONT, m.SIDES, m.mix, m.clamp, m.smooth, m.rotate)
flow, slerp, ortho, blend_dirs = dunk.flow, dunk.slerp, dunk.ortho, dunk.blend_dirs
G = 9.81
lerp = lambda a, b, u: a + (b - a) * u

DECODE_ALL = """
import { base64ToBytes, decodeMotion, sampleMotion } from './lib/exerciseFigure/motion'
import { JOINT_ORDER, PARENT_INDEX } from './lib/exerciseFigure/motion/skeleton'
const motion = decodeMotion(base64ToBytes((await import(process.argv[1])).default))
const parents = Object.fromEntries(JOINT_ORDER.map((n, i) => [n, PARENT_INDEX[i] < 0 ? null : JOINT_ORDER[PARENT_INDEX[i]]]))
const n = Math.floor(motion.loopFrames / motion.consts.fps * 240)
console.log(JSON.stringify(Array.from({ length: n }, (_, i) => ({ order: JOINT_ORDER, parents, ...sampleMotion(motion, i / 240) }))))
"""


class Base:
    """The shipped motion a payoff lands in, sampled finely."""

    def __init__(self, name):
        path = str(REPO / f'assets/exercise-figure/{name}.wfm.ts')
        self.frames = json.loads(subprocess.check_output(['bun', '-e', DECODE_ALL, path], cwd=REPO))
        self.rig = m.Manny(self.frames[0])
        # Landing on its exact frames needs its exact lengths.
        for j, p in self.rig.parents.items():
            if p:
                self.rig.length[j] = (V(*self.frames[0]['joints'][j]) - V(*self.frames[0]['joints'][p])).length()
                self.rig.offset[j] = self.rig.offset[j].unit() * self.rig.length[j]

    def at(self, t):
        f = self.frames[round(t * 240) % len(self.frames)]
        return dict(joints={k: V(*p) for k, p in f['joints'].items()}, headR=tuple(V(*r) for r in f['headR']),
                    footUpL=V(*f['footUpL']), footUpR=V(*f['footUpR']))


def column(r, i):
    return V(*(r[k][i] for k in range(3)))


def hand_frame(j, side):
    knuckles = (j['middle_01_' + side] + j['ring_01_' + side]) * .5
    return m.matrix(m.hand_axes(knuckles - j['hand_' + side], j['index_01_' + side] - j['pinky_01_' + side]))


def transpose(r):
    return tuple(V(*(r[i][k] for i in range(3))) for k in range(3))


def shaft(p):
    """(grip, along, normal) to axes: z along the shaft, y the face's normal."""
    g, d, n = (V(*q) for q in p)
    d = d.unit()
    n = (n - d * n.dot(d)).unit()
    return g, m.matrix((n.cross(d), n, d))


def curve(keys):
    """Clip seconds to source frame: a monotone cubic that is exactly linear where the keys are."""
    n = len(keys)
    cut = [(b[1] - a[1]) / (b[0] - a[0]) for a, b in zip(keys, keys[1:])]
    slope = [cut[0], *(2 * a * b / (a + b) for a, b in zip(cut, cut[1:])), cut[-1]]

    def at(t):
        i = max(0, min(n - 2, sum(t >= k[0] for k in keys) - 1))
        (t0, a), (t1, b) = keys[i], keys[i + 1]
        h = t1 - t0
        u = clamp((t - t0) / h, 0, 1)
        return ((1 + 2 * u) * (1 - u) ** 2 * a + u * (1 - u) ** 2 * h * slope[i]
                + u * u * (3 - 2 * u) * b + u * u * (u - 1) * h * slope[i + 1])
    return at


# ---------------------------------------------------------------- the ball

def spun(at, turn, axis='x'):
    return (m.rx if axis == 'x' else m.ry)(turn), at


def turned(axis, a):
    """Rotation by `a` about a unit axis."""
    return transpose(tuple(e * math.cos(a) + axis.cross(e) * math.sin(a) + axis * (axis.dot(e) * (1 - math.cos(a))) for e in (X, Y, Z)))


def off_floor(f, sweet, rx, rz, clear=.015, soft=.02):
    """Bends the wrist just enough to keep a racquet's head above the floor. It eases in and out."""
    j, prop = f['joints'], f['propM']
    wrist, axes = j['hand_r'], tuple(V(*(prop[i][k] for k in range(3))) for i in range(3))
    grip, along = column(prop, 3), column(prop, 2)

    def lowest(r):
        d, side = rotate(r, along), rotate(r, column(prop, 0))
        return (wrist + rotate(r, grip - wrist) + d * sweet).z - math.hypot(rx * side.z, rz * d.z)

    axis = along.cross(Z).unit()
    now = lowest((X, Y, Z))
    want = now + soft * math.log1p(math.exp(min(50, (clear - now) / soft)))
    if want - now < 1e-5:
        return
    a, b = 0, .5
    for _ in range(40):
        mid = (a + b) / 2
        a, b = (mid, b) if lowest(turned(axis, mid)) < want else (a, mid)
    r = turned(axis, a)
    for k in j:
        if k.endswith('_r') and any(q in k for q in ('thumb', 'index', 'middle', 'ring', 'pinky')):
            j[k] = wrist + rotate(r, j[k] - wrist)
    f['propM'] = m.transform(m.mm(r, axes), wrist + rotate(r, grip - wrist))


def dumped(source):
    env = {**os.environ, 'PAYOFF_SOURCE': str(SOURCE)}
    return json.loads(subprocess.check_output([sys.executable, __file__, '--dump', source], env=env))


def square(j, side):
    """Which way a knee bends, square to the line from hip to ankle."""
    hip, line = j['thigh_' + side], (j['foot_' + side] - j['thigh_' + side]).unit()
    out = j['calf_' + side] - hip
    return (out - line * out.dot(line)).unit()


class Reel:
    """One website reel, turned and moved to land in `base` at `land` seconds."""

    def __init__(self, spec, base):
        self.s, self.base = spec, base
        self.first = spec.get('first', 0)
        self.turn = m.rz(spec.get('turn', 0))
        self.clock = curve(spec['clock'])
        self.exit = spec.get('exit')
        self.land = self.exit or spec['land']
        r = lambda q: rotate(self.turn, V(*q))
        # A move posed here already stands in the app's world.
        self.raw = spec['pose'](base.rig) if 'pose' in spec else []
        for f in [] if 'pose' in spec else dumped(spec['source']):
            g = dict(joints={k: r(q) for k, q in f['joints'].items()}, headR=m.mm(self.turn, [V(*q) for q in f['headR']]),
                     footUpL=r(f['footUpL']), footUpR=r(f['footUpR']))
            if f['prop']:
                g['prop'] = [r(q) for q in f['prop']]
            if f['ball']:
                g['ball'] = [r(f['ball'][k:k + 3]) for k in range(0, len(f['ball']), 3)]
                g['tick'] = f['ball'][0]
            self.raw.append(g)
        if self.exit:
            self.move = V(*spec['move'])
        else:
            side, at = spec['stay']
            here = self.source(at)['joints']['ball_' + side]
            there = base.at(self.goal(at))['joints']['ball_' + side]
            self.move = V(there.x - here.x, there.y - here.y, 0)
        # A racquet stays where the hand has it at contact. The reels let it creep in the fingers.
        self.grip = self.held(self.source(spec['hit'])) if spec.get('firm') else None

    def goal(self, t):
        return self.s['into'] - (self.land - t)

    def source(self, t):
        x = clamp(self.clock(t) - self.first, 0, len(self.raw) - 1.001)
        i, u = int(x), x - int(x)
        a, b = self.raw[i], self.raw[i + 1]
        lerp = lambda p, q: mix(p, q, u)
        out = dict(joints={k: lerp(a['joints'][k], b['joints'][k]) for k in a['joints']},
                   headR=ortho([lerp(p, q) for p, q in zip(a['headR'], b['headR'])]),
                   footUpL=lerp(a['footUpL'], b['footUpL']).unit(), footUpR=lerp(a['footUpR'], b['footUpR']).unit())
        for k in ('prop', 'ball'):
            if k in a:
                out[k] = [lerp(p, q) for p, q in zip(a[k], b[k])]
        return out

    def held(self, s):
        """The held piece in the right hand's own frame."""
        g, axes = shaft(s['prop'])
        back = transpose(hand_frame(s['joints'], 'r'))
        return m.mm(back, axes), rotate(back, g - s['joints']['hand_r'])

    def body(self, t):
        rig, s = self.base.rig, self.source(t)
        src = {k: q + self.move for k, q in s['joints'].items()}
        goal = self.base.at(self.goal(t)) if not self.exit and t > self.land - 1.2 else None
        ease = lambda a, b: smooth((t - a) / (b - a)) if goal else 0
        settle = self.s.get('settle', (0, 1))
        w = ease(*settle)
        to = goal['joints'] if goal else src
        hips = mix(src['pelvis'], to['pelvis'], ease(*self.s.get('hips', settle)))
        if 'far' in self.s:
            # The base stands a stride away: turn the body where it is, then carry it over whole.
            body = {k: q + hips - src['pelvis'] for k, q in blend_dirs(rig, src, to, w).items()}
        else:
            body = blend_dirs(rig, {**src, 'pelvis': hips}, to, w)
        if 'arms' in self.s:
            # The arms come up last, once the player has put away what they hold.
            late = {k for k in rig.order if any(q in k for q in ('upperarm', 'lowerarm', 'hand', 'thumb', 'index', 'middle', 'ring', 'pinky'))}
            slow = blend_dirs(rig, {**src, 'pelvis': body['pelvis']}, to, ease(*self.s['arms']))
            for k in rig.order[1:]:
                if k in late:
                    body[k] = body[rig.parents[k]] + (slow[k] - slow[rig.parents[k]])
        out = dict(joints=body, headR=ortho([mix(p, q, w) for p, q in zip(s['headR'], goal['headR'] if goal else s['headR'])]))
        for side, _ in SIDES:
            a, b, lift = self.s['feet'][side] if goal else (0, 1, 0)
            k = ease(a, b)
            ball = mix(src['ball_' + side], to['ball_' + side], k)
            far = math.hypot(*(to['ball_' + side] - src['ball_' + side])[:2])
            ball += Z * (lift * min(1, far / .25) * math.sin(math.pi * clamp((t - a) / (b - a), 0, 1)) ** 2 if goal else 0)
            shoe = slerp(src['ball_' + side] - src['foot_' + side], to['ball_' + side] - to['foot_' + side], k) * rig.length['ball_' + side]
            key = 'footUp' + side.upper()
            out[key] = slerp(s[key], goal[key] if goal else s[key], k)
            low = .0075 * out[key].z + .002
            ball = V(ball.x, ball.y, max(ball.z, low))
            hip = body['thigh_' + side]
            bend = mix((src['calf_' + side] - src['thigh_' + side]).unit(), (to['calf_' + side] - to['thigh_' + side]).unit(), w)
            if 'far' in self.s:
                # The back leg comes through under the hips: only the knee's own bend counts, square to
                # the leg, or the knee snaps over as the leg swings under the hips.
                bend = mix(square(src, side), square(to, side), w)
            ankle = ball - shoe
            # Where a leg can't reach its contact the hips give way, never the foot.
            knee, reached = m.ik(hip, ankle, bend, rig.length['calf_' + side], rig.length['foot_' + side])
            body['calf_' + side], body['foot_' + side], body['ball_' + side] = knee, reached, reached + shoe
        if 'prop' in s:
            # What is held rides the hand, so it stays in the grip while the arms settle.
            axes, g = self.grip or self.held(s)
            h = hand_frame(body, 'r')
            out['propM'] = m.transform(m.mm(h, axes), body['hand_r'] + rotate(h, g))
            if 'head' in self.s:
                off_floor(out, *self.s['head'])
        return out

    def frame(self, t):
        out = self.body(t)
        place = self.s['ball'](self, t, out) if 'ball' in self.s else None
        if place:
            axes, at = place
            out['prop2M' if 'propM' in out else 'propM'] = m.transform(axes, at)
        return out


# Each ball: (axes, centre) at clip time t, in the clip's own world.

def struck(reel, t):
    """Soccer: at rest until the boot meets it, then up into the near top corner."""
    hit, start = reel.s['hit'], reel.move + V(0, reel.s['near'], .11)
    a = max(0, t - hit)
    at = start
    if a:
        goal = V(*SOCCER_TARGET)
        T = .36
        u = min(1, a / T)
        at = mix(start, goal, u) + Z * (.5 * G * T * T * u * (1 - u))
        if a > T:
            # into the net, then down it
            b = a - T
            # It carries on into the net, is held there a moment, and drops down the inside.
            back = 1 - math.exp(-12 * b)
            fall = max(0, b - .14)
            at = goal + V(0, -.42 * back + .2 * smooth(fall / .3), -.5 * G * .7 * fall * fall)
            at = V(at.x, at.y, max(.11, at.z))
    return spun(at, 13 * min(a, .36) + 2 * max(0, min(a, .9) - .36))


SOCCER_TARGET = (.42, -2.75, 1.8)


def toward(reel):
    """From the ball at contact toward the hand or the strings: the reels leave a gap, or cut in."""
    at = reel.s['hit']
    body, near = reel.body(at), reel.s.get('near', 0)
    if not near:
        return V(0, 0, 0)
    c = reel.source(at)['ball'][0] + reel.move
    if 'propM' not in body:
        return (body['joints']['middle_01_r'] - c).unit() * near
    n = column(body['propM'], 1)
    return n * (-near if n.dot(c - column(body['propM'], 3)) > 0 else near)


def reel_ball(turns, floor=.04):
    def place(reel, t, out):
        if not hasattr(reel, 'nudge'):
            reel.nudge = toward(reel)
        c = reel.source(t)['ball'][0] + reel.move + reel.nudge
        d = t - reel.s['hit']
        return spun(V(c.x, clamp(c.y, -5.5, 5.5), clamp(c.z, floor, 5)), (turns[0] if d < 0 else turns[1]) * clamp(d, -.7, .7))
    return place


def returned(turns, floor, speed, up, drop):
    """The reels' balls come in through the net. This one drops over the tape, bounces once and
    rises to the strings: `speed` toward the athlete, `up` seconds from the bounce to the hit."""
    reeled = reel_ball(turns, floor)
    low = .04

    def place(reel, t, out):
        axes, c = reeled(reel, t, out)
        if t < reel.s['hit']:
            # The last frame before the hit: between frames, the reel's ball is already on its way out.
            hit = math.floor(reel.s['hit'] * FPS + 1e-6) / FPS
            end = reeled(reel, hit, out)[1]
            a = t - hit + up
            y = end.y - speed * (hit - t)
            rise = (end.z - low + .5 * G * up * up) / up
            c = V(end.x, max(-5.5, y), max(low, low + (rise * a if a > 0 else drop * -a) - .5 * G * a * a))
        return axes, c
    return place


def setter(reel, t, out):
    """Volleyball: the reel's ball rises off the floor and leaves through the net. Here a setter by
    the net puts it up, and topspin takes it over the tape and then down."""
    axes, c = reel_ball((3, 9), .105)(reel, t, out)
    T, hit = .78, reel.s['hit']
    if t < hit:
        end = reel_ball((3, 9), .105)(reel, hit, out)[1]
        u = clamp((t - hit + T) / T, 0, 1)
        c = mix(V(3.1, -1.05, 1.75), end, u) + Z * (.5 * G * T * T * u * (1 - u))
    else:
        a = t - hit
        c = reel_ball((3, 9), .105)(reel, hit, out)[1]
        c = V(c.x - .3 * a, max(-5.5, c.y - 13.5 * a), max(.105, c.z - 2 * a - 12.5 * a * a))
    return axes, c


def shuttle(reel, t, out):
    """Badminton: lifted over the net in a high arc, in view all the way down to the racquet. After
    the smash it flies at three fifths of the reel's speed, or it is gone in two frames."""
    hit = reel.s['hit']
    d = t - hit
    c, h = reel.source(hit + max(0, d) * .6)['ball']
    if not hasattr(reel, 'nudge'):
        reel.nudge = toward(reel)
    if d < 0:
        end = reel.source(hit)['ball'][0] + reel.move + reel.nudge
        T, start = .66, end + V(.02, -2.0, .05)
        at = lambda q: mix(start, end, 1 + q / T) - Z * (.5 * G * q * (q + T))
        tail = (at(d - .01) - at(d + .01)).unit()
        side = (X - tail * X.dot(tail)).unit()
        c = at(d)
        return m.matrix((side, tail.cross(side), tail)), V(c.x, clamp(c.y, -5.5, 5.5), clamp(c.z, .1, 5))
    if d > 0:
        # A little flatter than the reel's, so it clears the net from this far back.
        top = reel.source(reel.s['hit'])['ball'][0].z
        c = V(c.x, c.y, top - (top - c.z) * .78)
    c = c + reel.move + reel.nudge
    tail = (h * -1).unit()
    side = (X - tail * X.dot(tail)).unit()
    return m.matrix((side, tail.cross(side), tail)), V(c.x, clamp(c.y, -5.5, 5.5), min(c.z, 5))


def pitched(sweet, radius, slow, fast, rise):
    """Baseball and softball: thrown in along the plate, met on the barrel, driven up and away."""
    def place(reel, t, out):
        hit = reel.body(reel.s['hit'])['propM']
        d = column(hit, 2)
        g = column(hit, 3)
        away = V(0, -1, .5)
        mark = g + d * sweet + (away - d * d.dot(away)).unit() * radius
        a = t - reel.s['hit']
        if a < 0:
            c = mark + V(0, slow * a, 0) + Z * (-.8 * a - .5 * a * a)
        else:
            c = mark + V(.25 * a, -fast * a, rise * a - 1.2 * a * a)
        return spun(V(c.x, clamp(c.y, -5.5, 5.5), min(c.z, 5)), (14 if a < 0 else -10) * clamp(a, -.6, .6))
    return place


def waiting(along, out, radius, velocity, floor=0):
    """A ball that waits where the stick will meet it, `along` the stick and `out` from it to the
    face, and leaves at `velocity`."""
    def place(reel, t, _):
        if not hasattr(reel, 'mark'):
            hit = reel.body(reel.s['hit'])['propM']
            reel.mark = column(hit, 3) + column(hit, 2) * along + column(hit, 1) * (out + radius)
            print('the ball waits at', [round(c, 3) for c in reel.mark])
        a = max(0, t - reel.s['hit'])
        c = reel.mark + velocity * a - Z * (.5 * G * a * a)
        return (X, Y, Z), V(c.x, max(-5.5, c.y), clamp(c.z, floor, 5))
    return place


# The back of VENUE.field_hockey_goal in the app's constants.
HOCKEY_GOAL = -2.0


def scored(along, out, radius, velocity, back):
    """A ball or puck that waits for the stick, flies into the goal and drops off the back of it."""
    fly = waiting(along, out, radius, velocity, radius)

    def place(reel, t, _):
        axes, at = fly(reel, t, _)
        late = (back + radius - at.y) / -velocity.y
        if late > 0:
            in_at = max(0, (reel.mark.y - back - radius) / -velocity.y)
            high = max(radius, reel.mark.z + velocity.z * in_at - .5 * G * in_at ** 2)
            # It comes off slowly and is still before the goal goes.
            at = V(reel.mark.x + velocity.x * in_at, back + radius + .3 * (1 - math.exp(-3 * late)), max(radius, high - .5 * G * late ** 2))
        return axes, at
    return place


# Where the shot goes in, and how far it carries before the net holds it: VENUE.lacrosse_goal.
TOP_CORNER = V(.14, -1.95, 1.2)


def pocketed(along, out, flight):
    """Lacrosse: in the pocket until the stick lets it go, into the top corner, and down the net."""
    def place(reel, t, _):
        a = t - reel.s['hit']
        m = reel.body(min(t, reel.s['hit']))['propM']
        at = column(m, 3) + column(m, 2) * along + column(m, 1) * out
        if a > 0:
            u = min(1, a / flight)
            at = mix(at, TOP_CORNER, u) + Z * (.5 * G * flight * flight * u * (1 - u))
            b = max(0, a - flight)
            at = at - Y * .1 * (1 - math.exp(-20 * b))
            at = V(at.x, at.y, max(.032, at.z - .5 * G * max(0, b - .05) ** 2))
        return (X, Y, Z), at
    return place


def bowled(along, out, radius, speed, up, away):
    """Cricket: in from the bowler, off the pitch `up` seconds before the bat, and away along the
    ground."""
    still = waiting(along, out, radius, ZERO)

    def place(reel, t, _):
        axes, _ = still(reel, 0, _)
        mark, a = reel.mark, t - reel.s['hit']
        if a < 0:
            rise = (mark.z - radius + .5 * G * up * up) / up
            b = a + up
            z = radius + (rise * b if b > 0 else -3.4 * b) - .5 * G * b * b
            c = V(mark.x - .10 * a, mark.y + speed * a, z)
        else:
            c = mark + away * a - Z * (.5 * G * a * a)
            c = V(c.x, c.y, max(c.z, radius))
        return spun(V(c.x, max(-5.5, c.y), min(c.z, 5)), (9 if a < 0 else 16) * clamp(a, -.6, .6))
    return place


ZERO = V(0, 0, 0)
QUARTER = -math.pi / 2
STEP = (0, 1, 0)

# ---------------------------------------------------------------- two hands on one stick

def facing(yaw, pitch=0, bank=0):
    """Turned to `yaw` (0 faces -Y, a right-hander's side-on stance is -pi/2), then bent forward and
    to the athlete's left in their own frame."""
    return m.mm(m.rz(yaw), m.mm(m.ry(bank), m.rx(pitch)))


def stand(rig, f, side, ball, yaw, heel=0, lift=0):
    """Puts one foot down with its ball at `ball`, the toes at `yaw` and the heel tipped up."""
    j, r = f['joints'], facing(yaw, heel)
    shoe, up = rotate(r, rig.shoe[side]), rotate(r, Z)
    out = rotate(m.rz(yaw), V(.2 if side == 'l' else -.2, -1, 0))
    plant(rig, j, side, V(ball[0], ball[1], .0075 * up.z + .002 + lift), shoe * -1, out)
    f['footUp' + side.upper()] = up


class Grip:
    """How one hand sits on a stick, in the stick's own frame (z along it, y its face): the distance
    along it, the turn of the palm about it, and the lean of the knuckles down it."""

    def __init__(self, at, roll, lean=1.05):
        self.at, self.roll, self.lean = at, roll, lean

    def axes(self, side, d, n):
        """(along the hand, out of the palm, the way the fingers cross the stick)."""
        palm = n * math.cos(self.roll) + n.cross(d) * math.sin(self.roll)
        over = d.cross(palm) if side == 'l' else palm.cross(d)
        return d * math.cos(self.lean) + over * math.sin(self.lean), palm, over

    def wrist(self, side, g, d, n):
        along, palm, _ = self.axes(side, d, n)
        return g + d * self.at - along * .078 - palm * .026


def close_hand(rig, j, side, elbow, wrist, grip, g, d, n):
    """The hand closed round the stick."""
    along, palm, over = grip.axes(side, d, n)
    p = m.Pose.__new__(m.Pose)
    p.rig, p.j = rig, j
    p.arm_points(side, elbow, wrist, along, palm, 1)
    at = g + d * grip.at
    for f in ('index', 'middle', 'ring', 'pinky'):
        a, b, c = (f'{f}_0{i}_{side}' for i in (1, 2, 3))
        j[b] = j[a] + (palm + over * .31).unit() * rig.length[b]
        j[c] = j[b] + (palm * .39 - over).unit() * rig.length[c]
    a, b, c = (f'thumb_0{i}_{side}' for i in (1, 2, 3))
    j[b] = j[a] + (at + d * .03 - over * .033 + palm * .016 - j[a]).unit() * rig.length[b]
    j[c] = j[b] + (at + d * .018 - over * .005 + palm * .031 - j[b]).unit() * rig.length[c]


def arm_of(rig, side):
    return rig.length['lowerarm_' + side] + rig.length['hand_' + side]


def reach(rig, j, side, wrist, pole):
    """Shoulder, elbow and wrist for a hand at `wrist`. A far reach brings the shoulder with it."""
    collar, sh = j['clavicle_' + side], j['upperarm_' + side]
    far = smooth(((wrist - sh).length() / arm_of(rig, side) - .86) / .2)
    if far:
        sh = collar + slerp(sh - collar, wrist - collar, .38 * far) * rig.length['upperarm_' + side]
    elbow, end = m.ik(sh, wrist, pole, rig.length['lowerarm_' + side], rig.length['hand_' + side])
    return sh, elbow, end


def strain(side, sh, elbow, wrist, along, palm):
    """How far a wrist is from comfortable: bent past 25 degrees, or a forearm turned past 80."""
    fore, upper = (wrist - elbow).unit(), (elbow - sh).unit()
    bend = math.acos(clamp(fore.dot(along), -1, 1))
    wide = (palm.cross(along) * (1 if side == 'l' else -1))
    up, thumb = fore * upper.dot(fore) - upper, wide - fore * wide.dot(fore)
    twist = math.acos(clamp(up.unit().dot(thumb.unit()), -1, 1)) if min(up.length(), thumb.length()) > .05 else 0
    return .1 * bend ** 2 + 4 * max(0, bend - .45) ** 2 + 6 * up.length() * max(0, twist - 1.4) ** 2


def through_arm(g, d, sh, elbow, wrist, ends):
    """How far a stick that runs from `ends[0]` to `ends[1]` cuts into the arm, squared."""
    total = 0
    for a, b, us, r in ((sh, elbow, (.5, .8), .07), (elbow, wrist, (0, .25, .5, .75), .062)):
        for u in us:
            p = mix(a, b, u)
            total += max(0, r - (p - g - d * clamp((p - g).dot(d), *ends)).length()) ** 2
    return total


def take_hold(rig, frames, grips, poles, square, ends=None):
    """Closes both hands on the stick in every frame. `f['stick']` is (grip, along). The stick's roll
    is free except where `square` names it, `(frame, face normal)`: elsewhere it takes the roll that
    is easiest on both wrists and changes smoothly."""
    N, OFTEN = 72, 7
    hit, face = square

    def frame_of(d, k):
        ref = (face - d * face.dot(d))
        ref = ref.unit() if ref.length() > .2 else (Z - d * d.z).unit()
        return rotate(turned(d, 2 * math.pi * k / N), ref)

    # A normal that is carried along the swing without twisting, so the roll is measured from it.
    carried, n = [None] * len(frames), None
    for step in (1, -1):
        n = frame_of(frames[hit]['stick'][1], 0)
        for i in range(hit, len(frames) if step > 0 else -1, step):
            d = frames[i]['stick'][1]
            n = (n - d * n.dot(d)).unit()
            carried[i] = n
    rolled = lambda i, k: rotate(turned(frames[i]['stick'][1], 2 * math.pi * k / N), carried[i])

    def cost(i, k):
        f, n, total = frames[i], rolled(i, k), 0
        g, d = f['stick']
        for side, grip in grips.items():
            wrist = grip.wrist(side, g, d, n)
            along, palm, _ = grip.axes(side, d, n)
            arm = reach(rig, f['joints'], side, wrist, poles(i, side, f))
            total += strain(side, *arm, along, palm)
            if ends:
                total += 900 * through_arm(g, d, *arm, ends)
        return total

    marks = sorted({*range(0, len(frames), OFTEN), hit, len(frames) - 1})
    best, back = {}, []
    for a, i in enumerate(marks):
        costs = [cost(i, k - N // 2) for k in range(N)]
        if i == hit:
            costs = [0 if k == N // 2 else 1e9 for k in range(N)]
        now, came = [], []
        for k in range(N):
            if not a:
                now.append(costs[k])
                came.append(0)
                continue
            span = (marks[a] - marks[a - 1]) / OFTEN
            v, q = min((best[q] + .012 * (q - k) ** 2 / max(span, .2), q) for q in range(max(0, k - 14), min(N, k + 15)))
            now.append(v + costs[k])
            came.append(q)
        best = dict(enumerate(now))
        back.append(came)
    k = min(best, key=best.get)
    roll = [k]
    for came in reversed(back[1:]):
        roll.append(came[roll[-1]])
    roll.reverse()
    at = curve_of([(i, k - N // 2) for i, k in zip(marks, roll)])
    for i, f in enumerate(frames):
        j, (g, d), n = f['joints'], f['stick'], rolled(i, at(i))
        # A stick held out of reach comes in until both arms get there, so no hand slides on it.
        for _ in range(12):
            for side, grip in grips.items():
                sh, elbow, end = reach(rig, j, side, grip.wrist(side, g, d, n), poles(i, side, f))
                g = g + (sh - end).unit() * max(0, (grip.wrist(side, g, d, n) - sh).length() - .985 * arm_of(rig, side))
        for side, grip in grips.items():
            sh, elbow, wrist = reach(rig, j, side, grip.wrist(side, g, d, n), poles(i, side, f))
            j['upperarm_' + side] = sh
            close_hand(rig, j, side, elbow, wrist, grip, g, d, n)
        f['prop'] = [g, d, n]
    return frames


def curve_of(keys):
    """A smooth curve through `(frame, value)` keys."""
    return lambda t: flow(t, *((a, V(b, 0, 0)) for a, b in keys)).x


def torso(rig, root, hips, chest, head):
    """Hips, spine, shoulders and head from three `(yaw, pitch, bank)` turns. Arms and legs follow."""
    j, at = {'pelvis': root}, root
    for i, curl in enumerate((-.11, .05, .09, .02, -.06, -.09), 1):
        name = f'spine_0{i}' if i <= 5 else 'neck_01'
        yaw, pitch, bank = (lerp(a, b, (i - 1) / 5) for a, b in zip(hips, chest))
        at = at + rotate(facing(yaw, pitch + curl, bank), Z) * rig.length[name]
        j[name] = at
    headR = facing(*head)
    for name in ('neck_02', 'head'):
        at = at + rotate(headR, V(0, -.11, 1).unit()) * rig.length[name]
        j[name] = at
    for side, _ in SIDES:
        for joint, parent, turn in (('thigh_', 'pelvis', hips), ('clavicle_', 'spine_05', chest), ('upperarm_', 'clavicle_' + side, chest)):
            j[joint + side] = j[parent] + rotate(facing(*turn), rig.offset[joint + side])
    return dict(joints=j, headR=headR)


def keyed(keys):
    """`(time, *values)` rows as one smooth curve of tuples."""
    n = (len(keys[0]) - 1 + 2) // 3
    rows = [(k[0], *(V(*(list(k[1:]) + [0, 0])[3 * i:3 * i + 3]) for i in range(n))) for k in keys]
    return lambda t: [v for i in range(n) for v in flow(t, *((r[0], r[1 + i]) for r in rows))][:len(keys[0]) - 1]


def strokes(rig, s, seconds=2.4):
    """A swing from its keys: where the hips are, how hips, chest and head are turned, where each
    foot stands, and the stick (middle of the grip, then the way it points)."""
    at = {k: keyed(s[k]) for k in ('root', 'hips', 'chest', 'head', 'grip', 'along', 'foot_l', 'foot_r', 'pole_l', 'pole_r')}
    frames = []
    for i in range(round(seconds * FPS) + 1):
        t = i / FPS
        f = torso(rig, V(*at['root'](t)), at['hips'](t), at['chest'](t), at['head'](t))
        for side, _ in SIDES:
            x, y, yaw, heel, lift = at['foot_' + side](t)
            stand(rig, f, side, (x, y), yaw, max(-.35, heel), max(0, lift))
        f['stick'] = V(*at['grip'](t)), V(*at['along'](t)).unit()
        f['pole'] = {q: V(*at['pole_' + q](t)) for q in 'lr'}
        frames.append(f)
    if 'chest_off' in s:
        off_chest(frames, *s['chest_off'])
    take_hold(rig, frames, s['hands'], lambda i, side, f: f['pole'][side], (round(s['hit'] * FPS), V(*s['face']).unit()), s.get('ends'))
    # A hand that holds nothing goes where its own keys send it, half open.
    for side, keys in s.get('free', {}).items():
        to = keyed(keys)
        for i, f in enumerate(frames):
            j = f['joints']
            sh, elbow, wrist = reach(rig, j, side, V(*to(i / FPS)), f['pole'][side])
            j['upperarm_' + side] = sh
            p = m.Pose.__new__(m.Pose)
            p.rig, p.j = rig, j
            fore = (wrist - elbow).unit()
            palm = (V(0, 0, -1) + fore * fore.z).unit()
            p.arm_points(side, elbow, wrist, fore, palm, .45)
    return frames


COVER = V(-.55, -.83, 0)


def off_chest(frames, above, below, keep):
    """Moves a long stick straight out from the chest until the part `above` and `below` the middle of
    the grip is `keep` clear of the spine. It moves in and out smoothly."""
    def short(f, s):
        (g, d), j = f['stick'], f['joints']
        spine = [j[k] for k in ('pelvis', 'spine_02', 'spine_04', 'spine_05', 'neck_01')]
        near = 9
        for q in range(9):
            p = g + f['out'] * s + d * lerp(-above, below, q / 8)
            for a, b in zip(spine, spine[1:]):
                u = clamp((p - a).dot(b - a) / (b - a).dot(b - a), 0, 1)
                near = min(near, (p - mix(a, b, u)).length())
        return keep - near

    need = []
    for f in frames:
        j = f['joints']
        across = j['upperarm_l'] - j['upperarm_r']
        f['out'] = V(across.y, -across.x, 0).unit()
        need.append(next((s / 100 for s in range(60) if short(f, s / 100) <= 0), .6))
    wide = 7
    top = [max(need[max(0, i - wide):i + wide + 1]) for i in range(len(need))]
    for i, f in enumerate(frames):
        near = [(math.exp(-(k / wide) ** 2 * 2), top[clamp(i + k, 0, len(top) - 1)]) for k in range(-wide, wide + 1)]
        g, d = f['stick']
        f['stick'] = g + f['out'] * (sum(w * v for w, v in near) / sum(w for w, _ in near)), d


def cover_drive(rig):
    """Cricket: a long stride to the pitch of the ball, the bat straight down past the front pad, and
    a checked finish with both arms out after it. The hands hang under the shoulders, so the front arm has
    room to reach. No recording has this, and a baseball swing is wrong."""
    return strokes(rig, dict(
        hit=1.35, face=COVER,
        hands=dict(l=Grip(-.066, 3.09, .6), r=Grip(.05, -.84, .93)),
        root=((0, .17, .19, .84), (.42, .17, .19, .83), (.72, .16, .15, .83), (.98, .12, -.02, .79), (1.18, .10, -.12, .75), (1.35, .08, -.17, .735), (1.6, .07, -.18, .73), (2.4, .07, -.18, .73)),
        hips=((0, -1.5, .34, 0), (.5, -1.55, .36, 0), (.85, -1.55, .36, .08), (1.18, -1.25, .36, .16), (1.35, -.95, .34, .12), (1.65, -.62, .24, .04), (2.4, -.6, .2, .02)),
        chest=((0, -1.45, .5, .02), (.5, -1.6, .48, .02), (.85, -1.8, .4, .1), (1.12, -1.55, .4, .14), (1.35, -.85, .4, .08), (1.5, -.37, .5, -.33), (1.62, .26, .34, -.56), (1.8, -.06, .32, -.46), (2.4, -.15, .16, 0)),
        head=((0, -.62, .22, 0), (.8, -.55, .22, 0), (1.12, -.75, .55, .05), (1.38, -.95, .72, .05), (1.62, -.75, .34, 0), (2.4, -.5, .1, 0)),
        # (ball of the foot, toes, heel, height)
        foot_l=((0, -.02, .03, -1.45, 0, 0), (.62, -.02, .03, -1.45, 0, 0), (.70, -.02, .02, -1.40, .22, .01), (.86, -.03, -.22, -1.05, .05, .10), (1.02, -.04, -.45, -.82, -.12, .012), (1.07, -.04, -.46, -.80, 0, 0), (2.4, -.04, -.46, -.80, 0, 0)),
        foot_r=((0, 0, .42, -1.6, 0, 0), (1.0, 0, .42, -1.6, 0, 0), (1.35, 0, .42, -1.35, .42, 0), (1.62, 0, .42, -.95, .82, 0), (2.4, 0, .42, -.8, .85, 0)),
        grip=((0, -.33, .06, .8), (.45, -.33, .08, .81), (.7, -.4, .22, 1.01), (.92, -.4, .37, 1.11), (1.1, -.5, .14, .89), (1.23, -.44, -.27, .69), (1.35, -.26, -.62, .7), (1.45, -.16, -.76, .76), (1.58, -.24, -1.03, .77), (1.74, -.16, -.99, 1.01), (1.9, -.2, -.91, 1.15), (2.4, -.38, -.89, 1.19)),
        along=((0, .02, .42, -.9), (.45, .02, .42, -.9), (.62, .05, .85, -.4), (.76, .08, .92, .34), (.95, .12, .55, .82), (1.08, .1, .85, .5), (1.18, .06, .98, -.18), (1.27, .04, .66, -.75), (1.35, .02, .14, -.99), (1.43, -.2, -.38, -.9), (1.52, -.36, -.68, -.64), (1.62, -.46, -.86, -.1), (1.73, -.4, -.66, .58), (1.86, -.2, -.3, .93), (2.4, -.1, -.2, .97)),
        pole_l=((0, -1.16, -.74, 1.49), (.9, -.1, -.79, .23), (1.2, -1.78, -.64, .49), (1.4, .2, -.99, 1.48), (1.55, .88, -1.26, .12), (2.4, -1.94, -.42, -1.66)),
        pole_r=((0, 1.44, .68, -1.38), (1.35, .41, -.1, -1.29), (1.6, -1.76, .34, -.29), (2.4, -.19, .01, -.31)),
    ))


def low_shot(rig):
    """Field Hockey: the hit on goal, low over the ball with the hands near each other, both arms
    long, and a follow-through that stays below the shoulder."""
    return strokes(rig, dict(
        hit=1.35, face=(.3, -1, 0),
        hands=dict(l=Grip(-.15, 3.85, .99), r=Grip(.03, -.56, .78)),
        root=((0, .10, .20, .80), (.5, .11, .22, .78), (.8, .09, .12, .75), (1.1, .06, -.04, .70), (1.35, .04, -.12, .67), (1.6, .04, -.16, .67), (2.0, .04, -.15, .70), (2.4, .05, -.15, .72)),
        hips=((0, -1.35, .5, 0), (.5, -1.5, .5, 0), (.9, -1.5, .5, .05), (1.15, -1.25, .52, .08), (1.35, -.95, .5, .06), (1.65, -.6, .4, 0), (2.4, -.5, .25, 0)),
        chest=((0, -1.35, .7, 0), (.5, -1.7, .66, 0), (.9, -1.95, .62, .02), (1.15, -1.65, .7, .04), (1.35, -1.05, .76, .03), (1.55, -.32, .61, -.29), (1.8, -.12, .42, 0), (2.4, -.1, .28, 0)),
        head=((0, -1.0, .75, 0), (.9, -1.05, .72, 0), (1.38, -1.0, .85, 0), (1.62, -.5, .5, 0), (2.4, -.3, .12, 0)),
        foot_l=((0, -.02, -.04, -1.4, 0, 0), (.55, -.02, -.04, -1.4, 0, 0), (.64, -.02, -.06, -1.35, .2, .01), (.82, -.03, -.28, -1.05, .05, .09), (.99, -.04, -.50, -.85, -.12, .012), (1.04, -.04, -.51, -.83, 0, 0), (2.4, -.04, -.51, -.83, 0, 0)),
        foot_r=((0, 0, .42, -1.6, 0, 0), (.95, 0, .42, -1.6, 0, 0), (1.35, 0, .42, -1.3, .45, 0), (1.65, 0, .42, -.9, .85, 0), (2.4, 0, .42, -.8, .85, 0)),
        grip=((0, -.45, -.02, .68), (.45, -.44, .06, .7), (.7, -.56, .4, .75), (.92, -.41, .48, .86), (1.1, -.45, .25, .73), (1.23, -.53, -.08, .6), (1.35, -.51, -.38, .57), (1.45, -.43, -.65, .61), (1.58, -.23, -.86, .75), (1.76, -.14, -.93, .94), (2.4, -.01, -.88, .95)),
        along=((0, -.52, -.05, -.85), (.45, -.5, .15, -.84), (.7, -.4, .85, -.35), (.92, -.22, .97, .1), (1.1, -.3, .92, -.12), (1.23, -.58, .55, -.6), (1.35, -.63, .02, -.77), (1.45, -.52, -.64, -.56), (1.58, -.25, -.95, -.1), (1.76, 0, -.96, .26), (2.4, .1, -.9, .35)),
        pole_l=((0, -.3, -.92, .12), (.9, -.47, -.11, .02), (1.35, -.29, -1.14, -.18), (1.65, .83, -.99, -.77), (2.4, .8, .07, -.6)),
        pole_r=((0, -.23, .77, -.78), (.9, .2, .55, -.85), (1.35, -.46, .72, .33), (1.65, -1.55, .95, .53), (2.4, -.24, 1.34, -.39)),
    ))


def overhand_shot(rig):
    """Lacrosse: a step in with the hands high and away from the body, the head of the stick back over
    the shoulder, and a shot let go above the head that finishes low across the front hip."""
    return strokes(rig, dict(
        hit=1.35, face=(0, -1, -.25),
        hands=dict(l=Grip(-.2, math.pi), r=Grip(.17, 0)), ends=(-.24, .8),
        root=((0, .12, .18, .84), (.5, .13, .22, .83), (.8, .12, .17, .82), (1.1, .08, .0, .78), (1.35, .05, -.13, .76), (1.6, .04, -.19, .74), (2.0, .04, -.18, .74), (2.4, .05, -.16, .74)),
        hips=((0, -1.4, .2, 0), (.5, -1.6, .2, 0), (.9, -1.55, .15, .02), (1.12, -1.15, .14, .04), (1.35, -.6, .2, .04), (1.65, -.3, .3, 0), (2.4, -.35, .22, 0)),
        chest=((0, -1.4, .22, 0), (.5, -1.85, .16, 0), (.9, -2.1, .06, .04), (1.12, -1.65, .05, .08), (1.35, -.65, .30, .08), (1.55, 0, .55, 0), (1.8, 0, .46, 0), (2.4, 0, .36, 0)),
        head=((0, -.7, .1, 0), (.9, -.75, .06, 0), (1.2, -.5, .1, 0), (1.4, -.25, .2, 0), (1.65, -.1, .25, 0), (2.4, -.2, .12, 0)),
        foot_l=((0, -.02, -.04, -1.4, 0, 0), (.55, -.02, -.04, -1.4, 0, 0), (.64, -.02, -.06, -1.3, .2, .01), (.82, -.03, -.28, -.9, .05, .10), (.99, -.04, -.50, -.6, -.14, .012), (1.05, -.04, -.51, -.55, 0, 0), (2.4, -.04, -.51, -.55, 0, 0)),
        foot_r=((0, 0, .42, -1.6, 0, 0), (.95, 0, .42, -1.6, 0, 0), (1.35, 0, .42, -1.1, .5, 0), (1.62, 0, .42, -.7, .85, 0), (2.4, 0, .42, -.6, .85, 0)),
        grip=((0, -.32, .20, 1.16), (.45, -.32, .24, 1.18), (.75, -.31, .33, 1.28), (1.0, -.28, .30, 1.37), (1.15, -.26, .05, 1.48), (1.27, -.24, -.32, 1.50), (1.35, -.18, -.50, 1.40), (1.45, .02, -.74, 1.16), (1.56, .17, -.78, .99), (1.76, .22, -.73, .93), (2.4, .22, -.73, .93)),
        along=((0, -.10, .45, .88), (.45, -.08, .55, .83), (.75, .05, .80, .58), (1.0, .16, .88, .40), (1.15, .14, .70, .70), (1.27, .06, .18, .98), (1.35, .0, -.28, .96), (1.45, .05, -.90, .42), (1.56, .08, -.97, -.18), (1.76, .14, -.88, -.45), (2.4, .14, -.88, -.42)),
        pole_l=((0, -.1, -.3, -1), (.9, -.2, -.5, -.9), (1.35, .5, -.4, -.7), (1.65, .5, 0, -.9), (2.4, .5, 0, -.9)),
        pole_r=((0, -.4, .6, -.7), (.9, -.3, .7, -.6), (1.2, -.7, .3, -.6), (1.35, -.8, .1, -.5), (1.62, -1, -.1, .1), (2.4, -1, -.1, .1)),
    ))


# The skates in the app: from the sole of the shoe to the edge of the blade.
BLADE = .055


def glided(t, hit=1.35, pace=1.5, stop=.4):
    """How far a skater has slid past where the puck is hit: steady up to it, then to a stop."""
    a = clamp(t - hit, -9, stop)
    return -pace * (a - max(0, a) ** 2 / (2 * stop))


def slap_shot(rig, hit=1.35):
    """Ice Hockey: gliding in on both skates, a full wind-up, the weight onto the front leg through
    the puck, and the stick up after it with the back skate off the ice."""
    frames = strokes(rig, dict(
        hit=hit, face=(-.05, -1, 0),
        hands=dict(l=Grip(-.22, math.pi), r=Grip(.09, 0)), chest_off=(.27, .2, .2), ends=(-.27, 1),
        root=((0, .06, .08, .70), (.55, .05, .13, .72), (.95, .05, .15, .72), (1.2, .03, 0, .62), (1.35, .02, -.12, .565), (1.6, 0, -.27, .60), (2.0, 0, -.30, .66), (2.4, 0, -.30, .67)),
        hips=((0, -.9, .5, 0), (.6, -1.15, .42, 0), (.95, -1.2, .42, 0), (1.2, -.9, .5, .05), (1.35, -.55, .5, .05), (1.6, -.15, .45, 0), (2.4, -.1, .4, 0)),
        chest=((0, -1.05, .55, 0), (.6, -1.75, .58, -.05), (.95, -2.0, .55, -.05), (1.15, -1.65, .55, 0), (1.35, -.85, .56, 0), (1.5, -.25, .48, 0), (1.8, .1, .42, 0), (2.4, .05, .42, 0)),
        head=((0, -.7, .4, 0), (.95, -.85, .5, 0), (1.35, -.9, .55, 0), (1.62, -.25, .3, 0), (2.4, 0, .22, 0)),
        foot_l=((0, -.03, -.27, -.3, 0, 0), (.8, -.03, -.27, -.3, 0, 0), (1.25, -.03, -.46, -.25, 0, 0), (2.4, -.03, -.46, -.15, 0, 0)),
        foot_r=((0, .03, .36, -.6, 0, 0), (1.1, .03, .36, -.6, 0, 0), (1.35, .02, .44, -.6, .1, 0), (1.62, .02, .56, -.5, .6, .12), (2.0, .02, .56, -.45, .9, .22), (2.4, .02, .56, -.45, .9, .22)),
        grip=((0, -.50, -.10, .67), (.5, -.50, -.02, .68), (.74, -.44, .30, .92), (.92, -.32, .44, 1.10), (1.04, -.32, .44, 1.11), (1.15, -.42, .26, .97), (1.25, -.48, -.04, .73), (1.35, -.46, -.34, .64), (1.44, -.26, -.62, .80), (1.55, -.02, -.80, .88), (1.75, .10, -.78, .97), (2.4, .12, -.78, .98)),
        along=((0, -.76, 0, -.65), (.48, -.74, .15, -.65), (.72, -.35, .93, -.1), (.92, 0, .72, .68), (1.04, .05, .72, .68), (1.15, -.15, .98, .1), (1.25, -.66, .55, -.51), (1.35, -.76, -.06, -.65), (1.44, -.58, -.68, -.40), (1.56, -.28, -.88, .32), (1.75, .12, -.78, .62), (2.4, .15, -.74, .66)),
        pole_l=((0, 0, -.8, -.5), (.9, -.2, -.7, -.6), (1.35, 0, -.8, -.5), (1.65, .8, -.2, -.4), (2.4, .8, 0, -.4)),
        pole_r=((0, .3, .8, -.5), (.9, .2, .6, -.8), (1.32, .1, .8, -.58), (1.41, -.4, .75, -.4), (1.65, -.8, .4, -.4), (2.4, -.8, .3, -.6)),
    ))
    for i, f in enumerate(frames):
        # The skates come off as the figure settles, so it is back down on its shoes by then.
        on = V(0, glided(i / FPS), BLADE * (1 - smooth((i / FPS - 1.98) / .27)))
        f['joints'] = {k: q + on for k, q in f['joints'].items()}
        f['prop'][0] = f['prop'][0] + on
    return frames


# The net the puck goes into: VENUE.ice_rink in the app's constants.
RINK_GOAL = dict(at=V(-.3, -1.7, 0), turn=.43, depth=.55)


def slapped(along, side, radius, speed, into, high):
    """A puck that slides along ahead of the skates until the blade meets it, `side` of the shaft. It
    goes in `into` metres along the mouth and `high` off the ice, and drops down the net."""
    turn = m.rz(RINK_GOAL['turn'])
    across, inward = rotate(turn, X), rotate(turn, V(0, -1, 0))
    mouth = RINK_GOAL['at'] + across * into + Z * high

    def place(reel, t, _):
        if not hasattr(reel, 'mark'):
            hit = reel.body(reel.s['hit'])['propM']
            at = column(hit, 3) + column(hit, 2) * along + column(hit, 0) * side
            reel.mark = V(at.x, at.y - radius - .009, .018)
            print('the puck is hit at', [round(c, 3) for c in reel.mark], 'blade', round(at.z, 3), 'mouth', [round(c, 3) for c in mouth])
        a = t - reel.s['hit']
        if a <= 0:
            return (X, Y, Z), reel.mark + V(0, glided(t), 0)
        way = mouth - reel.mark
        # On past the posts to the back of the net.
        flight = 1 + (RINK_GOAL['depth'] * .8 - radius) / way.dot(inward)
        T = way.length() * flight / speed
        c = reel.mark + way * (min(1, a / T) * flight)
        late = max(0, a - T)
        return (X, Y, Z), V(c.x, c.y, max(.018, c.z - .5 * G * late ** 2)) - inward * (.1 * (1 - math.exp(-4 * late)))
    return place


def golfer(rig):
    """Golf: the recorded driver swing, on feet that stay put, with the hands closed on the club."""
    frames, turn = [], m.rz(QUARTER)
    LEAD, TRAIL = V(-.16, -.29, 0), V(-.14, .33, 0)
    r = lambda q: rotate(turn, V(*q))
    reel = dumped('golf')

    def calm(n, k, wide=4):
        # The recording's own tremor costs as many bytes as the swing does.
        at = lambda f: f['joints'][k] if isinstance(k, str) else f['prop'][k]
        near = [(math.exp(-(i / wide) ** 2), at(reel[n + i])) for i in range(-8, 9)]
        whole = sum(w for w, _ in near)
        return r([sum(w * q[c] for w, q in near) / whole for c in range(3)])

    for n in range(GOLF_FROM, GOLF_FRAMES):
        raw = reel[n]
        src = {k: calm(n, k) for k in raw['joints'] if '_0' not in k or 'spine' in k or 'neck' in k}
        src.update({k: r(raw['joints'][k]) for k in raw['joints'] if k not in src})
        src['pelvis'] = src['pelvis'] - Z * .115
        j = blend_dirs(rig, src, src, 0)
        f = dict(joints=j, headR=m.mm(turn, [V(*q) for q in raw['headR']]))
        # The back heel comes up through the ball and the foot turns to face the target.
        up = smooth((n - 258) / 56)
        stand(rig, f, 'l', LEAD, QUARTER + .42)
        stand(rig, f, 'r', TRAIL, QUARTER + 1.1 * up, .95 * up)
        g, d = calm(n, 0, 2.5), calm(n, 1, 2).unit()
        g = g - Z * .115
        # The recorded golfer is slimmer: on this body the trail elbow sinks into the chest and the
        # shoulders sit at the ears. So the shoulders come down, and at address and through the ball
        # the hands hang further out and lower, with the club flatter so its head stays off the floor.
        room = flow(n, (GOLF_FROM, X), (120, X), (190, X * 0), (235, X * 0), (258, X), (272, X), (292, X * 0)).x
        across = (j['upperarm_l'] - j['upperarm_r']).unit()
        out = V(across.y, -across.x, 0).unit()
        flat, tip = V(d.x, d.y, 0).unit(), d.z + .06 / 1.05 * room * smooth(-d.z / .6)
        f['stick'] = g + (out * .045 - Z * .06) * room, flat * math.sqrt(1 - tip * tip) + Z * tip
        for s in 'lr':
            collar = j['clavicle_' + s]
            j['upperarm_' + s] = collar + (j['upperarm_' + s] - collar - Z * .045).unit() * rig.length['upperarm_' + s]
        f['elbow'] = {s: src['lowerarm_' + s] - src['upperarm_' + s] for s in 'lr'}
        f['elbow']['r'] = f['elbow']['r'] + (out * .16 - across * .13) * room
        # As the hands turn over, just past the ball, the trail elbow gives the grip room to pass.
        f['elbow']['r'] = f['elbow']['r'] - X * (.055 * math.exp(-((n - 275) / 7) ** 2))
        frames.append(f)
    return take_hold(rig, frames, dict(r=Grip(.045, 0), l=Grip(-.045, math.pi)), lambda i, side, f: f['elbow'][side], (269 - GOLF_FROM, FRONT))



REELS = {
    # `clock`: clip seconds to the reel's 60 Hz frame. `into`: the base motion's time at `land`.
    # `feet`: when each foot leaves for its place in the base, and how high it steps (0 = it slides
    # in the air, or stays). `stay`: the planted foot everything is measured from.
    'soccer_strike': dict(near=.019,
        source='soccer', first=-10, turn=-1.242, base='lunge', into=2.02, land=2.25, hit=1.13,
        clock=((0, 5), (1.13, 73), (2.25, 137), (2.8, 150)), stay=('l', 2.2), settle=(1.78, 2.25),
        feet=dict(l=(1.95, 2.2, 0), r=(1.9, 2.25, .03)), ball=lambda r, t, o: struck(r, t)),
    'volleyball_spike': dict(near=-.037,
        source='volley', turn=QUARTER, base='bodyweight_squat', into=2.2, land=2.25, hit=1.5,
        clock=((0, 6), (2.25, 141), (2.8, 174)), stay=('r', 1.98), settle=(1.8, 2.25), hips=(1.86, 2.25),
        feet=dict(l=(1.35, 1.92, 0), r=(1.35, 1.92, 0)), ball=setter),
    'pickleball_drop': dict(firm=True,
        source='pickleball', first=-8, turn=QUARTER, base='lunge', into=1.95, land=2.25, hit=1.3,
        clock=((0, -8), (2.25, 127), (2.8, 160)), stay=('l', 1.9), settle=(1.75, 2.25),
        feet=dict(l=(1.8, 2.1, 0), r=(1.8, 2.25, 0)), ball=returned((6, 5), .044, 2.6, .25, 4.75)),
    'tennis_forehand': dict(firm=True, near=.0155,
        source='tennis', turn=QUARTER, base='lunge', into=1.95, land=2.25, hit=1.32,
        clock=((0, 5), (2.25, 140), (2.8, 173)), stay=('l', 1.9), settle=(1.75, 2.25),
        feet=dict(l=(1.7, 2.05, 0), r=(1.75, 2.25, 0)), ball=returned((8, -9), .04, 2.5, .28, 5.4)),
    'badminton_smash': dict(firm=True, near=.006,
        source='badminton', turn=QUARTER, base='lunge', into=1.95, land=2.25, hit=1.3,
        clock=((0, 18), (2.25, 153), (2.8, 186)), stay=('r', 1.8), settle=(1.72, 2.25),
        feet=dict(l=(1.74, 2.16, .1), r=(1.9, 2.25, 0)), ball=shuttle, head=(.455, .114, .144)),
    'baseball_swing': dict(
        source='baseball', turn=QUARTER, base='lunge', into=1.95, land=2.25, hit=1.35,
        clock=((0, 5), (2.25, 140), (2.8, 160)), stay=('l', 1.9), settle=(1.74, 2.25),
        feet=dict(l=(1.72, 2.1, 0), r=(1.75, 2.25, 0)), ball=pitched(.573, .083, 5.3, 8, 4.4)),
    'softball_swing': dict(
        source='softball', turn=QUARTER, base='lunge', into=1.95, land=2.25, hit=1.32,
        clock=((0, 1), (2.25, 136), (2.8, 158)), stay=('l', 1.9), settle=(1.74, 2.25),
        feet=dict(l=(1.72, 2.1, 0), r=(1.75, 2.25, 0)), ball=pitched(.565, .068, 5.8, 8, 4.4)),
    'golf_drive': dict(
        pose=golfer, first=GOLF_FROM, base='lunge', into=2.08, land=2.25, hit=1.35,
        clock=((0, 88), (.52, 108), (1.02, 208), (1.1, 218), (1.35, 269), (1.46, 284), (1.8, 318), (2.8, 330)),
        stay=('l', 1.9), settle=(1.74, 2.25), arms=(1.88, 2.25), feet=dict(l=(1.72, 2.1, 0), r=(1.8, 2.25, 0)),
        ball=waiting(1.05, .02, .032, V(1.2, -34, 11))),
    'cricket_drive': dict(
        pose=cover_drive, base='lunge', into=1.95, land=2.25, hit=1.35, clock=((0, 0), (2.4, 144)),
        stay=('l', 1.9), settle=(1.74, 2.25), arms=(1.88, 2.25), feet=dict(l=(1.74, 2.1, 0), r=(1.8, 2.25, 0)),
        ball=bowled(.545, .017, .042, 6.2, .3, COVER * 9.5)),
    'field_hockey_hit': dict(
        pose=low_shot, base='lunge', into=2.02, land=2.25, hit=1.35, clock=((0, 0), (2.4, 144)),
        stay=('l', 1.9), settle=(1.74, 2.25), arms=(1.88, 2.25), feet=dict(l=(1.74, 2.1, 0), r=(1.8, 2.25, 0)),
        ball=scored(.67, .025, .04, V(4.8, -15, 1.5), HOCKEY_GOAL)),
    'slap_shot': dict(
        pose=slap_shot, base='bodyweight_squat', into=2.5, land=2.25, far=True, hit=1.35, clock=((0, 0), (2.4, 144)),
        stay=('l', 1.95), settle=(1.76, 2.25), arms=(1.92, 2.25), feet=dict(l=(1.76, 2.1, 0), r=(1.72, 2.16, .04)),
        ball=slapped(1.13, -.15, .05, 24, -.05, .45)),
    'lacrosse_shot': dict(
        pose=overhand_shot, base='lunge', into=2.02, land=2.25, hit=1.35, clock=((0, 0), (2.4, 144)),
        stay=('l', 1.9), settle=(1.74, 2.25), arms=(1.88, 2.25), feet=dict(l=(1.74, 2.1, 0), r=(1.8, 2.25, 0)),
        ball=pocketed(.63, -.015, .07)),
}


# ---------------------------------------------------------------- the ones posed here

LEAN, SPEED = 0, 7.4      # the sprint motion's own ground speed, metres a second


class Runner:
    """The app's own sprint motion, taken off its treadmill. `drive` tips the whole body forward,
    as out of the blocks, and a slower run takes shorter steps."""

    def __init__(self):
        self.base = Base('sprint')
        self.rig = self.base.rig

    def at(self, phase, y, speed=SPEED, drive=0):
        s = self.base.at(phase % .5)
        j, hip = s['joints'], s['joints']['pelvis']
        tip = m.rx(drive)
        lower = .5 * (1 - math.cos(drive))
        root = V(hip.x, y, hip.z - lower)
        body = {k: root + rotate(tip, q - hip) for k, q in j.items()}
        # The eyes come up sooner than the chest does.
        up = m.rx(drive * .45)
        for k in ('neck_02', 'head'):
            body[k] = body[self.rig.parents[k]] + rotate(up, j[k] - j[self.rig.parents[k]])
        out = dict(joints=body, headR=m.mm(up, s['headR']))
        for side, _ in SIDES:
            ball = j['ball_' + side]
            behind = .42 * math.sin(drive)
            target = V(ball.x, y + (ball.y - hip.y) * speed / SPEED + behind, ball.z)
            tilt = m.rx(drive * .5)
            shoe = rotate(tilt, j['foot_' + side] - ball)
            plant(self.rig, body, side, target, shoe, forward(j, side))
            out['footUp' + side.upper()] = rotate(tilt, s['footUp' + side.upper()])
        return out


def forward(j, side):
    """The way a knee bends: always ahead of the leg, and as far out as the source has it."""
    hip, knee, ankle = (j[n + side] for n in ('thigh_', 'calf_', 'foot_'))
    line = (ankle - hip).unit()
    off = knee - hip - line * (knee - hip).dot(line)
    return V(off.x, -max(.05, math.hypot(off.y, off.z)), 0)


def level(rig, base):
    """The runner's bones with `base`'s even shoulders and hips: the sprint is caught mid-stride."""
    for j, length in rig.length.items():
        base.rig.length[j] = length
        base.rig.offset[j] = base.rig.offset[j].unit() * length
    for side, _ in SIDES:
        base.rig.shoe[side] = base.rig.shoe[side].unit() * rig.length['ball_' + side]
        hand = base.rig.hand[side]
        for f in m.FINGERS:
            root, *rest = (f'{f}_0{i}_{side}' for i in (1, 2, 3))
            shift = hand[root].unit() * rig.length[root] - hand[root]
            for k in (root, *rest):
                hand[k] = hand[k] + shift
    return base.rig


def plant(rig, body, side, ball, shoe, bend):
    """Puts a leg's ball of the foot at `ball`, with the ankle `shoe` away from it."""
    knee, ankle = m.ik(body['thigh_' + side], ball + shoe, bend, rig.length['calf_' + side], rig.length['foot_' + side])
    body['calf_' + side], body['foot_' + side], body['ball_' + side] = knee, ankle, ankle - shoe


def travel(keys, exit):
    """Metres covered by each 1/240 s, from `(seconds, metres a second)` keys."""
    far, out = 0, []
    for i in range(round((exit + 1) * 240)):
        out.append(far)
        far += flow(i / 240, *((t, V(v, 0, 0)) for t, v in keys)).x / 240
    return lambda t: out[max(0, min(len(out) - 1, round(t * 240)))]

def touchdown(rig, base):
    """Football: at a run down the sideline, eyes back over the shoulder for a pass thrown from
    behind, taken in stride, tucked, over the goal line and away."""
    run, exit = Runner(), AWAY
    rig = level(run.rig, base)
    RATE, PACE, GRAB = .9, 5.6, 1.0
    start = VENUE_LINE + PACE * 1.42
    # Football players carry on the side away from the field: the arm nearer the camera.
    look = lambda t: flow(t, (.1, X * 0), (.42, X), (GRAB - .04, X), (GRAB + .26, X * 0)).x

    def body(t):
        f = run.at(.18 + t * RATE, start - PACE * t, PACE / RATE)
        j = f['joints']
        w = look(t)
        # The chest opens a little toward the ball and the head turns right round to it.
        for i, name in enumerate(('spine_03', 'spine_04', 'spine_05')):
            twist(rig, f, name, m.rz(-.12 * w))
        gaze = m.mm(m.rz(-1.25 * w), m.rx(-.42 * w))
        neck, was = j['neck_01'], {k: j[k] for k in ('neck_02', 'head')}
        for k, u in (('neck_02', .5), ('head', 1)):
            parent = rig.parents[k]
            j[k] = j[parent] + rotate(m.rx(-.42 * w * u), was[k] - (was['neck_02'] if k == 'head' else neck))
        f['headR'] = m.mm(gaze, f['headR'])
        return f

    def arms(t):
        f = body(t)
        j = f['joints']
        p = m.Pose.__new__(m.Pose)
        p.rig, p.j = rig, dict(j)
        chest = (j['upperarm_l'] + j['upperarm_r']) * .5
        for side, s in SIDES:
            sh = j['upperarm_' + side]
            keys = [(.70, V(.10 * s, -.30, -.12)), (GRAB - .06, V(.085 * s, -.43, .13)), (GRAB, V(.085 * s, -.43, .11)), (GRAB + .12, V(.10 * s, -.36, -.06))]
            along = [(.70, V(0, -.8, .6)), (GRAB, V(-.12 * s, -.72, .68)), (GRAB + .12, V(-.2 * s, -.9, .3))]
            # Open palms, little fingers together, turned up and back to the ball.
            palm = [(.70, V(-s, 0, .4)), (GRAB, V(-.22 * s, .62, .72)), (GRAB + .12, V(-.4 * s, .4, .8))]
            wrist = chest + flow(t, *keys)
            if s < 0:
                # The right arm brings it in to the ribs: elbow back, forearm level.
                along += [(GRAB + .34, V(.22, -.95, .12)), (exit + 1, V(.22, -.95, .12))]
                palm += [(GRAB + .34, V(.92, .25, .30)), (exit + 1, V(.92, .25, .30))]
                wrist = mix(wrist, sh + V(.045, -.20, -.25), smooth((t - GRAB - .08) / .24))
            p.hand(side, wrist, V(.55 * s, .35, -1), flow(t, *along).unit(), flow(t, *palm).unit(), .2)
        reach = smooth((t - .58) / .24)
        names = lambda q: {k for k in rig.order if k.endswith('_' + q) and any(n in k for n in ('upperarm', 'lowerarm', 'hand', 'thumb', 'index', 'middle', 'ring', 'pinky'))}
        # The left arm goes back to running once the ball is tucked. The right one keeps it.
        j2 = blend_dirs(rig, j, p.j, reach * (1 - smooth((t - GRAB - .2) / .24)), names('l'))
        f['joints'] = blend_dirs(rig, j2, p.j, reach, names('r'))
        return f

    def held(f, t):
        j = f['joints']
        mid = (j['middle_01_l'] + j['middle_01_r'] + j['hand_l'] + j['hand_r']) * .25
        palms = mid + V(0, .060, .096)
        # Tucked: point in the crook of the elbow, the hand over the other point.
        elbow, hand = j['lowerarm_r'], (j['hand_r'] + j['middle_01_r']) * .5
        fore = (hand - elbow).unit()
        inside = (X - fore * X.dot(fore)).unit()
        tucked = elbow + fore * .175 + inside * .075 + Z * .03
        w = smooth((t - GRAB - .1) / .22)
        d = slerp(V(0, -1, -.35), fore, w)
        return mix(palms, tucked, w), d

    mark, nose = held(arms(GRAB), GRAB)

    def frame(t):
        f = arms(t)
        if t < GRAB:
            # Thrown from well behind the athlete: it comes down over the shoulder.
            a = GRAB - t
            c = mark + V(-.10 * a, 9.2 * a, 5.2 * a - .5 * G * a * a)
            d = V(.1, -9.2, -5.2 + G * a).unit()
            d = slerp(d, nose, smooth((t - GRAB + .06) / .06))
        else:
            c, d = held(f, t)
        side = (Z - d * Z.dot(d)).unit()
        f['propM'] = m.transform(m.matrix((side.cross(d), side, d)), c)
        return f

    return frame, exit


VENUE_LINE = -1.7   # `VENUE.end_zone.y`


def twist(rig, f, name, r):
    """Turns everything above a spine joint about it."""
    j = f['joints']
    pivot = j[name]
    above = {name}
    for k in rig.order:
        if rig.parents[k] in above:
            above.add(k)
            j[k] = pivot + rotate(r, j[k] - pivot)
    f['headR'] = m.mm(r, f['headR'])


def clean_and_jerk(rig, base):
    """Weightlifting: off the floor, caught in the rack, dip, drive, split under a locked bar."""
    land, into = 2.25, 2.86
    WIDTH, R = .335, .193
    # Bar centre by time: a plate's radius off the floor, close to the shins, thighs and chest.
    bar_y = ((0, -.165), (.12, -.165), (.26, -.166), (.38, -.155), (.52, -.145), (.62, -.20), (.74, -.215), (.90, -.215), (1.06, -.205), (1.20, -.17), (1.32, -.05), (1.42, -.015), (2.0, -.02), (2.25, -.02), (2.7, -.02))
    hips = ((0, .445), (.12, .462), (.24, .605), (.36, .74), (.52, .955), (.60, .93), (.76, .70), (.94, .925), (1.04, .925), (1.14, .82), (1.24, .96), (1.40, .775), (1.72, .785), (2.02, .93), (2.25, .95))
    lean = ((0, 1.0), (.12, 1.06), (.24, 1.09), (.36, .94), (.50, .05), (.58, -.08), (.76, .14), (.94, .03), (1.14, .05), (1.24, -.03), (1.40, .02), (2.25, .03))
    back = ((0, .20), (.12, .23), (.24, .29), (.36, .275), (.52, -.01), (.76, .06), (.94, -.01), (1.14, .01), (1.40, -.01), (2.25, 0))
    num = lambda t, keys: flow(t, *((a, V(b, 0, 0)) for a, b in keys)).x
    rack = V(0, -.205, .035)

    def bar(t, p):
        shoulders = (p.j['upperarm_l'] + p.j['upperarm_r']) * .5
        low = V(0, num(t, bar_y), num(t, ((0, R), (.12, R), (.36, .53), (.52, 1.02), (.62, 1.23), (.70, 1.27), (.80, 1.2))))
        racked = shoulders + rack
        over = shoulders + V(0, .015, .575)
        a = mix(low, racked, smooth((t - .56) / .16))
        # Straight up past the face, then back over the crown.
        up, back = smooth((t - 1.18) / .2), smooth((t - 1.27) / .15)
        return V(0, lerp(a.y, over.y, back), lerp(a.z, over.z, up))

    def frame(t):
        # After the landing the legs are the base motion's own; the bar stays locked out until the
        # player blends the arms down.
        goal = base.at(into + t - land)
        gj = goal['joints']
        u = smooth((t - 1.22) / .18)
        r = smooth((t - 1.66) / .18), smooth((t - 1.86) / .18)
        w = smooth((t - 1.86) / (land - 1.86))
        pel = mix(V(0, num(t, back), num(t, hips)), gj['pelvis'], w)
        look = num(t, ((0, .05), (.36, .0), (.76, .02), (1.24, -.06), (1.5, -.12), (2.25, .02)))
        p = m.Pose(rig, pel, num(t, lean), look=look, arch=-.02)
        for side, s in SIDES:
            gl, ft = gj['ball_' + side], gj['foot_' + side]
            wide = smooth((t - .56) / .14)
            x = s * lerp(.155, abs(ft.x), wide)
            split = u - (r[0] if s > 0 else r[1])
            dy = (-.40 if s > 0 else .52) * split
            bump = lambda a, h: h * math.sin(math.pi * clamp((t - a) / .18, 0, 1)) ** 2
            hop = bump(.54, .05) + bump(1.22, .09) + bump(1.66 if s > 0 else 1.86, .08)
            toes = .62 * math.exp(-((t - .52) / .055) ** 2) + .62 * math.exp(-((t - 1.21) / .05) ** 2)
            if s < 0:
                toes += .86 * split
            offset = gl - ft
            yaw = lerp(.22, abs(math.atan2(offset.x, -offset.y)), wide) * (1 - .7 * split)
            m.jump_sole(p, side, V(x, lerp(-.02, ft.y, wide) + dy, .004 + hop), toes, yaw)
        c = bar(t, p)
        for side, s in SIDES:
            grip = c + X * (s * WIDTH)
            # The elbows whip round the bar, then drop under it before the drive.
            turned = clamp((t - .52) / .2, 0, 1)
            press = smooth((t - 1.18) / .16)
            pole = flow(t, (.52, V(s * .9, .55, 0)), (.60, V(s, .1, -.35)), (.70, V(s * .75, -.7, -.45)), (.82, V(s * .1, -1, -.45)),
                        (1.02, V(s * .1, -1, -.5)), (1.18, V(s * .1, -1, -.7)), (1.28, V(s * .8, -.6, -.7)),
                        (1.40, V(s * .8, .25, -.7)))
            sh = p.j['upperarm_' + side]
            # The hand turns about the bar: fingers down, then forward, then up.
            hang, over, rackd = V(0, (grip - sh).y, (grip - sh).z).unit(), V(0, -1, -.1).unit(), V(0, .42, .90).unit()
            u = smooth(turned)
            along = slerp(hang, over, u * 2) if u < .5 else slerp(over, rackd, u * 2 - 1)
            along = slerp(along, V(0, .30, .95).unit(), press)
            down, front = V(0, -.1, -1).unit(), V(0, -.85, .5).unit()
            palm = slerp(Y, down, u * 2) if u < .5 else slerp(down, front, u * 2 - 1)
            palm = slerp(palm, V(0, -.95, .3).unit(), press)
            palm = (palm - along * palm.dot(along)).unit()
            # The bar sits in the curled fingers, below the knuckles.
            p.hand(side, grip - along * .078 - palm * .028, pole, along, palm, 1.0)
        f = p.frame()
        f['propM'] = m.transform((X, Y, Z), c - Z * .20195)
        return f

    return frame, land


def block_start(rig, base):
    """Track sprints: down in the blocks, a short set, out low, and up into the app's own sprint."""
    run, exit, gun = Runner(), AWAY, .70
    rig = level(run.rig, base)
    L0, R0 = V(.10, 2.68, .05), V(-.10, 3.06, .07)
    num = lambda t, *keys: flow(t, *((a, V(b, 0, 0)) for a, b in keys)).x
    far = travel(((gun, 0), (gun + .06, 1.6), (gun + .30, 4.0), (gun + .55, 5.3), (gun + .85, 6.4), (gun + 1.3, 7.2)), exit)
    speed = lambda t: num(t, (gun, 3.6), (gun + .30, 4.0), (gun + .55, 5.3), (gun + .85, 6.4), (gun + 1.3, 7.2))
    HIPS = 2.86
    # The left foot leaves its block at this moment, .41 through the sprint's stride.
    off = gun + .30

    def ready(t):
        """On your marks, then set: hips level with the shoulders, no higher."""
        u = smooth((t - .34) / .22)
        p = m.Pose(rig, V(0, lerp(2.93, HIPS, u), lerp(.565, .665, u)), lerp(1.36, 1.55, u), look=lerp(.62, .85, u), arch=.03)
        for side, s in SIDES:
            at, toes = (L0, lerp(.70, .62, u)) if s > 0 else (R0, lerp(.95, .82, u))
            m.jump_sole(p, side, at, toes, .03)
            sh = p.j['upperarm_' + side]
            wrist = V(s * .23, 2.32, .172)
            p.hand(side, wrist, V(s * .5, 1, .1), V(s * .10, -.2, -1), V(0, .9, -.3), .1)
        return p.frame()

    def frame(t):
        s = ready(t)
        if t <= gun:
            return s
        drive = num(t, (gun, .62), (off, .58), (off + .3, .40), (off + .6, .20), (off + .95, .04), (exit, 0))
        r = run.at(.41 + t - off, HIPS - far(t), speed(t), drive)
        w = smooth((t - gun) / .24)
        a, b = s['joints'], r['joints']
        body = blend_dirs(rig, {**a, 'pelvis': mix(a['pelvis'] + V(0, -far(t), 0), b['pelvis'], w)}, b, w)
        out = dict(joints=body, headR=ortho([mix(p, q, w) for p, q in zip(s['headR'], r['headR'])]))
        for side, sign in SIDES:
            key = 'footUp' + side.upper()
            hold = off if sign > 0 else gun + .05
            k = smooth((t - hold) / (.10 if sign > 0 else .20))
            # Each shoe stays on its block until it has pushed, heel rising, then joins the stride.
            tip = num(t, (gun, 0), (off, .42)) if sign > 0 else 0
            pushed = rotate(m.rx(tip), a['foot_' + side] - a['ball_' + side])
            stride = b['foot_' + side] - b['ball_' + side]
            shoe = slerp(pushed, stride, k) * rig.length['ball_' + side]
            ball = mix(a['ball_' + side], b['ball_' + side], k) + Z * (.05 * math.sin(math.pi * k))
            plant(rig, body, side, ball, shoe, mix(forward(a, side), forward(b, side), w))
            out[key] = slerp(rotate(m.rx(tip), s[key]), r[key], k)
        return out

    return frame, exit


class Figure(m.Pose):
    """A pose built up a limb at a time, for the moves where the body itself is the subject."""

    def stand(self, side, ball, pitch=0, yaw=0, bend=None):
        """A foot on (or over) the floor: `ball` is where the ball of the foot is, and `pitch` lifts the heel."""
        shoe, up = self.shoe(side, pitch, yaw)
        at = V(ball[0], ball[1], ball[2] + .004 + m.BALL_TO_SOLE * up.z)
        knee, ankle = m.ik(self.j['thigh_' + side], at - shoe, bend or V(math.sin(yaw), -math.cos(yaw), 0),
                           self.rig.length['calf_' + side], self.rig.length['foot_' + side])
        self.leg_points(side, knee, ankle, pitch, yaw)

    def limb(self, side, thigh, shin, toes, instep):
        """A free leg by its directions. `instep` is where the top of the foot faces."""
        knee = self.j['thigh_' + side] + thigh.unit() * self.rig.length['calf_' + side]
        ankle = knee + shin.unit() * self.rig.length['foot_' + side]
        toes = toes.unit()
        up = (instep - toes * instep.dot(toes)).unit()
        flat = self.rig.shoe[side]
        self.j.update({'calf_' + side: knee, 'foot_' + side: ankle,
                       'ball_' + side: ankle + toes * -flat.y + up * flat.z})
        self.up[side] = up

    def clear(self, side, least=.012):
        """Lifts a free foot that would dip into the floor, by its heel or by its toes."""
        ankle, ball, up = (self.j['foot_' + side], self.j['ball_' + side], self.up[side])
        toes = ball - ankle
        tip = ball + (toes - up * toes.dot(up)).unit() * .07
        low = least - min(ball.z, tip.z, ankle.z - .075 * up.z)
        if low <= 0:
            return
        lift = Z * low
        knee, ankle = m.ik(self.j['thigh_' + side], ankle + lift, self.j['calf_' + side] - self.j['thigh_' + side],
                           self.rig.length['calf_' + side], self.rig.length['foot_' + side])
        self.j.update({'calf_' + side: knee, 'foot_' + side: ankle, 'ball_' + side: ankle + toes})

    def gaze(self, yaw, pitch, bank=0):
        self.head = m.body_rotation(pitch, bank, yaw)
        for name in ('neck_02', 'head'):
            self.j[name] = self.j[self.rig.parents[name]] + rotate(self.head, V(0, -.11, 1).unit()) * self.rig.length[name]


def settle(rig, s, goal, w, steps, ahead=0):
    """Pose `s` on its way into the base motion's `goal`. `steps`: how far each foot has gone, and its lift.
    `ahead` keeps the knees in front of the athlete halfway there."""
    a, b = s['joints'], goal['joints']
    body = blend_dirs(rig, {**a, 'pelvis': mix(a['pelvis'], b['pelvis'], w)}, b, w)
    out = {**s, 'joints': body, 'headR': ortho([mix(p, q, w) for p, q in zip(s['headR'], goal['headR'])])}
    for side, _ in SIDES:
        k, lift = steps[side]
        key = 'footUp' + side.upper()
        shoe = slerp(a['ball_' + side] - a['foot_' + side], b['ball_' + side] - b['foot_' + side], k) * rig.length['ball_' + side]
        ball = mix(a['ball_' + side], b['ball_' + side], k) + Z * lift
        plant(rig, body, side, ball, shoe * -1, mix(*((q['calf_' + side] - q['thigh_' + side]).unit() for q in (a, b)), w) - V(0, ahead * 4 * w * (1 - w), 0))
        out[key] = slerp(s[key], goal[key], k)
    return out


def hop(t, a, b, lift):
    """A foot's own step between two times: how far it has gone, and how high it is."""
    u = clamp((t - a) / (b - a), 0, 1)
    return smooth((u - .12) / .76), lift * math.sin(math.pi * u) ** 2


def bump(t, a, b, c):
    """Up from `a` to `b` and down again by `c`."""
    return smooth((t - a) / (b - a)) * (1 - smooth((t - b) / (c - b)))


def key(t, *keys):
    return flow(t, *((a, V(b, 0, 0)) for a, b in keys)).x


def roundhouse(rig, base):
    """Martial arts: from a guard, the rear knee comes up and round from the side with the heel folded behind
    it. The standing foot pivots until its heel points at the target, the hip turns over, and the shin
    travels round level at chest height, instep first."""
    land, HIT = 2.25, 1.14

    def round_to(degrees, z):
        """Level directions round the body: 0 is at the target, -90 out to the kicking side."""
        a = math.radians(degrees)
        return V(math.sin(a), -math.cos(a), z)

    LEFT, RIGHT = V(.10, -.26, 0), V(-.17, .26, 0)

    def fighter(t):
        # How far the hips have turned over the standing leg.
        turn = key(t, (.55, -.55), (.74, -.40), (.92, .55), (HIT, 1.58), (1.24, 1.86), (1.44, .95), (1.66, .05), (2.0, 0))
        chest = key(t, (.55, -.50), (.74, -.50), (.92, .10), (HIT, .92), (1.24, 1.02), (1.44, .50), (1.66, .0), (2.0, 0))
        back = key(t, (.55, .10), (.78, .14), (.95, -.20), (HIT, -.60), (1.24, -.60), (1.46, -.14), (1.70, .10))
        root = flow(t, (.45, V(-.03, .02, .86)), (.74, V(.04, -.10, .85)), (.95, V(.07, -.17, .93)), (HIT, V(.07, -.20, .965)),
                    (1.26, V(.07, -.20, .96)), (1.48, V(.05, -.17, .90)), (1.70, V(.02, -.10, .84)))
        p = Figure(rig, root, back, hip_twist=turn, chest_twist=chest, arch=-.03)
        p.gaze(chest * .35, .10 + .35 * min(0, back))
        # The standing foot turns as the hip does, on its ball, with the heel well up off the mat.
        pivot = lerp(.35, turn + 1.02, smooth((t - .66) / .26) * (1 - smooth((t - 1.44) / .26)))
        heel = .50 * smooth((t - .72) / .16) * (1 - smooth((t - 1.46) / .2))
        p.stand('l', LEFT, heel, pivot)
        up = smooth((t - .70) / .12)
        down = smooth((t - 1.50) / .20)
        if t < .70:
            p.stand('r', RIGHT, .35 + .45 * smooth((t - .56) / .14), -.75, V(-.45, -1, 0))
        else:
            q = Figure(rig, root, back, hip_twist=turn, chest_twist=chest, arch=-.03)
            q.stand('r', RIGHT, .80, -.75, V(-.45, -1, 0))
            a, c = q.j, None
            step = lambda n, k: (a[n] - a[k]).unit()
            off = (step('calf_r', 'thigh_r'), step('foot_r', 'calf_r'))
            goal = base.at(INTO['roundhouse'] + t - land)['joints']
            q.stand('r', V(goal['ball_r'].x, goal['ball_r'].y, 0), .15, -.35)
            on = (step('calf_r', 'thigh_r'), step('foot_r', 'calf_r'))
            # The knee leads round with the heel tucked behind it, the shin follows level, and the leg
            # goes on through the target before it folds again.
            thigh = flow(t, (.70, off[0]), (.88, round_to(-64, .12)), (1.00, round_to(-38, .36)), (1.08, round_to(-12, .48)),
                         (HIT, round_to(8, .50)), (1.23, round_to(32, .50)), (1.36, round_to(14, .24)),
                         (1.54, V(-.25, -.80, -.45)), (1.70, on[0]))
            shin = flow(t, (.70, off[1]), (.88, round_to(-172, -.12)), (1.00, round_to(-112, .08)), (1.08, round_to(-52, .26)),
                        (HIT, round_to(0, .38)), (1.23, round_to(30, .38)), (1.36, round_to(-70, -.10)),
                        (1.54, V(-.15, .30, -.94)), (1.70, on[1]))
            # The foot is pointed and its top faces the way it travels.
            way = math.atan2(shin.x, -shin.y)
            swing = bump(t, .80, 1.0, 1.50) if t < 1.0 else 1 - smooth((t - 1.36) / .16)
            toes = mix(flow(t, (.70, V(-.60, -.45, -.75)), (.90, V(-.75, .30, -.55)), (1.38, V(-.75, .10, -.60)),
                            (1.54, V(-.30, -.60, -.70)), (1.70, V(-.34, -.94, -.10))), shin.unit(), swing)
            instep = mix(flow(t, (.70, V(-.3, -.7, .7)), (.90, V(-.5, -.75, .3)), (1.38, V(.2, -.9, .3)), (1.54, V(-.1, -.7, .7)),
                              (1.70, Z)), V(math.cos(way), math.sin(way), .1), swing)
            p.limb('r', thigh, shin, toes, instep)
            p.clear('r')
        for side, s in SIDES:
            face = p.j['head']
            guard = face + rotate(m.rz(chest * .8), V(.085 * s, -.20 if s > 0 else -.15, -.10))
            if s < 0:
                # The kicking side's arm swings down past the hip as the leg goes up.
                sh = p.j['upperarm_r']
                w = smooth((t - .80) / .26) * (1 - smooth((t - 1.24) / .26))
                # Round the ribs on the way there and back, not through them.
                guard = mix(guard, sh + V(-.16, .22, -.42), w) + rotate(m.rz(chest), X * -.24 * 4 * w * (1 - w))
                along = slerp(V(.15, -.35, 1), V(-.1, .35, -.9), w)
                p.hand(side, guard, V(-.7, .3, -.7), along, V(.9, -.2, .2), 1.0)
            else:
                p.hand(side, guard, rotate(m.rz(chest), V(.5, -.25, -1)), V(-.1, -.25, 1), rotate(m.rz(chest), V(-1, .1, 0)), 1.0)
        return p.frame()

    def frame(t):
        s = fighter(t)
        if t < 1.7:
            return s
        goal = base.at(INTO['roundhouse'] + t - land)
        return settle(rig, s, goal, smooth((t - 1.70) / .5), dict(l=hop(t, 1.76, 2.06, .07), r=(1, 0)))

    return frame, land


GRAVITY = V(0, 0, -9.81)


def mass(j):
    """The body's centre of mass, from its joints."""
    parts = [(.14, j['pelvis']), (.25, j['spine_03']), (.13, j['spine_05']), (.08, j['head'])]
    for side, _ in SIDES:
        hip, knee, ankle = (j[n + side] for n in ('thigh_', 'calf_', 'foot_'))
        shoulder, elbow, wrist = (j[n + side] for n in ('upperarm_', 'lowerarm_', 'hand_'))
        parts += [(.10, mix(hip, knee, .45)), (.046, mix(knee, ankle, .45)), (.014, j['ball_' + side]),
                  (.027, mix(shoulder, elbow, .45)), (.023, mix(elbow, wrist, .7))]
    total = sum(w for w, _ in parts)
    out = V(0, 0, 0)
    for w, p in parts:
        out = out + p * (w / total)
    return out


def ease_pose(rig, a, b, w):
    """One pose turning into another, bone by bone, about the hips."""
    return dict(joints=blend_dirs(rig, a['joints'], b['joints'], w),
                headR=ortho([mix(p, q, w) for p, q in zip(a['headR'], b['headR'])]),
                footUpL=slerp(a['footUpL'], b['footUpL'], w), footUpR=slerp(a['footUpR'], b['footUpR'], w), propM=None)


def tipped(s, turn, about, to):
    """The whole body turned about a point, which moves to `to`."""
    return dict(joints={k: to + rotate(turn, q - about) for k, q in s['joints'].items()}, headR=m.mm(turn, s['headR']),
                footUpL=rotate(turn, s['footUpL']), footUpR=rotate(turn, s['footUpR']), propM=None)


def airborne(rig, t, off, on, a, b, shapes, turn=None):
    """Off the floor, nothing but gravity moves the centre of mass. `a` and `b` are the poses it leaves
    and lands in. Each shape is (from, to, pose), and `turn` is the body's rotation at `t`."""
    s = a
    for start, end, pose in shapes:
        s = ease_pose(rig, s, pose, smooth((t - start) / (end - start)))
    T, now = on - off, t - off
    ca, cb = mass(a['joints']), mass(b['joints'])
    speed = (cb - ca) * (1 / T) - GRAVITY * (T / 2)
    return tipped(s, turn or m.rx(0), mass(s['joints']), ca + speed * now + GRAVITY * (now * now / 2))


def leap(rig, base, into, land, off, on, out, crouch, arms, landed, shapes, turn):
    """A two-foot jump: a dip and an arm swing, the flight, and the landing in the base motion's stance.
    `out` is where each foot leaves from, `arms(t)` each hand's direction from its shoulder and its reach."""

    def ground(t):
        back = key(t, (.45, .04), (crouch, .52), (off - .10, .14), (off, -.03))
        far = mix(out['l'], out['r'], .5)
        root = flow(t, (.45, far + V(0, .10, .955)), (crouch, far + V(0, .22, .66)), (off - .10, far + V(0, .13, .88)),
                    (off, far + V(0, .015, 1.075)))
        p = Figure(rig, root, back, arch=-.04)
        p.gaze(0, .3 * back)
        for side, s in SIDES:
            p.stand(side, out[side], .95 * smooth((t - (off - .13)) / .13), .10 * s)
        return p

    def swing(p, t):
        for side, s in SIDES:
            way, reach, palm = arms(t, side, s)
            p.hand(side, p.j['upperarm_' + side] + way.unit() * reach, V(.6 * s, .5, -.3), None, palm, .35)
        return p.frame()

    def down(t):
        """Landing: on the balls of the feet, then the hips and knees give."""
        goal = base.at(into + t - land)['joints']
        k = t - on
        root = flow(k, (0, V(0, goal['pelvis'].y - .02, .95)), (.09, V(0, .06, .80)), (.20, V(0, .10, .70)), (.5, V(0, .06, .80)))
        p = Figure(rig, root, key(k, (0, .14), (.12, .40), (.24, .46), (.5, .30)), arch=-.04)
        p.gaze(0, .12)
        for side, s in SIDES:
            p.stand(side, landed(side, s, goal), .45 * (1 - smooth(k / .07)), .10 * s)
        return swing(p, t)

    def frame(t):
        if t < off:
            return swing(ground(t), t)
        if t < on:
            return airborne(rig, t, off, on, swing(ground(off), off), down(on), [*shapes, (on - .14, on, down(on))], turn(t))
        return down(t)

    return frame


def back_tuck(rig, base):
    """Gymnastics: a standing back tuck. Arms swing, the jump goes straight up, the knees come to the
    chest and carry the body over, and it opens to land on its feet."""
    land, off, on = 2.25, 1.0, 1.69
    into = INTO['back_tuck']

    def arms(t, side, s):
        a = key(t, (.45, 1.2), (.62, .1), (.80, -2.2), (.90, -.9), (off, 1.42), (1.5, 1.0), (on, .15), (1.9, .25))
        return V(.22 * s, -math.cos(a), math.sin(a)), .515, V(-s, 0, 0)

    tuck = Figure(rig, V(0, 0, 0), .62, arch=.10)
    tuck.gaze(0, .75)
    for side, s in SIDES:
        thigh, shin = V(.16 * s, -.84, .54), V(-.04 * s, .42, -.90)
        tuck.limb(side, thigh, shin, V(0, -.30, -.95), V(0, -.95, .3))
        knee = tuck.j['calf_' + side]
        tuck.hand(side, knee + shin.unit() * .13 + V(.055 * s, -.055, 0), V(.8 * s, .2, -.5), V(-.25 * s, -.35, -.9), V(-.5 * s, .85, 0), .6)

    def turn(t):
        u = (t - off) / (on - off)
        return m.rx(-key(u, (0, 0), (.15, .52), (.31, 1.68), (.5, 3.12), (.69, 4.56), (.86, 5.76), (1, 2 * math.pi)))

    jump = leap(rig, base, into, land, off, on, dict(l=V(.12, -.38, 0), r=V(-.12, -.38, 0)), .80, arms,
                lambda side, s, goal: V(goal['ball_' + side].x, goal['ball_' + side].y, 0),
                [(off + .04, off + .24, tuck.frame()), ], turn)

    def frame(t):
        s = jump(t)
        return s if t < on + .12 else settle(rig, s, base.at(into + t - land), smooth((t - on - .12) / .4), dict(l=(1, 0), r=(1, 0)))

    return frame, land


def over_water(y):
    """The deck ends at y 0. Past its edge there is no floor to stand on."""
    return 0 if y > -.05 else -9


def streamlined(rig):
    """One straight line from the hands to the toes, stood upright: each dive turns it over."""
    # The pelvis tucks under and the ribs come down over it, or the seat stands out of the line.
    p = Figure(rig, V(0, 0, 0), .10, arch=-.24)
    p.gaze(0, .10)
    for side, s in SIDES:
        down = V(-.075 * s, -.03, -1)
        p.limb(side, down, down, V(0, -.22, -.97), V(0, -1, .2))
        p.hand(side, p.j['upperarm_' + side] + V(-.24 * s, -.04, 1).unit() * .525, V(.8 * s, .4, 0), V(-.10 * s, 0, 1), V(0, -1, 0), .1)
    return p.frame()


def through_one_hole(s, before, k, way):
    """In the water the body follows its hands: from the pose `s` it slides along its own length, `way`,
    for `k` seconds, starting at the speed it fell in with."""
    fell = (mass(s['joints']) - mass(before['joints'])) * FPS
    along = way.unit() * (max(0, fell.dot(way.unit())) * k + 4.9 * k * k)
    return {**s, 'joints': {name: q + along for name, q in s['joints'].items()}}


def block_dive(rig, base):
    """Swimming: a track start. Hands on the block's edge, both legs drive, and the body stretches out flat
    over the water and slides in behind the hands."""
    WATER, off, on = -.75, 1.16, 1.62
    front, rear = V(.10, .045, 0), V(-.10, .44, 0)

    def ground(t):
        # On the block the hips sit level with the shoulders. The chest lifts first, so the drive never puts them higher.
        back = key(t, (.40, 1.50), (.68, 1.46), (.80, 1.22), (.92, 1.10), (off, 1.06))
        root = flow(t, (.40, V(0, .28, .58)), (.68, V(0, .29, .57)), (.80, V(0, .12, .64)), (.92, V(0, -.16, .74)), (1.04, V(0, -.42, .76)), (off, V(0, -.64, .73)))
        p = Figure(rig, root, back, arch=.06 - .28 * smooth((t - .8) / .3))
        p.gaze(0, key(t, (.40, 1.25), (.70, 1.15), (.95, .75), (off, .90)))
        p.stand('l', front, .08 + 1.12 * smooth((t - .92) / (off - .92)), .05, V(.12, -1, .1))
        # The back foot goes first, and trails.
        gone = smooth((t - .92) / (off - .92))
        p.stand('r', rear + V(0, -.26, .36) * gone, .75 + .60 * smooth((t - .80) / .3), -.05, V(-.12, -1, .1))
        for side, s in SIDES:
            hold = V(.19 * s, -.045, .11)
            sh = p.j['upperarm_' + side]
            out = smooth((t - .80) / (off - .80))
            wrist = mix(hold, sh + V(-.05 * s * out, -1, .12 - .5 * (1 - out)).unit() * .52, smooth((t - .76) / .16))
            p.hand(side, wrist, V(.8 * s, .3, .2), slerp(V(0, -.15, -1), V(0, -1, .1), out), slerp(V(0, 1, 0), V(0, 0, -1), out), .5 * (1 - out) + .1)
        return p.frame()

    straight = streamlined(rig)
    dip, start = .68, 1.05
    tilt = math.pi / 2 + dip
    reach = max(q.z for q in straight['joints'].values()) - mass(straight['joints']).z
    leaning = tipped(straight, m.rx(start), mass(straight['joints']), V(0, 0, 0))
    entry = tipped(straight, m.rx(0), mass(straight['joints']), V(0, -2.50, WATER + reach * math.sin(dip)))
    T = on - off

    def frame(t):
        if t > on:
            s = through_one_hole(frame(on), frame(on - 1 / FPS), t - on, V(0, -math.cos(dip), -math.sin(dip)))
        elif t < off:
            s = ground(t)
        else:
            u = (t - off) / T
            turn = key(u, (0, start), (.25, 1.22), (.5, 1.50), (.75, 1.85), (1, tilt)) - start
            s = airborne(rig, t, off, on, ground(off), entry, [(off, off + .45 * T, leaning)], m.rx(turn))
        return s

    frame.floor = over_water
    return frame, AWAY


ARM = ('upperarm', 'lowerarm', 'hand', 'thumb', 'index', 'middle', 'ring', 'pinky')


def arm_names(rig, side):
    return {k for k in rig.order if k.endswith('_' + side) and any(n in k for n in ARM)}


def dive_flat(rig, base, start, pace, off, on, phase):
    """A run into a full-length dive: off the right foot, flat out, down on the chest and thighs together,
    and sliding on. `start` is where the hips are at 0. Returns the pose at `t`, arms still the run's."""
    run = Runner()
    level(run.rig, base)
    RATE, GRIP = .9, 6.5

    def flat(lift, legs, eyes):
        p = Figure(rig, V(0, 0, .125), math.pi / 2 - lift, arch=-.10 - lift)
        p.gaze(0, eyes)
        for side, s in SIDES:
            p.limb(side, V(.07 * s, 1, -.05 + legs * .15), V(.02 * s, 1, .06 + legs * (1.2 if s > 0 else .8)), V(0, 1, -.15 + legs), V(0, -.1, -1))
            p.hand(side, p.j['upperarm_' + side] + V(.05 * s, -.52, 0), V(.8 * s, .2, -.3), V(0, -1, 0), V(0, 0, -1), .2)
        return p.frame()

    def strides(t):
        return run.at(phase + (t - off) * RATE, start - pace * t, pace / RATE, .04 * smooth((t - off + .3) / .3))

    LEAN = .95
    left = strides(off)
    fly = tipped(flat(.10, .05, .95), m.rx(-LEAN), V(0, 0, 0), V(0, 0, 0))
    down = flat(.06, .02, .80)
    far = mass(left['joints']).y - mass(down['joints']).y
    T = on - off
    hit = tipped(down, m.rx(0), V(0, 0, 0), V(0, far - pace * .94 * T, 0))

    def at(t):
        if t < off:
            return strides(t)
        k = t - on
        if k < 0:
            u = 1 + k / T
            turn = key(u, (0, 0), (.3, .28), (.65, .78), (1, LEAN))
            level_now = tipped(down, m.rx(-LEAN), V(0, 0, 0), V(0, 0, 0))
            return airborne(rig, t, off, on, left, hit, [(off, off + .55 * T, fly), (on - .35 * T, on, level_now)], m.rx(turn))
        # The legs whip up a little as the body stops falling, and the grass slows the slide.
        pose = flat(.06, .02 + .30 * bump(k, 0, .11, .42), .80)
        slid = min(k, pace / GRIP)
        return tipped(pose, m.rx(0), V(0, 0, 0), V(0, hit['joints']['pelvis'].y - pace * .94 * slid + GRIP * slid * slid / 2, 0))

    return at


def reached(rig, f, side, wrist, pole, along, palm, grip, w=1):
    """Pose `f` with one arm sent to `wrist`, by `w`."""
    p = m.Pose.__new__(m.Pose)
    p.rig, p.j = rig, dict(f['joints'])
    p.hand(side, wrist, pole, along, palm, grip)
    f['joints'] = blend_dirs(rig, f['joints'], p.j, w, arm_names(rig, side))


def try_dive(rig, base):
    """Rugby: the ball in two hands all the way, a dive for the corner, and the ball pressed down over the
    try line."""
    off, on, pace, R = .92, 1.40, 5.3, .09
    at = dive_flat(rig, base, 5.95, pace, off, on, .165)

    def frame(t):
        f = at(t)
        j = f['joints']
        chest = (j['upperarm_l'] + j['upperarm_r']) * .5
        c = chest + flow(t, (.3, V(0, -.27, -.23)), (off - .10, V(0, -.27, -.21)), (off + .10, V(0, -.42, -.05)), (off + .28, V(0, -.50, .02)), (on, V(0, -.50, -.10)), (3, V(0, -.50, -.10)))
        down = smooth((t - on + .10) / .11)
        c = V(c.x * (1 - down), c.y, max(R + .004, mix(c, V(c.x, c.y, R + .004), down).z))
        # Point up in the run, along the arms in the dive.
        d = flow(t, (.3, V(0, -.62, .78)), (off - .08, V(0, -.70, .70)), (off + .22, V(0, -1, .10)), (on, V(0, -1, 0)), (3, V(0, -1, 0))).unit()
        for side, s in SIDES:
            out = X * s
            reached(rig, f, side, c + out * (R + .054) - d * .050, V(1.1 * s, .3, .1 - .8 * (1 - down)), d + out * -.42, out * -1, 0)
        side = X
        f['propM'] = m.transform(m.matrix((side, d.cross(side), d)), c)
        return f

    return frame, AWAY


def layout_grab(rig, base):
    """Ultimate: the disc comes from behind, spinning, passes the runner's shoulder and sinks ahead. They
    dive flat out and take it by the rim just off the grass."""
    off, on, pace = .92, 1.40, 5.4
    grab = on - .07
    at = dive_flat(rig, base, 5.95, pace, off, on, .165)

    def arms(t, under=None):
        f = at(t)
        j = f['joints']
        sh = j['upperarm_r']
        w = smooth((t - off + .06) / .26)
        far = flow(t, (off, V(.02, -.40, .20)), (off + .30, V(.04, -.535, .06)), (grab, V(.05, -.54, .02)), (on + .06, V(.05, -.53, -.10)), (3, V(.05, -.53, -.10)))
        wrist = sh + far
        # The hand comes in level with the disc, from behind its rim, never down through it.
        if under is not None:
            wrist = mix(wrist, V(wrist.x, wrist.y, under), smooth((t - grab + .24) / .16))
        wrist = V(wrist.x, wrist.y, max(wrist.z, .055))
        reached(rig, f, 'r', wrist, V(-.6, .2, -.6), V(.05, -1, .06), V(-.31, .05, .95), .30, w)
        # The other arm goes out ahead and lower, to take the landing.
        sh = j['upperarm_l']
        low = sh + flow(t, (off, V(.10, -.36, -.10)), (off + .30, V(.17, -.44, -.14)), (on, V(.20, -.42, -.12)), (3, V(.20, -.42, -.12)))
        low = V(low.x, low.y, max(low.z, .045))
        reached(rig, f, 'l', low, V(.9, .2, .3), V(.05, -1, .02), V(0, .1, -1), .15, w)
        return f

    def held(f):
        j = f['joints']
        knuckle = j['middle_01_r']
        return knuckle + V(0, -.118, .020)

    mark = held(arms(grab))
    below = mark.z - arms(grab)['joints']['hand_r'].z
    # Faster than the runner until the end, when it floats and they catch it up. It keeps to the camera's
    # side of them, clear of the body.
    flown = lambda t: mark + flow(t, (.50, V(-.42, 7.7, 1.58)), (.60, V(-.41, 5.98, 1.57)), (.70, V(-.39, 4.62, 1.53)), (.80, V(-.34, 3.55, 1.45)),
                                  (.90, V(-.24, 2.68, 1.27)), (1.0, V(-.12, 1.94, .97)), (1.1, V(-.03, 1.32, .62)), (1.2, V(0, .74, .30)), (grab, V(0, 0, 0)))

    def frame(t):
        a = grab - t
        f = arms(t, flown(t).z - below if a > 0 else None)
        flat = m.mm(m.mm(m.rx(-.05), m.ry(-.30 - .15 * smooth(a / .5))), m.rz(6 * clamp(a, 0, .8)))
        c = held(f) if a <= 0 else flown(t)
        f['propM'] = m.transform(flat, c)
        return f

    return frame, AWAY


def poms(s):
    """A pom-pom in each fist, turning with the hand."""
    out = dict(s)
    for name, side in (('propM', 'r'), ('prop2M', 'l')):
        j = s['joints']
        wrist, knuckle = j['hand_' + side], j['middle_01_' + side]
        z = (knuckle - wrist).unit()
        x = j['index_01_' + side] - j['pinky_01_' + side]
        x = (x - z * x.dot(z)).unit()
        out[name] = m.transform(m.matrix((x, z.cross(x), z)), wrist + z * .085)
    return out


def toe_touch(rig, base):
    """Cheer: a toe-touch jump. High V, the arms circle down, and at the top both legs lift out to the
    hands with the toes pointed and the chest up. The feet land together."""
    land, off, on = 2.25, .98, 1.60
    into = INTO['toe_touch']

    def arms(t, side, s):
        way = flow(t, (.45, V(.50, -.12, .84)), (.60, V(.52, -.12, .82)), (.72, V(.80, -.30, .1)), (.84, V(.42, -.28, -.84)),
                   (off, V(.72, -.28, .30)), (1.2, V(.93, -.33, -.05)), (on, V(.50, -.32, -.78)), (1.9, V(.34, -.38, -.75)))
        return V(way.x * s, way.y, way.z), .522, V(0, -.3, -1)

    top = Figure(rig, V(0, 0, 0), .10, arch=-.05)
    top.gaze(0, .02)
    for side, s in SIDES:
        out = V(.90 * s, -.40, .17)
        # Toes pointed along the shin, with the knee and the laces up.
        top.limb(side, out + V(0, 0, .02), out, out, V(0, -.12, 1))
        top.hand(side, top.j['upperarm_' + side] + V(.93 * s, -.36, -.02).unit() * .526, V(.2 * s, .5, -.6), None, V(0, -.3, -1), .35)

    # On the way down the legs snap together under the hips, toes to the floor, before the feet take it.
    snap = Figure(rig, V(0, 0, 0), .10, arch=-.05)
    snap.gaze(0, .06)
    for side, s in SIDES:
        snap.limb(side, V(.02 * s, -.16, -1), V(.0, -.02, -1), V(.05 * s, -.55, -.85), V(0, -1, .5))
        way, reach, palm = arms(on - .06, side, s)
        snap.hand(side, snap.j['upperarm_' + side] + way.unit() * reach, V(.6 * s, .5, -.3), None, palm, .35)

    jump = leap(rig, base, into, land, off, on, dict(l=V(.065, -.14, 0), r=V(-.065, -.14, 0)), .82, arms,
                lambda side, s, goal: V(.065 * s, goal['ball_' + side].y, 0),
                [(off + .03, off + .27, top.frame()), (on - .21, on - .05, snap.frame())], lambda t: None)

    def frame(t):
        s = jump(t)
        if t > on + .12:
            s = settle(rig, s, base.at(into + t - land), smooth((t - on - .12) / .45),
                       dict(l=hop(t, 1.78, 1.98, .05), r=hop(t, 1.96, 2.18, .05)))
        return poms(s)

    return frame, land


def dummy(t):
    """The grappling dummy: where its thighs are held, and how far it has tipped onto its back. It stands
    until the shoulder meets it, goes back and up with the drive, and falls once the arms let go."""
    off, down = 1.34, 1.70
    held = V(-.118, .02, .47)
    hit, up, let = held, V(-.085, -.335, .70), V(-.05, -1.10, .125)
    if t <= off:
        at = flow(t, (1.06, hit), (1.15, V(-.118, -.09, .485)), (1.24, V(-.113, -.215, .58)), (off, up))
        lean = key(t, (1.05, 0), (1.15, .27), (1.24, .50), (off, .80))
    else:
        k, T = min(t, down) - off, down - off
        rise = (let.z - up.z + 4.905 * T * T) / T
        at = V(mix(up, let, k / T).x, mix(up, let, k / T).y, up.z + rise * k - 4.905 * k * k)
        lean = key(min(t, down), (off - .1, .50), (off, .80), (down, math.pi / 2))
        # It slides a hand's width on its back.
        slid = max(0, min(t, down + .16) - down)
        at = at + V(0, -(1.6 * slid - 5 * slid * slid), 0)
    turn = m.rx(lean)
    return turn, at, m.transform(turn, at - rotate(turn, Z * held.z))


def double_leg(rig, base):
    """Wrestling: a double-leg shot on a standing dummy. From a staggered stance the chest drops low and
    forward with the head up and to the outside, the lead leg steps deep, both arms close round the
    dummy's thighs, and the trail leg comes up outside and drives it back and off its feet."""
    land, KNEE = 2.25, 1.08
    start = dict(l=V(.20, 1.86, 0), r=V(-.17, 1.38, 0))
    deep = V(-.16, .80, 0)
    into = INTO['double_leg']

    def shooter(t):
        bent = key(t, (.5, .74), (.70, .84), (.88, 1.10), (KNEE, 1.20), (1.22, 1.06), (1.38, .78), (1.6, .40))
        root = flow(t, (.45, V(0, 1.66, .74)), (.60, V(0, 1.62, .71)), (.76, V(0, 1.44, .55)), (.92, V(.02, 1.06, .47)),
                    (KNEE, V(.05, .64, .45)), (1.20, V(.05, .42, .49)), (1.34, V(.03, .24, .57)), (1.6, V(0, .10, .60)))
        goal = base.at(into + t - land)['joints']
        up = V(goal['ball_l'].x, goal['ball_l'].y, 0)
        side_on = key(t, (.5, -.12), (.95, -.10), (1.3, .10), (1.6, 0))
        # The head goes to the outside of the dummy.
        aside = smooth((t - .86) / .18) * (1 - smooth((t - 1.36) / .2))

        def pose(z):
            p = Figure(rig, V(root.x, root.y, z), bent, hip_twist=side_on, chest_twist=side_on * .4, arch=-.10)
            p.gaze(side_on * .3 + .25 * aside, .10 + .15 * aside, HEAD * aside)
            # The lead foot: planted, a long low step, planted again, and up on its toes as the knee goes down.
            k = smooth((t - .72) / .24)
            heel = .30 * bump(t, .66, .76, .96) + 1.18 * smooth((t - .95) / .13)
            p.stand('r', mix(start['r'], deep, k) + Z * (.07 * math.sin(math.pi * k)), heel, -.12, V(-.12, -1, -.35))
            return p
        # The knee rests on the mat and goes no lower.
        z = root.z
        if .95 < t < 1.28:
            for _ in range(24):
                if pose(z).j['calf_r'].z >= .062:
                    break
                z += .006
            lo, hi = z - .006, z
            for _ in range(12) if z > root.z else ():
                mid = (lo + hi) / 2
                lo, hi = (lo, mid) if pose(mid).j['calf_r'].z >= .062 else (mid, hi)
            z = hi if z > root.z else z
        p = pose(z)
        # The trail leg pushes, then comes up and round to the outside, its foot just over the mat.
        off, on = .90, 1.26
        k = (t - off) / (on - off)
        push = .25 + .75 * smooth((t - .70) / .22)
        if k <= 0:
            p.stand('l', start['l'], push, .25, V(.2, -1, 0))
        else:
            q = clamp(k, 0, 1)
            at = flow(q, (0, start['l']), (.35, V(.34, 1.30, .05)), (.7, V(.44, .42, .05)), (1, up))
            p.stand('l', V(at.x, at.y, max(at.z, 0)), 1.0 - .72 * smooth(q / .45) - .28 * smooth((q - .6) / .4), .25 + .2 * math.sin(math.pi * q) - .05 * q, V(.55, -1, .1))
        chest = p.j['spine_05']
        turn, grip, _ = dummy(t)
        # Elbows in and hands open and apart in the stance, out wide at thigh height, then closed round
        # behind the thighs. They hold until the drive has it off its feet, and open to let it go.
        hold = smooth((t - .99) / .12) * (1 - smooth((t - 1.33) / .10))
        for side, s in SIDES:
            free = flow(t, (.5, chest + V(.20 * s, -.28, -.20)), (.76, chest + V(.24 * s, -.30, -.20)),
                        (.94, V(.30 * s, chest.y - .36, .50)), (1.05, V(-.10 + .27 * s, chest.y - .43, .50)),
                        (1.36, V(-.06 + .24 * s, chest.y - .47, chest.z - .12)), (1.6, chest + V(.10 * s, -.25, -.22)))
            behind = grip + rotate(turn, V(.15 * s, -BEHIND, -.03 * s))
            # They swing out round the legs on the way in and out.
            wrist = mix(free, behind, hold) + V((.08 if t < 1.2 else .20) * s * math.sin(math.pi * hold), 0, 0)
            p.hand(side, wrist, slerp(V(.45 * s, .75, -.6), V(1.0 * s, .1, -.15), smooth((t - .80) / .2) * (1 - smooth((t - 1.40) / .2))),
                   slerp(V(.10 * s, -1, .15), rotate(turn, V(-s, .10, 0)), hold),
                   slerp(V(-s, 0, -.25), rotate(turn, V(0, 1, 0)), hold), .12 + .4 * hold)
        return p.frame()

    def frame(t):
        s = shooter(t)
        if t >= 1.26:
            goal = base.at(into + t - land)
            # No rest on the knee: the trail leg drives at once, and the lead foot steps through beside it.
            s = settle(rig, s, goal, smooth((t - 1.36) / .42), dict(l=(1, 0), r=hop(t, 1.26, 1.66, .10)), 1)
        return {**s, 'propM': dummy(t)[2]}

    return frame, land


HEAD, BEHIND = .35, .13


def course_run(rig, base):
    """Running: a strong, relaxed stride over level grass, past the last flag and out of the picture."""
    run = Runner()
    level(run.rig, base)
    RATE, PACE, START = .82, 4.35, 4.72

    # The left foot is down from .52 to .63 s, where the high knees hand over (`run` in `OPENERS`).
    return lambda t: run.at(.379 + t * RATE, START - PACE * t, PACE / RATE, .05), AWAY


def double_leg_lift(rig, base):
    """The streak's wrestling: shoot under, arms round the thighs, hips under, and stand up with the dummy on the shoulder."""
    land, KNEE = 2.25, 1.0
    start = dict(l=V(.20, 1.32, 0), r=V(-.17, .88, 0))
    deep, close = V(-.16, .42, 0), V(.21, .86, 0)
    into = INTO['double_leg']
    HELD = .47

    def bag(t):
        """Where its thighs are, and its lean: over the shoulder is towards the athlete."""
        at = flow(t, (1.02, V(.10, .02, HELD)), (1.12, V(.10, .05, .56)), (1.28, V(.18, .09, .90)), (1.46, V(.25, .14, 1.29)), (1.62, V(.255, .15, 1.33)))
        lean = key(t, (1.0, 0), (1.12, .10), (1.28, -.40), (1.46, -1.02), (1.62, -1.10))
        turn = m.rx(lean)
        return turn, at, m.transform(turn, at - rotate(turn, Z * HELD))

    def shooter(t):
        bent = key(t, (.40, .92), (.55, .98), (.74, 1.12), (KNEE, 1.10), (1.16, .72), (1.34, .26), (1.52, -.10), (1.7, -.12))
        root = flow(t, (.40, V(0, 1.12, .60)), (.55, V(0, 1.12, .56)), (.72, V(-.01, .98, .50)), (.88, V(-.03, .76, .46)), (KNEE, V(-.05, .62, .47)),
                    (1.16, V(-.05, .55, .58)), (1.34, V(-.04, .54, .80)), (1.52, V(-.03, .58, .935)), (1.7, V(-.03, .58, .935)))
        p = Figure(rig, root, bent, hip_twist=key(t, (.5, -.12), (1.3, 0)), arch=-.10 - .10 * smooth((t - 1.2) / .3))
        aside = smooth((t - .84) / .16)
        p.gaze(-.12 * aside, key(t, (.5, .15), (1.0, .10), (1.5, -.12)), -.30 * aside)
        k = smooth((t - .58) / .26)
        p.stand('r', mix(start['r'], deep, k) + Z * (.07 * math.sin(math.pi * k)), .30 * bump(t, .52, .62, .82), -.10, V(-.14, -1, .05))
        q = clamp((t - .86) / .34, 0, 1)
        walk = mix(start['l'], close, smooth(q)) + Z * (.06 * math.sin(math.pi * q))
        p.stand('l', walk, .25 + .75 * smooth((t - .56) / .2) - .72 * smooth((t - 1.08) / .3), .20, V(.22, -1, .05))
        chest = p.j['spine_05']
        turn, grip, _ = bag(t)
        hold = smooth((t - .90) / .12)
        for side, s in SIDES:
            free = flow(t, (.5, chest + V(.20 * s, -.32, -.18)), (.72, chest + V(.26 * s, -.36, -.16)), (.90, V(.30 * s, chest.y - .40, .50)))
            behind = grip + rotate(turn, V(.13 * s, -.12, -.04 * s))
            wrist = mix(free, behind, hold) + V(.10 * s * math.sin(math.pi * hold), 0, 0)
            p.hand(side, wrist, slerp(V(.45 * s, .75, -.6), V(1.0 * s, .1, -.5), smooth((t - .74) / .2)),
                   slerp(V(.10 * s, -1, .15), rotate(turn, V(-s, .10, 0)), hold), slerp(V(-s, 0, -.25), rotate(turn, V(0, 1, 0)), hold), .12 + .4 * hold)
        return p.frame()

    def frame(t):
        s = shooter(min(t, 1.7))
        if t >= 1.8:
            s = settle(rig, s, base.at(into + t - land), smooth((t - 1.8) / .42), dict(l=hop(t, 1.8, 2.02, .1), r=hop(t, 2.0, 2.24, .1)))
        return {**s, 'propM': bag(min(t, 1.7))[2]}

    return frame, land


def front_crawl(rig, base):
    """The streak's swimming, freestyle at the surface: one long arm out in front while the other comes over, body rolling, six kicks a cycle."""
    CYCLE = 1.2

    def frame(t):
        f = (t / CYCLE) % 1
        roll = .52 * math.cos(2 * math.pi * (f - .80))
        p = Figure(rig, V(0, 0, 0), .06, arch=-.10)
        p.gaze(-.75 * roll, -.12)
        flat = m.rz(-roll)
        for side, s in SIDES:
            g = (f + (0 if s > 0 else .5)) % 1
            if g < .6:
                a = math.pi * smooth((g - .10) / .50) if g > .10 else 0
                off = V(-.05 * s - .08 * s * math.sin(a), -.42 * math.sin(a) - .02, .52 * math.cos(a) if a < math.pi / 2 else .46 * math.cos(a))
                pole, palm = V(.9 * s, -.1, .5), V(0, -1, -.6 * math.sin(a))
            else:
                b = (g - .6) / .4
                c = -math.cos(math.pi * smooth(b) * .5 + math.pi * b * .5)
                up = math.sin(math.pi * b)
                off = V(-.05 * s + .16 * s * up, -.02 + .17 * up, (.46 if c < 0 else .52) * c)
                pole, palm = V(.45 * s, 1, .1), V(0, -1, -.2)
            edge = clamp(min(abs(g - .6), g, 1 - g) / .07, 0, 1)
            pole = slerp(V(.8 * s, .35, .2), pole, smooth(edge))
            p.hand(side, p.j['upperarm_' + side] + rotate(flat, off), rotate(flat, pole), None, rotate(flat, palm), .08)
            k = 2 * math.pi * (3 * f + (0 if s > 0 else .5))
            hip, knee = .17 * math.sin(k), .10 + .16 * (1 + math.sin(k - 1.5))
            p.limb(side, V(-.04 * s, -math.sin(hip), -math.cos(hip)), V(-.02 * s, -math.sin(hip - knee), -math.cos(hip - knee)), V(0, -.12, -.99), V(0, -1, .15))
        s = p.frame()
        return tipped(s, m.mm(m.rx(math.pi / 2 - .05), m.rz(roll)), mass(s['joints']), V(0, -5, 2.955))

    frame.floor = over_water
    return frame, AWAY


POSED = {
    'course_run': (course_run, 'bodyweight_squat'),
    'roundhouse': (roundhouse, 'bodyweight_squat'),
    'back_tuck': (back_tuck, 'bodyweight_squat'),
    'toe_touch': (toe_touch, 'bodyweight_squat'),
    'block_dive': (block_dive, 'bodyweight_squat'),
    'double_leg': (double_leg, 'bodyweight_squat'),
    'try_dive': (try_dive, 'lunge'),
    'layout_grab': (layout_grab, 'lunge'),
    'block_start': (block_start, 'bodyweight_squat'),
    'gridiron_catch': (touchdown, 'bodyweight_squat'),
    'clean_and_jerk': (clean_and_jerk, 'bodyweight_squat'),
    'double_leg_lift': (double_leg_lift, 'bodyweight_squat'),
    'front_crawl': (front_crawl, 'bodyweight_squat'),
}


# The base motion's time at the landing, for the posed moves that settle in it. The others leave.
INTO = dict(clean_and_jerk=2.86, roundhouse=2.86, double_leg=2.86, back_tuck=2.86, toe_touch=2.86)


# ---------------------------------------------------------------- assembling and checking

def ready(f):
    return dict(joints=f['joints'], headR=f['headR'], footUpL=f['footUpL'], footUpR=f['footUpR'],
                propM=f.get('propM'), **({'prop2M': f['prop2M']} if f.get('prop2M') else {}))


DOWN = .0265   # a shoe's ball this low is on the floor
SPREAD = 9     # frames over which a correction fades in or out


def pin(rig, frames, land, floor=None):
    """Holds each foot still for as long as it is on the floor. From the landing on it stands where
    the base motion has it. `floor` is the ground's height along the run, where it isn't flat."""
    floor = floor or (lambda y: 0)
    land = round(land * FPS) if land else len(frames)
    for side, _ in SIDES:
        name = 'ball_' + side
        at = [f['joints'][name] for f in frames]
        runs, start = [], None
        for i in range(len(at) + 1):
            low = i < len(at) and at[i].z - floor(at[i].y) < DOWN
            if low and start is None:
                start = i
            elif not low and start is not None:
                runs.append((start, i - 1))
                start = None
        shift = [None] * len(at)
        for a, b in runs:
            still = at[land] if b >= land else sorted(range(a, b + 1), key=lambda i: at[i].z - floor(at[i].y))[0]
            still = still if isinstance(still, V) else at[still]
            for i in range(a, b + 1):
                shift[i] = V(still.x - at[i].x, still.y - at[i].y, 0) if i < land else V(0, 0, 0)
        known = [i for i, v in enumerate(shift) if v is not None]
        for i, v in enumerate(shift):
            if v is not None:
                continue
            a = max((k for k in known if k < i), default=None)
            b = min((k for k in known if k > i), default=None)
            none = V(0, 0, 0)
            if a is not None and b is not None and b - a <= 2 * SPREAD:
                shift[i] = mix(shift[a], shift[b], smooth((i - a) / (b - a)))
            else:
                after = shift[a] * (1 - smooth((i - a) / SPREAD)) if a is not None else none
                before = shift[b] * (1 - smooth((b - i) / SPREAD)) if b is not None else none
                shift[i] = after + before
        for f, d in zip(frames, shift):
            if d.length() < 1e-5:
                continue
            j = f['joints']
            step = floor(j[name].y + d.y) - floor(j[name].y)
            d += Z * (step if abs(step) < 1 else 0)   # not off the end of a deck
            hip, knee, foot = j['thigh_' + side], j['calf_' + side], j['foot_' + side]
            shoe = j[name] - foot
            knee, foot = m.ik(hip, foot + d, knee - hip, rig.length['calf_' + side], rig.length['foot_' + side])
            j['calf_' + side], j['foot_' + side], j[name] = knee, foot, foot + shoe
    return frames


def assemble(rig, frame, land, leaves):
    play = round((land + (AFTER if leaves else TAIL)) * FPS)
    frames = pin(rig, [ready(frame(i / FPS)) for i in range(play + 1)], None if leaves else land, getattr(frame, 'floor', None))
    last, first = frames[-1], frames[0]
    for i in range(1, CLOSE):
        w = smooth(i / CLOSE)
        body = blend_dirs(rig, last['joints'], first['joints'], w)
        shift = (first['joints']['pelvis'] - last['joints']['pelvis']) * w + Z * (.35 * math.sin(math.pi * w))
        f = dict(joints={k: q + shift for k, q in body.items()},
                 headR=ortho([mix(p, q, w) for p, q in zip(last['headR'], first['headR'])]),
                 footUpL=slerp(last['footUpL'], first['footUpL'], w), footUpR=slerp(last['footUpR'], first['footUpR'], w),
                 propM=None)
        for key in ('propM', 'prop2M'):
            if last.get(key):
                a, b = last[key], first[key]
                za, zb = slerp(column(a, 2), column(b, 2), w), slerp(column(a, 0), column(b, 0), w)
                x = (zb - za * zb.dot(za)).unit()
                f[key] = m.transform(m.matrix((x, za.cross(x), za)), mix(column(a, 3), column(b, 3), w))
        frames.append(f)
    frames.append(frames[0])
    return frames


ENCODE = """
import { writeFileSync } from 'node:fs'
import { base64Module, defaultPlan, encodeMotion, JOINT_ORDER, PARENT, norm, sub } from './scripts/exercise-figure/motion-codec.mjs'
import { base64ToBytes, decodeMotion, createFrameInputs, sampleMotion } from './lib/exerciseFigure/motion'
const [name, land, base, into, tol, after, water] = process.argv.slice(1)
const clip = JSON.parse(await Bun.stdin.text())
const { frames } = clip
const { bytes } = encodeMotion(clip, { tol: Number(tol), plan: defaultPlan(clip) })
const motion = decodeMotion(base64ToBytes(Buffer.from(bytes).toString('base64')))
const s = createFrameInputs(motion)
const fps = clip.consts.fps, end = Number(land) + Number(after)
let worst = [0, ''], prop = 0, sole = [Infinity, 0], jerk = [0, '', 0], slide = [0, '', 0], finite = true
const at = (m) => m.slice(0, 3).map((r) => r[3])
for (let i = 0; i <= Math.round(end * fps); i++) {
  sampleMotion(motion, i / fps, s)
  for (const j of JOINT_ORDER) { const e = 1000 * norm(sub(frames[i].joints[j], s.joints[j])); if (e > worst[0]) worst = [e, j]; finite &&= s.joints[j].every(Number.isFinite) }
  for (const k of ['propM', 'prop2M']) if (frames[i][k]) prop = Math.max(prop, 1000 * norm(sub(at(frames[i][k]), at(s[k]))))
  // Past the deck's edge a dive has no floor.
  const floor = (j) => !water || s.joints[j][1] > -.05
  for (const [ball, up] of [['ball_l', s.footUpL], ['ball_r', s.footUpR]].filter(([j]) => floor(j)).map(([j, up]) => [s.joints[j], up])) { const z = 1000 * (ball[2] - up[2] * .0075); if (z < sole[0]) sole = [z, i / fps] }
  if (i > 1) for (const j of ['pelvis', 'head', 'hand_l', 'hand_r', 'foot_l', 'foot_r', 'calf_l', 'calf_r', 'lowerarm_l', 'lowerarm_r']) {
    const a = frames[i - 2].joints[j], b = frames[i - 1].joints[j], c = frames[i].joints[j]
    const q = 100 * norm(a.map((v, k) => c[k] - 2 * b[k] + v)); if (q > jerk[0]) jerk = [q, j, i / fps]
    if (j.startsWith('foot')) { const n = j.replace('foot', 'ball'), p = frames[i - 1].joints[n], r = frames[i].joints[n]
      if (floor(n) && Math.max(p[2], r[2]) < .013) { const d = 100 * Math.hypot(r[0] - p[0], r[1] - p[1]); if (d > slide[0]) slide = [d, n, i / fps] } }
  }
}
let join = null
if (into) {
  const b = decodeMotion(base64ToBytes((await import('./assets/exercise-figure/' + base + '.wfm.ts')).default))
  sampleMotion(motion, Number(land), s); const q = sampleMotion(b, Number(into))
  join = Math.max(...JOINT_ORDER.map((j) => 1000 * norm(sub(s.joints[j], q.joints[j]))))
}
const r = (x) => typeof x === 'number' ? Math.round(x * 100) / 100 : x
console.log(name, JSON.stringify({ bytes: bytes.length, jointMm: worst.map(r), propMm: r(prop), lowestSoleMm: sole.map(r), accelCm: jerk.map(r), slideCmPerFrame: slide.map(r), joinMm: r(join) }))
if (!finite || worst[0] > 4 || sole[0] < -25) throw Error(name + ' failed its checks')
writeFileSync('assets/exercise-figure/' + name + '.wfm.ts', base64Module(name, bytes).replace('scripts/exercise-figure/encode-motion.mjs', 'scripts/exercise-figure/build-sport-payoffs.py'))
writeFileSync('assets/exercise-figure/' + name + '.wfm', bytes)
"""


# How far a joint may stray from the pose, in metres. The long moves need the looser fit for 15 KB.
TOL = dict(lacrosse_shot=.0014, slap_shot=.0014, field_hockey_hit=.0014, golf_drive=.003,
           cricket_drive=.0014, soccer_strike=.001, volleyball_spike=.0014, badminton_smash=.0025, gridiron_catch=.0023,
           clean_and_jerk=.0008, layout_grab=.0016, course_run=.0024, back_tuck=.0015, toe_touch=.0015)


def main():
    names = sys.argv[1:] or [*REELS, *POSED]
    if len(names) > 1:
        from concurrent.futures import ThreadPoolExecutor
        with ThreadPoolExecutor(4) as pool:
            list(pool.map(lambda n: subprocess.run([sys.executable, __file__, n], check=True), names))
        return
    bases = {}
    for name in names:
        spec = REELS.get(name)
        base_name = spec['base'] if spec else POSED[name][1]
        base = bases.get(base_name) or bases.setdefault(base_name, Base(base_name))
        if spec:
            reel = Reel(spec, base)
            frame, land, into = reel.frame, reel.land, spec.get('into')
            print(name, 'moved', [round(c, 3) for c in reel.move])
        else:
            frame, land = POSED[name][0](base.rig, base)
            into = INTO.get(name)
        rig = base.rig
        frames = assemble(rig, frame, land, into is None)
        camera = dict(right=(0, -1, 0), dir=(-1, 0, 0), up=(0, 0, 1), uc=0, zc=1.2, ortho=4, aspect=1)
        # The file only says "a ball-like prop": the player knows each sport's equipment.
        consts = dict(clip=name, fps=FPS, prop='medball' if frames[0]['propM'] else None, camera=camera)
        if 'prop2M' in frames[0]:
            consts['prop2'] = 'medball'
        subprocess.run(['bun', '-e', ENCODE, name, str(land), base_name, str(into or ''), str(TOL.get(name, .0008)), str(TAIL if into else AFTER),
                        'water' if getattr(frame, 'floor', None) is over_water else ''],
                       input=json.dumps(dict(name=name, consts=consts, frames=frames), allow_nan=False), text=True, cwd=REPO, check=True)


if __name__ == '__main__':
    main()
