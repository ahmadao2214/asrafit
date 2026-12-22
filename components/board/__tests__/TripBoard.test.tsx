import React from 'react'
import { AccessibilityInfo } from 'react-native'
import { act, render, screen } from '@testing-library/react-native'
import {
  tripGeometry,
  tripTarget,
  type TripAnswers,
  type TripStep,
} from '../../../lib/sportBoards/trip'
import type { Sport } from '../../../lib/sportTokens'
import { TripBoard, type TripBoardProps } from '../TripBoard'

jest.mock('react-native-reanimated', () => jest.requireActual('../../../jest/reanimatedMock'))
const mockReduced = { value: false as boolean | null }
jest.mock('../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => mockReduced.value }))

const hidden = { includeHiddenElements: true }
const DATE = '2027-05-15'

function Board({
  sport = 'basketball',
  days = [1, 3, 5],
  board,
  ...answers
}: { sport?: Sport; days?: number[]; board?: Partial<TripBoardProps> } & TripAnswers) {
  return (
    <TripBoard
      sport={sport}
      scheme="chalkboard"
      trip={tripTarget(sport, answers)}
      dayMarks={days}
      width={370}
      height={360}
      {...board}
    />
  )
}
/** Shows the board, then settles it: the animation mock reads values on the next render. */
function show(answers: React.ComponentProps<typeof Board>) {
  const view = render(<Board {...answers} />)
  view.rerender(<Board {...answers} days={[...(answers.days ?? [1, 3, 5])]} />)
  return view
}
const node = (id: string) => screen.getByTestId(id, hidden)
const legs = () => [0, 1, 2].map((n) => node(`trip-leg-${n}`).props.strokeOpacity)
const athlete = () => ({ x: node('trip-athlete').props.cx, y: node('trip-athlete').props.cy })

describe('TripBoard', () => {
  beforeEach(() => {
    mockReduced.value = false
  })

  it('draws only the court until a date is chosen', () => {
    show({ step: 1 })
    expect(legs()).toEqual([0, 0, 0])
    show({ step: 2, seasonStart: undefined })
    expect(screen.getAllByTestId('trip-athlete', hidden)).toHaveLength(1)
  })

  it('starts the route with the date, and leaves the equipment step as it was', () => {
    show({ step: 2, seasonStart: DATE })
    expect(legs()).toEqual([1, 0, 0])
    screen.unmount()
    show({ step: 3, seasonStart: DATE })
    const days = { legs: legs(), athlete: athlete() }
    expect(days.legs).toEqual([1, 1, 0])
    screen.unmount()
    show({ step: 4, seasonStart: DATE })
    expect({ legs: legs(), athlete: athlete() }).toEqual(days)
  })

  it('moves the athlete along as the experience answer changes, and on to the end', () => {
    const spots = (['new', '1-2', '3+'] as const).map((years) => {
      show({ step: 5, seasonStart: DATE, years })
      const at = athlete()
      screen.unmount()
      return JSON.stringify(at)
    })
    show({ step: 6 as TripStep, seasonStart: DATE, years: 'new' })
    spots.push(JSON.stringify(athlete()))
    expect(new Set(spots).size).toBe(4)
    expect(legs()).toEqual([1, 1, 1])
  })

  it('says one sentence, and announces it only when the play moves', () => {
    const announce = jest
      .spyOn(AccessibilityInfo, 'announceForAccessibility')
      .mockImplementation(() => {})
    const { rerender } = render(<Board step={2} />)
    const before = node('first-run-board').props.accessibilityLabel
    rerender(<Board step={2} days={[1]} />)
    expect(announce).not.toHaveBeenCalled()
    rerender(<Board step={2} seasonStart={DATE} />)
    const after = node('first-run-board').props.accessibilityLabel
    expect(after).not.toBe(before)
    expect(announce).toHaveBeenCalledTimes(1)
    expect(announce).toHaveBeenCalledWith(after)
    // A new sport is named by its own radio.
    rerender(<Board sport="soccer" step={1} />)
    expect(announce).toHaveBeenCalledTimes(1)
    announce.mockRestore()
  })

  it('with Reduce Motion shows each state at once', () => {
    mockReduced.value = true
    show({ step: 3, seasonStart: DATE })
    expect(legs()).toEqual([1, 1, 0])
  })

  describe('at the finish', () => {
    const FINISH = { step: 6 as TripStep, seasonStart: DATE, years: '3+' as const }
    const days = () => DAYS.map((day) => node(`trip-day-${day}`).props.strokeOpacity)
    const DAYS = [0, 1, 2, 3, 4, 5, 6]

    it('looks the same whether the new props are left out or empty', () => {
      const plain = show(FINISH).toJSON()
      screen.unmount()
      const empty = show({
        ...FINISH,
        board: { highlightedLeg: null, highlightedDay: null, replayKey: 0 },
      }).toJSON()
      expect(JSON.stringify(empty)).toBe(JSON.stringify(plain))
      expect(screen.queryByTestId('trip-day-halo', hidden)).toBeNull()
    })

    it('picks out one phase: its leg is bolder, and the others dim with their names', () => {
      show(FINISH)
      const width = node('trip-leg-1').props.strokeWidth
      screen.unmount()
      show({ ...FINISH, board: { highlightedLeg: 1 } })
      expect(legs()).toEqual([0.3, 1, 0.3])
      expect(node('trip-leg-1').props.strokeWidth).toBe(4.4)
      expect(node('trip-leg-0').props.strokeWidth).toBe(width)
      expect([0, 1, 2].map((n) => node(`trip-phase-${n}`).props.opacity)).toEqual([0.3, 1, 0.3])
    })

    it.each([false, true])('rings the chosen workout’s day (Reduce Motion %s)', (reduced) => {
      mockReduced.value = reduced
      show({ ...FINISH, board: { highlightedDay: 3 } })
      const { pt } = tripGeometry('basketball').days.find(({ day }) => day === 3)!
      expect(node('trip-day-halo').props).toMatchObject({
        cx: pt.x,
        cy: pt.y,
        r: 13,
        strokeWidth: 2.5,
      })
      expect(days().map((opacity) => (opacity === 1 ? 'on' : 'dim'))).toEqual(
        DAYS.map((day) => (day === 3 ? 'on' : 'dim'))
      )
      expect(node('trip-day-1').props.strokeOpacity).toBeCloseTo(0.28)
    })

    it('rings nothing for a day that is not trained', () => {
      show({ ...FINISH, board: { highlightedDay: 2 } })
      expect(screen.queryByTestId('trip-day-halo', hidden)).toBeNull()
    })

    it('puts every day’s point on its own cross', () => {
      const { days: marks } = tripGeometry('soccer')
      expect(new Set(marks.map(({ pt }) => `${pt.x},${pt.y}`)).size).toBe(7)
      expect(marks.filter(({ pt }) => !Number.isFinite(pt.x) || !Number.isFinite(pt.y))).toEqual([])
    })
  })

  describe('replaying', () => {
    const FINISH = { step: 6 as TripStep, seasonStart: DATE, years: 'new' as const }
    beforeEach(() => {
      jest.useFakeTimers()
    })
    afterEach(() => {
      jest.useRealTimers()
    })
    const wait = (ms: number) => act(() => jest.advanceTimersByTime(ms))

    it('plays once for each new key, and says when it is over', () => {
      const onFinaleComplete = jest.fn()
      const at = (replayKey: number) => (
        <Board {...FINISH} board={{ replayKey, onFinaleComplete }} />
      )
      const { rerender } = render(at(1))
      expect(onFinaleComplete).not.toHaveBeenCalled()
      wait(5000)
      expect(onFinaleComplete).toHaveBeenCalledTimes(1)
      rerender(at(1))
      wait(5000)
      expect(onFinaleComplete).toHaveBeenCalledTimes(1)
      expect(legs()).toEqual([1, 1, 1])
      rerender(at(2))
      wait(5000)
      expect(onFinaleComplete).toHaveBeenCalledTimes(2)
    })

    it('settles at once, and quietly, when the key goes back to 0', () => {
      const onFinaleComplete = jest.fn()
      const { rerender } = render(<Board {...FINISH} board={{ replayKey: 1, onFinaleComplete }} />)
      wait(300)
      rerender(<Board {...FINISH} board={{ replayKey: 0, onFinaleComplete }} />)
      rerender(<Board {...FINISH} days={[1]} board={{ replayKey: 0, onFinaleComplete }} />)
      expect(legs()).toEqual([1, 1, 1])
      wait(5000)
      expect(onFinaleComplete).not.toHaveBeenCalled()
    })

    it('is over at once with Reduce Motion, and waits until that is known', () => {
      const onFinaleComplete = jest.fn()
      const board = () => <Board {...FINISH} board={{ replayKey: 1, onFinaleComplete }} />
      mockReduced.value = null
      const { rerender } = render(board())
      wait(5000)
      expect(onFinaleComplete).not.toHaveBeenCalled()
      mockReduced.value = true
      rerender(<Board {...FINISH} days={[2]} board={{ replayKey: 1, onFinaleComplete }} />)
      expect(onFinaleComplete).toHaveBeenCalledTimes(1)
      rerender(<Board {...FINISH} days={[3]} board={{ replayKey: 1, onFinaleComplete }} />)
      expect(legs()).toEqual([1, 1, 1])
    })
  })
})
