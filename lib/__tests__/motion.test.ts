import { ORIGINAL_PLAY } from '../originalPlay'
import { MOTION, legDelayMs, tripMs } from '../motion'

describe('motion scheme', () => {
  it('writes the three durations', () => {
    expect(MOTION.drawOnMs).toBe(480)
    expect(MOTION.instrumentMs).toBe(180)
    expect(MOTION.reducedMotionMs).toBe(0)
    expect(MOTION.instrumentMs).toBeLessThan(300)
    expect(tripMs()).toBeGreaterThan(300)
    expect(MOTION.bounce).toBe(0)
    expect(legDelayMs(0)).toBe(0)
    expect(legDelayMs(1)).toBe(442)
    expect(legDelayMs(2)).toBe(884)
    expect(Object.keys(ORIGINAL_PLAY).sort()).toEqual(['basketball', 'viewBox'])
  })
})
