import { MOTION_BASE64 } from '../../assets/exercise-figure'
import machines from '../../scripts/exercise-figure/manifest-machines.json'
import { BONE_ENV, equipment } from '../exerciseFigure/chalk/apparatus'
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
import { SCENE_TAIL } from '../exerciseFigure/chalk/renderer'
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
  ROWER,
  ROWER_HANDLE,
  ROWER_SEAT,
  TRAINER,
  WEDGE_RIG,
} from '../exerciseFigure/rig/constants'
import type { Athlete } from '../exerciseFigure/athlete'
import type { ClipConsts, Vec3 } from '../exerciseFigure/types'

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

/** Every check that has run, by name. */
const CHECKS = new Set<string>()

/** Collects the names of failed checks, with the first bad value. */
function report() {
  const failed: Record<string, string> = {}
  const need = (name: string, ok: boolean, detail: number | string) => {
    CHECKS.add(name)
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
    // Elbows fold down and back, knees fold up and forward.
    need(
      'elbows bend the right way',
      dot(bend('upperarm_', 'lowerarm_', 'hand_'), [0, 0.35, -1]) > 0,
      s
    )
    need('knees bend the right way', dot(bend('thigh_', 'calf_', 'foot_'), [0, -0.35, 1]) > 0, s)
  }
}

const ROWER_GRIP_X = 0.21

function checkRower(consts: ClipConsts, loop: Sample[], athlete: Athlete) {
  const { failed, need } = report()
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

describe.each(ATHLETES)('rower, %s athlete', (athlete) => {
  const { consts, loop } = samples('rower', athlete)

  it('rows a full stroke with sound technique', () => {
    expect(consts).toMatchObject({ prop: 'rower_handle', prop2: 'rower_seat', env: 'rower' })
    expect(checkRower(consts, loop, athlete)).toEqual({})
  })

  // ----------------------------------------------------- and the checks that matter most can fail

  const UPPER = JOINT_NAMES.filter((n) => !/^(pelvis|thigh|calf|foot|ball)/.test(n))
  const ARM = /^(lowerarm|hand|thumb|index|middle|ring|pinky)/
  const copy = (f: Sample): Sample => ({
    ...f,
    j: Object.fromEntries(Object.entries(f.j).map(([k, p]) => [k, [...p] as Vec3])),
    up: { ...f.up },
    prop: f.prop.map((r) => [...r]),
    prop2: f.prop2.map((r) => [...r]),
  })
  const broken = (edit: (f: Sample, i: number) => void) =>
    loop.map((f, i) => {
      const g = copy(f)
      edit(g, i)
      return g
    })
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

  /** Put a joint on the line between its neighbours, or mirror it through that line. */
  function flatten({ j }: Sample, [a, b, c]: [string, string, string], mirror: boolean) {
    const line = sub(j[c], j[a])
    const on = add(j[a], mul(line, dot(sub(j[b], j[a]), line) / dot(line, line)))
    j[b] = mirror ? sub(mul(on, 2), j[b]) : on
  }
  const nearCatch = (f: Sample) => f.phase < 0.03 || f.phase > 0.97
  const LEFT_ARM: [string, string, string] = ['upperarm_l', 'lowerarm_l', 'hand_l']
  const LEFT_LEG: [string, string, string] = ['thigh_l', 'calf_l', 'foot_l']

  const FAULTS: [string, string, (f: Sample, i: number) => void][] = [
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
    ['arms that never pull', 'arms pull once a stroke', (f) => setElbows(f, 165)],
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
      'the chain never goes thin',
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

  // Each fault is run once, and the last test reads the same results.
  const results = new Map<string, string[]>()
  const caughtBy = ([fault, , edit]: (typeof FAULTS)[number]) => {
    const names = results.get(fault) ?? Object.keys(checkRower(consts, broken(edit), athlete))
    results.set(fault, names)
    return names
  }

  it.each(FAULTS)('catches %s', (...fault) => {
    expect(caughtBy(fault)).toContain(fault[1])
  })

  it('has every check fail for at least one fault', () => {
    const caught = FAULTS.flatMap(caughtBy)
    expect([...CHECKS].filter((name) => !caught.includes(name))).toEqual([])
  })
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

describe('rower ponytail', () => {
  // The tail settles from rest whenever the figure starts or comes back from a pause. With her head
  // tipped forward it settled folded over the top of her head.
  it('hangs behind her head from every point the stroke can start at', () => {
    const player = createChalkPlayer('rower', MOTION_BASE64.rower, { athlete: 'female' })
    const head = JOINT_NAMES.indexOf('head') * 16
    const folded: number[] = []
    for (let i = 0; i < 24; i++) {
      // Going back in time settles the tail again.
      player.packed(player.period, 0)
      const block = player.packed((i / 24) * player.period, 0)
      const back = (k: number) => {
        const o = BONE_FLOATS + SCENE_TAIL + k * 4
        return dot(
          sub(
            [block[o], block[o + 1], block[o + 2]],
            [block[head + 12], block[head + 13], block[head + 14]]
          ),
          [block[head + 4], block[head + 5], block[head + 6]]
        )
      }
      if (back(PONYTAIL_POINTS - 1) < back(0) - 0.05) folded.push(i / 24)
    }
    expect(folded).toEqual([])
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
