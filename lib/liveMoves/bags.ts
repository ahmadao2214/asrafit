/**
 * One trip's four grocery bags: one in each fist and one on each forearm. The athlete is a recorded
 * motion like any other; the bags' swing is recorded beside it, from the hand or arm each one hangs
 * on (`scripts/exercise-figure/build-one-trip.ts`). So they stay on the arms in every pose, a blend
 * included.
 */
import swing from '../../assets/exercise-figure/one_trip.bags'
import type { ChalkScene } from '../exerciseFigure/chalk/renderer'
import { base64ToBytes } from '../exerciseFigure/motion'
import { BAG, bagMesh, strapMesh, type Item } from './bagArt'
import type { Side } from './body'
import { packParts } from './mesh'
import { PAINT_COLOURS } from './paint'
import { add, clamp, cross, dot, mix, mul, sat, sub, unit, type Vec3 } from './space'

export interface Bag {
  side: Side
  /** On the forearm, not in the fist. */
  arm: boolean
  items: readonly Item[]
}

export const BAGS: readonly Bag[] = [
  { side: 'r', arm: false, items: ['baguettes', 'orange'] },
  { side: 'l', arm: false, items: ['baguette', 'carton'] },
  { side: 'r', arm: true, items: ['greens', 'carton'] },
  { side: 'l', arm: true, items: ['orange', 'greens'] },
]
/** From where a bag hangs to its middle, metres. */
export const DROP = 0.1
export const HANGS = DROP + BAG.high / 2

/** A bag and its two handles. */
export const BAG_BONES = BAGS.length * 2

export function bagScene(): ChalkScene {
  const parts = BAGS.flatMap(({ arm, items }, i) => [
    { mesh: bagMesh(items), bone: i * 2 },
    { mesh: strapMesh(arm, DROP), bone: i * 2 + 1 },
  ])
  return { mesh: packParts(parts), paint: { bones: BAG_BONES, colours: PAINT_COLOURS } }
}

/** Where a bag hangs, and the way the arm or the knuckles run there. */
export interface Grip {
  at: Vec3
  along: Vec3
}

/** `s` is how far down the forearm, from the elbow, 0 to 1. */
export function gripOf(
  joints: Readonly<Record<string, Vec3>>,
  { side, arm }: Bag,
  s: number
): Grip {
  const joint = (name: string) => joints[`${name}_${side}`]
  const wrist = joint('hand')
  if (arm) {
    const elbow = joint('lowerarm')
    return { at: mix(elbow, wrist, s), along: unit(sub(wrist, elbow)) }
  }
  const knuckles = mix(joint('middle_01'), joint('ring_01'), 0.5)
  const hand = unit(sub(knuckles, wrist))
  const curl = unit(sub(mix(joint('middle_02'), joint('ring_02'), 0.5), knuckles))
  const palm = unit(sub(curl, mul(hand, dot(curl, hand))))
  return {
    at: add(knuckles, add(mul(palm, 0.02), mul(hand, 0.012))),
    along: unit(sub(joint('index_01'), joint('pinky_01'))),
  }
}

/** The way a bag would face if it never swung round: along the knuckles, or across the arm. */
export function facing({ arm }: Bag, { along }: Grip, up: Vec3): Vec3 {
  const way = arm ? cross(along, up) : along
  return unit(sub(way, mul(up, dot(way, up))), [1, 0, 0])
}

/** What is recorded for each bag in each frame, and how much of it one step of a number is. */
export const CHANNELS = ['x', 'y', 'z', 'upX', 'upY', 'turn', 's'] as const
export const STEP = 1 / 8192
export const BAG_FPS = 30
const ACROSS = BAGS.length * CHANNELS.length

let recorded: { values: DataView; frames: number } | null = null
function recording() {
  if (recorded) return recorded
  const bytes = base64ToBytes(swing)
  const values = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  recorded = { values, frames: bytes.byteLength / 2 / ACROSS }
  return recorded
}

/** A channel at a time, smooth through every frame. */
function read(bag: number, channel: number, seconds: number): number {
  const { values, frames } = recording()
  const at = clamp(seconds * BAG_FPS, 0, frames - 1)
  const from = Math.min(frames - 2, Math.floor(at))
  const u = at - from
  const value = (frame: number) =>
    values.getInt16(
      (clamp(frame, 0, frames - 1) * ACROSS + bag * CHANNELS.length + channel) * 2,
      true
    ) * STEP
  const [a, b, c, d] = [-1, 0, 1, 2].map((k) => value(from + k))
  return b + 0.5 * u * (c - a + u * (2 * a - 5 * b + 4 * c - d + u * (3 * (b - c) + d - a)))
}

/**
 * Writes each bag's matrix and its handles' to `out` for an athlete with these joints, `seconds`
 * into the move. `size` grows them out of the hands, from 0.
 */
export function placeBags(
  joints: Readonly<Record<string, Vec3>>,
  seconds: number,
  size: number,
  out: Float32Array
) {
  if (size < 0.002) {
    out.fill(0)
    return
  }
  BAGS.forEach((bag, i) => {
    const [x, y, z, upX, upY, turn, s] = CHANNELS.map((_, k) => read(i, k, seconds))
    const grip = gripOf(joints, bag, s)
    const up = unit([upX, upY, Math.sqrt(sat(1 - upX * upX - upY * upY))])
    const ahead = facing(bag, grip, up)
    const wide = add(mul(ahead, Math.cos(turn)), mul(cross(up, ahead), Math.sin(turn)))
    const deep = cross(up, wide)
    const middle = add(grip.at, mul([x, y, z], size))
    const rim = add(middle, mul(up, (BAG.high / 2) * size))
    write(out, i * 32, mul(wide, size), mul(deep, size), mul(up, size), rim)
    // The handles run from the bag to the hand, however far apart those are
    const sewn = add(rim, mul(up, -BAG.sewn * size))
    write(out, i * 32 + 16, mul(wide, size), mul(deep, size), sub(grip.at, sewn), sewn)
  })
}

function write(out: Float32Array, at: number, ...columns: readonly Vec3[]) {
  columns.forEach((column, c) => {
    out.set(column, at + c * 4)
    out[at + c * 4 + 3] = c === 3 ? 1 : 0
  })
}
