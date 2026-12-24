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
  [
    hips,
    'back_squat goblet rdl trap_bar_deadlift conventional_deadlift lunge walking_lunge cossack_squat lateral_lunge step_up hip_thrust',
  ],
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

  it('lights the leg that stands and the arm that moves', () => {
    const height = (j: Joints, side: 'l' | 'r') =>
      Math.min(j[`foot_${side}`][2], j[`ball_${side}`][2])
    const stands =
      'assisted_pistol_squat single_leg_squat_box_clean single_leg_glute_bridge single_leg_hip_thrust'
    const moves =
      'half_kneeling_press landmine_press sa_db_floor_press adapt_sa_db_bench_press kroc_row ' +
      'adapt_db_row adapt_single_arm_cable_row'
    const legs = stands.split(' ').filter((clip) => {
      const poses = sampled(clip)
      const { joints, glow } = poses.reduce((a, b) =>
        Math.max(...b.glow) > Math.max(...a.glow) ? b : a
      )
      return height(joints, 'l') < height(joints, 'r') !== glow[0] > glow[1]
    })
    const arms = moves.split(' ').filter((clip) => {
      const poses = sampled(clip)
      const travel = (side: 'l' | 'r') => {
        const all = poses.map(({ joints: j }) => j[`hand_${side}`][1] + j[`hand_${side}`][2])
        return Math.max(...all) - Math.min(...all)
      }
      const lit = (side: 0 | 1) => Math.max(...poses.map(({ glow }) => glow[side]))
      return travel('l') > travel('r') !== lit(0) > lit(1)
    })
    expect([...legs, ...arms]).toEqual([])
  })

  it('still glows as a skater jump leaves the floor', () => {
    const leaving = [0.72, 0.22].map((at, side) => movingGlow(EFFORT_BY_CLIP.skater_jump, at)[side])
    expect(Math.min(...leaving)).toBeGreaterThan(0.9)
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
