/**
 * The female athlete's live ponytail (`chalk/ponytail.ts`).
 *
 * Regenerate the golden fixture after an intended change to her motion with
 *   UPDATE_PONYTAIL_FIXTURE=1 bun run test:unit -- exerciseFigurePonytail
 */
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { MOTION_BASE64 } from '../../assets/exercise-figure'
import { createChalkPlayer } from '../exerciseFigure/chalk/player'
import {
  colliderDistance,
  createPonytail,
  PONYTAIL_EQUIPMENT_RADIUS,
  PONYTAIL_HELD_BACK,
  PONYTAIL_HELD_BACK_REASONS,
  PONYTAIL_POINTS,
  ponytailEquipment,
} from '../exerciseFigure/chalk/ponytail'
import { BONE_FLOATS } from '../exerciseFigure/chalk/renderer'
import { FIGURE_CLIP_BY_SLUG } from '../exerciseFigure/clips'
import { JOINT_NAMES } from '../exerciseFigure/motion'
import type { ClipConsts } from '../exerciseFigure/types'

const FIXTURE = join(__dirname, '../exerciseFigure/__fixtures__/ponytail-golden.json')
const ROOT = join(__dirname, '../..')

/** Run in its own Bun process; prints heap capacity growth over 10,000 steps per clip. */
const ALLOCATION_PROBE = `
const { heapStats } = require('bun:jsc')
const { MOTION_BASE64 } = require(${JSON.stringify(join(ROOT, 'assets/exercise-figure'))})
const { createChalkPlayer } = require(${JSON.stringify(join(ROOT, 'lib/exerciseFigure/chalk/player'))})
const { BONE_FLOATS } = require(${JSON.stringify(join(ROOT, 'lib/exerciseFigure/chalk/renderer'))})
const { createPonytail } = require(${JSON.stringify(join(ROOT, 'lib/exerciseFigure/chalk/ponytail'))})
const ring = Array.from({ length: 1024 })
function grown(fn) {
  for (let i = 0; i < 3000; i++) fn(i)
  Bun.gc(true)
  const before = heapStats().heapCapacity
  for (let i = 0; i < 10000; i++) fn(i)
  return heapStats().heapCapacity - before
}
const out = {}
for (const name of ['kettlebell_swing', 'hip_thrust']) {
  const player = createChalkPlayer(name, MOTION_BASE64[name], { athlete: 'female' })
  const n = Math.round(player.period * 60)
  const bones = Array.from({ length: n + 1 }, (_, f) =>
    player.packed((f / 60) % player.period).slice(0, BONE_FLOATS))
  const tail = createPonytail(player.motion.consts)
  tail.reset(bones[0])
  const step = (i) => tail.step(bones[i % n], bones[(i % n) + 1])
  const steps = grown(step)
  const object = grown((i) => { step(i); ring[i & 1023] = { i } })
  const array = grown((i) => { step(i); ring[i & 1023] = [i] })
  out[name] = { steps, object, array }
}
process.stdout.write(JSON.stringify(out))
`
const SETTLE_STEPS = 30

type Clip = { consts: ClipConsts; bones: Float32Array[]; lap: number }
const clips = new Map<string, Clip>()

/** A clip's bones at 60 Hz, `laps` laps long, as the player packs them for the female athlete. */
function clip(name: string, laps = 2): Clip {
  const key = `${name}:${laps}`
  const cached = clips.get(key)
  if (cached) return cached
  const player = createChalkPlayer(name, MOTION_BASE64[name], { athlete: 'female' })
  const lap = Math.round(player.period * 60)
  const bones = Array.from({ length: lap * laps + 1 }, (_, f) =>
    player.packed((f / 60) % player.period).slice(0, BONE_FLOATS)
  )
  const made = { consts: player.motion.consts, bones, lap }
  clips.set(key, made)
  return made
}

type Stepper = {
  reset(bones: Float32Array): void
  step(prev: Float32Array, next: Float32Array, settling?: boolean): void
}

/** Reset at the first pose, settle there for half a second, then play `frames` frames. */
function play(
  tail: Stepper,
  points: () => Float64Array,
  bones: Float32Array[],
  frames: number,
  each: (frame: number, P: Float64Array) => void
) {
  tail.reset(bones[0])
  for (let s = 0; s < SETTLE_STEPS; s++) tail.step(bones[0], bones[0], true)
  for (let f = 1; f <= frames; f++) {
    tail.step(bones[f - 1], bones[f])
    each(f, points())
  }
}

