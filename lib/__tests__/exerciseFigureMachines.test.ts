import { MOTION_BASE64 } from '../../assets/exercise-figure'
import machines from '../../scripts/exercise-figure/manifest-machines.json'
import {
  BONE_CRANK,
  BONE_ENV,
  BONE_PROP,
  BONE_PROP2,
  equipment,
} from '../exerciseFigure/chalk/apparatus'
import { crankMatrix, pedalUnder } from '../exerciseFigure/chalk/crank'
import { narrow } from '../exerciseFigure/chalk/female'
import { meshesForClip } from '../exerciseFigure/chalk/meshes'
import { createChalkPlayer } from '../exerciseFigure/chalk/player'
import { PONYTAIL_POINTS } from '../exerciseFigure/chalk/ponytail'
import {
  add,
  apply,
  BONE_FLOATS,
  cross,
  dot,
  len,
  mix,
  mul,
  REST,
  sub,
  unit,
} from '../exerciseFigure/chalk/pose'
import { SCENE_CRANK, SCENE_TAIL } from '../exerciseFigure/chalk/renderer'
import { VERTEX_BYTES, VERTEX_FLOATS } from '../exerciseFigure/chalk/sculpt'
import { figureClipForSlug } from '../exerciseFigure/clips'
import {
  base64ToBytes,
  createFrameInputs,
  decodeMotion,
  JOINT_NAMES,
  sampleMotion,
} from '../exerciseFigure/motion'
import {
  AIR_BIKE,
  AIR_BIKE_ARM,
  ROWER,
  ROWER_HANDLE,
  ROWER_SEAT,
  SKI_ERG,
  SKI_HANDLE,
  TRAINER,
  WEDGE_RIG,
} from '../exerciseFigure/rig/constants'
import type { Athlete } from '../exerciseFigure/athlete'
import type { ClipConsts, FrameInputs, Vec3 } from '../exerciseFigure/types'

// The scripted machine demos (#497), measured from the shipped bytes against the technique checklist
// in docs/exercise-figure/machine-demos-spec.md. Each check has a name; the second half breaks the
// motion on purpose until every check has failed at least once, and expects the name back.
//
// Metres, z up. The athlete faces -y, and +x is their left.

const SIDES = ['l', 'r'] as const
const ATHLETES: Athlete[] = ['standard', 'female']
const DEG = 180 / Math.PI

type Joints = Record<string, Vec3>
type Matrix = number[][]
interface Sample {
  phase: number
  j: Joints
  up: Record<'l' | 'r', Vec3>
  prop: Matrix
  prop2: Matrix
}

/** The drawn joints around one loop, at twice the clip's frame rate. */
function samples(clip: string, athlete: Athlete): { consts: ClipConsts; loop: Sample[] } {
  const motion = decodeMotion(base64ToBytes(MOTION_BASE64[clip]))
  const steps = motion.loopFrames * 2
  const loop = Array.from({ length: steps }, (_, i) => {
    const f = createFrameInputs(motion)
    sampleMotion(motion, i / (2 * motion.consts.fps), f)
    if (athlete === 'female') narrow(f.joints)
    return {
      phase: i / steps,
      j: f.joints,
      up: { l: f.footUpL, r: f.footUpR },
      prop: f.propM!,
      prop2: f.prop2M!,
    }
  })
  return { consts: motion.consts, loop }
}

const at = (m: Matrix, p: Vec3): Vec3 =>
  [0, 1, 2].map((r) => m[r][0] * p[0] + m[r][1] * p[1] + m[r][2] * p[2] + m[r][3]) as Vec3
const angle = (a: Vec3, b: Vec3, c: Vec3) =>
  Math.acos(Math.max(-1, Math.min(1, dot(unit(sub(a, b)), unit(sub(c, b)))))) * DEG
const elbow = (j: Joints, s: string) =>
  angle(j['upperarm_' + s], j['lowerarm_' + s], j['hand_' + s])
const knee = (j: Joints, s: string) => angle(j['thigh_' + s], j['calf_' + s], j['foot_' + s])
const hips = (j: Joints) => mix(j.thigh_l, j.thigh_r, 0.5)
/** Degrees the hip-to-shoulder line leans forward of upright. */
function lean(j: Joints) {
  const d = sub(mix(j.upperarm_l, j.upperarm_r, 0.5), hips(j))
  return Math.atan2(-d[1], d[2]) * DEG
}

/** Where the middle of a held bar sits in the closed fist: past the wrist, and out of the palm. */
const FIST = { along: 0.075, palm: 0.03 }
function fist(j: Joints, s: 'l' | 'r'): Vec3 {
  const wrist = j['hand_' + s]
  const along = unit(sub(mix(j['middle_01_' + s], j['ring_01_' + s], 0.5), wrist))
  const across = sub(j['index_01_' + s], j['pinky_01_' + s])
  const palm = mul(unit(cross(along, across)), s === 'l' ? 1 : -1)
  return add(wrist, add(mul(along, FIST.along), mul(palm, FIST.palm)))
}

// --------------------------------------------------------------------------- the drawn body's size

type Bead = { from: string; to: string; t: number; r: number }
const LIMBS = {
  arm: { parts: [7], bones: ['upperarm', 'lowerarm', 'hand'] },
  leg: { parts: [4], bones: ['thigh', 'calf', 'foot'] },
}

/** A limb as spheres on its bones, each as wide as the drawn skin is there. */
function beads(limb: keyof typeof LIMBS, side: 'l' | 'r', athlete: Athlete): Bead[] {
  const { v } = meshesForClip({ prop: null } as ClipConsts, athlete)[0]
  const bytes = new Uint8Array(v.buffer, v.byteOffset, v.byteLength)
  const { parts, bones } = LIMBS[limb]
  const out: Bead[] = []
  const SLICES = 10
  for (let b = 0; b + 1 < bones.length; b++) {
    const [from, to] = [bones[b] + '_' + side, bones[b + 1] + '_' + side]
    const [a, c] = [REST[from], REST[to]]
    const r = Array.from({ length: SLICES + 1 }, () => 0)
    for (let k = 0; k < v.length / VERTEX_FLOATS; k++) {
      if (!parts.includes(bytes[k * VERTEX_BYTES + 35])) continue
      const [x, y, z] = v.subarray(k * VERTEX_FLOATS, k * VERTEX_FLOATS + 3)
      if (Math.sign(x) !== (side === 'l' ? 1 : -1)) continue
      const slice = Math.round(((a[2] - z) / (a[2] - c[2])) * SLICES)
      if (slice < 0 || slice > SLICES) continue
      r[slice] = Math.max(r[slice], Math.hypot(x - a[0], y - a[1]))
    }
    r.forEach((radius, i) => {
      // The seat and shoulder rings bulge far off the bone. They never meet the other limb.
      if (radius > 0 && !(b === 0 && i < 2)) out.push({ from, to, t: i / SLICES, r: radius })
    })
  }
  return out
}

const BODY = Object.fromEntries(
  ATHLETES.map((athlete) => [
    athlete,
    {
      arms: SIDES.flatMap((s) => beads('arm', s, athlete)),
      legs: SIDES.flatMap((s) => beads('leg', s, athlete)),
    },
  ])
) as Record<Athlete, { arms: Bead[]; legs: Bead[] }>
const spheres = (list: Bead[], j: Joints) =>
  list.map(({ from, to, t, r }) => ({ c: mix(j[from], j[to], t), r }))

function toSegment(p: Vec3, a: Vec3, b: Vec3) {
  const d = sub(b, a)
  const t = Math.max(0, Math.min(1, dot(sub(p, a), d) / dot(d, d)))
  return len(sub(p, add(a, mul(d, t))))
}

/** The drawn chest and belly within 10 cm of the middle, at every sample of the loop. */
function trunkSkin(clip: string, athlete: Athlete, steps: number): Vec3[][] {
  const player = createChalkPlayer(clip, MOTION_BASE64[clip], { athlete })
  const { v } = meshesForClip(player.motion.consts, athlete)[0]
  const bytes = new Uint8Array(v.buffer, v.byteOffset, v.byteLength)
  return Array.from({ length: steps }, (_, i) => {
    const block = player.packed((i / steps) * player.period)
    const skin: Vec3[] = []
    for (let k = 0; k < v.length / VERTEX_FLOATS; k++) {
      const o = k * VERTEX_BYTES
      if (bytes[o + 35] !== 3) continue
      const [x, y, z] = v.subarray(k * VERTEX_FLOATS, k * VERTEX_FLOATS + 3)
      const rest: Vec3 = [x, y, z]
      const w = bytes[o + 34] / 255
      const q = mix(apply(block, bytes[o + 32], rest), apply(block, bytes[o + 33], rest), w)
      if (Math.abs(q[0]) < 0.1) skin.push(q)
    }
    return skin
  })
}
const TRUNK = Object.fromEntries(
  ATHLETES.map((athlete) => [
    athlete,
    trunkSkin('rower', athlete, samples('rower', athlete).loop.length),
  ])
) as Record<Athlete, Vec3[][]>

/**
 * How far a level bar's centre is in front of the drawn trunk at its own height, square to the
 * spine. Negative once it has gone in, however deep.
 */
