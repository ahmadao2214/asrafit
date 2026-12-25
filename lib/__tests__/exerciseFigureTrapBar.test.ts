import { MOTION_BASE64 } from '../../assets/exercise-figure'
import type { Athlete } from '../exerciseFigure/athlete'
import { meshesForClip } from '../exerciseFigure/chalk/meshes'
import { createChalkPlayer } from '../exerciseFigure/chalk/player'
import { apply, BONE_FLOATS, dot, len, mix, sub, unit } from '../exerciseFigure/chalk/pose'
import { narrow } from '../exerciseFigure/chalk/female'
import { VERTEX_BYTES, VERTEX_FLOATS } from '../exerciseFigure/chalk/sculpt'
import {
  base64ToBytes,
  createFrameInputs,
  decodeMotion,
  JOINT_NAMES,
  sampleMotion,
} from '../exerciseFigure/motion'
import { TRAPBAR_HALF_GRIP_X, TRAPBAR_HEX } from '../exerciseFigure/rig/constants'
import type { FrameInputs, Vec3 } from '../exerciseFigure/types'

// The Trap Bar Deadlift demo (#560), measured from the shipped bytes. Its hands used to slide up to
// 7 cm inside the handles, and a level camera drew the frame as one straight bar.
//
// Metres, z up. The athlete faces -y, and +x is their left.

const CLIP = 'trap_bar_deadlift'
const SIDES = [
  ['l', 1],
  ['r', -1],
] as const
const ATHLETES: Athlete[] = ['standard', 'female']
const DEG = 180 / Math.PI

const motion = decodeMotion(base64ToBytes(MOTION_BASE64[CLIP]))
const { fps } = motion.consts

/** One loop at twice the frame rate, as the named athlete's joints. */
const loop = (athlete: Athlete): FrameInputs[] =>
  Array.from({ length: motion.loopFrames * 2 }, (_, i) => {
    const f = structuredClone(sampleMotion(motion, i / (2 * fps), createFrameInputs(motion)))
    if (athlete === 'female') narrow(f.joints)
    return f
  })
const angle = (a: Vec3, b: Vec3, c: Vec3) =>
  Math.acos(Math.max(-1, dot(unit(sub(a, b)), unit(sub(c, b))))) * DEG
/** A world point in the bar's frame. The bar never turns, so only its middle moves. */
const onBar = (f: FrameInputs, p: Vec3): Vec3 =>
  sub(p, [f.propM![0][3], f.propM![1][3], f.propM![2][3]])
const lean = (f: FrameInputs) => {
  const d = sub(f.joints.neck_01, f.joints.pelvis)
  return Math.acos(d[2] / len(d)) * DEG
}
const lowest = (frames: FrameInputs[]) =>
  frames.reduce((a, b) => (b.propM![2][3] < a.propM![2][3] ? b : a))

function toSegment(p: Vec3, a: Vec3, b: Vec3) {
  const d = sub(b, a)
  const t = Math.max(0, Math.min(1, dot(sub(p, a), d) / dot(d, d)))
  return len(sub(p, mix(a, b, t)))
}

