import { MOTION_BASE64 } from '../../assets/exercise-figure'
import { add, dot, len, mul, sub, unit } from '../exerciseFigure/chalk/pose'
import { FIGURE_KEY_PHASE, teachingClipForSlug } from '../exerciseFigure/clips'
import { base64ToBytes, decodeMotion, JOINT_NAMES, sampleMotion } from '../exerciseFigure/motion'
import type { Vec3 } from '../exerciseFigure/types'

// #461: the TRX Row swung on straight arms and the Side Plank Hip Dip rested on its knees.
// Joint angles from the shipped bytes, four times per frame, around the whole loop.
type Joints = Record<string, Vec3>
const SIDES = ['l', 'r']

function shipped(slug: string) {
  const clip = teachingClipForSlug(slug)!
  const motion = decodeMotion(base64ToBytes(MOTION_BASE64[clip]))
  const period = motion.loopFrames / motion.consts.fps
  const at = (phase: number): Joints => {
    const { joints } = sampleMotion(motion, phase * period)
    return Object.fromEntries(JOINT_NAMES.map((j: string) => [j, [...joints[j]] as Vec3]))
  }
  const steps = motion.loopFrames * 4
  const frames = Array.from({ length: steps }, (_, i) => at(i / steps))
  return { motion, frames, key: at(FIGURE_KEY_PHASE[clip]) }
}

const angle = (a: Vec3, b: Vec3, c: Vec3) =>
  (Math.acos(Math.max(-1, Math.min(1, dot(unit(sub(a, b)), unit(sub(c, b)))))) * 180) / Math.PI
const elbow = (j: Joints, s: string) =>
  angle(j[`upperarm_${s}`], j[`lowerarm_${s}`], j[`hand_${s}`])
const knee = (j: Joints, s: string) => angle(j[`thigh_${s}`], j[`calf_${s}`], j[`foot_${s}`])
const hip = (j: Joints, s: string) => angle(j[`upperarm_${s}`], j[`thigh_${s}`], j[`calf_${s}`])
const range = (values: number[]) => [Math.min(...values), Math.max(...values)]
const drift = (frames: Joints[], joint: string) =>
  Math.max(...frames.map((j) => len(sub(j[joint], frames[0][joint]))))

describe('trx_row', () => {
  const { motion, frames, key } = shipped('trx_row')

  it.each(SIDES)('rows the %s arm from straight to well bent, and is bent in the key pose', (s) => {
    const [bent, straight] = range(frames.map((j) => elbow(j, s)))
    expect(straight).toBeGreaterThan(160)
    expect(bent).toBeLessThan(60)
    expect(bent).toBeGreaterThan(30)
    expect(elbow(key, s)).toBeLessThan(60)
  })

  it('brings the chest to the handles, with the elbows behind the shoulders', () => {
    const reach = (j: Joints) => len(sub(mul(add(j.hand_l, j.hand_r), 0.5), j.spine_05))
    const [near, far] = range(frames.map(reach))
    expect(near).toBeLessThan(0.2)
    expect(far).toBeGreaterThan(0.45)
    expect(reach(key)).toBeLessThan(0.2)
    // The athlete faces +y.
    for (const s of SIDES) expect(key[`lowerarm_${s}`][1]).toBeLessThan(key[`upperarm_${s}`][1])
  })

  it('holds each strap handle in the hand on its own side', () => {
    const { env, envM, envDims } = motion.consts
    expect(env).toBe('lowbar')
    const [halfWidth, length] = envDims!
    for (const s of SIDES) {
      const side = Math.sign(frames[0][`upperarm_${s}`][0])
      const handle = envM!.slice(0, 3).map((r) => r[0] * side * halfWidth + r[2] * length + r[3])
      const gaps = frames.map((j) => {
        const wrist = j[`hand_${s}`]
        const palm = add(wrist, mul(unit(sub(wrist, j[`lowerarm_${s}`])), 0.075))
        return len(sub(palm, handle as Vec3))
      })
      expect(Math.max(...gaps)).toBeLessThan(0.005)
    }
  })

  it('keeps the body in one line over planted feet', () => {
    for (const s of SIDES) {
      expect(Math.min(...frames.map((j) => knee(j, s)))).toBeGreaterThan(160)
      expect(Math.min(...frames.map((j) => hip(j, s)))).toBeGreaterThan(160)
      expect(drift(frames, `foot_${s}`)).toBeLessThan(0.004)
    }
  })
})

describe('side_plank_hip_dip', () => {
  const { frames, key } = shipped('side_plank_hip_dip')

  it.each(SIDES)('keeps the %s leg straight with the knee off the floor', (s) => {
    expect(Math.min(...frames.map((j) => knee(j, s)))).toBeGreaterThan(160)
    // A knee resting on the floor sits at about 0.04 to 0.06 m.
    expect(Math.min(...frames.map((j) => j[`calf_${s}`][2]))).toBeGreaterThan(0.1)
  })

  it('dips the hips toward the floor and lifts them back up', () => {
    const [low, high] = range(frames.map((j) => j.pelvis[2]))
    expect(high - low).toBeGreaterThan(0.1)
    expect(Math.min(...frames.map((j) => j.thigh_l[2]))).toBeGreaterThan(0.14)
    expect(key.pelvis[2] - low).toBeLessThan(0.01)
  })

  it('holds the elbow, forearm and feet still', () => {
    const planted = ['lowerarm_l', 'hand_l', 'foot_l', 'foot_r', 'ball_l', 'ball_r']
    const moved = planted.filter((j) => drift(frames, j) >= 0.004)
    expect(moved).toEqual([])
    expect(Math.max(...frames.map((j) => j.lowerarm_l[2]))).toBeLessThan(0.08)
  })
})
