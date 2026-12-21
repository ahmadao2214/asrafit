import { MOTION_BASE64 } from '../../assets/exercise-figure'
import { len, sub } from '../exerciseFigure/chalk/pose'
import { FIGURE_KEY_PHASE, teachingClipForSlug } from '../exerciseFigure/clips'
import {
  base64ToBytes,
  createFrameInputs,
  decodeMotion,
  sampleMotion,
} from '../exerciseFigure/motion'
import type { Vec3 } from '../exerciseFigure/types'

// convex/seedData.ts: "stick each landing for 2 seconds before next jump".
const HZ = 100
const FLOOR = 0.02
// Head, trunk, hands and both shoes must hold position within this distance through the stick.
const STILL = 0.002
const HELD = [
  'pelvis',
  'spine_01',
  'spine_03',
  'spine_05',
  'neck_01',
  'head',
  'hand_l',
  'hand_r',
  'ball_l',
  'ball_r',
  'foot_l',
  'foot_r',
]

const clip = teachingClipForSlug('deceleration_skater_jump')!
const motion = decodeMotion(base64ToBytes(MOTION_BASE64[clip]))
const period = motion.loopFrames / motion.consts.fps
const steps = Math.round(period * HZ)
const frame = createFrameInputs(motion)
const samples = Array.from({ length: steps }, (_, i) => {
  sampleMotion(motion, (i * period) / steps, frame)
  return Object.fromEntries(HELD.map((j) => [j, [...frame.joints[j]] as Vec3]))
})
const at = (i: number) => samples[((i % steps) + steps) % steps]

// Every run of samples where `keep` holds, walking around the loop seam.
function runs(keep: (i: number) => boolean) {
  const start = samples.findIndex((_, i) => !keep(i))
  if (start < 0) return [{ from: 0, length: steps }]
  const found: { from: number; length: number }[] = []
  for (let n = 1; n <= steps; n++) {
    const i = start + n
    if (!keep(i)) continue
    if (keep(i - 1) && found.length) found[found.length - 1].length++
    else found.push({ from: i, length: 1 })
  }
  return found
}

// Longest stretch inside [from, from + length) where every held joint stays within STILL of
// the stretch's own reference sample.
function longestStill(from: number, length: number) {
  let best = { from, length: 0, ref: from }
  for (let ref = from; ref < from + length; ref++) {
    const still = (i: number) => HELD.every((j) => len(sub(at(i)[j], at(ref)[j])) < STILL)
    let a = ref
    let b = ref
    while (a > from && still(a - 1)) a--
    while (b < from + length - 1 && still(b + 1)) b++
    if (b - a + 1 > best.length) best = { from: a, length: b - a + 1, ref }
  }
  return best
}

const sides = ['l', 'r'] as const
const other = { l: 'r', r: 'l' } as const
const ball = (side: 'l' | 'r') => `ball_${side}`

function landing(side: 'l' | 'r') {
  const planted = runs((i) => at(i)[ball(side)][2] < FLOOR && at(i)[ball(other[side])][2] > FLOOR)
  expect(planted).toHaveLength(1)
  return { contact: planted[0], hold: longestStill(planted[0].from, planted[0].length) }
}

it('holds the head, trunk, hands and feet still for two seconds on each single-leg landing', () => {
  for (const side of sides) {
    const { hold } = landing(side)
    expect({ side, seconds: ((hold.length - 1) * period) / steps >= 2 }).toEqual({
      side,
      seconds: true,
    })
  }
})

it('never slides the planted shoe and keeps the free foot off the floor', () => {
  for (const side of sides) {
    const { contact, hold } = landing(side)
    const plant = at(hold.ref)[ball(side)]
    for (let i = contact.from; i < contact.from + contact.length; i++) {
      const shoe = at(i)[ball(side)]
      expect(Math.hypot(shoe[0] - plant[0], shoe[1] - plant[1])).toBeLessThan(0.004)
      expect(at(i)[ball(other[side])][2]).toBeGreaterThan(FLOOR)
    }
  }
})

it('brakes over the planted ankle and folds the other leg behind it on both sides', () => {
  for (const side of sides) {
    const { contact, hold } = landing(side)
    const pose = at(hold.ref)
    const plant = pose[`foot_${side}`]
    const free = pose[`foot_${other[side]}`]
    expect(Math.abs(pose.pelvis[0] - plant[0])).toBeLessThan(0.08)
    expect(Math.abs(free[0] - plant[0])).toBeLessThan(0.35)
    expect(free[1] - plant[1]).toBeGreaterThan(0.3)

    // Equal time slices during knee flexion. Carry momentum into contact and slow to a stop.
    const gap = (ms: number) =>
      Math.abs(at(contact.from + Math.round((ms * HZ) / 1000)).pelvis[0] - plant[0])
    // Contact should carry the flight speed into the first part of the bend.
    const approach = gap(-30) - gap(0)
    expect(gap(0) - gap(30)).toBeGreaterThan(approach * 0.65)
    const early = gap(0) - gap(60)
    const middle = gap(60) - gap(120)
    const late = gap(120) - gap(180)
    expect(early).toBeGreaterThan(0.05)
    expect(middle).toBeGreaterThan(0.01)
    expect(middle).toBeLessThan(early)
    expect(Math.abs(late)).toBeLessThan(middle)
  }
})

it('starts the counter-swing while the shoe is still planted and follows through on landing', () => {
  for (const side of sides) {
    const { contact, hold } = landing(side)
    const rear = `hand_${side}`
    const front = `hand_${other[side]}`
    const balanced = at(hold.ref)
    const pushing = at(contact.from + contact.length - 1)
    // Negative Y is forward. The arms already move in opposite directions before takeoff.
    expect(balanced[rear][1] - pushing[rear][1]).toBeGreaterThan(0.1)
    expect(pushing[front][1] - balanced[front][1]).toBeGreaterThan(0.1)
    // After touchdown the forward hand lowers toward the knee relative to the hips.
    const touch = at(contact.from)
    expect(touch[front][2] - touch.pelvis[2]).toBeGreaterThan(
      balanced[front][2] - balanced.pelvis[2] + 0.06
    )
  }
})

it('keeps the quick takeoff and a single 0.35 s flight between landings', () => {
  const flights = runs((i) => at(i).ball_l[2] > FLOOR && at(i).ball_r[2] > FLOOR)
  expect(flights).toHaveLength(2)
  for (const { length } of flights) {
    expect(length / HZ).toBeGreaterThan(0.28)
    expect(length / HZ).toBeLessThan(0.45)
  }
})

it('shows the held landing as its key pose', () => {
  const key = Math.round(FIGURE_KEY_PHASE[clip] * steps)
  const inside = sides.some((side) => {
    const { hold } = landing(side)
    return (((key - hold.from) % steps) + steps) % steps < hold.length
  })
  expect(inside).toBe(true)
})