function inFront(skin: Vec3[], bar: Vec3, spine: Vec3) {
  const forward: Vec3 = [0, -spine[2], spine[1]]
  let gap = Infinity
  for (const p of skin) {
    const d = sub(bar, p)
    if (Math.abs(dot(d, spine)) < 0.03) gap = Math.min(gap, dot(d, forward))
  }
  return gap
}
const spineOf = (j: Joints) => unit(sub(mix(j.upperarm_l, j.upperarm_r, 0.5), hips(j)))

// ------------------------------------------------------------------------------------ the checks

/** Collects the names of failed checks, with the first bad value, and of every check that ran. */
function report(ran?: Set<string>) {
  const failed: Record<string, string> = {}
  const need = (name: string, ok: boolean, detail: number | string) => {
    ran?.add(name)
    if (!ok && !(name in failed))
      failed[name] = typeof detail === 'number' ? detail.toFixed(4) : detail
  }
  return { failed, need }
}

/** What holds for a body on any machine, at one sample. */
function checkBody(need: ReturnType<typeof report>['need'], { j }: Sample) {
  for (const [name, p] of Object.entries(j)) need('above the floor', p[2] > 0, name)
  for (const s of SIDES) {
    need('elbows never lock', elbow(j, s) <= 175, elbow(j, s))
    need('knees never lock', knee(j, s) <= 175, knee(j, s))
    const bend = (a: string, b: string, c: string) => {
      const line = sub(j[c + s], j[a + s])
      const d = sub(j[b + s], j[a + s])
      return sub(d, mul(line, dot(d, line) / dot(line, line)))
    }
    // An elbow folds the forearm forward of the upper arm. Knees fold up and forward.
    const [upper, fore] = [
      sub(j['lowerarm_' + s], j['upperarm_' + s]),
      sub(j['hand_' + s], j['lowerarm_' + s]),
    ]
    need('elbows bend the right way', cross(upper, fore)[0] < 0, s)
    need('knees bend the right way', dot(bend('thigh_', 'calf_', 'foot_'), [0, -0.35, 1]) > 0, s)
  }
}

const ROWER_GRIP_X = 0.21

function checkRower(consts: ClipConsts, loop: Sample[], athlete: Athlete, ran?: Set<string>) {
  const { failed, need } = report(ran)
  const [seatTop, ballForward, ballZ, footX] = consts.envDims!
  const plateUp: Vec3 = [0, Math.sin(ROWER.plateAngle), Math.cos(ROWER.plateAngle)]
  const plateAlong: Vec3 = [0, -Math.cos(ROWER.plateAngle), Math.sin(ROWER.plateAngle)]
  const chainExit: Vec3 = [0, ...ROWER.chainExit]

  // The skin is the shipped clip's own, so a fault for this check may move the handle, not the trunk.
  const barGap = ({ j, prop }: Sample, i: number) =>
    inFront(TRUNK[athlete][i], at(prop, [0, 0, 0]), spineOf(j)) - ROWER_HANDLE.r

  for (const [i, f] of loop.entries()) {
    const { j, up, prop, prop2, phase } = f
    checkBody(need, f)
    need('the handle stays out of the body', barGap(f, i) > 0, barGap(f, i))
    for (const s of SIDES) {
      const side = s === 'l' ? 1 : -1
      const grip = len(sub(fist(j, s), at(prop, [side * ROWER_GRIP_X, 0, 0])))
      need('hands stay on the handle', grip < 0.004, grip)
      const ball = sub(j['ball_' + s], mul(up[s], 0.0075))
      const plate: Vec3 = [side * footX, -ballForward, ballZ]
      need('balls of the feet stay on the plates', len(sub(ball, plate)) < 0.004, phase)
      // The sole from heel to toe never sinks into the plate, which ends at the ball.
      const toe = unit(cross([1, 0, 0], up[s]), [0, -1, 0])
      const forward = toe[1] < 0 ? toe : mul(toe, -1)
      for (let d = -0.2; d <= TRAINER.toeReach * WEDGE_RIG.foot; d += 0.01) {
        const q = sub(add(ball, mul(forward, d)), plate)
        if (dot(q, plateAlong) > 0.002) continue
        need('shoes stay out of the plates', dot(q, plateUp) > -0.004, dot(q, plateUp))
      }
      const shin = unit(sub(j['calf_' + s], j['foot_' + s]))
      const ankle = Math.acos(Math.min(1, dot(shin, up[s]))) * DEG
      need('ankles stay in range', !(shin[1] < up[s][1]) || ankle <= 32, ankle)
      need('shins stop at vertical', Math.atan2(-shin[1], shin[2]) * DEG <= 3, phase)
    }
    // The seat carries the hips and rides on the rail.
    const hip = hips(j)
    const seat = at(prop2, [0, 0, 0])
    need('hips stay level on the seat', Math.abs(hip[2] - seatTop - 0.076) < 0.005, hip[2])
    need('the seat stays under the hips', Math.abs(hip[1] - seat[1]) < 0.03, hip[1] - seat[1])
    const [, seatHalf] = ROWER_SEAT.half
    need(
      'the seat stays on the rail',
      Math.abs(seat[2] - seatTop) < 0.003 &&
        seat[1] + seatHalf < ROWER.rail.back &&
        seat[1] - seatHalf > ROWER.rail.front,
      seat[1]
    )
    // Surfaces, not bones.
    const arms = spheres(BODY[athlete].arms, j)
    const legs = spheres(BODY[athlete].legs, j)
    const [barL, barR] = [-1, 1].map((x) => at(prop, [x * ROWER_HANDLE.halfLen, 0, 0]))
    const hook = at(prop, [0, -ROWER_HANDLE.hook, 0])
    for (const l of legs) {
      for (const a of arms) {
        const gap = len(sub(a.c, l.c)) - a.r - l.r
        need('arms clear the legs', gap > 0.01, gap)
      }
      const bar = toSegment(l.c, barL, barR) - l.r - ROWER_HANDLE.r
      need('the handle clears the knees', bar > 0.01, bar)
      const chain = toSegment(l.c, hook, chainExit) - l.r - ROWER_HANDLE.chainR
      need('the chain clears the legs', chain > 0, chain)
    }
    // The chain's rings are drawn square to the handle at one end and to the machine at the other.
    const chain = unit(sub(chainExit, hook))
    const yoke = sub(hook, at(prop, [0, 0, 0]))
    need('the handle points along its chain', dot(unit(yoke), chain) > Math.cos(30 / DEG), phase)
    need('the chain never goes thin', Math.min(-chain[1], dot(unit(yoke), chain)) > 0.5, phase)
  }

  // Technique. Extension is the share of the seat's travel.
  const travel = loop.map(({ j }) => hips(j)[1])
  const [near, far] = [Math.min(...travel), Math.max(...travel)]
  const legs = travel.map((y) => (y - near) / (far - near))
  const arm = loop.map(({ j }) => Math.min(elbow(j, 'l'), elbow(j, 'r')))
  const leg = loop.map(({ j }) => Math.min(knee(j, 'l'), knee(j, 'r')))
  const trunk = loop.map(({ j }) => lean(j))
  const catchAt = legs.indexOf(0)
  const finishAt = arm.indexOf(Math.min(...arm))
  const n = loop.length
  const span = (a: number, b: number) =>
    Array.from({ length: ((b - a + n) % n) + 1 }, (_, i) => (a + i) % n)
  const drive = span(catchAt, finishAt)
  const recovery = span(finishAt, catchAt)
  const first = (list: number[], test: (i: number) => boolean) => list.find(test) ?? -1

  need('catch: arms straight', arm[catchAt] >= 158, arm[catchAt])
  need('catch: leaning forward', trunk[catchAt] >= 20 && trunk[catchAt] <= 30, trunk[catchAt])
  need('finish: legs extended', leg[finishAt] >= 160, leg[finishAt])
  need('finish: leaning back', trunk[finishAt] <= -10 && trunk[finishAt] >= -20, trunk[finishAt])
  need('finish: elbows bent', arm[finishAt] <= 100, arm[finishAt])
  {
    const { j, prop } = loop[finishAt]
    const height = dot(sub(at(prop, [0, 0, 0]), hips(j)), spineOf(j))
    // Up the trunk from the hip joints: the navel is at about 0.16 m, the lowest ribs at 0.29 m.
    need('finish: handle just below the ribs', height > 0.16 && height < 0.29, height)
    const gap = barGap(loop[finishAt], finishAt)
    need('finish: handle at the body', gap < 0.05, gap)
  }
  const bends = arm.filter((a, i) => a < 150 && arm[(i + n - 1) % n] >= 150).length
  need('arms pull once a stroke', bends === 1, bends)

  const push = drive.filter((i) => legs[i] < 0.4)
  const opened = push.find((i) => Math.abs(trunk[i] - trunk[catchAt]) > 5)
  need('drive: legs before back', opened === undefined, opened ?? 0)
  const pull = first(drive, (i) => arm[i] < 150)
  need('drive: legs before arms', pull >= 0 && legs[pull] >= 0.8, pull < 0 ? pull : legs[pull])
  need('drive: back before arms', pull >= 0 && trunk[pull] <= 0, pull < 0 ? pull : trunk[pull])
  const fold = first(recovery, (i) => leg[i] < 140)
  need('recovery: arms before legs', fold >= 0 && arm[fold] >= 150, fold < 0 ? fold : arm[fold])
  need('recovery: back before legs', fold >= 0 && trunk[fold] >= 10, fold < 0 ? fold : trunk[fold])
  const { j } = loop[Math.max(fold, 0)]
  need('recovery: hands past the knees first', j.hand_l[1] < j.calf_l[1], j.hand_l[1] - j.calf_l[1])
  return failed
}

