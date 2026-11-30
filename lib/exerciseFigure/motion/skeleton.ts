/**
 * Skeleton id 1: the 55 joints of the approved character. Keep in sync with
 * scripts/exercise-figure/motion-codec.mjs (JOINT_ORDER, PARENT).
 */

const FINGERS = ['thumb', 'index', 'middle', 'ring', 'pinky']
const fingerJoints = (s: string) => FINGERS.flatMap((f) => [1, 2, 3].map((i) => `${f}_0${i}_${s}`))
const arm = (s: string) => [
  `clavicle_${s}`,
  `upperarm_${s}`,
  `lowerarm_${s}`,
  `hand_${s}`,
  ...fingerJoints(s),
]
const leg = (s: string) => [`thigh_${s}`, `calf_${s}`, `foot_${s}`, `ball_${s}`]

/** Decode order: every joint comes after its parent. */
export const JOINT_ORDER: readonly string[] = [
  'pelvis',
  'spine_01',
  'spine_02',
  'spine_03',
  'spine_04',
  'spine_05',
  'neck_01',
  'neck_02',
  'head',
  ...arm('l'),
  ...arm('r'),
  ...leg('l'),
  ...leg('r'),
]

const PARENT_NAME: Record<string, string | null> = (() => {
  const p: Record<string, string | null> = {
    pelvis: null,
    spine_01: 'pelvis',
    spine_02: 'spine_01',
    spine_03: 'spine_02',
    spine_04: 'spine_03',
    spine_05: 'spine_04',
    neck_01: 'spine_05',
    neck_02: 'neck_01',
    head: 'neck_02',
  }
  for (const s of ['l', 'r']) {
    p[`clavicle_${s}`] = 'spine_05'
    p[`upperarm_${s}`] = `clavicle_${s}`
    p[`lowerarm_${s}`] = `upperarm_${s}`
    p[`hand_${s}`] = `lowerarm_${s}`
    for (const f of FINGERS) {
      p[`${f}_01_${s}`] = `hand_${s}`
      p[`${f}_02_${s}`] = `${f}_01_${s}`
      p[`${f}_03_${s}`] = `${f}_02_${s}`
    }
    p[`thigh_${s}`] = 'pelvis'
    p[`calf_${s}`] = `thigh_${s}`
    p[`foot_${s}`] = `calf_${s}`
    p[`ball_${s}`] = `foot_${s}`
  }
  return p
})()

/** Index into JOINT_ORDER of each joint's parent, -1 for the root. */
export const PARENT_INDEX: readonly number[] = JOINT_ORDER.map((j) => {
  const p = PARENT_NAME[j]
  return p === null ? -1 : JOINT_ORDER.indexOf(p)
})

/** ClipConsts.jointNames for skeleton 1 (alphabetical, as clip.json lists them). */
export const JOINT_NAMES: readonly string[] = [...JOINT_ORDER].sort()
