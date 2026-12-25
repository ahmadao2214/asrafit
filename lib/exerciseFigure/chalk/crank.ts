import type { ClipConsts, FrameInputs, Vec3 } from '../types'
import { AIR_BIKE, CABLE_ROPE } from '../rig/constants'
import { add, cross, dot, len, mul, proj, sub, unit } from './pose'

/** From the ball joint to the bottom of the sole, metres. */
const BALL_TO_SOLE = 0.0075

/** The middle of the pedal under a shoe: a round bar against the sole, below the ball of the foot. */
export function pedalUnder(ball: Vec3, soleUp: Vec3): Vec3 {
  return add(ball, mul(soleUp, -(BALL_TO_SOLE + AIR_BIKE.pedal.r)))
}

/**
 * Where the air bike's cranks are: one rigid piece turned about the fixed axle until its pedals line
 * up with the two shoes. Drawn with the left pedal at the top. Null for every other clip.
 */
export function crankMatrix(f: FrameInputs, clip: ClipConsts): number[][] | null {
  if (clip.env !== 'air_bike' || !clip.envDims) return null
  const { ball_l, ball_r } = f.joints
  const across = sub(pedalUnder(ball_l, f.footUpL), pedalUnder(ball_r, f.footUpR))
  const [, y, z] = unit([0, across[1], across[2]], [0, 0, 1])
  return [
    [1, 0, 0, 0],
    [0, z, y, 0],
    [0, -y, z, clip.envDims[1]],
    [0, 0, 0, 1],
  ]
}

const column = (m: number[][], c: number): Vec3 => [m[0][c], m[1][c], m[2][c]]

/** Where a rope or band bends out of the fist that holds it, or out of two stacked on it. */
export function leavesFist(end: number[][], stacked: boolean): Vec3 {
  const { grip, stacked: both, bend } = CABLE_ROPE
  const past = mul(column(end, 0), -(stacked ? both : grip) - bend)
  return add(column(end, 3), add(past, mul(column(end, 2), bend)))
}

/** Where the line leaves a cable station's pulley or a band's post. */
export function anchorPoint(clip: ClipConsts): Vec3 | null {
  const { envM, envDims } = clip
  return envM && envDims ? add(column(envM, 3), mul(column(envM, 2), envDims[0])) : null
}

/**
 * Where the ends of a rope or band meet: the ring on the end of the cable, or the band's post. +Z
 * points along the line to the anchor and X is the side the ends bend on. Null for every other clip.
 */
export function ringMatrix(f: FrameInputs, clip: ClipConsts): number[][] | null {
  const { prop } = clip
  if ((prop !== 'rope' && prop !== 'band') || !f.propM) return null
  const anchor = anchorPoint(clip)
  if (!anchor) return null
  const other = f.prop2M ?? f.propM
  const a = leavesFist(f.propM, !f.prop2M)
  const b = leavesFist(other, !f.prop2M)
  const middle = mul(add(a, b), 0.5)
  const z = unit(sub(anchor, middle))
  let at = anchor
  if (prop === 'rope') {
    // The rope slides through the ring, so the two sides always add up to its whole length.
    const half = len(sub(a, b)) / 2
    const along = half > 1e-6 ? dot(z, sub(a, b)) / (2 * half) : 0
    const { reach } = CABLE_ROPE
    const t = along ** 2 / reach ** 2 + (1 - along ** 2) / (reach ** 2 - half ** 2)
    at = add(middle, mul(z, 1 / Math.sqrt(t)))
  }
  let x = unit(proj(add(column(f.propM, 1), column(other, 1)), z))
  // A round line whose ends are turned against each other draws thin in the middle. The cable ends
  // on the station's -X, so face halfway and leave each line half the turn.
  if (prop === 'rope') x = unit(add(x, unit(proj(mul(column(clip.envM!, 0), -1), z))))
  const y = cross(z, x)
  return [
    [x[0], y[0], z[0], at[0]],
    [x[1], y[1], z[1], at[1]],
    [x[2], y[2], z[2], at[2]],
    [0, 0, 0, 1],
  ]
}

/** The piece on the bone that is worked out from the pose: the bike's cranks or a rope's ring. */
export function linkMatrix(f: FrameInputs, clip: ClipConsts): number[][] | null {
  return crankMatrix(f, clip) ?? ringMatrix(f, clip)
}
