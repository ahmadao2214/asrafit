import React from 'react'
import { act, render, screen } from '@testing-library/react-native'
import { StyleSheet } from 'react-native'
import { Path } from 'react-native-svg'
import { SPORT_MARKS } from '../../../lib/sportMarks'
import { ALL_SPORTS } from '../../../lib/sportTokens'
import { LEAVE_MS, PickableSportMark } from '../PickableSportMark'

const mockReduced = { current: false as boolean | null }
jest.mock('../../../hooks/useReducedMotion', () => ({
  useReducedMotion: () => mockReduced.current,
}))

const base = {
  sport: 'soccer',
  size: 60,
  restColor: '#f3ead9',
  color: '#fb5d35',
  ground: '#1b1511',
  testID: 'mark',
}
const picked = () => screen.queryByTestId('mark-picked', { includeHiddenElements: true })
const traced = () =>
  screen
    .UNSAFE_queryAllByType(Path)
    .filter(({ props }) => props.strokeDashoffset !== undefined)
    .map(({ props }) => props.d)

beforeEach(() => {
  jest.useFakeTimers()
  mockReduced.current = false
})
afterEach(() => jest.useRealTimers())

it('draws a mark on when it is picked, and drops the ink once it has faded', () => {
  const { rerender } = render(<PickableSportMark {...base} picked={false} />)
  expect(picked()).toBeNull()
  rerender(<PickableSportMark {...base} picked />)
  expect(traced()).toEqual(SPORT_MARKS.soccer.filter(({ len }) => len).map(({ d }) => d))

  rerender(<PickableSportMark {...base} picked={false} />)
  // Still fading while the next mark is drawn.
  expect(StyleSheet.flatten(picked()?.props.style)).toMatchObject({ position: 'absolute' })
  act(() => jest.advanceTimersByTime(LEAVE_MS))
  expect(picked()).toBeNull()
})

it('keeps the ink when a mark is picked again before it has faded', () => {
  const { rerender } = render(<PickableSportMark {...base} picked />)
  rerender(<PickableSportMark {...base} picked={false} />)
  act(() => jest.advanceTimersByTime(LEAVE_MS / 2))
  rerender(<PickableSportMark {...base} picked />)
  act(() => jest.advanceTimersByTime(LEAVE_MS * 2))
  expect(picked()).not.toBeNull()
})

it('changes at once with Reduce Motion', () => {
  mockReduced.current = true
  const { rerender } = render(<PickableSportMark {...base} picked={false} />)
  rerender(<PickableSportMark {...base} picked />)
  expect([picked() !== null, traced()]).toEqual([true, []])
  rerender(<PickableSportMark {...base} picked={false} />)
  expect(picked()).toBeNull()
})

it('has a stroke to draw for every sport', () => {
  expect(ALL_SPORTS.filter((slug) => !SPORT_MARKS[slug].some(({ len }) => len))).toEqual([])
})
