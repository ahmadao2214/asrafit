import type { Vec3 } from '../exerciseFigure/types'
import { base64ToBytes, decodeMotion, JOINT_NAMES, sampleMotion } from '../exerciseFigure/motion'
import { MOTION_BASE64 } from '../../assets/exercise-figure'

// #401: quadruped thoracic rotation. The left palm stays planted while the chest turns, the
// right hand stays behind the head, and the elbow still tucks and opens. Sampled from the
// shipped bytes, eight times per frame, around the whole loop.
const motion = decodeMotion(base64ToBytes(MOTION_BASE64.adapt_thoracic_rotation))
const STEPS = motion.loopFrames * 8
const behindHead: number[] = []
const frames = Array.from({ length: STEPS + 1 }, (_, i) => {
  const { joints, headR } = sampleMotion(
    motion,
    (i / STEPS) * (motion.loopFrames / motion.consts.fps)
  )
  // The head faces local −Y. Distance alone would also accept a hand in front of the face.
  behindHead.push(joints.hand_r.reduce((sum, x, k) => sum + (x - joints.head[k]) * headR[k][1], 0))
  return Object.fromEntries(JOINT_NAMES.map((j: string) => [j, [...joints[j]] as Vec3]))
})

const dist = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
const range = (f: (j: Record<string, Vec3>) => number) => {
  const v = frames.map(f)
  return [Math.min(...v), Math.max(...v)]
}
const spread = (f: (j: Record<string, Vec3>) => number) => {
  const [lo, hi] = range(f)
  return hi - lo
}
const LEFT_HAND = ['thumb', 'index', 'middle', 'ring', 'pinky'].flatMap((f) =>
  [1, 2, 3].map((i) => `${f}_0${i}_l`)
)

describe('adapt_thoracic_rotation', () => {
  it('keeps the left palm flat on the floor without sliding', () => {
    const [wristLo, wristHi] = range((j) => j.hand_l[2])
    expect([wristLo >= 0.015, wristHi <= 0.045]).toEqual([true, true])
    const sunk = LEFT_HAND.filter((n) => range((j) => j[n][2])[0] < 0.004)
    const lifted = LEFT_HAND.filter((n) => range((j) => j[n][2])[1] > 0.03)
    expect({ sunk, lifted }).toEqual({ sunk: [], lifted: [] })
    const slide = Math.max(...[0, 1, 2].map((k) => spread((j) => j.hand_l[k])))
    expect(slide).toBeLessThan(0.002)
  })

  it('keeps both arms at their own length, the support arm never locked or collapsed', () => {
    for (const s of ['l', 'r']) {
      expect(spread((j) => dist(j[`upperarm_${s}`], j[`lowerarm_${s}`]))).toBeLessThan(0.002)
      expect(spread((j) => dist(j[`lowerarm_${s}`], j[`hand_${s}`]))).toBeLessThan(0.002)
    }
    const arm =
      dist(frames[0].upperarm_l, frames[0].lowerarm_l) +
      dist(frames[0].lowerarm_l, frames[0].hand_l)
    const [lo, hi] = range((j) => dist(j.upperarm_l, j.hand_l) / arm)
    expect([lo >= 0.9, hi <= 0.99]).toEqual([true, true])
  })

  it('keeps both knees grounded in place', () => {
    for (const s of ['l', 'r']) {
      const [lo, hi] = range((j) => j[`calf_${s}`][2])
      expect([lo >= 0.04, hi <= 0.08]).toEqual([true, true])
      expect(Math.max(...[0, 1].map((k) => spread((j) => j[`calf_${s}`][k])))).toBeLessThan(0.002)
    }
  })

  it('keeps the right hand behind the head', () => {
    const [lo, hi] = range((j) => dist(j.hand_r, j.head))
    expect(Math.min(...behindHead)).toBeGreaterThan(0.04)
    expect([lo >= 0.1, hi <= 0.16]).toEqual([true, true])
  })

  it('still tucks the elbow and opens the chest', () => {
    const [elbowLo, elbowHi] = range((j) => j.lowerarm_r[2])
    expect(elbowHi - elbowLo).toBeGreaterThan(0.4)
    const [rollLo, rollHi] = range((j) => {
      const [r, l] = [j.upperarm_r, j.upperarm_l]
      return (Math.atan2(r[2] - l[2], Math.hypot(r[0] - l[0], r[1] - l[1])) * 180) / Math.PI
    })
    expect([rollLo < -45, rollHi > 15]).toEqual([true, true])
  })

  it('moves smoothly: nothing jumps between samples and nothing sinks into the floor', () => {
    let step = 0
    let floor = Infinity
    for (let i = 0; i < frames.length; i++) {
      for (const n of JOINT_NAMES) {
        floor = Math.min(floor, frames[i][n][2])
        if (i) step = Math.max(step, dist(frames[i][n], frames[i - 1][n]))
      }
    }
    expect(step).toBeLessThan(0.008)
    expect(floor).toBeGreaterThan(0.004)
  })
})
