import React from 'react'
import { act, render, screen } from '@testing-library/react-native'
import { StyleSheet } from 'react-native'
import { Path } from 'react-native-svg'
import { SPORT_MARKS } from '../../../lib/sportMarks'
import { ALL_SPORTS } from '../../../lib/sportTokens'
import { LEAVE_MS, MOVE_DELAY_MS, PickableSportMark } from '../PickableSportMark'

const mockReduced = { current: false as boolean | null }
jest.mock('../../../hooks/useReducedMotion', () => ({
  useReducedMotion: () => mockReduced.current,
}))
const mockDelay = jest.fn()
/** How far a mark is drawn when it is caught: the mock has no frames. */
let mockDrawn = 1
jest.mock('react-native-reanimated', () => ({
  __esModule: true,
  ...jest.requireActual('../../../jest/reanimatedMock'),
  withTiming: (to: number) => to * mockDrawn,
  withDelay: (after: number, to: number) => {
    mockDelay(after)
    return to
  },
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
  mockDelay.mockClear()
  mockDrawn = 1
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

it('makes its move once, after it is drawn on', () => {
  const { rerender } = render(<PickableSportMark {...base} picked={false} />)
  rerender(<PickableSportMark {...base} picked />)
  rerender(<PickableSportMark {...base} picked size={61} />)
  expect(mockDelay.mock.calls).toEqual([[MOVE_DELAY_MS]])
})

it.each([
  ['with Reduce Motion', true, false],
  ['for a pick by key or screen reader', false, true],
] as const)('draws and moves nothing %s', (_, reduced, quiet) => {
  mockReduced.current = reduced
  const { rerender } = render(<PickableSportMark {...base} quiet={quiet} picked={false} />)
  rerender(<PickableSportMark {...base} quiet={quiet} picked />)
  expect([picked() !== null, traced(), mockDelay.mock.calls]).toEqual([true, [], []])
})

it('is all there at once when Reduce Motion is turned on as it is drawn', () => {
  const solid = () => {
    const [mark] = picked()!.children.slice(-1) as ReturnType<typeof screen.getByTestId>[]
    return StyleSheet.flatten(mark.props.style).opacity
  }
  mockDrawn = 0.2
  const { rerender } = render(<PickableSportMark {...base} picked={false} />)
  // The mock works styles out as it renders, so each change needs one more.
  const again = () => {
    rerender(<PickableSportMark {...base} picked />)
    rerender(<PickableSportMark {...base} picked />)
  }
  again()
  expect(solid()).toBe(0)
  mockReduced.current = true
  again()
  expect(solid()).toBe(1)
})

it('is just there when it arrives picked', () => {
  render(<PickableSportMark {...base} picked />)
  expect([picked() !== null, mockDelay.mock.calls]).toEqual([true, []])
})

it('has a stroke to draw for every sport', () => {
  expect(ALL_SPORTS.filter((slug) => !SPORT_MARKS[slug].some(({ len }) => len))).toEqual([])
})
