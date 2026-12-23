import {
  BOARD_INK,
  flattenPath,
  insetCorners,
  isClosed,
  lineThrough,
  nibStrokes,
  outset,
  pointAt,
  strokeStretch,
  type Pen,
  type Point,
} from '../boardInk'
import { SCHEMES, sportTheme } from '../sportTokens'

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(',')

describe('BOARD_INK', () => {
  it.each(SCHEMES)('uses the words and marker tokens on the %s', (scheme) => {
    const theme = sportTheme('basketball', scheme)
    const words = scheme === 'chalkboard' ? theme.chalk.hex : theme.ink.hex
    expect(BOARD_INK[scheme].ink).toBe(rgb(words))
    expect(BOARD_INK[scheme].mark).toBe(rgb(theme.marker.hex))
  })
})

describe('flattenPath', () => {
  it('walks lines, a full circle of arcs, and curves', () => {
    const [square] = flattenPath('M0 0H10V10H0Z')
    // Points are laid at even steps, so a corner may lose a little
    expect(square.length).toBeGreaterThan(38)
    expect(square.length).toBeLessThanOrEqual(40)
    const [circle] = flattenPath('M12 50A38 38 0 1 0 88 50A38 38 0 1 0 12 50Z')
    expect(circle.length / (2 * Math.PI * 38)).toBeCloseTo(1, 2)
    const off = circle.points.filter(([x, y]) => Math.abs(Math.hypot(x - 50, y - 50) - 38) > 0.1)
    expect(off).toEqual([])
    const [curve] = flattenPath('M0 0Q5 10 10 0T20 0')
    expect(pointAt(curve, curve.length / 2).x).toBeCloseTo(10, 1)
  })

  it('gives one line per piece and rejects a command it does not know', () => {
    expect(flattenPath('M0 0H10M0 5H10')).toHaveLength(2)
    expect(() => flattenPath('M0 0C1 1 2 2 3 3')).toThrow("can't read")
  })
})

describe('lanes', () => {
  const width = (points: readonly Point[]) => {
    const xs = points.map(([x]) => x)
    return Math.max(...xs) - Math.min(...xs)
  }

  it('grows a round outline by the same amount all round, whichever way it runs', () => {
    const [circle] = flattenPath('M12 50A38 38 0 1 0 88 50A38 38 0 1 0 12 50Z')
    const back = lineThrough([...circle.points].reverse())
    expect(width(outset(circle, 3).points)).toBeCloseTo(82, 0)
    expect(width(outset(back, 3).points)).toBeCloseTo(82, 0)
    expect(isClosed(outset(circle, 3))).toBe(true)
  })

  it('shrinks a square and keeps its corners sharp', () => {
    const inner = insetCorners(
      [
        [0, 0],
        [10, 0],
        [10, 10],
        [0, 10],
        [0, 0],
      ],
      2
    )
    expect(inner).toEqual([
      [2, 2],
      [8, 2],
      [8, 8],
      [2, 8],
      [2, 2],
    ])
  })
})

describe('strokeStretch', () => {
  it('draws only the stretch asked for, and nothing for an empty one', () => {
    const calls: [string, ...number[]][] = []
    const pen = {
      beginPath: () => {},
      moveTo: (x: number, y: number) => calls.push(['move', x, y]),
      lineTo: (x: number, y: number) => calls.push(['line', x, y]),
      stroke: () => calls.push(['stroke']),
    } as unknown as Pen
    const line = lineThrough([
      [0, 0],
      [10, 0],
      [20, 0],
    ])
    strokeStretch(pen, line, 5, 15, 'red', 1)
    expect(calls).toEqual([['move', 5, 0], ['line', 10, 0], ['line', 15, 0], ['stroke']])
    calls.length = 0
    strokeStretch(pen, line, 5, 5, 'red', 1)
    expect(calls).toEqual([])
  })
})

it('lays enough strokes across the chisel tip to leave no gaps', () => {
  for (const points of [1, 2.31, 5, 9]) {
    const { count, spread } = nibStrokes(points)
    expect(spread / (count - 1)).toBeLessThan(points * 0.65)
  }
})