// ------------------------------------------------------------------------------ breaking a motion

type Fault = [fault: string, checks: string | string[], edit: (f: Sample, i: number) => void]
const LEFT_ARM = ['upperarm_l', 'lowerarm_l', 'hand_l'] as const
const LEFT_LEG = ['thigh_l', 'calf_l', 'foot_l'] as const

const copy = (f: Sample): Sample => ({
  ...f,
  j: Object.fromEntries(Object.entries(f.j).map(([k, p]) => [k, [...p] as Vec3])),
  up: { ...f.up },
  prop: f.prop.map((r) => [...r]),
  prop2: f.prop2.map((r) => [...r]),
})

/** Put a joint on the line between its neighbours, or mirror it through that line. */
function flatten({ j }: Sample, [a, b, c]: readonly [string, string, string], mirror: boolean) {
  const line = sub(j[c], j[a])
  const on = add(j[a], mul(line, dot(sub(j[b], j[a]), line) / dot(line, line)))
  j[b] = mirror ? sub(mul(on, 2), j[b]) : on
}

/** Each fault must trip the checks it names, and every check must be named by some fault. */
function testFaults(
  loop: Sample[],
  faults: Fault[],
  check: (loop: Sample[], ran?: Set<string>) => Record<string, string>
) {
  const named = faults.flatMap(([, checks]) => checks)
  const unnamed = (ran: Set<string>) => [...ran].filter((name) => !named.includes(name))

  it.each(faults)('catches %s', (_fault, checks, edit) => {
    const broken = loop.map((f, i) => {
      const g = copy(f)
      edit(g, i)
      return g
    })
    const ran = new Set<string>()
    expect(Object.keys(check(broken, ran))).toEqual(expect.arrayContaining([checks].flat()))
    // Some checks may only run on a broken motion
    expect(unnamed(ran)).toEqual([])
  })
  it('has every check fail for at least one fault', () => {
    const ran = new Set<string>()
    check(loop, ran)
    expect(unnamed(ran)).toEqual([])
  })
}

describe.each(ATHLETES)('rower, %s athlete', (athlete) => {
  const { consts, loop } = samples('rower', athlete)

  it('rows a full stroke with sound technique', () => {
    expect(consts).toMatchObject({ prop: 'rower_handle', prop2: 'rower_seat', env: 'rower' })
    expect(checkRower(consts, loop, athlete)).toEqual({})
  })

  // ----------------------------------------------------- and the checks that matter most can fail

  const UPPER = JOINT_NAMES.filter((n) => !/^(pelvis|thigh|calf|foot|ball)/.test(n))
  const ARM = /^(lowerarm|hand|thumb|index|middle|ring|pinky)/
  /** Slide the hands, the fingers and the handle, and fold the elbows to match. */
  function moveHandle({ j, prop }: Sample, by: Vec3) {
    for (const s of SIDES) {
      const [a, e, h] = ['upperarm_', 'lowerarm_', 'hand_'].map((k) => j[k + s])
      const [upper, fore] = [len(sub(e, a)), len(sub(h, e))]
      for (const n of JOINT_NAMES) if (ARM.test(n) && n.endsWith(s)) j[n] = add(j[n], by)
      const line = sub(j['hand_' + s], a)
      const reach = Math.min(len(line), upper + fore - 0.0005)
      const along = (upper ** 2 - fore ** 2 + reach ** 2) / (2 * reach)
      const u = unit(line)
      const pole: Vec3 = [s === 'l' ? 0.45 : -0.45, 0.35, -1]
      const out = unit(sub(pole, mul(u, dot(pole, u))))
      const off = Math.sqrt(Math.max(0, upper ** 2 - along ** 2))
      j['lowerarm_' + s] = add(a, add(mul(u, along), mul(out, off)))
    }
    for (let r = 0; r < 3; r++) prop[r][3] += by[r]
  }
  /** Lean the upper body to a set angle about the hips, arms and handle with it. */
  function leanTo(f: Sample, degrees: number) {
    const hip = hips(f.j)
    const a = (degrees - lean(f.j)) / DEG
    const turn = (p: Vec3): Vec3 => {
      const [x, y, z] = sub(p, hip)
      return add(hip, [x, y * Math.cos(a) - z * Math.sin(a), y * Math.sin(a) + z * Math.cos(a)])
    }
    for (const n of UPPER) f.j[n] = turn(f.j[n])
    const o = turn([f.prop[0][3], f.prop[1][3], f.prop[2][3]])
    for (let r = 0; r < 3; r++) f.prop[r][3] = o[r]
  }
  /** Bend or straighten both arms: the handle slides along the line from the shoulders. */
  function setElbows(f: Sample, degrees: number) {
    const { j } = f
    const [a, e, h] = [j.upperarm_l, j.lowerarm_l, j.hand_l]
    const [upper, fore] = [len(sub(e, a)), len(sub(h, e))]
    const reach = Math.sqrt(upper ** 2 + fore ** 2 - 2 * upper * fore * Math.cos(degrees / DEG))
    const line = sub(h, a)
    const dy = -Math.sqrt(Math.max(0, reach ** 2 - line[0] ** 2 - line[2] ** 2))
    moveHandle(f, [0, dy - line[1], 0])
  }

  const nearCatch = (f: Sample) => f.phase < 0.03 || f.phase > 0.97

  const FAULTS: Fault[] = [
    [
      'a hand off the handle',
      'hands stay on the handle',
      (f, i) => {
        if (i === 40) f.j.hand_l = add(f.j.hand_l, [0, 0, 0.01])
      },
    ],
    [
      'a foot that slides',
      'balls of the feet stay on the plates',
      (f, i) => {
        if (i > 60 && i < 70) f.j.ball_r = add(f.j.ball_r, [0, 0.01, 0])
      },
    ],
    [
      'arms that pull early',
      'drive: legs before arms',
      (f) => {
        if (f.phase > 0.03 && f.phase < 0.25) setElbows(f, 120)
      },
    ],
    [
      'arms that never pull',
      [
        'arms pull once a stroke',
        'drive: back before arms',
        'finish: leaning back',
        'finish: handle just below the ribs',
        'finish: handle at the body',
      ],
      (f) => setElbows(f, 165),
    ],
    ['arms that never pull, at the finish', 'finish: elbows bent', (f) => setElbows(f, 165)],
    [
      'a back that opens early',
      'drive: legs before back',
      (f) => {
        if (f.phase > 0.03 && f.phase < 0.2) leanTo(f, 0)
      },
    ],
    [
      'a trunk that comes forward late',
      'recovery: back before legs',
      (f) => {
        if (f.phase > 0.336 && f.phase < 0.85) leanTo(f, -10)
      },
    ],
    [
      'a handle dragged through the knees',
      'the handle clears the knees',
      (f) => {
        if (f.phase < 0.7 || f.phase > 0.8) return
        const d = sub(f.j.calf_l, at(f.prop, [0, 0, 0]))
        moveHandle(f, [0, d[1], d[2]])
      },
    ],
    [
      'a bar pulled through the belly',
      'the handle stays out of the body',
      (f) => {
        if (f.phase > 0.33 && f.phase < 0.38) moveHandle(f, [0, 0.08, 0])
      },
    ],
    [
      'elbows tucked between the knees',
      'arms clear the legs',
      (f, i) => {
        if (i < 4) for (const s of SIDES) f.j['lowerarm_' + s] = [...f.j['calf_' + s]] as Vec3
      },
    ],
    [
      'a flat foot at the catch',
      'ankles stay in range',
      (f, i) => {
        if (i < 4) for (const s of SIDES) f.up[s] = [0, Math.SQRT1_2, Math.SQRT1_2]
      },
    ],
    [
      'a heel pushed through the plate',
      'shoes stay out of the plates',
      (f, i) => {
        if (i === 40) f.up.l = unit([0, 1, 0.8])
      },
    ],
    [
      'hips that lift off the seat',
      'hips stay level on the seat',
      (f, i) => {
        if (i === 30) for (const n of ['thigh_l', 'thigh_r']) f.j[n] = add(f.j[n], [0, 0, 0.02])
      },
    ],
    [
      'a seat left behind',
      'the seat stays under the hips',
      (f) => {
        f.prop2[1][3] = loop[0].prop2[1][3]
      },
    ],
    [
      'a foot through the floor',
      'above the floor',
      (f, i) => {
        if (i === 30) f.j.ball_r = [f.j.ball_r[0], f.j.ball_r[1], -0.01]
      },
    ],
    [
      'a locked elbow',
      'elbows never lock',
      (f, i) => {
        if (i === 10) flatten(f, LEFT_ARM, false)
      },
    ],
    [
      'a locked knee',
      'knees never lock',
      (f, i) => {
        if (i === 60) flatten(f, LEFT_LEG, false)
      },
    ],
    [
      'an elbow bent backwards',
      'elbows bend the right way',
      (f, i) => {
        if (i === 60) flatten(f, LEFT_ARM, true)
      },
    ],
    [
      'a knee bent backwards',
      'knees bend the right way',
      (f, i) => {
        if (i === 60) flatten(f, LEFT_LEG, true)
      },
    ],
    [
      'shins tipped past vertical',
      'shins stop at vertical',
      (f) => {
        if (nearCatch(f))
          for (const s of SIDES) f.j['calf_' + s] = add(f.j['calf_' + s], [0, -0.1, 0])
      },
    ],
    [
      'a seat run off the rail',
      'the seat stays on the rail',
      (f, i) => {
        if (i === 60) f.prop2[1][3] = ROWER.rail.back
      },
    ],
    [
      'a knee raised into the chain',
      'the chain clears the legs',
      (f, i) => {
        if (i !== 60) return
        const hook = at(f.prop, [0, -ROWER_HANDLE.hook, 0])
        f.j.calf_l = mix(hook, [0, ...ROWER.chainExit], 0.5)
      },
    ],
    [
      'a handle turned across its chain',
      ['the chain never goes thin', 'the handle points along its chain'],
      (f, i) => {
        if (i === 60) [0, 0, 1].forEach((x, r) => (f.prop[r][1] = x))
      },
    ],
    [
      'arms bent at the catch',
      'catch: arms straight',
      (f) => {
        if (nearCatch(f)) setElbows(f, 120)
      },
    ],
    [
      'an upright back at the catch',
      'catch: leaning forward',
      (f) => {
        if (nearCatch(f)) leanTo(f, 5)
      },
    ],
    [
      'knees still bent at the finish',
      'finish: legs extended',
      (f) => {
        if (f.phase < 0.3 || f.phase > 0.37) return
        for (const s of SIDES) f.j['calf_' + s] = add(f.j['calf_' + s], [0, 0, 0.12])
      },
    ],
    [
      'arms still bent as the knees rise',
      'recovery: arms before legs',
      (f) => {
        if (f.phase > 0.336 && f.phase < 0.85) setElbows(f, 110)
      },
    ],
    [
      'hands behind the knees as they rise',
      'recovery: hands past the knees first',
      (f) => {
        if (f.phase < 0.45 || f.phase > 0.85) return
        moveHandle(f, [0, f.j.calf_l[1] - f.j.hand_l[1] + 0.03, 0.1])
      },
    ],
  ]

  testFaults(loop, FAULTS, (l, ran) => checkRower(consts, l, athlete, ran))
})