/** Deepest overlap of the tail's free points with the equipment, metres. */
function penetration(consts: Parameters<typeof ponytailEquipment>[0], P: Float64Array) {
  let deepest = 0
  for (const c of ponytailEquipment(consts))
    for (let k = 2; k < PONYTAIL_POINTS; k++) {
      const d = colliderDistance(c, P[k * 3], P[k * 3 + 1], P[k * 3 + 2])
      deepest = Math.max(deepest, PONYTAIL_EQUIPMENT_RADIUS[k] - d)
    }
  return deepest
}

describe('createPonytail', () => {
  it('matches the golden fixture on goblet, lunge and kettlebell swing', () => {
    const golden: Record<string, string[]> = {}
    for (const name of ['goblet', 'lunge', 'kettlebell_swing']) {
      const { consts, bones } = clip(name)
      const tail = createPonytail(consts)
      const samples: string[] = []
      play(
        tail,
        () => tail.points,
        bones,
        120,
        (f, P) => {
          // Every 10th frame, in tenths of a millimetre.
          if (f % 10 === 0) samples.push(Array.from(P, (v) => Math.round(v * 1e4)).join(' '))
        }
      )
      golden[name] = samples
    }
    if (process.env.UPDATE_PONYTAIL_FIXTURE)
      writeFileSync(FIXTURE, JSON.stringify(golden, null, 2) + '\n')
    expect(existsSync(FIXTURE)).toBe(true)
    const stored = JSON.parse(readFileSync(FIXTURE, 'utf8')) as Record<string, string[]>
    expect(Object.keys(stored)).toEqual(Object.keys(golden))
    for (const name of Object.keys(golden)) {
      expect(stored[name].length).toBe(12)
      golden[name].forEach((sample, i) => {
        const now = sample.split(' ').map(Number)
        const then = stored[name][i].split(' ').map(Number)
        // Allow one unit of rounding (0.1 mm) for floating-point differences between machines.
        const off = now.map((v, j) => Math.abs(v - then[j])).filter((d) => d > 1)
        expect({ name, sample: i, off }).toEqual({ name, sample: i, off: [] })
      })
    }
    expect(readFileSync(FIXTURE).byteLength).toBeLessThan(20_000)
  })

  it('stays within 6 mm of the landing-page port on calm clips, after the first lap', () => {
    // The port lets a point keep the velocity that carried it into her body or the floor, so
    // with her head still the tail slid round her or bounced for ever (glute_bridge_march).
    // Ours drops it once the head is calm. The tail falls from its first shape a little
    // differently (up to 15 cm apart in the first frames); from the second lap they match.
    for (const name of ['goblet', 'lunge', 'plank']) {
      const { consts, bones, lap } = clip(name)
      const tail = createPonytail(consts)
      const reference = createSpikeTail()
      const ours: Float64Array[] = []
      play(
        tail,
        () => tail.points,
        bones,
        lap * 2,
        (_, P) => ours.push(P.slice())
      )
      let worst = 0
      play(
        reference,
        () => reference.P,
        bones,
        lap * 2,
        (f, P) => {
          if (f <= lap) return
          for (let i = 0; i < P.length; i += 3)
            worst = Math.max(
              worst,
              Math.hypot(
                P[i] - ours[f - 1][i],
                P[i + 1] - ours[f - 1][i + 1],
                P[i + 2] - ours[f - 1][i + 2]
              )
            )
        }
      )
      expect({ name, within6mm: worst < 0.006 }).toEqual({ name, within6mm: true })
    }
  })

  it('allocates nothing per step', () => {
    // JavaScriptCore only counts live objects at a collection, so heap stats taken before and
    // after a run under Bun.gc(true) can't see short-lived garbage: it is collected before it
    // is counted. What does move is the heap's capacity, the blocks it has reserved. After a
    // full collection in a small heap there is little spare room, so anything allocated in
    // the run reserves new blocks. The probe therefore runs in a fresh Bun process: in this
    // one, other test files leave free blocks behind that can hide an allocation. Two
    // controls prove it can see allocation: the same steps plus one small object, or one
    // small array, per step must each grow the heap by well over 64 KB.
    const result = spawnSync(process.execPath, ['-e', ALLOCATION_PROBE], { encoding: 'utf8' })
    expect(result.stderr).toBe('')
    const growth = JSON.parse(result.stdout) as Record<
      string,
      { steps: number; object: number; array: number }
    >
    for (const [name, { steps, object, array }] of Object.entries(growth)) {
      expect({ name, object: object > 65_536, array: array > 65_536 }).toEqual({
        name,
        object: true,
        array: true,
      })
      // At most two 16 KB blocks over 10,000 steps, slack for the JIT's own bookkeeping. One
      // 16-byte object a step would reserve 160 KB.
      expect({ name, steps, under: steps <= 32_768 }).toEqual({ name, steps, under: true })
    }
    // A child process stepping every clip 30,000 times: 4.5 s on an idle Mac, more under load.
  }, 60_000)

  it('keeps the tail out of the bench and the box', () => {
    // Recorded motion: the tail clears the bench on bench_press and the box on box_jump. On
    // hip_thrust and ez_curl_skullcrusher it touches the bench, which the port without
    // colliders goes into.
    for (const name of ['bench_press', 'box_jump', 'hip_thrust', 'ez_curl_skullcrusher']) {
      const { consts, bones, lap } = clip(name)
      const tail = createPonytail(consts)
      const reference = createSpikeTail()
      let ours = 0
      let theirs = 0
      play(
        tail,
        () => tail.points,
        bones,
        lap * 2,
        (_, P) => {
          ours = Math.max(ours, penetration(consts, P))
        }
      )
      play(
        reference,
        () => reference.P,
        bones,
        lap * 2,
        (_, P) => {
          theirs = Math.max(theirs, penetration(consts, P))
        }
      )
      expect({ name, ours: ours <= 0.005 }).toEqual({ name, ours: true })
      if (name === 'hip_thrust' || name === 'ez_curl_skullcrusher')
        expect({ name, without: theirs > 0.02 }).toEqual({ name, without: true })
    }
    // The same bench and box raised into her hanging tail: its tip 10 cm below the top.
    for (const name of ['bench_press', 'box_jump']) {
      const { consts, bones, lap } = clip(name)
      const reference = createSpikeTail()
      reference.reset(bones[0])
      for (let s = 0; s < SETTLE_STEPS; s++) reference.step(bones[0], bones[0])
      const tip = [reference.P[27], reference.P[28], reference.P[29] + 0.1]
      const envM = consts.envM!.map((row) => row.slice())
      const top = consts.envDims![2]
      for (let r = 0; r < 3; r++) envM[r][3] = tip[r] - envM[r][2] * top
      const raised = { ...consts, envM }
      const tail = createPonytail(raised)
      const without = createSpikeTail()
      let ours = 0
      let theirs = 0
      play(
        tail,
        () => tail.points,
        bones,
        lap * 2,
        (_, P) => {
          ours = Math.max(ours, penetration(raised, P))
        }
      )
      play(
        without,
        () => without.P,
        bones,
        lap * 2,
        (_, P) => {
          theirs = Math.max(theirs, penetration(raised, P))
        }
      )
      expect({ name, ours: ours <= 0.005, without: theirs > 0.02 }).toEqual({
        name,
        ours: true,
        without: true,
      })
    }
  })

  it('comes to rest at a still pose instead of feeding itself', () => {
    // Held still, these flailed at 20–60 mm a frame for ever: on the floor (glute_bridge_march,
    // where the app starts it) and against her body (walking_rdl_reach, jump_squat).
    for (const [name, phase] of [
      ['glute_bridge_march', 0.35],
      ['walking_rdl_reach', 0.25],
      ['jump_squat', 0],
      ['trap_bar_deadlift', 0.25],
    ] as const) {
      const player = createChalkPlayer(name, MOTION_BASE64[name], { athlete: 'female' })
      const B = player.packed(phase * player.period).slice(0, BONE_FLOATS)
      const tail = createPonytail(player.motion.consts)
      tail.reset(B)
      for (let s = 0; s < SETTLE_STEPS; s++) tail.step(B, B, true)
      for (let s = 0; s < 180; s++) tail.step(B, B)
      const P = tail.points
      let moved = 0
      for (let s = 0; s < 60; s++) {
        const before = [P[27], P[28], P[29]]
        tail.step(B, B)
        moved += Math.hypot(P[27] - before[0], P[28] - before[1], P[29] - before[2])
      }
      expect({ name, still: moved / 60 < 0.001 }).toEqual({ name, still: true })
    }
  })

  it('pushes a blended chain out of the bench without touching its own state', () => {
    // Two clear chains blended in a straight line can cut through a bench edge: the player
    // pushes the blend back out before drawing it.
    const { consts, bones } = clip('hip_thrust')
    const tail = createPonytail(consts)
    tail.reset(bones[0])
    tail.step(bones[0], bones[1])
    const state = Array.from(tail.points)
    const chain = Float64Array.from(tail.points)
    // Every free point at the bench pad's centre.
    const pad = ponytailEquipment(consts).find((c) => c.kind === 'box')
    if (pad?.kind !== 'box') throw new Error('hip_thrust has no bench')
    const centre = pad.centre
    for (let k = 2; k < PONYTAIL_POINTS; k++) chain.set(centre, k * 3)
    expect(penetration(consts, chain)).toBeGreaterThan(0.05)
    tail.clearEquipment(chain)
    expect(penetration(consts, chain)).toBeLessThan(1e-9)
    expect(Array.from(tail.points)).toEqual(state)
  })

  it('advances one frame per step and exposes ten finite points', () => {
    const { consts, bones } = clip('goblet')
    const tail = createPonytail(consts)
    expect(tail.points.length).toBe(PONYTAIL_POINTS * 3)
    tail.reset(bones[0])
    tail.step(bones[0], bones[1])
    expect(Array.from(tail.points).every(Number.isFinite)).toBe(true)
  })
})

