import { MOTION_BASE64 } from '../../assets/exercise-figure'
import { meshesForClip } from '../exerciseFigure/chalk/meshes'
import { createChalkPlayer } from '../exerciseFigure/chalk/player'
import { add, apply, cross, len, mix, mul, sub, unit } from '../exerciseFigure/chalk/pose'
import { VERTEX_BYTES, VERTEX_FLOATS } from '../exerciseFigure/chalk/sculpt'
import {
  base64ToBytes,
  createFrameInputs,
  decodeMotion,
  JOINT_NAMES,
  sampleMotion,
} from '../exerciseFigure/motion'
import { SLED, STRAP, TANK } from '../exerciseFigure/rig/constants'
import type { ClipConsts, Vec3 } from '../exerciseFigure/types'

// The sled and tank demos (#560), measured from the shipped bytes. The pushes used to step backwards
// and the pulls forwards. The figure walks on the spot, so the floor moves the way its planted foot does.
//
// Metres, z up. The athlete faces -y, towards the sled.

interface Rod {
  a: Vec3
  b: Vec3
  r: number
}
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
/** How far a point is from the middle line of a rod. */
const segment = (p: Vec3, { a, b }: Rod) => {
  const along = sub(b, a)
  const t = Math.min(1, Math.max(0, dot(sub(p, a), along) / dot(along, along)))
  return len(sub(p, mix(a, b, t)))
}

/** The sled as rods in the clip's own space: what each hand holds, left first, and the rest of it. */
function solids({ env, envM, envDims }: ClipConsts): { grips: Rod[]; others: Rod[] } {
  const at = (p: Vec3) => add(apply3(envM!, p), [envM![0][3], envM![1][3], envM![2][3]])
  const rod = (a: Vec3, b: Vec3, r: number): Rod => ({ a: at(a), b: at(b), r })
  const [hx, hz, reach, top] = envDims!
  const { pole, hook, plates, deck } = env === 'tank' ? TANK : SLED
  const wide = env === 'tank' ? TANK.wheel.x + TANK.wheel.half : SLED.pole.x
  const high = env === 'tank' ? TANK.wheel.r : SLED.runnerR
  const poles = [1, -1].map((s) =>
    rod([s * pole.x, pole.y, deck], [s * pole.x, pole.y, top], pole.r)
  )
  const others = [
    ...[1, -1].map((s) => rod([s * wide, 0.3, high], [s * wide, -0.36, high], high)),
    ...[pole.y, hook[0]].map((y) => rod([-wide, y, hook[1]], [wide, y, hook[1]], 0.03)),
    rod([0, 0, deck], [0, 0, deck + plates.count * plates.thick], plates.r),
  ]
  if (!reach) return { grips: poles, others }
  const clip: Vec3 = [0, hook[0], hook[1]]
  // The pull turns the sled round, so its left handle is at -x.
  const straps = [-1, 1].map((s) => {
    const grip: Vec3 = [s * hx, -reach, hz]
    const line = unit(sub(clip, grip))
    const up = mul(unit(cross([1, 0, 0], line)), STRAP.half)
    return {
      handle: rod(sub(grip, up), add(grip, up), STRAP.r),
      strap: rod(add(grip, mul(line, STRAP.meet)), clip, STRAP.webR + 0.003),
    }
  })
  return {
    grips: straps.map((x) => x.handle),
    others: [...others, ...poles, ...straps.map((x) => x.strap)],
  }
}
const apply3 = (m: number[][], p: Vec3) =>
  m.slice(0, 3).map((r) => dot(r.slice(0, 3) as Vec3, p)) as Vec3

const SIDES = ['l', 'r'] as const
/** A sole this close to its lowest point is on the floor. */
const PLANTED = 0.004

