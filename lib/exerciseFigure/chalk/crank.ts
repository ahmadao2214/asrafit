import type { ClipConsts, FrameInputs, Vec3 } from '../types'
import { AIR_BIKE } from '../rig/constants'
import { add, mul, sub, unit } from './pose'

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
