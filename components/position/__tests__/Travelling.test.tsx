import React from 'react'
import { render } from '@testing-library/react-native'
import { Path } from 'react-native-svg'
import { positionMoves } from '../../../lib/positionMoves'
import { SwungTool, type TravelColors } from '../Travelling'
import { useTrip } from '../useTrip'

jest.mock('react-native-reanimated', () => jest.requireActual('../../../jest/reanimatedMock'))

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