describe.each([
  ['sled_push', 1],
  ['tank_push', 1],
  ['sled_pull', -1],
  ['tank_pull', -1],
] as const)('%s', (clip, way) => {
  const motion = decodeMotion(base64ToBytes(MOTION_BASE64[clip]))
  const count = motion.loopFrames * 4
  // One loop at four times the frame rate, and its first pose again.
  const frames = Array.from({ length: count + 1 }, (_, i) =>
    structuredClone(
      sampleMotion(motion, i / (4 * motion.consts.fps), createFrameInputs(motion)).joints
    )
  )
  const steps = SIDES.map((s) => {
    const ball = frames.map((J) => J['ball_' + s])
    const floor = Math.min(...ball.map((p) => p[2])) + PLANTED
    return ball
      .slice(1)
      .map((p, i) => (p[2] < floor && ball[i][2] < floor ? sub(p, ball[i]) : null))
  })

  it(`walks ${way > 0 ? 'forward, into' : 'backward, away from'} the sled`, () => {
    for (const foot of steps) {
      const travel = foot.reduce((sum, d) => sum + (d ? d[1] * way : 0), 0)
      expect(travel).toBeGreaterThan(0.65)
    }
  })

  it('always has a foot down, and no planted foot slides against the floor', () => {
    for (let i = 0; i < count; i++) {
      const down = steps.flatMap((foot) => foot[i] ?? [])
      expect(down.length).toBeGreaterThan(0)
    }
    for (const foot of steps) {
      // Sideways, and against the walk while the other foot takes over.
      expect(Math.max(...foot.map((d) => Math.abs(d?.[0] ?? 0)))).toBeLessThan(0.0005)
      expect(foot.reduce((sum, d) => sum + Math.max(0, d ? -d[1] * way : 0), 0)).toBeLessThan(0.01)
    }
  })

  it('keeps both hands still, and closes its loop', () => {
    for (const J of frames)
      for (const s of SIDES)
        expect(len(sub(J['hand_' + s], frames[0]['hand_' + s]))).toBeLessThan(0.001)
    const seam = JOINT_NAMES.map((n) => len(sub(frames[count][n], frames[0][n])))
    expect(Math.max(...seam)).toBeLessThan(0.001)
  })

  it('closes both fists round a pole, or round a handle on the strap', () => {
    const { consts } = motion
    expect(consts.env).toBe(clip.startsWith('tank') ? 'tank' : 'sled')
    for (const s of SIDES) {
      const J = frames[0]
      const fist = mix(J['middle_01_' + s], J['thumb_03_' + s], 0.5)
      // Along the pole or the handle, from the little finger's side of the fist to the thumb's.
      const across = unit(sub(J['index_01_' + s], J['pinky_01_' + s]))
      const held = solids(consts).grips[s === 'l' ? 0 : 1]
      expect(segment(fist, held)).toBeLessThan(0.02)
      expect(Math.abs(dot(across, unit(sub(held.b, held.a))))).toBeGreaterThan(0.95)
    }
  })

  it('bends no ankle further than a real one', () => {
    let most = 0
    for (let i = 0; i < count; i++) {
      const at = sampleMotion(motion, i / (4 * motion.consts.fps), createFrameInputs(motion))
      for (const [s, up] of [
        ['l', at.footUpL],
        ['r', at.footUpR],
      ] as const) {
        const shin = unit(sub(at.joints['calf_' + s], at.joints['foot_' + s]))
        // The knee ahead of the ankle: the shin leaning over the foot.
        if (shin[1] < up[1]) most = Math.max(most, Math.acos(dot(shin, up)))
      }
    }
    expect((most * 180) / Math.PI).toBeLessThan(40)
  })

  it.each(['standard', 'female'] as const)('%s: nothing goes through the sled', (athlete) => {
    const player = createChalkPlayer(clip, MOTION_BASE64[clip], { athlete, tail: false })
    const { v } = meshesForClip(player.motion.consts, athlete)[0]
    const bytes = new Uint8Array(v.buffer, v.byteOffset, v.byteLength)
    const { grips, others } = solids(player.motion.consts)
    const near = { body: Infinity, hand: Infinity }
    for (let i = 0; i < motion.loopFrames; i += 2) {
      const bones = player.packed(i / motion.consts.fps)
      for (let k = 0; k < v.length / VERTEX_FLOATS; k++) {
        const o = k * VERTEX_BYTES + 32
        const [b0, b1, w, part] = [bytes[o], bytes[o + 1], bytes[o + 2] / 255, bytes[o + 3]]
        // Her tail has its own checks.
        if (b0 >= 55 || part > 7) continue
        const rest: Vec3 = [
          v[k * VERTEX_FLOATS],
          v[k * VERTEX_FLOATS + 1],
          v[k * VERTEX_FLOATS + 2],
        ]
        const p = mix(apply(bones, b0, rest), apply(bones, b1, rest), w)
        const hand = part === 1 || part === 2
        const from = hand ? others : [...others, ...grips]
        const which = hand ? 'hand' : 'body'
        for (const solid of from) near[which] = Math.min(near[which], segment(p, solid) - solid.r)
      }
    }
    expect(near.body).toBeGreaterThan(0.02)
    expect(near.hand).toBeGreaterThan(0)
  })
})