describe('rower equipment', () => {
  it('draws one taut chain from the moving handle to the fixed machine, facing outward', () => {
    const { consts } = samples('rower', 'standard')
    const { v, i } = equipment(consts).buffers()
    const bytes = new Uint8Array(v.buffer)
    const bone = (k: number) => bytes[k * VERTEX_BYTES + 32]
    const chain = new Set<number>()
    for (let n = 0; n < i.length; n += 3) {
      const t = [i[n], i[n + 1], i[n + 2]]
      if (t.some((k) => bone(k) !== bone(t[0]))) t.forEach((k) => chain.add(k))
    }
    expect(chain.size).toBe(24)
    for (const k of chain) {
      const [x, y, z] = v.subarray(k * VERTEX_FLOATS, k * VERTEX_FLOATS + 3)
      const fixed = bone(k) === BONE_ENV
      expect(y).toBeCloseTo(fixed ? ROWER.chainExit[0] : -ROWER_HANDLE.hook, 5)
      const radial: Vec3 = [x, 0, z - (fixed ? ROWER.chainExit[1] : 0)]
      expect(len(radial)).toBeCloseTo(ROWER_HANDLE.chainR, 5)
      const o = k * VERTEX_FLOATS + 4
      expect(dot(unit(radial), [v[o], v[o + 1], v[o + 2]])).toBeCloseTo(1, 4)
    }
  })
})

describe.each(['rower', 'ski_erg', 'air_bike'])('%s ponytail', (clip) => {
  // The tail settles from rest whenever the figure starts or comes back from a pause. With her head
  // tipped forward it settled folded over the top of her head. #504 has the general fix: until then a
  // few starting points between these still fold on the ski erg.
  it('hangs behind her head from every point the stroke can start at', () => {
    const player = createChalkPlayer(clip, MOTION_BASE64[clip], { athlete: 'female' })
    const folded: number[] = []
    for (let i = 0; i < 24; i++) {
      // Going back in time settles the tail again.
      player.packed(player.period, 0)
      const block = player.packed((i / 24) * player.period, 0)
      // The athlete faces -y, so a tail that hangs or trails has its tip no further forward than its root.
      const back = (k: number) => block[BONE_FLOATS + SCENE_TAIL + k * 4 + 1]
      if (back(PONYTAIL_POINTS - 1) < back(0) - 0.05) folded.push(i / 24)
    }
    expect(folded).toEqual([])
  })
})

// --------------------------------------------------------------------------------------- ski erg

/** Drawn skin of some body parts at each of `steps` moments: points and the way they face. */
function skinAt(
  clip: string,
  athlete: Athlete,
  steps: number,
  parts: readonly number[],
  bones = /./
) {
  const player = createChalkPlayer(clip, MOTION_BASE64[clip], { athlete })
  const { v } = meshesForClip(player.motion.consts, athlete)[0]
  const bytes = new Uint8Array(v.buffer, v.byteOffset, v.byteLength)
  const used = Array.from({ length: v.length / VERTEX_FLOATS }, (_, k) => k).filter(
    (k) =>
      parts.includes(bytes[k * VERTEX_BYTES + 35]) &&
      bones.test(JOINT_NAMES[bytes[k * VERTEX_BYTES + 32]] ?? '')
  )
  return Array.from({ length: steps }, (_, i) => {
    const block = player.packed((i / steps) * player.period)
    return used.map((k) => {
      const o = k * VERTEX_BYTES
      const w = bytes[o + 34] / 255
      const at3 = (n: number) => [...v.subarray(n, n + 3)] as Vec3
      const p = at3(k * VERTEX_FLOATS)
      const place = (q: Vec3) =>
        mix(apply(block, bytes[o + 32], q), apply(block, bytes[o + 33], q), w)
      const here = place(p)
      const n = unit(sub(place(add(p, mul(at3(k * VERTEX_FLOATS + 4), 0.01))), here))
      return { p: here, n }
    })
  })
}
type Skin = ReturnType<typeof skinAt>[number]

/** Each skin's points in one flat array: `toSkin` reads them millions of times. */
const FLAT = new WeakMap<Skin, Float64Array>()
function flat(skin: Skin) {
  let xyz = FLAT.get(skin)
  if (!xyz) FLAT.set(skin, (xyz = Float64Array.from(skin.flatMap(({ p }) => p))))
  return xyz
}

/** From a point to the nearest drawn skin, negative inside it. */
function toSkin(skin: Skin, q: Vec3) {
  const xyz = flat(skin)
  const [x, y, z] = q
  let best = Infinity
  let near = 0
  for (let k = 0; k < xyz.length; k += 3) {
    const dx = xyz[k] - x
    const dy = xyz[k + 1] - y
    const dz = xyz[k + 2] - z
    const d = dx * dx + dy * dy + dz * dz
    if (d < best) {
      best = d
      near = k
    }
  }
  const { p, n } = skin[near / 3]
  return Math.sign(dot(sub(q, p), n)) * Math.sqrt(best)
}

const SKI_LOOP = samples('ski_erg', 'standard').loop.length
/** Every second vertex of a drawn hand, from its own handle, so it follows a handle that a fault moves. */
function handSkin(athlete: Athlete, s: string) {
  const { loop } = samples('ski_erg', athlete)
  const bones = new RegExp(`^(hand|thumb|index|middle|ring|pinky).*_${s}$`)
  return skinAt('ski_erg', athlete, SKI_LOOP, [1, 2], bones).map((skin, i) => {
    const m = s === 'l' ? loop[i].prop : loop[i].prop2
    return skin
      .filter((_, k) => k % 2 === 0)
      .map(({ p }) => {
        const d = sub(p, at(m, [0, 0, 0]))
        return [0, 1, 2].map((c) => d[0] * m[0][c] + d[1] * m[1][c] + d[2] * m[2][c]) as Vec3
      })
  })
}
const SKI_SKIN = Object.fromEntries(
  ATHLETES.map((athlete) => [
    athlete,
    {
      // Trunk, legs, head and shoulders. The arms are left out: the hands hold the handles.
      cord: skinAt('ski_erg', athlete, SKI_LOOP, [3, 4, 5, 6]),
      head: skinAt('ski_erg', athlete, SKI_LOOP, [5]).map((s) => s.map(({ p }) => p[2])),
      thighs: skinAt('ski_erg', athlete, SKI_LOOP, [4], /^(pelvis|thigh|calf)/),
      hands: Object.fromEntries(SIDES.map((s) => [s, handSkin(athlete, s)])),
    },
  ])
) as Record<
  Athlete,
  { cord: Skin[]; head: number[][]; thighs: Skin[]; hands: Record<string, Vec3[][]> }
>

const REMEMBERED = new Map<string, number[]>()
function remember(key: string, work: () => number[]) {
  const known = REMEMBERED.get(key) ?? work()
  REMEMBERED.set(key, known)
  return known
}