describe.each(ATHLETES)('trap bar deadlift, %s athlete', (athlete) => {
  const frames = loop(athlete)

  it('keeps each fist round the middle of its own handle, thumb forward', () => {
    for (const f of frames) {
      for (const [s, sign] of SIDES) {
        const J = f.joints
        // Between the knuckles and the fingertips, where a closed hand holds a bar.
        const fist = onBar(f, mix(J['middle_01_' + s], J['middle_03_' + s], 0.5))
        expect(Math.abs(fist[0] - sign * TRAPBAR_HALF_GRIP_X)).toBeLessThan(0.008)
        expect(Math.abs(fist[1])).toBeLessThan(0.02)
        expect(Math.abs(fist[2])).toBeLessThan(0.02)
        const across = unit(sub(J['index_01_' + s], J['pinky_01_' + s]))
        expect(across[1]).toBeLessThan(-0.98)
      }
    }
  })

  it('lifts from the floor with bent knees, a flat-back lean and long arms', () => {
    const bottom = lowest(frames)
    const highest = Math.max(...frames.map((f) => f.propM![2][3]))
    expect(highest - bottom.propM![2][3]).toBeGreaterThan(0.55)
    expect(lean(bottom)).toBeLessThan(60)
    for (const [s] of SIDES) {
      const J = bottom.joints
      expect(angle(J['thigh_' + s], J['calf_' + s], J['foot_' + s])).toBeLessThan(85)
      for (const f of frames) {
        const E = angle(f.joints['upperarm_' + s], f.joints['lowerarm_' + s], f.joints['hand_' + s])
        expect(E).toBeGreaterThan(160)
        expect(E).toBeLessThan(177)
      }
    }
  })

  it('stands inside the frame without touching it', () => {
    const { rail, depth, corner, tubeR, plate, plateR } = TRAPBAR_HEX
    const tubes: [Vec3, Vec3][] = [-1, 1].flatMap((s): [Vec3, Vec3][] => [
      [
        [-rail, s * depth, 0],
        [rail, s * depth, 0],
      ],
      ...[-1, 1].map((end): [Vec3, Vec3] => [
        [s * rail, end * depth, 0],
        [s * corner, 0, 0],
      ]),
    ])
    const player = createChalkPlayer(CLIP, MOTION_BASE64[CLIP], { athlete, tail: false })
    const { v } = meshesForClip(player.motion.consts, athlete)[0]
    const bytes = new Uint8Array(v.buffer, v.byteOffset, v.byteLength)
    let clearance = Infinity
    let floor = Infinity
    const steps = 24
    for (let i = 0; i < steps; i++) {
      const B = player.packed((i / steps) * player.period)
      const bar = BONE_FLOATS + 12 + 12
      const middle: Vec3 = [B[bar], B[bar + 1], B[bar + 2]]
      for (let k = 0; k < v.length / VERTEX_FLOATS; k++) {
        const at = k * VERTEX_BYTES + 32
        // Part 8 is her hair. The hands and their fingers (1, 2) are on the bar on purpose.
        if (bytes[at + 3] > 7) continue
        const o = k * VERTEX_FLOATS
        const bind: Vec3 = [v[o], v[o + 1], v[o + 2]]
        const p = mix(apply(B, bytes[at], bind), apply(B, bytes[at + 1], bind), bytes[at + 2] / 255)
        floor = Math.min(floor, p[2])
        const q = sub(p, middle)
        for (const [a, b] of tubes) clearance = Math.min(clearance, toSegment(q, a, b) - tubeR)
        const past = Math.max(plate[0] - Math.abs(q[0]), Math.abs(q[0]) - plate[1])
        clearance = Math.min(clearance, Math.max(past, Math.hypot(q[1], q[2]) - plateR))
      }
    }
    expect(clearance).toBeGreaterThan(0.015)
    expect(floor).toBeGreaterThan(-0.001)
  })
})

describe('trap bar deadlift', () => {
  const frames = loop('standard')

  it('rests its plates on the floor and never puts them through it', () => {
    const gap = lowest(frames).propM![2][3] - TRAPBAR_HEX.plateR
    expect(gap).toBeGreaterThan(-0.0005)
    expect(gap).toBeLessThan(0.003)
  })

  it('keeps the feet planted and closes the loop without a jump', () => {
    const moved = (a: FrameInputs, b: FrameInputs, names: readonly string[]) =>
      Math.max(...names.map((n) => len(sub(a.joints[n], b.joints[n]))))
    for (const f of frames)
      expect(moved(f, frames[0], ['foot_l', 'foot_r', 'ball_l', 'ball_r'])).toBeLessThan(0.002)
    expect(moved(frames[frames.length - 1], frames[0], JOINT_NAMES)).toBeLessThan(0.002)
  })

  it('takes its body from the recorded floor deadlift, frame for frame', () => {
    const source = decodeMotion(base64ToBytes(MOTION_BASE64.conventional_deadlift))
    expect(motion.loopFrames).toBe(source.loopFrames)
    const body = JOINT_NAMES.filter((n) => !/^(lowerarm|hand)_|^[a-z]+_0\d_[lr]$/.test(n))
    expect(body).toHaveLength(21)
    const f = createFrameInputs(source)
    for (let i = 0; i < source.loopFrames; i++) {
      sampleMotion(source, i / fps, f)
      for (const n of body)
        expect(len(sub(f.joints[n], frames[i * 2].joints[n]))).toBeLessThan(0.001)
    }
  })

  it('is seen from high enough that the frame reads as a hexagon, not a straight bar', () => {
    const player = createChalkPlayer(CLIP, MOTION_BASE64[CLIP])
    const B = player.packed(0)
    const up = [B[BONE_FLOATS + 8], B[BONE_FLOATS + 9]]
    const zoom = B[BONE_FLOATS + 11] / 2
    // How far apart the front and back rails are drawn, as a share of the picture's width.
    expect(Math.abs(up[1]) * TRAPBAR_HEX.depth * 2 * zoom).toBeGreaterThan(0.1)
  })
})