describe('PONYTAIL_HELD_BACK', () => {
  it('names only real clips, each with a reason', () => {
    const known = new Set([...Object.keys(MOTION_BASE64), ...Object.values(FIGURE_CLIP_BY_SLUG)])
    expect([...PONYTAIL_HELD_BACK].filter((c) => !known.has(c))).toEqual([])
    expect(
      Object.entries(PONYTAIL_HELD_BACK_REASONS).filter(([, reason]) => reason.trim().length < 10)
    ).toEqual([])
    expect([...PONYTAIL_HELD_BACK].sort()).toEqual(Object.keys(PONYTAIL_HELD_BACK_REASONS).sort())
  })
})

// ---------------------------------------------------------------------------------------------
// Reference: the spike's port of the landing page's `simulate` (gallery/asrafit-33/source/
// hair.ts), from docs/exercise-figure/ponytail-live-spike.md, laid out but otherwise unchanged.
// No equipment, no whip limit.

const SPIKE_HEAD = (JOINT_NAMES as readonly string[]).indexOf('head')
const SPIKE_SEG = 0.041
const SPIKE_N = 10
const SPIKE_SUB = 4
const SPIKE_DT = 1 / 60 / SPIKE_SUB
const SPIKE_BEND = [0, 0, 0.007, 0.0035, 0.002, 0.0015, 0.0015, 0.0015, 0.0015, 0.0015]
function spikeGirth(t: number) {
  const s = (a: number, b: number) => {
    const u = Math.max(0, Math.min(1, (t - a) / (b - a)))
    return u * u * (3 - 2 * u)
  }
  return 0.0145 + 0.0165 * s(0.03, 0.5) - 0.021 * s(0.5, 1) ** 1.25
}
const SPIKE_PADR = Array.from({ length: SPIKE_N }, (_, k) => spikeGirth(k / (SPIKE_N - 1)) * 0.45)
const SPIKE_SPEC: [string, number[], string, number[], number, number][] = [
  ['head', [0, -0.012, 0.735], 'head', [0, -0.012, 0.735], 0.088, 0],
  ['neck_01', [0, 0, 0.575], 'head', [0, -0.012, 0.735], 0.052, 0],
  ['spine_03', [0, 0, 0.177], 'spine_05', [0, 0, 0.457], 0.098, 0],
  ['upperarm_l', [0.191, 0, 0.48], 'upperarm_r', [-0.191, 0, 0.48], 0.07, 0.12],
  ['upperarm_l', [0.191, 0, 0.48], 'lowerarm_l', [0.191, 0, 0.202], 0.043, 0],
  ['upperarm_r', [-0.191, 0, 0.48], 'lowerarm_r', [-0.191, 0, 0.202], 0.043, 0],
]
const SPIKE_NC = SPIKE_SPEC.length
const SPIKE_SB = SPIKE_SPEC.map((s) => [
  (JOINT_NAMES as readonly string[]).indexOf(s[0]),
  (JOINT_NAMES as readonly string[]).indexOf(s[2]),
])
const SPIKE_TIE = [0, 0.046, 0.798]
const SPIKE_OUT = [0, 0.88, 0.47].map((x) => x / Math.hypot(0, 0.88, 0.47))

