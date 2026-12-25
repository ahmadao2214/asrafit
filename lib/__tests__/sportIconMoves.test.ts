import { turnedSeam } from '../ballSpiral'
import { flattenPath } from '../boardInk'
import { iconMove, type IconPart } from '../sportIconMoves'
import type { PartPose } from '../sportIconPoses'
import { SPORT_MARKS } from '../sportMarks'
import { ALL_SPORTS } from '../sportTokens'

const JUST_IN = 1e-4
/** The top and the bottom of a path of M, L, H and V. */
function heights(d: string): [top: number, bottom: number] {
  const all = [...d.matchAll(/(?:[ML]-?[\d.]+ |V)(-?[\d.]+)/g)].map(([, y]) => Number(y))
  return [Math.min(...all), Math.max(...all)]
}

/** What a part shows that its drawing doesn't, in grid steps or degrees. */
function offRest(part: IconPart, pose: PartPose | undefined): string[] {
  if (!pose || (part.prop && (pose.opacity ?? 0) < 0.01)) return []
  const wide = (scale = 1) => (scale * (pose.scale ?? 1) - 1) * 50
  const off: Record<string, number> = {
    x: pose.x ?? 0,
    y: pose.y ?? 0,
    turn: (((((pose.turn ?? 0) + 180) % 360) + 360) % 360) - 180,
    scaleX: wide(pose.scaleX),
    scaleY: wide(pose.scaleY),
    spiral: (pose.spiral ?? 0) - Math.round(pose.spiral ?? 0),
    gap: pose.gap ?? 0,
  }
  if (pose.d) {
    // A line may be drawn again in more pieces, but it is as high and as low as it was.
    const [drawn, now] = [part.layers[0].d, pose.d].map(heights)
    off.line = Math.max(...now.map((n, i) => Math.abs(n - drawn[i])))
  }
  return Object.keys(off).filter((key) => Math.abs(off[key]) > 0.3)
}

describe('sport icon moves', () => {
  it.each(ALL_SPORTS)('%s has one move, over in a second and a half', (sport) => {
    const { ms, parts } = iconMove(sport)
    expect(ms).toBeGreaterThanOrEqual(500)
    expect(ms).toBeLessThanOrEqual(1500)
    // Every line of the icon is in a part, so none goes missing when the parts are drawn.
    const drawn = parts.filter(({ prop }) => !prop).flatMap(({ layers }) => layers)
    expect(new Set(drawn)).toEqual(new Set(SPORT_MARKS[sport]))
  })

  it.each(ALL_SPORTS)('%s starts and ends as it is drawn, and moves between', (sport) => {
    const { parts, pose } = iconMove(sport)
    const off = (t: number) =>
      parts.flatMap((part) => offRest(part, pose(t)[part.id]).map((what) => `${part.id} ${what}`))
    expect([off(JUST_IN), off(1 - JUST_IN)]).toEqual([[], []])
    expect([0.2, 0.35, 0.5].some((t) => off(t).length > 0)).toBe(true)
  })

  it.each(ALL_SPORTS)('%s only moves parts it has', (sport) => {
    const { parts, pose } = iconMove(sport)
    const ids = parts.map(({ id }) => id)
    const seen = [0.1, 0.3, 0.5, 0.7, 0.9].flatMap((t) => Object.keys(pose(t)))
    expect(seen.filter((id) => !ids.includes(id))).toEqual([])
  })

  it('taps the cricket ball with the bat, which never cuts through it', () => {
    const { parts, pose } = iconMove('cricket')
    const [bat, ball] = parts
    const [edge] = flattenPath(bat.layers[0].d)
    const [px, py] = bat.pivot!
    const [ballX, ballY] = ball.pivot!
    const radius = 8.5
    const moves = Array.from({ length: 199 }, (_, i) => {
      const now = pose((i + 1) / 200)
      const a = ((now.bat.turn ?? 0) * Math.PI) / 180
      const [x, y] = [ballX + (now.ball.x ?? 0), ballY + (now.ball.y ?? 0)]
      const gap = Math.min(
        ...edge.points.map(([ex, ey]) => {
          const [dx, dy] = [ex - px, ey - py]
          const at = [
            px + dx * Math.cos(a) - dy * Math.sin(a),
            py + dx * Math.sin(a) + dy * Math.cos(a),
          ]
          return Math.hypot(at[0] - x, at[1] - y) - radius
        })
      )
      return { gap, still: x === ballX && y === ballY }
    })
    const hit = moves.findIndex(({ still }) => !still)
    // Close enough that the two outlines touch as it leaves, and the ball waits until then.
    expect(moves[hit - 1].gap).toBeLessThan(4)
    expect(Math.min(...moves.map(({ gap }) => gap))).toBeGreaterThan(-0.5)
  })

  it.each(['football', 'rugby'] as const)('%s spirals back to the ball it was', (sport) => {
    const seams = iconMove(sport).parts.flatMap(({ redraw, layers }) =>
      redraw?.kind === 'seam' ? [{ seam: redraw.seam, drawn: layers[0].d }] : []
    )
    expect(seams).toHaveLength(2)
    for (const { seam, drawn } of seams) {
      const still = turnedSeam(seam, 0)
      for (const turns of [1, 2, 3]) expect(turnedSeam(seam, turns)).toBe(still)
      expect(turnedSeam(seam, 0.1)).not.toBe(still)
      // Unturned, it is the drawing: each of its points is there to a tenth of a step.
      const points = (d: string) =>
        [...d.matchAll(/[ML](-?[\d.]+) (-?[\d.]+)/g)].map(([, x, y]) => [Number(x), Number(y)])
      const now = points(still)
      const lost = points(drawn).filter(
        ([x, y]) => !now.some(([a, b]) => Math.hypot(a - x, b - y) < 0.2)
      )
      expect(lost).toEqual([])
    }
  })
})