function checkSkiErg(consts: ClipConsts, loop: Sample[], athlete: Athlete, ran?: Set<string>) {
  const { failed, need } = report(ran)
  const [pulleyZ, pulleyForward, pulleyX, deck] = consts.envDims!
  // The skin is the shipped clip's own, so a fault for these two may move the handles, not the body.
  const { cord: skins, head, thighs, hands } = SKI_SKIN[athlete]
  const slope: Vec3 = [0, -Math.sin(SKI_ERG.cordSlope), Math.cos(SKI_ERG.cordSlope)]

  for (const [i, f] of loop.entries()) {
    const { j, up } = f
    checkBody(need, f)
    for (const s of SIDES) {
      const grip = s === 'l' ? f.prop : f.prop2
      const side = s === 'l' ? 1 : -1
      const middle = at(grip, [0, 0, 0])
      need('hands stay on the handles', len(sub(fist(j, s), middle)) < 0.004, i)
      const wrist = angle(j['lowerarm_' + s], j['hand_' + s], j['middle_01_' + s])
      need('wrists stay nearly straight', wrist >= 155, wrist)
      const ball = j['ball_' + s]
      need('feet stay planted', len(sub(ball, loop[0].j['ball_' + s])) < 0.004, i)
      need(
        'soles stay flat on the platform',
        up[s][2] > 0.9999 && Math.abs(ball[2] - 0.0075 - deck) < 0.004,
        ball[2]
      )
      // Hands and handles, against the frame's near face and the fan.
      const front = SKI_ERG.mast.y + SKI_ERG.mast.half[1]
      const near = Math.min(
        ...Object.keys(j)
          .filter((n) => n.endsWith(s))
          .map((n) => j[n][1])
      )
      need('arms clear the frame', near - 0.02 > front + 0.05, near)
      // The monitor sits between the hands' paths. Its tilt is inside this margin.
      const { monitor } = SKI_ERG
      const off = sub(middle, [0, monitor.y, monitor.z])
      const past = Math.max(...off.map((d, k) => Math.abs(d) - Math.max(monitor.half[k], 0.03)))
      need('hands clear the monitor', past > 0.06, past)
      need('legs clear the fan', j['calf_' + s][1] - 0.08 > SKI_ERG.fan.front + 0.1, i)
      // The cord, from its collar to its pulley.
      const collar = at(grip, [0, 0, SKI_HANDLE.top + 0.01])
      const pulley: Vec3 = [side * pulleyX, -pulleyForward, pulleyZ]
      const cord = sub(pulley, collar)
      const line = unit(cord)
      need('the cords stay out', len(cord) > 0.15, len(cord))
      const axis = unit(sub(at(grip, [0, 0, 1]), middle))
      need('the cords never go thin', Math.min(dot(line, axis), dot(line, slope)) > 0.5, i)
      if (i % 2 === 0) {
        // The skin never changes, so a handle that a fault leaves alone keeps its distances.
        const held = `${athlete} ${i} ${s} ${grip.join()}`
        const steps = Array.from({ length: Math.ceil(len(cord) / 0.03) }, (_, k) => k * 0.03)
        const cords = remember(`cord ${held}`, () =>
          steps.map((d) => toSkin(skins[i], add(collar, mul(line, d))) - SKI_ERG.cordR)
        )
        for (const gap of cords) need('the cords clear the body', gap > 0, gap)
        const ends = remember(`ends ${held}`, () => [
          toSkin(skins[i], at(grip, [0, 0, SKI_HANDLE.bottom])) - SKI_HANDLE.footR,
          toSkin(skins[i], at(grip, [0, 0, SKI_HANDLE.top])) - SKI_HANDLE.r,
        ])
        for (const gap of ends) need('the handles clear the body', gap > 0, gap)
        if (middle[2] < hips(j)[2] + 0.1) {
          const [gap] = remember(`fingers ${held}`, () => [
            Math.min(...hands[s][i].map((p) => toSkin(thighs[i], at(grip, p)))),
          ])
          need('fingers stay out of the thighs', gap > 0 && gap < 1, gap)
        }
      }
    }
  }

  // Technique, from the more bent or lower side.
  const arm = loop.map(({ j }) => Math.min(elbow(j, 'l'), elbow(j, 'r')))
  const leg = loop.map(({ j }) => Math.min(knee(j, 'l'), knee(j, 'r')))
  const trunk = loop.map(({ j }) => lean(j))
  const hand = loop.map(({ prop, prop2 }) => mix(at(prop, [0, 0, 0]), at(prop2, [0, 0, 0]), 0.5))
  const back = hand.map((h) => h[1])
  const topAt = 0
  const n = loop.length
  // The pull ends where the hands stop travelling back.
  const furthest = Math.max(...back)
  const finishAt = back.findIndex((y) => y > furthest - 0.001)

  const chin = Math.min(...head[topAt])
  const crown = Math.max(...head[topAt])
  const height = hand[topAt][2]
  // Eyes sit halfway up a head.
  need('top: hands at the eyes or higher', height >= (chin + crown) / 2, height)
  need('top: hands no higher than just over the head', height <= crown + 0.1, height)
  need('top: elbows bent', arm[topAt] >= 90 && arm[topAt] <= 150, arm[topAt])
  need('top: standing tall', trunk[topAt] <= 10, trunk[topAt])
  need('top: knees nearly straight', leg[topAt] >= 165, leg[topAt])

  const hip = hips(loop[finishAt].j)
  const below = hip[2] - hand[finishAt][2]
  need('finish: hands past the hips', below >= 0.05 && below <= 0.15, below)
  const beside = hand[finishAt][1] - hip[1]
  need('finish: hands beside the hips', Math.abs(beside) <= 0.1, beside)
  need('finish: elbows still soft', arm[finishAt] >= 115 && arm[finishAt] <= 170, arm[finishAt])
  need('finish: trunk bent', trunk[finishAt] >= 30 && trunk[finishAt] <= 60, trunk[finishAt])
  need('finish: knees soft', leg[finishAt] >= 130 && leg[finishAt] <= 160, leg[finishAt])

  // The elbows close as the trunk drops, then open to finish the pull.
  const tightest = arm.indexOf(Math.min(...arm.slice(0, finishAt)))
  const led = trunk[tightest] - trunk[topAt]
  need('the trunk leads the arms', tightest > topAt && led >= 20, led)
  // It has done some of that by the time the hands have come down a hand's length.
  const falling = hand.findIndex((h) => height - h[2] >= 0.2)
  const early = trunk[falling] - trunk[topAt]
  need('the trunk starts the pull', early >= 10, early)
  const squat = leg.findIndex((k) => leg[topAt] - k >= 10)
  need(
    'the hips hinge before the knees bend',
    squat > 0 && trunk[squat] - trunk[topAt] >= 10,
    squat < 0 ? squat : trunk[squat] - trunk[topAt]
  )
  const pulls = hand.filter((h, i) => {
    const level = hips(loop[i].j)[2]
    return h[2] < level && hand[(i + n - 1) % n][2] >= hips(loop[(i + n - 1) % n].j)[2]
  }).length
  need('one pull a loop', pulls === 1, pulls)
  need('the pull takes about a third', finishAt / n > 0.28 && finishAt / n < 0.4, finishAt / n)
  return failed
}