function spikeApply(
  B: Float32Array,
  i: number,
  x: number,
  y: number,
  z: number,
  out: Float64Array,
  o: number
) {
  const a = i * 16
  for (let r = 0; r < 3; r++)
    out[o + r] = B[a + r] * x + B[a + 4 + r] * y + B[a + 8 + r] * z + B[a + 12 + r]
}

function createSpikeTail() {
  const N = SPIKE_N
  const SEG = SPIKE_SEG
  const DT = SPIKE_DT
  const P = new Float64Array(N * 3)
  const Q = new Float64Array(N * 3)
  const C0 = new Float64Array(SPIKE_NC * 7)
  const C1 = new Float64Array(SPIKE_NC * 7)
  const C = new Float64Array(SPIKE_NC * 7)
  const R0 = new Float64Array(3)
  const R1 = new Float64Array(3)
  const O0 = new Float64Array(3)
  const O1 = new Float64Array(3)
  const T = new Float64Array(3)
  let started = false
  function cols(B: Float32Array, out: Float64Array) {
    for (let c = 0; c < SPIKE_NC; c++) {
      const s = SPIKE_SPEC[c]
      const [ia, ib] = SPIKE_SB[c]
      const o = c * 7
      spikeApply(B, ia, s[1][0], s[1][1], s[1][2], out, o)
      spikeApply(B, ib, s[3][0], s[3][1], s[3][2], out, o + 3)
      out[o + 6] = s[4]
      if (s[5]) {
        const f = s[5]
        for (let i = 0; i < 3; i++) {
          const a = out[o + i]
          const b = out[o + 3 + i]
          out[o + i] = a + (b - a) * f
          out[o + 3 + i] = b + (a - b) * f
        }
      }
    }
  }
  function frameOf(B: Float32Array, R: Float64Array, O: Float64Array) {
    spikeApply(B, SPIKE_HEAD, SPIKE_TIE[0], SPIKE_TIE[1], SPIKE_TIE[2], R, 0)
    spikeApply(B, SPIKE_HEAD, 0, 0, 0, T, 0)
    spikeApply(B, SPIKE_HEAD, SPIKE_OUT[0], SPIKE_OUT[1], SPIKE_OUT[2], O, 0)
    for (let i = 0; i < 3; i++) O[i] -= T[i]
  }
  function reset(B: Float32Array) {
    frameOf(B, R1, O1)
    for (let k = 0; k < N; k++)
      for (let i = 0; i < 3; i++) {
        const v =
          k < 2 ? R1[i] + O1[i] * SEG * k : R1[i] + O1[i] * SEG + (i === 2 ? -SEG * (k - 1) : 0)
        P[k * 3 + i] = Q[k * 3 + i] = v
      }
    started = true
  }
  function push(k: number) {
    const pr = SPIKE_PADR[k]
    let px = P[k * 3]
    let py = P[k * 3 + 1]
    let pz = P[k * 3 + 2]
    for (let c = 0; c < SPIKE_NC; c++) {
      const o = c * 7
      const ax = C[o]
      const ay = C[o + 1]
      const az = C[o + 2]
      const abx = C[o + 3] - ax
      const aby = C[o + 4] - ay
      const abz = C[o + 5] - az
      const r = C[o + 6]
      const l = abx * abx + aby * aby + abz * abz
      let t = l > 1e-9 ? ((px - ax) * abx + (py - ay) * aby + (pz - az) * abz) / l : 0
      t = t < 0 ? 0 : t > 1 ? 1 : t
      const cx = ax + abx * t
      const cy = ay + aby * t
      const cz = az + abz * t
      const dx = px - cx
      const dy = py - cy
      const dz = pz - cz
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz)
      if (d < r + pr) {
        let nx = 0
        let ny = 1
        let nz = 0
        if (d > 1e-6) {
          nx = dx / d
          ny = dy / d
          nz = dz / d
        }
        const qx = cx + nx * (r + pr)
        const qy = cy + ny * (r + pr)
        const qz = cz + nz * (r + pr)
        Q[k * 3] += qx - px
        Q[k * 3 + 1] += qy - py
        Q[k * 3 + 2] += qz - pz
        px = qx
        py = qy
        pz = qz
      }
    }
    if (pz < 0.02) pz = 0.02
    P[k * 3] = px
    P[k * 3 + 1] = py
    P[k * 3 + 2] = pz
  }
  function step(B0: Float32Array, B1: Float32Array) {
    if (!started) reset(B0)
    frameOf(B0, R0, O0)
    frameOf(B1, R1, O1)
    const jx = R1[0] - R0[0]
    const jy = R1[1] - R0[1]
    const jz = R1[2] - R0[2]
    const jumped = Math.sqrt(jx * jx + jy * jy + jz * jz) > 0.25
    if (jumped)
      for (let k = 0; k < N; k++) {
        P[k * 3] += jx
        P[k * 3 + 1] += jy
        P[k * 3 + 2] += jz
        Q[k * 3] += jx
        Q[k * 3 + 1] += jy
        Q[k * 3 + 2] += jz
      }
    cols(B0, C0)
    cols(B1, C1)
    for (let s = 1; s <= SPIKE_SUB; s++) {
      const u = jumped ? 1 : s / SPIKE_SUB
      for (let c = 0; c < SPIKE_NC; c++) {
        const o = c * 7
        for (let i = 0; i < 6; i++) C[o + i] = C0[o + i] + (C1[o + i] - C0[o + i]) * u
        C[o + 6] = C1[o + 6]
      }
      const rx = R0[0] + (R1[0] - R0[0]) * u
      const ry = R0[1] + (R1[1] - R0[1]) * u
      const rz = R0[2] + (R1[2] - R0[2]) * u
      let ox = O0[0] + (O1[0] - O0[0]) * u
      let oy = O0[1] + (O1[1] - O0[1]) * u
      let oz = O0[2] + (O1[2] - O0[2]) * u
      const ol = Math.sqrt(ox * ox + oy * oy + oz * oz) || 1
      ox /= ol
      oy /= ol
      oz /= ol
      const tx = rx + ox * SEG
      const ty = ry + oy * SEG
      const tz = rz + oz * SEG
      let ax = tx - P[3]
      let ay = ty - P[4]
      let az = tz - P[5]
      for (let k = 2; k < N; k++) {
        const i = k * 3
        let vx = P[i] - Q[i]
        let vy = P[i + 1] - Q[i + 1]
        let vz = P[i + 2] - Q[i + 2]
        vx += (ax - vx) * 7 * DT
        vy += (ay - vy) * 7 * DT
        vz += (az - vz) * 7 * DT
        ax = vx
        ay = vy
        az = vz
        Q[i] = P[i]
        Q[i + 1] = P[i + 1]
        Q[i + 2] = P[i + 2]
        const f = 1 - 1.2 * DT
        P[i] += vx * f
        P[i + 1] += vy * f
        P[i + 2] += vz * f - 9.81 * DT * DT
      }
      for (let i = 0; i < 6; i++) Q[i] = P[i]
      P[0] = rx
      P[1] = ry
      P[2] = rz
      P[3] = tx
      P[4] = ty
      P[5] = tz
      for (let k = 2; k < N; k++) {
        const i = k * 3
        const w = SPIKE_BEND[k]
        for (let c = 0; c < 3; c++) {
          const t = 2 * P[i - 3 + c] - P[i - 6 + c]
          P[i + c] += (t - P[i + c]) * w
        }
      }
      for (let it = 0; it < 14; it++)
        for (let k = 2; k < N; k++) {
          const i = k * 3
          const h = i - 3
          {
            const dx = P[i] - P[h]
            const dy = P[i + 1] - P[h + 1]
            const dz = P[i + 2] - P[h + 2]
            const l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1
            const f = (l - SEG) / l
            if (k === 2) {
              P[i] -= dx * f
              P[i + 1] -= dy * f
              P[i + 2] -= dz * f
            } else {
              const g = f * 0.5
              P[h] += dx * g
              P[h + 1] += dy * g
              P[h + 2] += dz * g
              P[i] -= dx * g
              P[i + 1] -= dy * g
              P[i + 2] -= dz * g
            }
          }
          {
            const m2 = i - 6
            const ex = P[i] - P[m2]
            const ey = P[i + 1] - P[m2 + 1]
            const ez = P[i + 2] - P[m2 + 2]
            const m = Math.sqrt(ex * ex + ey * ey + ez * ez) || 1
            const L = SEG * 1.82
            if (m < L) {
              const g = (L - m) / m
              if (k < 4) {
                P[i] += ex * g
                P[i + 1] += ey * g
                P[i + 2] += ez * g
              } else {
                const h2 = g * 0.5
                P[i] += ex * h2
                P[i + 1] += ey * h2
                P[i + 2] += ez * h2
                P[m2] -= ex * h2
                P[m2 + 1] -= ey * h2
                P[m2 + 2] -= ez * h2
              }
            }
          }
          push(k)
        }
    }
  }
  return { P, step, reset }
}
