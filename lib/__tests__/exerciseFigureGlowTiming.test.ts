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

/** The clips whose timing differs from what the script finds: a wrong side, peak or brightness. */
const differing = (table: Readonly<Record<string, unknown>>) =>
  Object.entries(efforts)
    .filter(([clip, effort]) => JSON.stringify(table[clip]) !== JSON.stringify(effort))
    .map(([clip]) => clip)

const sampled = (clip: string) => {
  const motion = decodeMotion(base64ToBytes(MOTION_BASE64[clip]))
  const period = motion.loopFrames / motion.consts.fps
  return Array.from({ length: 200 }, (_, i) => {
    const { joints } = sampleMotion(motion, (i / 200) * period, createFrameInputs(motion))
    return { joints, glow: movingGlow(EFFORT_BY_CLIP[clip], i / 200) }
  })
}
type Joints = ReturnType<typeof sampled>[number]['joints']
const hips = (j: Joints) => j.pelvis[2]
const reach = (j: Joints) => Math.hypot(...[0, 1, 2].map((i) => j.hand_r[i] - j.upperarm_r[i]))
/** The clips by what grows along their drive. */
const DRIVES: [grows: (j: Joints) => number, clips: string][] = [
  [hips, 'back_squat goblet lunge walking_lunge cossack_squat lateral_lunge step_up hip_thrust'],
  [reach, 'bench_press push_up overhead_press half_kneeling_press'],
  [(j) => -reach(j), 'pull_up kroc_row adapt_lat_pulldown'],
]

describe('the glow timing', () => {
  it('covers every clip', () => {
    expect(Object.keys(efforts).sort()).toEqual(Object.keys(EFFORT_BY_CLIP).sort())
  })

  it('matches the script in every clip', () => {
    expect(byHandNames).toHaveLength(10)
    expect(differing(EFFORT_BY_CLIP)).toEqual([])
  })

  it('would notice swapped sides, a short build, a peak on the lowering and a wrong dim level', () => {
    const { lunge, jog, bench_press, pull_up } = EFFORT_BY_CLIP
    const faults = {
      ...EFFORT_BY_CLIP,
      lunge: { ...lunge, left: lunge.right, right: lunge.left },
      jog: { ...jog, loops: 1 },
      bench_press: { ...bench_press, left: bench_press.left.map(([p, g]) => [(p + 0.5) % 1, g]) },
      pull_up: { ...pull_up, left: pull_up.left.map(([p, g]) => [p, g === 0.4 ? 0.1 : g]) },
    }
    expect(differing(faults).sort()).toEqual(['bench_press', 'jog', 'lunge', 'pull_up'])
  })

  // Read here without the script, so a mistake in its rules shows.
  it('is full as the drive ends, and dimmer as it starts', () => {
    const wrong = DRIVES.flatMap(([grows, clips]) =>
      clips.split(' ').flatMap((clip) => {
        const poses = sampled(clip)
        const along = poses.map(({ joints }) => grows(joints))
        const [low, high] = [Math.min(...along), Math.max(...along)]
        return [0, 1].flatMap((side) => {
          const glow = poses.map((pose) => pose.glow[side])
          if (!Math.max(...glow)) return []
          const first = glow.findIndex((g, i) => g > 0.99 && glow.at(i - 1)! <= 0.99)
          const share = (along[first] - low) / (high - low)
          // Halfway through the build, the drive has further to go.
          let half = first
          while (glow.at(half)! > 0.7) half--
          const before = (along.at(half)! - low) / (high - low)
          return share > 0.5 && before < share ? [] : [`${clip} ${side}: ${before} to ${share}`]
        })
      })
    )
    expect(wrong).toEqual([])
  })

  it('lights the front leg of a lunge as it pushes', () => {
    const wrong = ['lunge', 'walking_lunge', 'bulgarian_split_squat'].flatMap((clip) =>
      sampled(clip)
        .filter(({ joints: j, glow }, i, all) => {
          const pushing = hips(all[(i + 1) % all.length].joints) > hips(j) + 0.002
          return pushing && Math.max(...glow) > 0.5
        })
        // The athlete faces -y.
        .filter(({ joints: j, glow: [l, r] }) => j.foot_l[1] < j.foot_r[1] !== l > r)
        .map(() => clip)
    )
    expect(wrong).toEqual([])
  })

  it('lights the leg that is on the floor in the clips timed by hand that switch legs', () => {
    const wrong = byHandNames
      .filter((clip) => EFFORT_BY_CLIP[clip].right)
      .flatMap((clip) => {
        const motion = decodeMotion(base64ToBytes(MOTION_BASE64[clip]))
        const period = motion.loopFrames / motion.consts.fps
        return Array.from({ length: 100 }, (_, i) => i / 100).flatMap((phase) => {
          const [left, right] = movingGlow(EFFORT_BY_CLIP[clip], phase)
          // The leg that pushed off is still easing out as the other lands.
          const easing =
            Math.max(...movingGlow(EFFORT_BY_CLIP[clip], phase + 0.01)) < Math.max(left, right)
          if (Math.max(left, right) < 0.9 || easing) return []
          const { joints } = sampleMotion(motion, phase * period, createFrameInputs(motion))
          const onLeft = joints.ball_l[2] < joints.ball_r[2]
          return onLeft === left > right ? [] : [`${clip} at ${phase}`]
        })
      })
    expect(wrong).toEqual([])
  })
})
