import {
  BOARD_INK,
  arcCurves,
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
    const { points } = outset(circle, 3)
    expect(points[points.length - 1]).toEqual(points[0])
    expect(points).toHaveLength(circle.points.length)
  })

  it('stays outside a notch instead of looping back over itself', () => {
    // Two round fingers side by side, with a slit that runs back between them
    const [fingers] = flattenPath('M0 0H30A10 10 0 0 1 30 20H24H30A10 10 0 0 1 30 40H0Z', 1)
    const near = outset(fingers, 6).points.map((at) =>
      Math.min(...fingers.points.map(([x, y]) => Math.hypot(at[0] - x, at[1] - y)))
    )
    expect(Math.min(...near)).toBeGreaterThan(5)
    // Nothing left in the slit, and still both fingertips
    const tips = outset(fingers, 6).points.filter(([x, y]) => x > 5 && y > 5 && y < 35)
    expect(tips.filter(([x]) => x < 38)).toEqual([])
    expect(tips.some(([, y]) => y < 15) && tips.some(([, y]) => y > 25)).toBe(true)
  })

  it('still gives a line when every point ends up too close to the shape', () => {
    const dart = lineThrough([
      [0, 0],
      [10, 5],
      [0, 10],
      [3, 5],
      [0, 0],
    ])
    expect(outset(dart, 6).points).toHaveLength(5)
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

describe('arcCurves', () => {
  /** The points along the curves, to compare with the oval they stand for. */
  const along = ({ start, pieces }: ReturnType<typeof arcCurves>) => {
    let [x0, y0] = start
    return pieces.flatMap(([ax, ay, bx, by, x, y]) => {
      const at = (t: number, p0: number, p1: number, p2: number, p3: number) =>
        (1 - t) ** 3 * p0 + 3 * (1 - t) ** 2 * t * p1 + 3 * (1 - t) * t * t * p2 + t ** 3 * p3
      const points = [0.25, 0.5, 0.75, 1].map((t) => [at(t, x0, ax, bx, x), at(t, y0, ay, by, y)])
      ;[x0, y0] = [x, y]
      return points
    })
  }

  it('stays on the oval', () => {
    for (const [x, y] of along(arcCurves([5, 7], [40, 20], 0.3, 5))) {
      expect(Math.hypot((x - 5) / 40, (y - 7) / 20)).toBeCloseTo(1, 3)
    }
  })

  it('goes the way a canvas arc goes', () => {
    const quarter = Math.PI / 2
    // A quarter turn clockwise is through the lower right; anticlockwise it is the long way
    expect(arcCurves([0, 0], [1, 1], 0, quarter).pieces).toHaveLength(1)
    expect(arcCurves([0, 0], [1, 1], 0, quarter, true).pieces).toHaveLength(3)
    expect(arcCurves([0, 0], [1, 1], 0, Math.PI * 2).pieces).toHaveLength(4)
    const back = arcCurves([0, 0], [1, 1], 0, -quarter, true).pieces
    expect(back).toHaveLength(1)
    expect(back[0][4]).toBeCloseTo(0)
    expect(back[0][5]).toBeCloseTo(-1)
  })
})

it('lays enough strokes across the chisel tip to leave no gaps', () => {
  for (const points of [1, 2.31, 5, 9]) {
    const { count, spread } = nibStrokes(points)
    expect(spread / (count - 1)).toBeLessThan(points * 0.65)
  }
})