describe.each(ATHLETES)('ski erg, %s athlete', (athlete) => {
  const { consts, loop } = samples('ski_erg', athlete)

  it('pulls with sound technique', () => {
    expect(consts).toMatchObject({ prop: 'ski_handle', prop2: 'ski_handle', env: 'ski_erg' })
    expect(checkSkiErg(consts, loop, athlete)).toEqual({})
  })

  const HAND = /^(hand|thumb|index|middle|ring|pinky)/
  const pulling = (f: Sample) => f.phase > 0.02 && f.phase < 0.5
  /** Move both hands and handles together, elbows left alone. */
  function moveHands({ j, prop, prop2 }: Sample, by: Vec3) {
    for (const name of JOINT_NAMES) if (HAND.test(name)) j[name] = add(j[name], by)
    for (const m of [prop, prop2]) for (let r = 0; r < 3; r++) m[r][3] += by[r]
  }
  /** Set the angle at both elbows by swinging the forearms, hands and handles about them. */
  function setElbows(f: Sample, degrees: number) {
    for (const s of SIDES) {
      const e = f.j['lowerarm_' + s]
      const a = unit(sub(f.j['upperarm_' + s], e))
      const h = sub(f.j['hand_' + s], e)
      const across = unit(sub(h, mul(a, dot(h, a))))
      const to = add(mul(a, Math.cos(degrees / DEG)), mul(across, Math.sin(degrees / DEG)))
      const by = sub(mul(to, len(h)), h)
      for (const name of JOINT_NAMES)
        if (HAND.test(name) && name.endsWith(s)) f.j[name] = add(f.j[name], by)
      const m = s === 'l' ? f.prop : f.prop2
      for (let r = 0; r < 3; r++) m[r][3] += by[r]
    }
  }
  /** Lean the shoulders to a set angle about the hips. Only the trunk checks read the result. */
  function leanTo(f: Sample, degrees: number) {
    const hip = hips(f.j)
    const long = len(sub(mix(f.j.upperarm_l, f.j.upperarm_r, 0.5), hip))
    const y = hip[1] - long * Math.sin(degrees / DEG)
    const z = hip[2] + long * Math.cos(degrees / DEG)
    for (const s of SIDES) f.j['upperarm_' + s] = [f.j['upperarm_' + s][0], y, z]
  }
  function setKnees(f: Sample, forward: number) {
    for (const s of SIDES) f.j['calf_' + s] = add(f.j['calf_' + s], [0, -forward, 0])
  }
  const once = (at: number, edit: (f: Sample) => void) => (f: Sample, i: number) => {
    if (i === at) edit(f)
  }

  testFaults(
    loop,
    [
      [
        'a hand off its handle',
        'hands stay on the handles',
        once(40, (f) => (f.j.hand_l = add(f.j.hand_l, [0, 0, 0.01]))),
      ],
      [
        'a foot that slides',
        'feet stay planted',
        once(60, (f) => (f.j.ball_r = add(f.j.ball_r, [0, 0.01, 0]))),
      ],
      [
        'heels that lift',
        'soles stay flat on the platform',
        once(40, (f) => (f.up.l = unit([0, -0.2, 1]))),
      ],
      [
        'hands that hit the frame',
        'arms clear the frame',
        once(20, (f) => moveHands(f, [0, -0.2, 0])),
      ],
      [
        'hands that close in on the monitor',
        'hands clear the monitor',
        (f) => {
          const [x, y, z] = at(f.prop, [0, 0, 0])
          if (z < 1.05 && f.phase < 0.4)
            moveHands(f, [0.05 - x, SKI_ERG.monitor.y - y, SKI_ERG.monitor.z - z])
        },
      ],
      ['knees in the fan', 'legs clear the fan', once(40, (f) => setKnees(f, 0.6))],
      [
        'handles pulled up to the pulleys',
        'the cords stay out',
        once(0, (f) => moveHands(f, [0, -0.2, 0.22])),
      ],
      [
        'a handle turned across its cord',
        'the cords never go thin',
        once(40, (f) => [0, 1, 0].forEach((x, r) => (f.prop[r][2] = x))),
      ],
      [
        'cords dragged through the chest',
        'the cords clear the body',
        once(48, (f) => {
          f.prop[0][3] -= 0.2
        }),
      ],
      [
        'handles pushed into the thighs',
        ['the handles clear the body', 'fingers stay out of the thighs'],
        once(48, (f) => {
          f.prop[0][3] -= 0.1
        }),
      ],
      [
        'hands that start at the chest',
        'top: hands at the eyes or higher',
        once(0, (f) => moveHands(f, [0, 0, -0.3])),
      ],
      [
        'hands far overhead',
        'top: hands no higher than just over the head',
        once(0, (f) => moveHands(f, [0, 0, 0.2])),
      ],
      ['straight arms at the top', 'top: elbows bent', once(0, (f) => setElbows(f, 165))],
      ['a bent back at the top', 'top: standing tall', once(0, (f) => leanTo(f, 20))],
      ['bent knees at the top', 'top: knees nearly straight', once(0, (f) => setKnees(f, 0.12))],
      [
        'a pull that stops at the chest',
        'finish: hands past the hips',
        (f) => {
          if (pulling(f)) moveHands(f, [0, 0, 0.4])
        },
      ],
      [
        'a pull that stops in front of the hips',
        'finish: hands beside the hips',
        (f) => {
          if (pulling(f)) moveHands(f, [0, -0.15, 0])
        },
      ],
      [
        'arms snapped straight',
        'finish: elbows still soft',
        (f) => {
          if (pulling(f)) setElbows(f, 172)
        },
      ],
      ['an upright, arms-only pull', 'finish: trunk bent', (f) => leanTo(f, 7)],
      ['an upright pull that never leads', 'the trunk leads the arms', (f) => leanTo(f, 7)],
      [
        'a trunk that joins in late',
        'the trunk starts the pull',
        (f) => {
          if (f.phase < 0.2) leanTo(f, 7)
        },
      ],
      [
        'a cocked wrist',
        'wrists stay nearly straight',
        once(48, (f) => (f.j.middle_01_l = add(f.j.middle_01_l, [0, 0.08, 0.05]))),
      ],
      [
        'stiff legs',
        'finish: knees soft',
        (f) => {
          for (const s of SIDES) f.j['calf_' + s] = mix(f.j['thigh_' + s], f.j['foot_' + s], 0.5)
        },
      ],
      [
        'a squat instead of a hinge',
        'the hips hinge before the knees bend',
        (f) => {
          if (f.phase > 0.01 && f.phase < 0.3) setKnees(f, 0.15)
        },
      ],
      [
        'a second pull',
        'one pull a loop',
        (f) => {
          if (f.phase > 0.7 && f.phase < 0.8) moveHands(f, [0, 0, -1])
        },
      ],
      [
        'a rushed pull',
        'the pull takes about a third',
        (f) => {
          if (f.phase > 0.1 && f.phase < 0.15) moveHands(f, [0, 1.2, 0])
        },
      ],
      ['a foot through the floor', 'above the floor', once(30, (f) => (f.j.ball_r[2] = -0.01))],
      ['a locked elbow', 'elbows never lock', once(10, (f) => flatten(f, LEFT_ARM, false))],
      ['a locked knee', 'knees never lock', once(60, (f) => flatten(f, LEFT_LEG, false))],
      [
        'an elbow bent backwards',
        'elbows bend the right way',
        once(48, (f) => flatten(f, LEFT_ARM, true)),
      ],
      [
        'a knee bent backwards',
        'knees bend the right way',
        once(48, (f) => flatten(f, LEFT_LEG, true)),
      ],
    ],
    (l, ran) => checkSkiErg(consts, l, athlete, ran)
  )
})

describe('ski erg equipment', () => {
  it('draws one taut cord from each moving handle to its own pulley, facing outward', () => {
    const { consts } = samples('ski_erg', 'standard')
    const { v, i } = equipment(consts).buffers()
    const bytes = new Uint8Array(v.buffer)
    const bone = (k: number) => bytes[k * VERTEX_BYTES + 32]
    const spans = new Map<number, Set<number>>()
    for (let n = 0; n < i.length; n += 3) {
      const t = [i[n], i[n + 1], i[n + 2]]
      const held = t.map(bone).find((b) => b !== BONE_ENV)
      if (held === undefined || t.every((k) => bone(k) === held)) continue
      spans.set(held, new Set([...(spans.get(held) ?? []), ...t]))
    }
    expect([...spans.keys()].sort()).toEqual([BONE_PROP, BONE_PROP2])
    const [pulleyZ, forward, x0] = consts.envDims!
    for (const [held, ring] of spans) {
      expect(ring.size).toBe(24)
      for (const k of ring) {
        const p = [...v.subarray(k * VERTEX_FLOATS, k * VERTEX_FLOATS + 3)] as Vec3
        const centre: Vec3 =
          bone(k) === BONE_ENV
            ? [held === BONE_PROP ? x0 : -x0, -forward, pulleyZ]
            : [0, 0, SKI_HANDLE.top + 0.01]
        const radial = sub(p, centre)
        expect(len(radial)).toBeCloseTo(SKI_ERG.cordR, 5)
        const o = k * VERTEX_FLOATS + 4
        expect(dot(unit(radial), [v[o], v[o + 1], v[o + 2]])).toBeCloseTo(1, 4)
      }
    }
  })
})

// -------------------------------------------------------------------------------------- air bike

/** The bike's checks also read the drawn skin, so a fault can move it into the machine. */
type BikeSample = Sample & { skin: { legs: Vec3[]; shoes: Vec3[]; hands: Vec3[]; body: Skin } }

function bikeSamples(athlete: Athlete) {
  const { consts, loop } = samples('air_bike', athlete)
  const n = loop.length
  // Every few points are plenty: the closest pair the checks look for is 7 mm apart.
  const points = (parts: number[], bones: RegExp, every = 3) =>
    skinAt('air_bike', athlete, n, parts, bones).map((skin) =>
      skin.filter((_, k) => k % every === 0).map(({ p }) => p)
    )
  // The top of the thigh sits on the seat, so the legs start at the knee end of the shorts.
  const legs = points([4], /^(calf|foot)/)
  const shoes = points([0], /^(foot|ball)/)
  const hands = points([1, 2], /./, 8)
  const body = skinAt('air_bike', athlete, n, [3, 4], /^(pelvis|spine|thigh|calf)/).map((skin) =>
    skin.filter((_, k) => k % 4 === 0)
  )
  for (const list of [legs, shoes, hands, body]) if (list[0].length < 50) throw Error('no skin')
  return {
    consts,
    loop: loop.map((f, i): BikeSample => ({
      ...f,
      skin: { legs: legs[i], shoes: shoes[i], hands: hands[i], body: body[i] },
    })),
  }
}

