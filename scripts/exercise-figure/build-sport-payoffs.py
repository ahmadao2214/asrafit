#!/usr/bin/env python3
"""Build the sport payoff motions (soccer_strike.wfm.ts and friends) on the shipped Manny skeleton.

    PAYOFF_SOURCE=/path/to/gallery python3 scripts/exercise-figure/build-sport-payoffs.py [clip ...]

Most sports are retargeted from the website's reels, which were posed on this skeleton at 60 Hz
(metres, z up, the target along +X). PAYOFF_SOURCE is the folder that holds them; it is only read.
`gridiron_catch` and `clean_and_jerk` are posed here: football's reel ends face down in a dive,
and weightlifting's has no clean.

What the retarget does to each reel:
  1. picks a window and turns it so the finish faces -Y, like every shipped motion;
  2. moves it so the foot that stays down at the finish stands where the base motion's does;
  3. rebuilds each bone at the base motion's length and solves the legs back to their contacts;
  4. settles onto the *moving* base motion, one foot step at a time, so the clip runs into the
     base with no hitch. From `land` seconds on it is that motion, for as long as the player blends;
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
CLOSE = 26     # frames of the way back to frame 0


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

    if name in ('soccer', 'baseball'):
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
    elif name == 'track':
        for joints in json.load(open('shots/final.json')):
            f = joints[0]
            out.append(dict(joints=f['joints'], footUpL=f['footUpL'], footUpR=f['footUpR'], headR=f['headR'], prop=None, ball=None))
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


class Reel:
    """One website reel, turned and moved to land in `base` at `land` seconds."""

    def __init__(self, spec, base):
        self.s, self.base = spec, base
        raw = json.loads(subprocess.check_output([sys.executable, __file__, '--dump', spec['source']], env={**os.environ, 'PAYOFF_SOURCE': str(SOURCE)}))
        self.first = spec.get('first', 0)
        self.turn = m.rz(spec['turn'])
        self.clock = curve(spec['clock'])
        self.land = spec['land']
        r = lambda q: rotate(self.turn, V(*q))
        self.raw = []
        for f in raw:
            g = dict(joints={k: r(q) for k, q in f['joints'].items()}, headR=m.mm(self.turn, [V(*q) for q in f['headR']]),
                     footUpL=r(f['footUpL']), footUpR=r(f['footUpR']))
            if f['prop']:
                g['prop'] = [r(q) for q in f['prop']]
            if f['ball']:
                g['ball'] = [r(f['ball'][k:k + 3]) for k in range(0, len(f['ball']), 3)]
                g['tick'] = f['ball'][0]
            self.raw.append(g)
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
        goal = self.base.at(self.goal(t)) if t > self.land - 1.2 else None
        ease = lambda a, b: smooth((t - a) / (b - a)) if goal else 0
        w = ease(*self.s['settle'])
        to = goal['joints'] if goal else src
        body = blend_dirs(rig, {**src, 'pelvis': mix(src['pelvis'], to['pelvis'], ease(*self.s.get('hips', self.s['settle'])))}, to, w)
        out = dict(joints=body, headR=ortho([mix(p, q, w) for p, q in zip(s['headR'], goal['headR'] if goal else s['headR'])]))
        for side, _ in SIDES:
            a, b, lift = self.s['feet'][side]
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
        if 'arms_up' in self.s:
            arms_up(self.base.rig, out, t, *self.s['arms_up'])
        place = self.s['ball'](self, t, out) if 'ball' in self.s else None
        if place:
            axes, at = place
            out['prop2M' if 'propM' in out else 'propM'] = m.transform(axes, at)
        return out


def arms_up(rig, f, t, a, b, c, d):
    """Both arms thrown up in a V as the runner crosses the line: up from a to b, down from c to d."""
    w = smooth((t - a) / (b - a)) * (1 - smooth((t - c) / (d - c)))
    if not w:
        return
    p = m.Pose.__new__(m.Pose)
    p.rig, p.j = rig, dict(f['joints'])
    for side, s in SIDES:
        along = V(s * .34, -.12, .93).unit()
        p.hand(side, p.j['upperarm_' + side] + V(s * .27, -.10, .45), V(s, .3, -.2), along, V(s * -.1, -1, 0), .45)
    names = {k for k in rig.order if any(q in k for q in ('upperarm', 'lowerarm', 'hand', 'thumb', 'index', 'middle', 'ring', 'pinky'))}
    f['joints'] = blend_dirs(rig, f['joints'], p.j, w, names)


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


QUARTER = -math.pi / 2
STEP = (0, 1, 0)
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
    'track_finish': dict(
        source='track', turn=QUARTER, base='lunge', into=2.0, land=2.25, hit=1.32,
        clock=((0, 14), (1.2, 86), (1.42, 97), (1.62, 104), (1.9, 109), (2.8, 111)), stay=('l', 1.66),
        settle=(1.62, 2.2), hips=(1.6, 2.15), feet=dict(l=(1.7, 2.0, 0), r=(1.68, 2.2, 0)), arms_up=(1.28, 1.5, 1.84, 2.2)),
}


# ---------------------------------------------------------------- the two posed here

def catch(rig, base):
    """Football: the dunk's two-foot takeoff under a high pass, both hands, tucked before landing."""
    squat = base.at(dunk.SQUAT_BOTTOM)
    land = 2.0
    grab = 1.36
    ball_at = {}

    def pose(t):
        frame, _, _ = dunk.dunk(rig, min(t, land), squat)
        if t >= land:
            f = base.at(dunk.SQUAT_BOTTOM + t - land)
            return f
        return frame

    def arms(t):
        f = pose(t)
        j = dict(f['joints'])
        if t >= land + .25:
            return f, None
        # Rebuild both arms from the shoulders: run, reach, take it, tuck it.
        p = m.Pose.__new__(m.Pose)
        p.rig, p.j = rig, j
        up = lambda *keys: flow(t, *keys)
        pump = math.sin(math.tau * (t + .02) / .92)
        run = 1 - smooth((t - .55) / .2)
        for side, s in SIDES:
            swing = s * pump
            free = V(.10 * s, -.10 - .24 * swing, -.36 + .10 * abs(swing))
            reach = up((.55, V(.10 * s, .10, -.42)), (.74, V(.16 * s, .26, -.42)), (dunk.TAKEOFF, V(.10 * s, -.30, .16)),
                       (1.14, V(.02 * s, -.22, .45)), (grab, V(-.014 * s, -.20, .485)), (1.5, V(-.05 * s, -.30, .30)),
                       (1.66, V(-.06 * s, -.27, -.14)), (1.82, V(-.05 * s if s > 0 else .02, -.24, -.24)), (land, V(-.05 * s if s > 0 else .02, -.24, -.24)))
            wrist = j['upperarm_' + side] + mix(reach, free, run)
            along = up((.55, V(0, -.8, -.5)), (.74, V(0, .4, -.9)), (dunk.TAKEOFF, V(0, -.5, .85)), (1.14, V(-.05 * s, -.35, .94)),
                       (grab, V(-.10 * s, -.22, .97)), (1.5, V(-.25 * s, -.7, .7)), (1.66, V(-.62 * s, -.75, .25)), (land, V(-.75 * s, -.62, .2))).unit()
            palm = up((.55, V(-s, 0, 0)), (dunk.TAKEOFF, V(-.8 * s, -.6, 0)), (grab, V(-.62 * s, -.78, 0)), (1.5, V(-.6 * s, -.2, .5)),
                      (1.66, V(-.3 * s, .75, .3)), (land, V(-.2 * s, .95, .1))).unit()
            pole = up((.55, V(.4 * s, 1, -.3)), (dunk.TAKEOFF, V(.9 * s, -.1, -.6)), (grab, V(.9 * s, -.5, -.2)), (1.66, V(.75 * s, .3, -.8)), (land, V(.6 * s, .3, -.9)))
            m.Pose.hand(p, side, wrist, pole, along, palm, .34)
        out = dict(f, joints=j)
        return out, p

    def held(f, t):
        j = f['joints']
        mid = (j['middle_01_l'] + j['middle_01_r']) * .5
        w = smooth((t - 1.46) / .2)
        # Between the palms overhead, then high against the chest, on the forearms.
        over = mid + V(0, -.02, .03)
        chest = (j['hand_l'] + j['hand_r'] + j['middle_01_l'] + j['middle_01_r']) * .25 + V(0, .085, .085)
        return mix(over, chest, w)

    marks = arms(grab)[0]
    mark = held(marks, grab)

    def frame(t):
        f, p = arms(t)
        if p is None:
            f = base.at(dunk.SQUAT_BOTTOM + t - land)
        if t > 1.80:
            # Arms settle onto the base while the ball is hugged in.
            goal = base.at(dunk.SQUAT_BOTTOM + t - land)
            w = smooth((t - 1.80) / .2)
            names = {k for k in rig.order if any(q in k for q in ('arm', 'hand', 'thumb', 'index', 'middle', 'ring', 'pinky'))}
            f = dict(f, joints=blend_dirs(rig, f['joints'], goal['joints'], w, names))
        if t < grab:
            a = grab - t
            c = mark + V(0, -3.4 * a, .9 * a - .5 * 4 * a * a)
            d = V(0, -3.4, .9 - 4 * a).unit() * -1
        else:
            c = held(f, t)
            d = V(0, 1, -.15).unit()
        w = smooth((t - 1.44) / .26)
        d = slerp(d, V(1, -.12, .22).unit(), w)
        side = (Z - d * Z.dot(d)).unit()
        c = V(c.x, max(-5.5, c.y), max(.2, c.z))
        f['propM'] = m.transform(m.matrix((side.cross(d), side, d)), c)
        return f

    return frame, land


