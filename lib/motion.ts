import { ORIGINAL_PLAY } from './originalPlay'

// Decision 21. Draw-on eases out. A control already on screen eases in and out.
// The draw curve is the pen's curve in play-final.html. Bounce stays at zero.
// Reduced motion shows the board already drawn, fades included.
export const MOTION = {
  easeOut: 'cubic-bezier(0.45, 0, 0.25, 1)',
  easeInOut: 'cubic-bezier(0.65, 0, 0.35, 1)',
  bounce: 0,
  drawOnMs: 480,
  drawStagger: 0.92,
  instrumentMs: 180,
  reducedMotionMs: 0,
} as const

export function legDelayMs(index: number): number {
  return index * Math.round(MOTION.drawOnMs * MOTION.drawStagger)
}

export function tripMs(legs = ORIGINAL_PLAY.basketball.long.length): number {
  return MOTION.drawOnMs + legDelayMs(legs - 1)
}
