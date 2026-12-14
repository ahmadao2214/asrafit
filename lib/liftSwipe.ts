/**
 * The horizontal finger drag on Execute: a swipe right goes to the previous
 * lift, a swipe left to the next one. Vertical drags stay with the scroll.
 */

/** How far, in points, a drag has to travel before it counts as a swipe. */
export const LIFT_SWIPE_DISTANCE = 80
/** A shorter, fast flick also counts. Points per millisecond. */
export const LIFT_SWIPE_VELOCITY = 0.5
const FLICK_DISTANCE = 30
/** Movement before Execute claims the gesture from the scroll view. */
const CLAIM_DISTANCE = 20

export type LiftSwipe = 'previous' | 'next'

/** True once a drag is clearly sideways, so Execute takes it from the scroll. */
export function claimsLiftSwipe(dx: number, dy: number): boolean {
  return Math.abs(dx) > CLAIM_DISTANCE && Math.abs(dx) > Math.abs(dy) * 1.5
}

/** Which lift a released drag goes to, or null when it was too short or too vertical. */
export function liftSwipeOf(dx: number, dy: number, vx: number): LiftSwipe | null {
  if (Math.abs(dx) <= Math.abs(dy)) return null
  const far = Math.abs(dx) > LIFT_SWIPE_DISTANCE
  const flick =
    Math.abs(dx) > FLICK_DISTANCE &&
    Math.abs(vx) > LIFT_SWIPE_VELOCITY &&
    Math.sign(vx) === Math.sign(dx)
  if (!far && !flick) return null
  return dx > 0 ? 'previous' : 'next'
}
