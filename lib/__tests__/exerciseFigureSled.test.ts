import { MOTION_BASE64 } from '../../assets/exercise-figure'
import { equipment } from '../exerciseFigure/chalk/apparatus'
import { len, mix, sub } from '../exerciseFigure/chalk/pose'
import { VERTEX_FLOATS } from '../exerciseFigure/chalk/sculpt'
import {
  base64ToBytes,
  createFrameInputs,
  decodeMotion,
  JOINT_NAMES,
  sampleMotion,
} from '../exerciseFigure/motion'

// The sled and tank demos (#560), measured from the shipped bytes. The pushes used to step backwards
// and the pulls forwards. The figure walks on the spot, so the floor moves the way its planted foot does.
//
// Metres, z up. The athlete faces -y, towards the sled.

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

  if (way > 0)
    it('has a rail inside both fists', () => {
      const c = motion.consts
      const { v } = equipment(c).buffers()
      const rail: number[][] = []
      for (let k = 0; k < v.length; k += VERTEX_FLOATS)
        if (v[k + 1] > c.envDims![1] + 0.002) rail.push([v[k], v[k + 1], v[k + 2]])
      const middle = (axis: number) => {
        const all = rail.map((p) => p[axis])
        return (Math.min(...all) + Math.max(...all)) / 2 + c.envM![axis][3]
      }
      const reach = Math.max(...rail.map((p) => p[0]))
      for (const s of SIDES) {
        const J = frames[0]
        const fist = mix(J['middle_01_' + s], J['thumb_03_' + s], 0.5)
        expect(Math.hypot(fist[1] - middle(1), fist[2] - middle(2))).toBeLessThan(0.02)
        expect(Math.abs(J['pinky_01_' + s][0])).toBeLessThan(reach + 0.02)
      }
    })
})
