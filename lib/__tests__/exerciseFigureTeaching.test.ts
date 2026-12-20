import { MOTION_BASE64 } from '../../assets/exercise-figure'
import { BONE_ENV, BONE_PROP, equipment } from '../exerciseFigure/chalk/apparatus'
import { add, dot, len, mul, sub, unit } from '../exerciseFigure/chalk/pose'
import { VERTEX_BYTES, VERTEX_FLOATS } from '../exerciseFigure/chalk/sculpt'
import { FIGURE_KEY_PHASE, teachingClipForSlug } from '../exerciseFigure/clips'
import {
  base64ToBytes,
  createFrameInputs,
  decodeMotion,
  sampleMotion,
} from '../exerciseFigure/motion'
import { LAT_MACHINE } from '../exerciseFigure/rig/constants'
import type { Vec3 } from '../exerciseFigure/types'

function teachingMotion(slug: string) {
  const clip = teachingClipForSlug(slug)!
  const motion = decodeMotion(base64ToBytes(MOTION_BASE64[clip]))
  const period = motion.loopFrames / motion.consts.fps
  const frame = createFrameInputs(motion)
  function at(time: number) {
    sampleMotion(motion, time, frame)
    return frame
  }
  return { motion, at, period, key: FIGURE_KEY_PHASE[clip] * period }
}

function angle(a: Vec3, b: Vec3, c: Vec3) {
  return (Math.acos(dot(unit(sub(a, b)), unit(sub(c, b)))) * 180) / Math.PI
}

it.each(['lat_pulldown', 'close_grip_lat_pulldown'])(
  '%s keeps both hands on a seated cable pull',
  (slug) => {
    const { motion, at, period, key } = teachingMotion(slug)
    const { prop, env, envDims } = motion.consts
    expect({ prop, env }).toEqual({ prop: 'cable_bar', env: 'lat_machine' })
    const [seat, pad, pulley, padOffset] = envDims!
    const wide = slug === 'lat_pulldown'
    for (let i = 0; i <= 2 * motion.loopFrames; i++) {
      const { joints: j, propM } = at((i * period) / (2 * motion.loopFrames))
      const bar = propM![2][3]
      expect(Math.hypot(propM![0][3], propM![1][3])).toBeLessThan(0.001)
      expect(bar).toBeLessThan(pulley - LAT_MACHINE.pulleyR - 0.04)
      expect(j.pelvis[2] - seat).toBeCloseTo(0.1, 2)
      for (const side of ['l', 'r']) {
        expect(j['ball_' + side][2]).toBeCloseTo(0.008, 2)
        const hip = j['thigh_' + side],
          knee = j['calf_' + side]
        expect(hip[1]).toBeGreaterThan(-padOffset)
        expect(knee[1]).toBeLessThan(-padOffset)
        expect(pad - LAT_MACHINE.padR - knee[2]).toBeCloseTo(0.07, 2)
        // Manny's palm centre is 75 mm past the wrist along the forearm.
        const wrist = j['hand_' + side]
        const palm = add(wrist, mul(unit(sub(wrist, j['lowerarm_' + side])), 0.075))
        const target: Vec3 = [
          (side === 'l' ? 1 : -1) * (wide ? 0.48 : 0.115),
          0,
          bar - (wide ? 0.07 / 3 : 0),
        ]
        expect(len(sub(palm, target))).toBeLessThan(0.004)
      }
    }
    const top = at(0).joints
    expect(angle(top.upperarm_l, top.lowerarm_l, top.hand_l)).toBeGreaterThan(150)
    const { joints: j, propM } = at(key)
    expect(Math.abs(propM![2][3] - j.upperarm_l[2])).toBeLessThan(0.04)
    expect(j.spine_05[1] - propM![1][3]).toBeCloseTo(0.14, 2)
    expect(j.lowerarm_l[2]).toBeLessThan(j.upperarm_l[2] - 0.18)
  }
)

it('joins the moving bar clamp directly to the stationary pulley, with no extra cable above it', () => {
  const { motion } = teachingMotion('lat_pulldown')
  const pulley = motion.consts.envDims![2]
  const { v, i } = equipment(motion.consts).buffers()
  const bytes = new Uint8Array(v.buffer)
  const bone = (index: number) => bytes[index * VERTEX_BYTES + 32]
  // Only the cable has triangles spanning the moving and fixed bones.
  const cable = new Set<number>()
  let maxMovingZ = -Infinity
  for (let n = 0; n < i.length; n += 3) {
    const triangle = [i[n], i[n + 1], i[n + 2]]
    for (const index of triangle)
      if (bone(index) === BONE_PROP) maxMovingZ = Math.max(maxMovingZ, v[index * VERTEX_FLOATS + 2])
    if (triangle.some((index) => bone(index) !== bone(triangle[0])))
      for (const index of triangle) cable.add(index)
  }
  expect(cable.size).toBeGreaterThan(0)
  expect(maxMovingZ).toBeLessThan(0.04)
  for (const index of cable) {
    const z = v[index * VERTEX_FLOATS + 2]
    expect(z).toBeCloseTo(bone(index) === BONE_ENV ? pulley : 0.025, 4)
  }
})

it('steps off a low box and sticks a two-foot quarter squat for two seconds without rebounding', () => {
  const { motion, at, key } = teachingMotion('drop_landing')
  expect(motion.consts.env).toBe('box')
  const height = motion.consts.envDims![2]
  expect(height).toBeGreaterThanOrEqual(0.15)
  expect(height).toBeLessThan(0.301)
  const start = at(0).joints
  expect(start.ball_l[2]).toBeCloseTo(height + 0.01, 2)
  expect(start.ball_r[2]).toBeCloseTo(height + 0.01, 2)
  const stick = at(key).joints
  const pelvis = [...stick.pelvis] as Vec3
  const contacts = ['l', 'r'].map((side) => {
    for (let i = 0; i < 100; i++) if (at(i / 100).joints['ball_' + side][2] < 0.02) return i / 100
    throw Error('Missing foot contact')
  })
  expect(Math.abs(contacts[0] - contacts[1])).toBeLessThan(0.05)
  for (let i = 0; i <= 230; i++) {
    const j = at(Math.max(...contacts) + i / 100).joints
    expect(Math.max(j.ball_l[2], j.ball_r[2])).toBeLessThan(0.02)
    if (i < 25 || i > 225) continue
    expect(len(sub(j.pelvis, pelvis))).toBeLessThan(0.01)
    for (const side of ['l', 'r']) {
      const knee = angle(j['thigh_' + side], j['calf_' + side], j['foot_' + side])
      expect(knee).toBeGreaterThanOrEqual(115)
      expect(knee).toBeLessThanOrEqual(150)
    }
  }
})
