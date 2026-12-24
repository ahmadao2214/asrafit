import React from 'react'
import { StyleSheet } from 'react-native'
import { render, screen } from '@testing-library/react-native'
import { Path } from 'react-native-svg'
import { positionMoves } from '../../../lib/positionMoves'
import { PuckTrail, SwungTool, type TravelColors } from '../Travelling'
import { useTrip, type NameStop } from '../useTrip'

/** Where a running clock is caught: the mock has no frames. */
let mockClock = 1
jest.mock('react-native-reanimated', () => ({
  __esModule: true,
  ...jest.requireActual('../../../jest/reanimatedMock'),
  withTiming: (to: number) => (to === 1 ? mockClock : to),
}))
jest.mock('../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => false }))

afterEach(() => {
  mockClock = 1
})

const colors: TravelColors = {
  words: '#eeeeee',
  marker: '#ff5500',
  board: '#111111',
  ink: '#222222',
}

function Swing({ sport }: { sport: 'baseball' | 'softball' | 'ice-hockey' | 'field-hockey' }) {
  const trip = useTrip({ sport, stop: null, origin: null, moves: false, size: 25, onField: true })
  const { tool } = Object.values(positionMoves(sport)).find((one) => one.tool)!
  return <SwungTool tool={tool!} trip={trip} size={25} colors={colors} />
}

// The outfield fills with the marker, so a bat in it would not be seen.
it.each([
  ['baseball', 'words'],
  ['softball', 'words'],
  ['ice-hockey', 'marker'],
  ['field-hockey', 'marker'],
] as const)("swings %s's in the color of the %s", (sport, color) => {
  const paths = render(<Swing sport={sport} />).UNSAFE_getAllByType(Path)
  const fills = paths.map(({ props }) => props.fill).filter((fill) => fill && fill !== 'none')
  expect(fills).toContain(colors[color])
  expect(fills).not.toContain(colors[color === 'words' ? 'marker' : 'words'])
})

function Shot({ stop }: { stop: NameStop | null }) {
  const trip = useTrip({
    sport: 'ice-hockey',
    stop,
    origin: { x: 100, y: 400 },
    moves: true,
    size: 25,
    onField: true,
  })
  return <PuckTrail trip={trip} width={358} height={600} color={colors.words} />
}

it('draws the streak of a shot, and none once "Not sure yet" cuts it short', () => {
  const name = { x: 0, y: 0, left: 0, width: 80, height: 30, type: 28 }
  const forward: NameStop = { id: 'forward', mark: { x: 100, y: 40 }, name }
  const { rerender } = render(<Shot stop={null} />)
  // The mock works styles out as it renders, so each answer needs one more.
  const streak = (stop: NameStop | null) => {
    rerender(<Shot stop={stop} />)
    rerender(<Shot stop={stop} />)
    return StyleSheet.flatten(screen.getByTestId('puck-trail').props.style).opacity
  }
  mockClock = 0.1
  expect(streak(forward)).toBe(0)
  mockClock = 0.5
  expect(streak(null)).toBe(0)
  expect(streak(forward)).toBeCloseTo(0.6)
})
