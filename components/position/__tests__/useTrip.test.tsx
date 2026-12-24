import { renderHook } from '@testing-library/react-native'
import { positionMoves } from '../../../lib/positionMoves'
import { ropeMiddle } from '../../../lib/positionPoses'
import { useTrip, type NameStop } from '../useTrip'

const mockReduced = { current: false as boolean | null }
const mockTiming = jest.fn()
/** Where a running clock is caught: the mock has no frames. */
let mockClock = 1
jest.mock('../../../hooks/useReducedMotion', () => ({
  useReducedMotion: () => mockReduced.current,
}))
jest.mock('react-native-reanimated', () => ({
  __esModule: true,
  ...jest.requireActual('../../../jest/reanimatedMock'),
  withTiming: (to: number, how: { duration: number }) => {
    mockTiming(how.duration)
    return to === 1 ? mockClock : to
  },
}))

const name = { x: 0, y: 0, left: 0, width: 80, height: 30, type: 28 }
const STRIKER: NameStop = { id: 'striker', mark: { x: 100, y: 40 }, name }
const DEFENDER: NameStop = { id: 'defender', mark: { x: 90, y: 400 }, name }
const GOALKEEPER: NameStop = { id: 'goalkeeper', mark: { x: 95, y: 500 }, name }
const PASS = positionMoves('soccer').striker.ms

function trip(first: NameStop | null, sport: 'soccer' | 'swimming' = 'soccer') {
  const { result, rerender } = renderHook(
    ({ stop, moves }: { stop: NameStop | null; moves: boolean }) =>
      useTrip({
        sport,
        stop,
        origin: GOALKEEPER.mark,
        moves,
        size: 25,
        onField: true,
      }),
    { initialProps: { stop: first, moves: false } }
  )
  return {
    now: () => ({ ...result.current.flight.get(), clock: result.current.clock.get() }),
    mark: () => result.current.mark.get(),
    pick: (stop: NameStop, moves = true) => rerender({ stop, moves }),
    // The mock works the mark out as it renders, so a caught clock needs one more.
    render: (stop: NameStop) => rerender({ stop, moves: true }),
  }
}

beforeEach(() => {
  mockTiming.mockClear()
  mockReduced.current = false
  mockClock = 1
})

it('is just there for the answer it opened with', () => {
  const { now, mark } = trip(STRIKER)
  expect(mockTiming).not.toHaveBeenCalled()
  expect([now().clock, mark()]).toMatchObject([1, { ...STRIKER.mark, flying: false }])
})

it('comes from the far end for a first pick, and from the last name after that', () => {
  const { now, pick } = trip(null)
  pick(STRIKER)
  expect(now()).toMatchObject({ trip: { from: GOALKEEPER.mark, to: STRIKER.mark }, left: null })
  pick(DEFENDER)
  expect(now()).toMatchObject({ trip: { from: STRIKER.mark, to: DEFENDER.mark }, left: null })
  expect(mockTiming.mock.calls).toEqual([[PASS], [PASS]])
})

it('makes the move once: drawing the screen again starts nothing', () => {
  const { pick } = trip(null)
  pick(STRIKER)
  pick({ ...STRIKER, mark: { ...STRIKER.mark } })
  expect(mockTiming).toHaveBeenCalledTimes(1)
})

it('takes a new pick from wherever the ball is', () => {
  const { now, mark, pick, render } = trip(STRIKER)
  mockClock = 0.4
  pick(DEFENDER)
  render(DEFENDER)
  const { x, y, flying } = mark()
  expect(flying).toBe(true)
  expect(y).toBeGreaterThan(STRIKER.mark.y + 20)
  expect(y).toBeLessThan(DEFENDER.mark.y - 20)
  pick(GOALKEEPER)
  expect(now()).toMatchObject({
    trip: { from: { x, y }, to: GOALKEEPER.mark },
    left: { id: 'defender', t: 0.4 },
  })
})

it.each([0.3, 0.5, 0.92])('takes a new pick from the lane rope, %s of the way through', (t) => {
  const word = (id: string, y: number): NameStop => ({
    id,
    mark: { x: 300, y },
    name: { x: 130, y, left: 10, width: 240, height: 70, type: 70 },
  })
  const [sprint, distance] = [word('sprint', 120), word('distance', 420)]
  const { now, mark, pick, render } = trip(sprint, 'swimming')
  mockClock = t
  pick(distance)
  render(distance)
  const { x, y } = mark()
  // The icon it left is 300 points up the page. By now the rope is out under the new name.
  expect(Math.abs(y - distance.mark.y)).toBeLessThan(36)
  const { rope } = positionMoves('swimming').distance
  expect(x).toBeCloseTo(ropeMiddle(rope!(t), now().trip, t < 0.5).x)
  pick(sprint)
  expect(now().trip).toMatchObject({ from: { x, y }, to: sprint.mark })
})

it('ends a move at once when Reduce Motion is turned on', () => {
  const { now, mark, pick, render } = trip(STRIKER)
  mockClock = 0.4
  pick(DEFENDER)
  render(DEFENDER)
  expect(mark().flying).toBe(true)
  mockReduced.current = true
  render(DEFENDER)
  render(DEFENDER)
  expect([now().clock, mark()]).toMatchObject([1, { ...DEFENDER.mark, flying: false }])
})

it.each([
  ['a key or a screen reader', false, false],
  ['Reduce Motion', true, true],
  ['Reduce Motion before it is known', true, null],
] as const)('is just there with %s', (_, moves, reduced) => {
  mockReduced.current = reduced
  const { now, mark, pick, render } = trip(STRIKER)
  pick(DEFENDER, moves)
  render(DEFENDER)
  expect(mockTiming).not.toHaveBeenCalled()
  expect([now().clock, mark()]).toMatchObject([1, { ...DEFENDER.mark, flying: false }])
})