/** From a point to a box beam between two points of a side view, [y, z] each. */
function toBeam(
  p: Vec3,
  x: number,
  a: readonly number[],
  b: readonly number[],
  half: readonly number[]
) {
  const long = Math.hypot(b[0] - a[0], b[1] - a[1])
  const u = [(b[0] - a[0]) / long, (b[1] - a[1]) / long]
  const d = [p[1] - (a[0] + b[0]) / 2, p[2] - (a[1] + b[1]) / 2]
  const q = [
    Math.abs(p[0] - x) - half[0],
    Math.abs(d[1] * u[0] - d[0] * u[1]) - half[1],
    Math.abs(d[0] * u[0] + d[1] * u[1]) - long / 2,
  ]
  return Math.hypot(...q.map((v) => Math.max(v, 0))) + Math.min(0, Math.max(...q))
}
/** From a point to a drum about a level axle through [y, z]. */
function toDrum(p: Vec3, y: number, z: number, r: number, half: number) {
  const q = [Math.hypot(p[1] - y, p[2] - z) - r, Math.abs(p[0]) - half]
  return Math.hypot(...q.map((v) => Math.max(v, 0))) + Math.min(0, Math.max(...q))
}

function toFrame(p: Vec3, axleZ: number) {
  const { fan, housing, spine, beamHalf, post, pivot, frontFoot, rearFoot } = AIR_BIKE
  return Math.min(
    toDrum(p, fan.y, fan.z, fan.r + 0.005, fan.half + 0.008),
    toDrum(p, 0, axleZ, housing.r, housing.half + 0.004),
    toBeam(p, 0, spine[0], spine[1], beamHalf),
    toBeam(p, 0, spine[1], spine[2], beamHalf),
    // The seat tube and its stay, up to where the thighs close over the seat.
    toBeam(p, 0, [0.04, 0.26], [0.2, 0.75], beamHalf),
    toBeam(p, 0, [0.12, 0.5], [rearFoot.y, 0.05], beamHalf),
    ...[-1, 1].flatMap((s) => [
      toBeam(p, s * post.x, [frontFoot.y, 0.03], pivot, post.half),
      toBeam(p, s * post.x, pivot, post.bar, post.half),
    ])
  )
}
/** From a point to the tube of one arm, short of its grip. */
function toArm(p: Vec3, m: Matrix, side: number) {
  const { x, bend, grip, half } = AIR_BIKE_ARM
  const flat = (q: readonly number[]) => at(m, [0, q[0], q[1]]).slice(1)
  const [a, b, c] = [[0, 0], bend, grip.at.slice(1)].map(flat)
  return Math.min(toBeam(p, side * x, a, b, half), toBeam(p, side * x, b, c, half))
}

const SKIN_GAPS = new WeakMap<
  BikeSample['skin'],
  { frame: number; body: number; monitor: number }
>()
/** From the drawn skin to what doesn't move, and to itself: worked out once unless a fault moves it. */
function skinGaps(skin: BikeSample['skin'], axleZ: number) {
  const known = SKIN_GAPS.get(skin)
  if (known) return known
  const { legs, shoes, hands, body } = skin
  const { monitor } = AIR_BIKE
  const toMonitor = (p: Vec3) =>
    Math.max(
      ...sub(p, [0, monitor.y, monitor.z]).map(
        (d, k) => Math.abs(d) - Math.max(monitor.half[k], 0.06)
      )
    )
  const gaps = {
    frame: Math.min(...[...legs, ...shoes].map((p) => toFrame(p, axleZ))),
    body: Math.min(...hands.map((p) => toSkin(body, p))),
    monitor: Math.min(...hands.map(toMonitor)),
  }
  SKIN_GAPS.set(skin, gaps)
  return gaps
}

function checkAirBike(consts: ClipConsts, loop: Sample[], ran?: Set<string>) {
  const { failed, need } = report(ran)
  const [seatTop, axleZ, crankLength, pedalX] = consts.envDims!
  const n = loop.length
  /** Degrees each pedal has turned past the top, forward and down. */
  const turned = { l: [] as number[], r: [] as number[] }
  const back = { l: [] as number[], r: [] as number[] }

  for (const [i, f] of loop.entries()) {
    const { j, up } = f
    const { skin } = f as BikeSample
    const { legs, shoes } = skin
    checkBody(need, f)
    const crank = crankMatrix({ joints: j, footUpL: up.l, footUpR: up.r } as FrameInputs, consts)!
    for (const s of SIDES) {
      const side = s === 'l' ? 1 : -1
      // Feet, pedals and cranks.
      const under = pedalUnder(j['ball_' + s], up[s])
      const pedal = at(crank, [side * pedalX, 0, side * crankLength])
      need('feet stay on the pedals', len(sub(under, pedal)) < 0.004, len(sub(under, pedal)))
      turned[s].push(Math.atan2(-under[1], under[2] - axleZ) * DEG)
      const toesDown = Math.atan2(-up[s][1], up[s][2]) * DEG
      need('soles tip gently', toesDown >= 0 && toesDown <= 35, toesDown)
      const shin = sub(j['calf_' + s], j['foot_' + s])
      const bend = Math.atan2(-shin[1], shin[2]) * DEG - toesDown
      need('ankles stay in range', bend <= 32 && bend >= -25, bend)

      // Hands, handles and the arms they turn.
      const arm = s === 'l' ? f.prop : f.prop2
      const [gx, gy, gz] = AIR_BIKE_ARM.grip.at
      const grip = at(arm, [side * gx, gy, gz])
      const off = len(sub(fist(j, s), grip))
      need('hands stay on the handles', off < 0.004, off)
      const axle = at(arm, [0, 0, 0])
      const slip = len(sub(axle, [0, ...AIR_BIKE.pivot]))
      need('each arm turns on its own axle', slip < 0.001 && arm[0][0] > 0.99999, slip)
      back[s].push(grip[1])
      const wrist = angle(j['lowerarm_' + s], j['hand_' + s], j['middle_01_' + s])
      need('wrists stay nearly straight', wrist >= 155, wrist)
    }
    // The seat carries the hips, and they don't rock.
    const hip = hips(j)
    need('hips stay on the seat', Math.abs(hip[2] - seatTop - 0.076) < 0.005, hip[2])
    const still = Math.max(...SIDES.map((s) => len(sub(j['thigh_' + s], loop[0].j['thigh_' + s]))))
    need('hips stay still', still < 0.005, still)
    need('leaning a little forward', lean(j) >= 15 && lean(j) <= 25, lean(j))
    const square = Math.atan2(j.upperarm_l[1] - j.upperarm_r[1], j.upperarm_l[0] - j.upperarm_r[0])
    need('shoulders stay square', Math.abs(square * DEG) <= 3, square * DEG)

    if (i % 3) continue
    // Drawn surfaces, not bones.
    const nearest = (points: Vec3[], to: (p: Vec3) => number) => Math.min(...points.map(to))
    const clear = (name: string, gap: number) => need(name, gap > 0 && gap < 1, gap)
    const toArms = (p: Vec3) => Math.min(toArm(p, f.prop, 1), toArm(p, f.prop2, -1))
    const fixed = skinGaps(skin, axleZ)
    clear('legs clear the frame', fixed.frame)
    clear('hands clear the body', fixed.body)
    clear('hands clear the monitor', fixed.monitor)
    clear('knees clear the arms', nearest(legs, toArms))
    const flat = (z: number) => at(crank, [0, 0, z]).slice(1)
    clear(
      'shoes clear the cranks',
      nearest(shoes, (p) => {
        const s = Math.sign(p[0])
        return toBeam(p, s * AIR_BIKE.crank.x, flat(0), flat(s * crankLength), AIR_BIKE.crank.half)
      })
    )
  }

  // Technique.
  const wrap = (d: number) => ((((d + 180) % 360) + 360) % 360) - 180
  for (const s of SIDES) {
    const step = 360 / n
    for (let i = 0; i < n; i++) {
      const by = wrap(turned[s][(i + 1) % n] - turned[s][i])
      need('pedals turn forward at a steady speed', by > step * 0.9 && by < step * 1.1, by)
      const apart = Math.abs(wrap(turned.l[i] - turned.r[i]))
      need('pedals stay half a turn apart', apart > 178, apart)
    }
    const leg = loop.map(({ j }) => knee(j, s))
    const [most, least] = [Math.max(...leg), Math.min(...leg)]
    need('bottom: knee slightly bent', most >= 140 && most <= 155, most)
    need('top: knee not cramped', least >= 65, least)
    const [far, near] = [Math.max(...back[s]), Math.min(...back[s])]
    need('handles travel', far - near >= 0.25, far - near)
    const pulled = turned[s][back[s].indexOf(far)]
    need('handles are back as their pedal drives down', Math.abs(wrap(pulled - 135)) <= 15, pulled)
    const pushed = turned[s][back[s].indexOf(near)]
    need('handles are forward half a turn later', Math.abs(wrap(pushed + 45)) <= 15, pushed)
    const elbows = loop.map(({ j }) => elbow(j, s))
    const [open, shut] = [Math.max(...elbows), Math.min(...elbows)]
    need('arms push out', open >= 135, open)
    need('arms pull in', shut <= 100, shut)
  }
  return failed
}

