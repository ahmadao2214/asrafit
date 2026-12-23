import { MOTION_BASE64 } from '../../assets/exercise-figure'
import { EFFORT_BY_CLIP, movingGlow } from '../exerciseFigure/chalk/effort'
import {
  base64ToBytes,
  createFrameInputs,
  decodeMotion,
  sampleMotion,
} from '../exerciseFigure/motion'
import { byHandNames, readEfforts } from '../../scripts/exercise-figure/glow-timing'

const efforts = readEfforts()

/** The clips whose timing differs from what the motion shows: a wrong side, peak or brightness. */
const differing = (table: Readonly<Record<string, unknown>>) =>
  Object.entries(efforts)
    .filter(([clip, effort]) => JSON.stringify(table[clip]) !== JSON.stringify(effort))
    .map(([clip]) => clip)

describe('the glow timing', () => {
  it('covers every clip, by script or by hand', () => {
    const timed = [...Object.keys(efforts), ...byHandNames]
    expect(timed.sort()).toEqual(Object.keys(EFFORT_BY_CLIP).sort())
  })

  it('matches the motion in every clip that is not timed by hand', () => {
    expect(byHandNames).toHaveLength(14)
    // To correct a clip by hand, make its recipe in glow-timing.ts `byHand` too.
    expect(differing(EFFORT_BY_CLIP)).toEqual([])
  })

  it('would notice swapped sides, a peak on the lowering and a wrong dim level', () => {
    const { lunge, jog, bench_press, pull_up } = EFFORT_BY_CLIP
    const faults = {
      ...EFFORT_BY_CLIP,
      lunge: { ...lunge, left: lunge.right, right: lunge.left },
      jog: { ...jog, left: jog.right, right: jog.left },
      bench_press: { ...bench_press, left: bench_press.left.map(([p, g]) => [(p + 0.5) % 1, g]) },
      pull_up: { ...pull_up, left: pull_up.left.map(([p, g]) => [p, g === 0.4 ? 0.1 : g]) },
    }
    expect(differing(faults).sort()).toEqual(['bench_press', 'jog', 'lunge', 'pull_up'])
  })

  it('lights the leg that is on the floor in the clips timed by hand that switch legs', () => {
    const wrong = byHandNames
      .filter((clip) => EFFORT_BY_CLIP[clip].right)
      .flatMap((clip) => {
        const motion = decodeMotion(base64ToBytes(MOTION_BASE64[clip]))
        const period = motion.loopFrames / motion.consts.fps
        return Array.from({ length: 100 }, (_, i) => i / 100).flatMap((phase) => {
          const [left, right] = movingGlow(EFFORT_BY_CLIP[clip], phase)
          if (Math.max(left, right) < 0.9) return []
          const { joints } = sampleMotion(motion, phase * period, createFrameInputs(motion))
          const onLeft = joints.ball_l[2] < joints.ball_r[2]
          return onLeft === left > right ? [] : [`${clip} at ${phase}`]
        })
      })
    expect(wrong).toEqual([])
  })
})
