import { crossInk, lineInk, ringInk } from '../calendarInk'

const at = { x: 24, y: 34, size: 13, done: true } as const

/** Every coordinate in a filled outline. */
const points = (outline: string) =>
  outline
    .slice(1, -1)
    .split('L')
    .map((pair) => pair.split(' ').map(Number))

describe('crossInk', () => {
  it('is two strokes when finished, and only the first when not', () => {
    const done = crossInk('s1', { ...at, scheme: 'chalkboard' })
    const open = crossInk('s1', { ...at, done: false, scheme: 'chalkboard' })
    expect([done.length, open.length]).toEqual([2, 1])
    expect(open[0]).toEqual(done[0])
  })

  it('draws the same mark for a workout every time, and a different one for another', () => {
    const draw = (id: string) => crossInk(id, { ...at, scheme: 'chalkboard' })
    expect(draw('s1')).toEqual(draw('s1'))
    expect(draw('s1')[0].outline).not.toBe(draw('s2')[0].outline)
  })

  it('skips in chalk and never with the pen', () => {
    const skips = (scheme: 'chalkboard' | 'whiteboard') =>
      Array.from({ length: 20 }, (_, i) => crossInk(`s${i}`, { ...at, scheme }))
        .flat()
        .map((stroke) => stroke.skips)
        .join('')
    expect(skips('chalkboard')).not.toBe('')
    expect(skips('whiteboard')).toBe('')
  })

  it('stays inside the box the drawn-on cross is uncovered in', () => {
    // CrossBeingDrawn shows 20 px each way; a stroke past that would be cut off
    let furthest = 0
    for (let i = 0; i < 300; i++) {
      for (const scheme of ['chalkboard', 'whiteboard'] as const) {
        for (const stroke of crossInk(`session-${i}`, { ...at, scheme })) {
          for (const [x, y] of points(stroke.outline)) {
            expect(Number.isFinite(x) && Number.isFinite(y)).toBe(true)
            furthest = Math.max(furthest, Math.abs(x - at.x), Math.abs(y - at.y))
          }
        }
      }
    }
    expect(furthest).toBeLessThan(20)
  })
})

describe('ringInk', () => {
  it('goes round the date and grows with it', () => {
    const width = (scale: number) => {
      const xs = points(ringInk({ x: 0, y: 0, scale, scheme: 'chalkboard' }).outline).map(
        ([x]) => x
      )
      return Math.max(...xs) - Math.min(...xs)
    }
    expect(width(1)).toBeGreaterThan(26)
    expect(width(1.5) / width(1)).toBeCloseTo(1.47, 1)
  })
})

describe('lineInk', () => {
  const line = [
    [0, 40],
    [30, 20],
    [60, 30],
  ] as const

  it('is one stroke through its points, and nothing for a single one', () => {
    const [ink, ...more] = lineInk(line, { width: 2.6, scheme: 'whiteboard' })
    expect(more).toEqual([])
    for (const [x, y] of line) {
      const nearest = Math.min(...points(ink.outline).map(([px, py]) => Math.hypot(px - x, py - y)))
      expect(nearest).toBeLessThan(6)
    }
    expect(lineInk(line.slice(0, 1), { width: 2.6, scheme: 'whiteboard' })).toEqual([])
  })

  it('is the same line every time', () => {
    const draw = () => lineInk(line, { width: 2.6, scheme: 'chalkboard' })
    expect(draw()).toEqual(draw())
  })
})