describe.each(ATHLETES)('air bike, %s athlete', (athlete) => {
  const { consts, loop } = bikeSamples(athlete)

  it('pedals and pushes with sound technique', () => {
    expect(consts).toMatchObject({ prop: 'air_bike_arm', prop2: 'air_bike_arm', env: 'air_bike' })
    expect(checkAirBike(consts, loop)).toEqual({})
  })

  const n = loop.length
  const once = (at: number, edit: (f: BikeSample) => void) => (f: Sample, i: number) => {
    if (i !== at) return
    const g = f as BikeSample
    // `copy` shares the skin, so give this fault its own.
    g.skin = { ...g.skin }
    edit(g)
  }
  const shift = (points: Vec3[], by: Vec3) => points.map((p) => add(p, by))
  /** Take the feet, or an arm and its hand, from another moment of the loop. */
  function borrowFeet(f: Sample, from: Sample, sides: readonly ('l' | 'r')[] = SIDES) {
    for (const s of sides) {
      for (const k of ['calf_', 'foot_', 'ball_']) f.j[k + s] = [...from.j[k + s]] as Vec3
      f.up[s] = from.up[s]
    }
  }
  function borrowArms(f: Sample, from: Sample) {
    for (const name of JOINT_NAMES)
      if (/^(upperarm|lowerarm|hand|thumb|index|middle|ring|pinky)/.test(name))
        f.j[name] = [...from.j[name]] as Vec3
    f.prop = from.prop
    f.prop2 = from.prop2
  }

  testFaults(
    loop,
    [
      [
        'a foot off its pedal',
        'feet stay on the pedals',
        once(20, (f) => (f.j.ball_r = add(f.j.ball_r, [0, 0.01, 0]))),
      ],
      [
        'pedaling backwards',
        'pedals turn forward at a steady speed',
        (f, i) => borrowFeet(f, loop[(n - i) % n]),
      ],
      [
        'pedaling in lurches',
        'pedals turn forward at a steady speed',
        (f, i) => borrowFeet(f, loop[Math.floor(i / 3) * 3]),
      ],
      [
        'a crank slipped round its axle',
        'pedals stay half a turn apart',
        (f, i) => borrowFeet(f, loop[(i + 4) % n], ['l']),
      ],
      ['a toe pointed at the floor', 'soles tip gently', once(9, (f) => (f.up.l = [0, -1, 0.5]))],
      ['a heel jammed down', 'ankles stay in range', once(0, (f) => (f.up.l = unit([0, 0.5, 1])))],
      [
        'a hand off its handle',
        'hands stay on the handles',
        once(40, (f) => (f.j.hand_l = add(f.j.hand_l, [0, 0, 0.01]))),
      ],
      [
        'an arm off its axle',
        'each arm turns on its own axle',
        once(8, (f) => (f.prop2[2][3] += 0.01)),
      ],
      [
        'a cocked wrist',
        'wrists stay nearly straight',
        once(48, (f) => (f.j.middle_01_l = add(f.j.middle_01_l, [0, 0.02, 0.08]))),
      ],
      [
        'standing on the pedals',
        'hips stay on the seat',
        (f) => SIDES.forEach((s) => (f.j['thigh_' + s][2] += 0.05)),
      ],
      [
        'rocking hips',
        'hips stay still',
        (f) => {
          const tip = 0.01 * Math.sin(2 * Math.PI * f.phase)
          f.j.thigh_l[2] += tip
          f.j.thigh_r[2] -= tip
        },
      ],
      [
        'hunching over the handles',
        'leaning a little forward',
        (f) => SIDES.forEach((s) => (f.j['upperarm_' + s][1] -= 0.15)),
      ],
      [
        'a body that twists with the arms',
        'shoulders stay square',
        (f) => (f.j.upperarm_l[1] -= 0.04 * Math.sin(2 * Math.PI * f.phase)),
      ],
      [
        'a fan too close to the feet',
        'legs clear the frame',
        once(24, (f) => (f.skin.shoes = f.skin.shoes.map(([x, y, z]) => [x * 0.6, y - 0.25, z]))),
      ],
      [
        'a knee swung out into an arm',
        'knees clear the arms',
        once(33, (f) => (f.skin.legs = shift(f.skin.legs, [0.1, -0.4, 0]))),
      ],
      [
        'shoes against the cranks',
        'shoes clear the cranks',
        once(
          24,
          (f) => (f.skin.shoes = f.skin.shoes.map(([x, y, z]) => [x - Math.sign(x) * 0.04, y, z]))
        ),
      ],
      [
        'hands dragged across the thighs',
        'hands clear the body',
        once(
          33,
          (f) => (f.skin.hands = f.skin.hands.map(([x, y, z]) => [x * 0.5, y + 0.1, z - 0.05]))
        ),
      ],
      [
        'hands on the monitor',
        'hands clear the monitor',
        once(
          0,
          (f) => (f.skin.hands = f.skin.hands.map(([x, y, z]) => [x * 0.3, y - 0.05, z - 0.12]))
        ),
      ],
      [
        'a seat set too low',
        'bottom: knee slightly bent',
        (f) => SIDES.forEach((s) => (f.j['calf_' + s][1] -= 0.06)),
      ],
      [
        'a seat right down',
        'top: knee not cramped',
        (f) => SIDES.forEach((s) => (f.j['thigh_' + s][2] -= 0.05)),
      ],
      ['arms held still', 'handles travel', (f) => borrowArms(f, loop[0])],
      ['arms held still, elbows bent', 'arms push out', (f) => borrowArms(f, loop[25])],
      ['arms held still, reaching', 'arms pull in', (f) => borrowArms(f, loop[70])],
      [
        'arms out of time with the pedals',
        'handles are back as their pedal drives down',
        (f, i) => borrowArms(f, loop[(i + Math.round(n / 4)) % n]),
      ],
      [
        'arms swapped with the legs',
        'handles are forward half a turn later',
        (f, i) => borrowArms(f, loop[(i + n / 2) % n]),
      ],
      ['a foot through the floor', 'above the floor', once(30, (f) => (f.j.ball_r[2] = -0.01))],
      ['a locked elbow', 'elbows never lock', once(10, (f) => flatten(f, LEFT_ARM, false))],
      ['a locked knee', 'knees never lock', once(60, (f) => flatten(f, LEFT_LEG, false))],
      [
        'an elbow bent backwards',
        'elbows bend the right way',
        once(30, (f) => flatten(f, LEFT_ARM, true)),
      ],
      [
        'a knee bent backwards',
        'knees bend the right way',
        once(10, (f) => flatten(f, LEFT_LEG, true)),
      ],
    ],
    (l, ran) => checkAirBike(consts, l, ran)
  )
})

describe('air bike equipment', () => {
  const player = createChalkPlayer('air_bike', MOTION_BASE64.air_bike)

  it('hands the renderer the cranks the shoes are turning', () => {
    const { motion, period } = player
    const f = createFrameInputs(motion)
    for (const t of [0, 0.2, 0.55, 0.9]) {
      const block = player.packed(t * period)
      sampleMotion(motion, t * period, f)
      const want = crankMatrix(f, motion.consts)!
      const got = block.subarray(BONE_FLOATS + SCENE_CRANK, BONE_FLOATS + SCENE_CRANK + 16)
      for (let r = 0; r < 4; r++)
        for (let c = 0; c < 4; c++) expect(got[c * 4 + r]).toBeCloseTo(want[r][c], 6)
    }
  })

  it('leaves the cranks out of every other clip', () => {
    const rower = createChalkPlayer('rower', MOTION_BASE64.rower)
    const at0 = BONE_FLOATS + SCENE_CRANK
    expect([...rower.packed(0).subarray(at0, at0 + 16)].every((v) => v === 0)).toBe(true)
    const { v } = equipment(rower.motion.consts).buffers()
    const bytes = new Uint8Array(v.buffer)
    for (let o = 32; o < bytes.length; o += VERTEX_BYTES) expect(bytes[o]).not.toBe(BONE_CRANK)
  })

  it('draws the right arm and pedal as mirror images of the left', () => {
    const { v } = equipment(player.motion.consts).buffers()
    const bytes = new Uint8Array(v.buffer)
    const reach = (bone: number, pick: (p: Vec3) => number) => {
      let best = -Infinity
      for (let k = 0; k < v.length / VERTEX_FLOATS; k++)
        if (bytes[k * VERTEX_BYTES + 32] === bone)
          best = Math.max(
            best,
            pick([...v.subarray(k * VERTEX_FLOATS, k * VERTEX_FLOATS + 3)] as Vec3)
          )
      return best
    }
    const { grip } = AIR_BIKE_ARM
    expect(reach(BONE_PROP, (p) => p[0])).toBeCloseTo(grip.at[0] + grip.half + 0.004, 4)
    expect(reach(BONE_PROP2, (p) => -p[0])).toBeCloseTo(
      reach(BONE_PROP, (p) => p[0]),
      6
    )
    // The left pedal is at the top of the piece and the right one at the bottom.
    const [, , long] = player.motion.consts.envDims!
    for (const s of [1, -1])
      expect(reach(BONE_CRANK, (p) => (p[0] * s > 0.12 ? p[2] * s : -1))).toBeCloseTo(
        long + AIR_BIKE.pedal.r,
        4
      )
  })
})

describe('machine clip sources', () => {
  it('records how each scripted machine clip was made, and from what', () => {
    const clips: Record<string, { method?: string; sources?: { license?: string }[] }> =
      machines.clips
    for (const slug of ['rower', 'ski_erg', 'air_bike']) {
      if (figureClipForSlug(slug) === null) continue
      expect(clips[slug]?.method).toBeTruthy()
      expect(clips[slug]?.sources?.length).toBeGreaterThan(0)
      for (const source of clips[slug].sources!) expect(source.license).toBeTruthy()
    }
  })
})
