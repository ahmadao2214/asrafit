/** What a finger was doing when it let go. */
import { clamp } from '../../boardInk'

/** Where a finger was: seconds, across, down. */
export type Sample = readonly [at: number, x: number, y: number]

/** A finger that rested this long before it left threw nothing. */
const RESTED = 0.06
/** Only this much of the end of its path counts. */
const RECENT = 0.07

/** The shortest way round from one angle to another. */
export function turnTo(from: number, to: number): number {
  let turn = (to - from) % (Math.PI * 2)
  if (turn > Math.PI) turn -= Math.PI * 2
  if (turn < -Math.PI) turn += Math.PI * 2
  return turn
}

/**
 * How fast the finger was going as it let go, in points a second: the distance along its own
 * path, the newest of it counting most, and the way it was still turning. So a flick out of a
 * circle keeps its full speed and leaves along the circle's edge.
 */
export function flingOf(path: readonly Sample[], at: number): [number, number] {
  const last = path[path.length - 1]
  if (!last || at - last[0] > RESTED) return [0, 0]
  let recent = path.filter(([time]) => last[0] - time <= RECENT)
  if (recent.length < 3) recent = path.slice(-3)
  if (recent.length < 2) return [0, 0]

  // Steps long enough to have a direction
  const corners: Sample[] = [last]
  for (let i = recent.length - 2; i >= 0; i--) {
    const [, x, y] = corners[corners.length - 1]
    if (i === 0 || Math.hypot(x - recent[i][1], y - recent[i][2]) >= 5) corners.push(recent[i])
  }
  corners.reverse()
  const steps = corners.slice(1).flatMap(([time, x, y], i) => {
    const [before, fromX, fromY] = corners[i]
    const length = Math.hypot(x - fromX, y - fromY)
    return length > 0.5 ? [{ before, time, length, heading: Math.atan2(y - fromY, x - fromX) }] : []
  })
  if (!steps.length) return [0, 0]

  let turning = 0
  let weights = 0
  for (let i = 1; i < steps.length; i++) {
    const weight = 1 / (1 + ((last[0] - steps[i].time) * 30) ** 2)
    turning += weight * clamp(turnTo(steps[i - 1].heading, steps[i].heading), -1.6, 1.6)
    weights += weight
  }
  if (weights) turning /= weights
  /** An arc is this much longer than the straight step between its ends. */
  const bow = Math.abs(turning) > 0.01 ? turning / 2 / Math.sin(turning / 2) : 1

  // The slope of distance against time
  let far = 0
  const points = [[steps[0].before - last[0], 0]]
  for (const { time, length } of steps) points.push([time - last[0], (far += length * bow)])
  let [w, x, y, xx, xy] = [0, 0, 0, 0, 0]
  for (const [time, distance] of points) {
    const weight = 1 / (1 + (time * 28) ** 2)
    w += weight
    x += weight * time
    y += weight * distance
    xx += weight * time * time
    xy += weight * time * distance
  }
  const spread = w * xx - x * x
  const speed =
    spread > 1e-12 ? Math.max(0, (w * xy - x * y) / spread) : far / Math.max(0.008, -points[0][0])
  const heading = steps[steps.length - 1].heading + turning / 2
  return [Math.cos(heading) * speed, Math.sin(heading) * speed]
}
