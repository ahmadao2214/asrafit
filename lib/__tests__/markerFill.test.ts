import { FILL_DONE, FILL_MS, fillReach, fillTimes, whenFilled } from '../markerFill'

const ZONE = { x0: 0, y0: 0, x1: 300, y1: 100 }
const NAME = { x: 150, y: 50, width: 80, height: 30 }

describe('the marker filling a zone', () => {
  it('starts slowly, and has it all by the end', () => {
    expect([whenFilled(0), whenFilled(1)].map(Math.round)).toEqual([0, FILL_MS])
    // Half way out at 38% of the time: the curve's middle handle is (0.45 + 0.25) * 3/8 + 1/8.
    expect(whenFilled(0.5) / FILL_MS).toBeCloseTo(0.3875, 3)
  })

  it.each([
    ['on the name', { x: 150, y: 50 }],
    ['beside it', { x: 60, y: 50 }],
    ['in the far corner', { x: 0, y: 100 }],
  ])('turns the words dark no sooner than the marker is under them: tapped %s', (_, tap) => {
    const times = fillTimes(ZONE, tap, NAME)
    const under = (x: number, y: number) =>
      whenFilled(Math.hypot(x - tap.x, y - tap.y) / fillReach(ZONE, tap))
    const corners = [110, 190].flatMap((x) => [35, 65].map((y) => under(x, y)))
    expect(times.ink[0]).toBeGreaterThanOrEqual(under(NAME.x, NAME.y))
    expect(times.ink[1]).toBeGreaterThanOrEqual(Math.max(...corners) - 1e-6)
    // The marker's patch would be a bare block of color any sooner.
    expect(times.patch[0]).toBe(times.ink[1])
    expect(times.covers[1]).toBeLessThanOrEqual(FILL_DONE)
  })
})
