import React from 'react'
import { AccessibilityInfo } from 'react-native'
import { render, screen } from '@testing-library/react-native'
import { tripTarget, type TripAnswers, type TripStep } from '../../../lib/sportBoards/trip'
import type { Sport } from '../../../lib/sportTokens'
import { TripBoard } from '../TripBoard'

jest.mock('react-native-reanimated', () => jest.requireActual('../../../jest/reanimatedMock'))
const mockReduced = { value: false as boolean | null }
jest.mock('../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => mockReduced.value }))

const hidden = { includeHiddenElements: true }
const DATE = '2027-05-15'

function Board({
  sport = 'basketball',
  days = [1, 3, 5],
  ...answers
}: { sport?: Sport; days?: number[] } & TripAnswers) {
  return (
    <TripBoard
      sport={sport}
      scheme="chalkboard"
      trip={tripTarget(sport, answers)}
      dayMarks={days}
      width={370}
      height={360}
    />
  )
}
/** Shows the board, then settles it: the animation mock reads values on the next render. */
function show(answers: TripAnswers & { sport?: Sport; days?: number[] }) {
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
})
