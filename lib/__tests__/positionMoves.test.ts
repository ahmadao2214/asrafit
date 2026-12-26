import { positionMoves, traveller } from '../positionMoves'
import { ROPE_WAVE, STRIKE, placed, ropeMiddle, ropeShape, type Trip } from '../positionPoses'
import { POSITION_SPORTS, positionQuestion } from '../positions'
import { SPORT_BALLS, SPORT_MARKS } from '../sportMarks'

const JUST_IN = 1e-4
const FROM = { x: 180, y: 300 }
/** Up, down, and across either way: a pick can come from anywhere. */
const TRIPS = [
  { x: 150, y: 60 },
  { x: 210, y: 520 },
  { x: 40, y: 300 },
  { x: 320, y: 290 },
].map((to): Trip => {
  const [dx, dy] = [to.x - FROM.x, to.y - FROM.y]
  return {
    from: FROM,
    to,
    distance: Math.hypot(dx, dy),
    angle: (Math.atan2(dy, dx) * 180) / Math.PI,
    side: dx < 0 ? -1 : 1,
    size: 25,
    name: { x: to.x + 60, y: to.y, left: to.x + 16, width: 88, height: 30, type: 28 },
    aside: 6,
  }
})
const turned = (degrees: number) => Math.abs(degrees - 360 * Math.round(degrees / 360))

const every = POSITION_SPORTS.flatMap((sport) =>
  positionQuestion(sport)!.choices.map(({ id }) => ({ sport, id, move: positionMoves(sport)[id] }))
)

describe('position moves', () => {
  it('has a move for every position of every sport', () => {
    expect(every.filter(({ move }) => !move).map(({ sport, id }) => `${sport} ${id}`)).toEqual([])
    expect(every.filter(({ move }) => !move.pose === !move.rope)).toEqual([])
    expect(every.filter(({ move }) => move.ms < 400 || move.ms > 2600)).toEqual([])
  })

  it.each(every)('$sport $id leaves from the last place and stops on its own', (row) => {
    const { move } = row
    for (const trip of TRIPS) {
      for (const [t, end] of [
        [JUST_IN, trip.from],
        [1 - JUST_IN, trip.to],
      ] as const) {
        if (move.pose) {
          const { x, y, turn, scaleX, scaleY } = placed(trip, move.pose(t, trip), true)
          expect(Math.hypot(x - end.x, y - end.y)).toBeLessThan(1)
          // A shoe leaves already facing the way it runs; everything lands the way it is drawn.
          if (end === trip.to) expect(turned(turn)).toBeLessThan(1.5)
          expect(Math.max(Math.abs(scaleX - 1), Math.abs(scaleY - 1))).toBeLessThan(0.03)
        }
        if (move.rope) {
          expect(move.rope(t).out).toBeLessThan(0.01)
          const rope = ropeShape(move.rope(t), trip, t < 0.5)
          const [x, up] = rope.line.match(/-?[\d.]+/g)!.map(Number)
          const y = rope.y + up
          // Half a mark to the left of its middle, a little over it: the rope as the icon has it.
          expect(Math.hypot(x - (end.x - 11.75), y - (end.y - 1))).toBeLessThan(1)
        }
        const name = move.word?.(t, trip) ?? {}
        expect(Math.hypot(name.x ?? 0, name.y ?? 0)).toBeLessThan(0.3)
        expect(turned(name.turn ?? 0)).toBeLessThan(0.5)
        expect(Math.abs((name.scaleX ?? 1) * (name.scaleY ?? 1) - 1)).toBeLessThan(0.01)
        for (const place of [0, 0.5, 1]) {
          expect(Math.abs(move.letter?.(t, place) ?? 0)).toBeLessThan(0.3)
        }
      }
    }
  })

  it('never turns the fist far enough to stand up like a raised one', () => {
    for (const { move } of every.filter(({ sport }) => sport === 'martial-arts')) {
      const turns = Array.from({ length: 101 }, (_, i) => move.pose!(i / 100, TRIPS[0]).turn ?? 0)
      expect(Math.max(...turns.map(Math.abs))).toBeLessThanOrEqual(20)
    }
  })

  it('leaves the ball where it lies until the bat or the stick gets there', () => {
    const struck = every.filter(({ move }) => move.tool)
    expect(new Set(struck.map(({ sport }) => sport))).toEqual(
      new Set(['baseball', 'softball', 'ice-hockey', 'field-hockey'])
    )
    for (const { move } of struck) {
      const at = placed(TRIPS[0], move.pose!(STRIKE - 0.01, TRIPS[0]), true)
      expect(Math.hypot(at.x - FROM.x, at.y - FROM.y)).toBeLessThan(0.5)
    }
  })

  it('keeps the lane rope in one piece, in the room its drawing has', () => {
    for (const { id, move } of every.filter((one) => one.move.rope)) {
      for (const trip of TRIPS) {
        const over = trip.name.type * ROPE_WAVE + trip.size * 0.2
        let last = ropeMiddle(move.rope!(0), trip, true)
        expect([id, last]).toEqual([id, trip.from])
        for (let t = 0.005; t < 1; t += 0.005) {
          const rope = move.rope!(t)
          const now = ropeMiddle(rope, trip, t < 0.5)
          // Its middle never jumps, not even where it turns from one icon into the other.
          expect(Math.hypot(now.x - last.x, now.y - last.y)).toBeLessThan(trip.distance / 5)
          last = now
          const shape = ropeShape(rope, trip, t < 0.5)
          const heights = `${shape.line}${shape.floats}`
            .match(/-?[\d.]+ -?[\d.]+/g)!
            .map((point) => Number(point.split(' ')[1]))
          const pen = Math.max(shape.lineWidth, shape.floatWidth) / 2
          expect(Math.min(...heights) - pen).toBeGreaterThan(-over)
          expect(Math.max(...heights) + pen).toBeLessThan(trip.size * 0.2 + 1)
        }
      }
    }
  })

  it('sends a shoe down the track, and a ball without its stick', () => {
    expect(traveller('track-sprints-jumps').layers.some(({ kind }) => kind === 'ink')).toBe(true)
    expect(traveller('lacrosse').layers.length).toBeLessThan(SPORT_MARKS.lacrosse.length)
    expect(traveller('cricket').layers).toBe(SPORT_BALLS.cricket)
    // A thrown ball keeps its seams apart, so they can turn round it.
    expect(traveller('football').parts.filter(({ redraw }) => redraw)).toHaveLength(2)
    const props = POSITION_SPORTS.filter((sport) => traveller(sport).parts.some(({ prop }) => prop))
    expect(props).toEqual([])
  })
})
