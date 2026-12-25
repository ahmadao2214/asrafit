import { Skia, type SkCanvas } from '@shopify/react-native-skia'
import { NIB_ANGLE, nibStrokes } from '../../../lib/boardInk'
import type { Scheme } from '../../../lib/sportTokens'
import { skiaPen } from '../skiaPen'

type Matrix = [a: number, b: number, c: number, d: number, e: number, f: number]

/** A canvas that knows where its origin is on the board each time a path is drawn. */
function board() {
  let at: Matrix = [1, 0, 0, 1, 0, 0]
  const saved: Matrix[] = []
  const origins: [number, number][] = []
  const times = ([a, b, c, d, e, f]: Matrix) => {
    const [A, B, C, D, E, F] = at
    at = [
      A * a + C * b,
      B * a + D * b,
      A * c + C * d,
      B * c + D * d,
      A * e + C * f + E,
      B * e + D * f + F,
    ]
  }
  const canvas = {
    save: () => saved.push(at),
    restore: () => (at = saved.pop()!),
    translate: (x: number, y: number) => times([1, 0, 0, 1, x, y]),
    scale: (x: number, y: number) => times([x, 0, 0, y, 0, 0]),
    rotate: (degrees: number) => {
      const angle = (degrees * Math.PI) / 180
      times([Math.cos(angle), Math.sin(angle), -Math.sin(angle), Math.cos(angle), 0, 0])
    },
    drawPath: () => origins.push([at[4], at[5]]),
  }
  return { canvas: canvas as unknown as SkCanvas, origins, depth: () => saved.length }
}

const pen = (canvas: SkCanvas, scheme: Scheme) => skiaPen(canvas, { scheme, detail: 1, extra: 0 })

describe('skiaPen', () => {
  it('holds the chisel tip at one angle to the board, however the drawing is turned or flipped', () => {
    const { canvas, origins, depth } = board()
    const nib = pen(canvas, 'whiteboard')
    nib.save()
    nib.translate(50, 80)
    nib.rotate(0.9)
    nib.scale(-2, 2)
    nib.rotate(-0.3)
    nib.lineWidth = 3
    nib.beginPath()
    nib.moveTo(0, 0)
    nib.lineTo(10, 0)
    nib.stroke()
    nib.restore()

    // 3 units at twice the size are 6 points on the board
    const { count, spread } = nibStrokes(6)
    expect(origins).toHaveLength(count)
    const [first, last] = [origins[0], origins[count - 1]]
    expect(last[0] - first[0]).toBeCloseTo(Math.cos(NIB_ANGLE) * spread)
    expect(last[1] - first[1]).toBeCloseTo(Math.sin(NIB_ANGLE) * spread)
    expect((first[0] + last[0]) / 2).toBeCloseTo(50)
    expect((first[1] + last[1]) / 2).toBeCloseTo(80)
    expect(depth()).toBe(0)
  })

  it('gives the pen back as it was at save, and ignores a restore too many', () => {
    const { canvas, depth } = board()
    const chalk = pen(canvas, 'chalkboard')
    chalk.strokeStyle = 'red'
    chalk.lineWidth = 2
    chalk.save()
    chalk.strokeStyle = 'blue'
    chalk.lineWidth = 9
    chalk.restore()
    chalk.restore()
    expect([chalk.strokeStyle, chalk.lineWidth, depth()]).toEqual(['red', 2, 0])
  })

  it('draws an oval turned about its middle, as the browser does', () => {
    const ends: number[][] = []
    const builder = {
      moveTo: (...to: number[]) => ends.push(to),
      cubicTo: (...to: number[]) => ends.push(to.slice(4)),
    }
    const make = jest
      .spyOn(Skia.PathBuilder, 'Make')
      .mockReturnValue(builder as unknown as ReturnType<typeof Skia.PathBuilder.Make>)
    const chalk = pen(board().canvas, 'chalkboard')
    chalk.beginPath()
    chalk.ellipse(100, 50, 20, 5, Math.PI / 6, 0, Math.PI * 2)
    make.mockRestore()

    // The long way 30 degrees down to the right, then a quarter turn on each time
    const [long, short] = [
      [20 * Math.cos(Math.PI / 6), 20 * Math.sin(Math.PI / 6)],
      [-5 * Math.sin(Math.PI / 6), 5 * Math.cos(Math.PI / 6)],
    ]
    const middle = [
      [100 + long[0], 50 + long[1]],
      [100 + short[0], 50 + short[1]],
      [100 - long[0], 50 - long[1]],
      [100 - short[0], 50 - short[1]],
      [100 + long[0], 50 + long[1]],
    ]
    const near = (points: number[][]) => points.map((point) => point.map((n) => +n.toFixed(6)))
    expect(near(ends)).toEqual(near(middle))
  })
})