def clean_and_jerk(rig, base):
    """Weightlifting: off the floor, caught in the rack, dip, drive, split under a locked bar."""
    land, into = 2.25, 2.86
    WIDTH, R = .335, .193
    # Bar centre by time: a plate's radius off the floor, close to the shins, thighs and chest.
    bar_y = ((0, -.115), (.12, -.115), (.36, -.075), (.52, -.13), (.62, -.20), (.74, -.215), (.90, -.215), (1.06, -.205), (1.20, -.17), (1.32, -.05), (1.42, -.015), (2.0, -.02), (2.25, -.02), (2.7, -.02))
    hips = ((0, .452), (.12, .457), (.36, .70), (.52, .955), (.60, .93), (.76, .70), (.94, .925), (1.04, .925), (1.14, .82), (1.24, .96), (1.40, .775), (1.72, .785), (2.02, .93), (2.25, .95))
    lean = ((0, .92), (.12, .92), (.36, .80), (.50, .02), (.58, -.08), (.76, .14), (.94, .03), (1.14, .05), (1.24, -.03), (1.40, .02), (2.25, .03))
    back = ((0, .20), (.12, .20), (.36, .20), (.52, -.01), (.76, .06), (.94, -.01), (1.14, .01), (1.40, -.01), (2.25, 0))
    num = lambda t, keys: flow(t, *((a, V(b, 0, 0)) for a, b in keys)).x
    rack = V(0, -.205, .035)

    def bar(t, p):
        shoulders = (p.j['upperarm_l'] + p.j['upperarm_r']) * .5
        floor = V(0, -.115, R)
        low = V(0, num(t, bar_y), num(t, ((0, R), (.12, R), (.36, .53), (.52, 1.02), (.62, 1.23), (.70, 1.27), (.80, 1.2))))
        racked = shoulders + rack
        over = shoulders + V(0, .015, .575)
        a = mix(low, racked, smooth((t - .56) / .16))
        return mix(a, over, smooth((t - 1.18) / .2)) if t > .1 else mix(floor, low, 1)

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
            pole = flow(t, (.52, V(s * .9, .55, 0)), (.60, V(s, .1, -.35)), (.70, V(s * .75, -.7, -.45)), (.82, V(s * .1, -1, -.15)),
                        (1.02, V(s * .1, -1, -.25)), (1.18, V(s * .1, -1, -.7)), (1.28, V(s * .8, -.6, -.7)),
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
    """Track sprints: into the blocks, set, out low, two driving steps, then a jump stop."""
    land, into, gun = 2.25, 2.2, .92
    goal_at = lambda t: base.at(into + t - land)
    # Shoe positions under the ankle: in the blocks, each step, and the stop.
    L0, R0 = V(.10, 2.68, .05), V(-.10, 3.06, .07)
    R1, L1 = V(-.10, 1.62, .004), V(.10, .78, .004)
    num = lambda t, *keys: flow(t, *((a, V(b, 0, 0)) for a, b in keys)).x

    def foot(t, side, goal):
        ft, ball = goal['foot_' + side], goal['ball_' + side]
        end = V(ft.x, ft.y, .004)
        if side == 'l':
            if t < 1.18:
                return L0, num(t, (0, .62), (gun, .62), (1.18, 1.05))
            if t < 1.62:
                return m.step(t, 1.18, 1.56, L0, L1, .20), num(t, (1.18, 1.05), (1.34, .95), (1.54, .30), (1.62, .22))
            if t < 1.80:
                return L1, num(t, (1.62, .22), (1.70, .35), (1.80, .85))
            return m.step(t, 1.80, 2.04, L1, end, .13), num(t, (1.80, .85), (2.0, .1), (2.06, 0))
        if t < 1.0:
            return R0, num(t, (0, .72), (gun, .72), (1.0, .95))
        if t < 1.36:
            return m.step(t, 1.0, 1.32, R0, R1, .17), num(t, (1.0, .95), (1.14, .9), (1.30, .35), (1.36, .30))
        if t < 1.56:
            return R1, num(t, (1.36, .30), (1.44, .40), (1.56, .95))
        return m.step(t, 1.56, 2.02, R1, end, .24), num(t, (1.56, .95), (1.78, .6), (1.98, .1), (2.04, 0))

    def frame(t):
        goal = goal_at(t)
        gj = goal['joints']
        if t >= land:
            return goal
        w = smooth((t - 1.98) / (land - 1.98))
        end = gj['pelvis']
        pel = V(0, num(t, (0, 2.86), (.45, 2.92), (.62, 2.86), (gun, 2.84), (1.0, 2.76), (1.18, 2.36), (1.34, 1.90), (1.56, 1.22), (1.80, .56), (2.02, .20), (land, end.y)),
                num(t, (0, .74), (.40, .64), (.66, .79), (gun, .79), (1.18, .87), (1.36, .83), (1.56, .90), (1.70, .86), (1.82, .88), (2.04, .74), (land, end.z)))
        lean = num(t, (0, .75), (.40, 1.70), (.66, 1.95), (gun, 1.95), (1.18, 1.04), (1.36, .82), (1.56, .62), (1.80, .36), (2.04, .42), (land, .5))
        look = num(t, (0, .5), (.45, 1.15), (gun, 1.2), (1.2, .7), (1.56, .3), (land, .1))
        twist = .16 * math.sin(math.pi * clamp((t - 1.0) / .33, 0, 1)) - .16 * math.sin(math.pi * clamp((t - 1.36) / .3, 0, 1))
        p = m.Pose(rig, pel, lean, look=look, chest_twist=twist, arch=.02)
        for side, s in SIDES:
            at, toes = foot(t, side, gj)
            ft, ball = gj['foot_' + side], gj['ball_' + side]
            yaw = abs(math.atan2(ball.x - ft.x, -(ball.y - ft.y))) * smooth((t - 1.9) / .14) + .04
            m.jump_sole(p, side, at, toes, yaw)
        # Fingertips on the track, just behind the line, until the gun. Then each arm drives against its own leg.
        up = smooth((t - gun) / .1)
        for side, s in SIDES:
            sh = p.j['upperarm_' + side]
            ground = V(s * .22, 2.30, .133)
            # +1: the hand is in front of the face. -1: behind the hip.
            swing = num(t, (gun, 0), (1.16, -s), (1.38, -s * .9), (1.60, s), (1.80, s * .7), (2.02, 0))
            front, rear = V(-.06 * s, -.34, -.02), V(.10 * s, .24, -.38)
            free = sh + mix(rear, front, .5 + .5 * swing)
            reach = 1 - smooth((t + .0) / .42) if t < .42 else 0
            wrist = mix(mix(ground, sh + V(.10 * s, -.22, -.38), reach), free, up)
            pole = mix(V(s * .9, .5, .1), V(s * .45, 1, -.5), up)
            along = slerp(V(s * .12, -.28, -1), mix(V(-.1 * s, .1, -1), V(-.1 * s, -.55, .85), .5 + .5 * swing), up)
            palm = slerp(V(0, .9, -.3), V(-s, 0, 0), up)
            p.hand(side, wrist, pole, along, palm, mix(V(.55, 0, 0), V(.45, 0, 0), up).x)
        f = p.frame()
        joints = blend_dirs(rig, f['joints'], gj, w)
        out = dict(f, joints=joints, headR=ortho([mix(a, b, w) for a, b in zip(f['headR'], goal['headR'])]))
        for side, _ in SIDES:
            # Turning each bone moves the feet a little: put the legs back on them.
            k = 'footUp' + side.upper()
            out[k] = slerp(f[k], goal[k], w)
            shoe = slerp(f['joints']['ball_' + side] - f['joints']['foot_' + side], gj['ball_' + side] - gj['foot_' + side], w) * rig.length['ball_' + side]
            ball = mix(f['joints']['ball_' + side], gj['ball_' + side], w)
            knee, ankle = m.ik(joints['thigh_' + side], ball - shoe, joints['calf_' + side] - joints['thigh_' + side], rig.length['calf_' + side], rig.length['foot_' + side])
            joints['calf_' + side], joints['foot_' + side], joints['ball_' + side] = knee, ankle, ankle + shoe
        return out

    return frame, land


POSED = {
    'block_start': (block_start, 'bodyweight_squat'),
    'gridiron_catch': (catch, 'bodyweight_squat'),
    'clean_and_jerk': (clean_and_jerk, 'bodyweight_squat'),
}


# ---------------------------------------------------------------- assembling and checking

def ready(f):
    return dict(joints=f['joints'], headR=f['headR'], footUpL=f['footUpL'], footUpR=f['footUpR'],
                propM=f.get('propM'), **({'prop2M': f['prop2M']} if f.get('prop2M') else {}))


DOWN = .0265   # a shoe's ball this low is on the floor
SPREAD = 9     # frames over which a correction fades in or out


def pin(rig, frames, land):
    """Holds each foot still for as long as it is on the floor. From the landing on it stands where
    the base motion has it."""
    land = round(land * FPS)
    for side, _ in SIDES:
        name = 'ball_' + side
        at = [f['joints'][name] for f in frames]
        runs, start = [], None
        for i in range(len(at) + 1):
            low = i < len(at) and at[i].z < DOWN
            if low and start is None:
                start = i
            elif not low and start is not None:
                runs.append((start, i - 1))
                start = None
        shift = [None] * len(at)
        for a, b in runs:
            still = at[land] if b >= land else sorted(range(a, b + 1), key=lambda i: at[i].z)[0]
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
            hip, knee, foot = j['thigh_' + side], j['calf_' + side], j['foot_' + side]
            shoe = j[name] - foot
            knee, foot = m.ik(hip, foot + d, knee - hip, rig.length['calf_' + side], rig.length['foot_' + side])
            j['calf_' + side], j['foot_' + side], j[name] = knee, foot, foot + shoe
    return frames


def assemble(rig, frame, land):
    play = round((land + TAIL) * FPS)
    frames = pin(rig, [ready(frame(i / FPS)) for i in range(play + 1)], land)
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
const [name, land, base, into, tol] = process.argv.slice(1)
const clip = JSON.parse(await Bun.stdin.text())
const { frames } = clip
const { bytes } = encodeMotion(clip, { tol: Number(tol), plan: defaultPlan(clip) })
const motion = decodeMotion(base64ToBytes(Buffer.from(bytes).toString('base64')))
const s = createFrameInputs(motion)
const fps = clip.consts.fps, end = Number(land) + .45
let worst = [0, ''], prop = 0, sole = [Infinity, 0], jerk = [0, '', 0], slide = [0, '', 0], finite = true
const at = (m) => m.slice(0, 3).map((r) => r[3])
for (let i = 0; i <= Math.round(end * fps); i++) {
  sampleMotion(motion, i / fps, s)
  for (const j of JOINT_ORDER) { const e = 1000 * norm(sub(frames[i].joints[j], s.joints[j])); if (e > worst[0]) worst = [e, j]; finite &&= s.joints[j].every(Number.isFinite) }
  for (const k of ['propM', 'prop2M']) if (frames[i][k]) prop = Math.max(prop, 1000 * norm(sub(at(frames[i][k]), at(s[k]))))
  for (const [ball, up] of [[s.joints.ball_l, s.footUpL], [s.joints.ball_r, s.footUpR]]) { const z = 1000 * (ball[2] - up[2] * .0075); if (z < sole[0]) sole = [z, i / fps] }
  if (i > 1) for (const j of ['pelvis', 'head', 'hand_l', 'hand_r', 'foot_l', 'foot_r', 'calf_l', 'calf_r', 'lowerarm_l', 'lowerarm_r']) {
    const a = frames[i - 2].joints[j], b = frames[i - 1].joints[j], c = frames[i].joints[j]
    const q = 100 * norm(a.map((v, k) => c[k] - 2 * b[k] + v)); if (q > jerk[0]) jerk = [q, j, i / fps]
    if (j.startsWith('foot')) { const n = j.replace('foot', 'ball'), p = frames[i - 1].joints[n], r = frames[i].joints[n]
      if (Math.max(p[2], r[2]) < .013) { const d = 100 * Math.hypot(r[0] - p[0], r[1] - p[1]); if (d > slide[0]) slide = [d, n, i / fps] } }
  }
}
const b = decodeMotion(base64ToBytes((await import('./assets/exercise-figure/' + base + '.wfm.ts')).default))
sampleMotion(motion, Number(land), s); const q = sampleMotion(b, Number(into))
const join = Math.max(...JOINT_ORDER.map((j) => 1000 * norm(sub(s.joints[j], q.joints[j]))))
const r = (x) => typeof x === 'number' ? Math.round(x * 100) / 100 : x
console.log(name, JSON.stringify({ bytes: bytes.length, jointMm: worst.map(r), propMm: r(prop), lowestSoleMm: sole.map(r), accelCm: jerk.map(r), slideCmPerFrame: slide.map(r), joinMm: r(join) }))
if (!finite || worst[0] > 4 || sole[0] < -25) throw Error(name + ' failed its checks')
writeFileSync('assets/exercise-figure/' + name + '.wfm.ts', base64Module(name, bytes).replace('scripts/exercise-figure/encode-motion.mjs', 'scripts/exercise-figure/build-sport-payoffs.py'))
writeFileSync('assets/exercise-figure/' + name + '.wfm', bytes)
"""


# How far a joint may stray from the pose, in metres. The long moves need the looser fit for 15 KB.
TOL = dict(soccer_strike=.001, volleyball_spike=.0014, badminton_smash=.0025, gridiron_catch=.0023, clean_and_jerk=.0008)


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
            frame, land, into = reel.frame, spec['land'], spec['into']
            print(name, 'moved', [round(c, 3) for c in reel.move])
        else:
            frame, land = POSED[name][0](base.rig, base)
            into = {'gridiron_catch': dunk.SQUAT_BOTTOM, 'clean_and_jerk': 2.86, 'block_start': 2.2}[name]
        frames = assemble(base.rig, frame, land)
        camera = dict(right=(0, -1, 0), dir=(-1, 0, 0), up=(0, 0, 1), uc=0, zc=1.2, ortho=4, aspect=1)
        # The file only says "a ball-like prop": the player knows each sport's equipment.
        consts = dict(clip=name, fps=FPS, prop='medball' if frames[0]['propM'] else None, camera=camera)
        if 'prop2M' in frames[0]:
            consts['prop2'] = 'medball'
        subprocess.run(['bun', '-e', ENCODE, name, str(land), base_name, str(into), str(TOL.get(name, .0008))],
                       input=json.dumps(dict(name=name, consts=consts, frames=frames), allow_nan=False), text=True, cwd=REPO, check=True)


if __name__ == '__main__':
    main()
