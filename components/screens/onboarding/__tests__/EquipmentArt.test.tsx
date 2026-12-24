import React from 'react'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { Platform, View } from 'react-native'
import { fireEvent, render, screen } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../../../tamagui.config'
import { HOME_GEAR } from '../../../../lib/trainingEquipment'
import {
  EquipmentArtPreload,
  GEAR_SHAPE,
  GearArt,
  KIT_SHAPE,
  KitArt,
  RACK_SHAPE,
  RackArt,
} from '../EquipmentArt'
import { FirstRunEquipmentScreen } from '../FirstRunEquipmentScreen'

jest.mock('react-native-reanimated', () => jest.requireActual('../../../../jest/reanimatedMock'))
jest.mock('expo-router', () => ({ useFocusEffect: () => {} }))
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
}))
jest.mock('../../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }))

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <TamaguiProvider config={config}>{children}</TamaguiProvider>
)
const HIDDEN = { includeHiddenElements: true }
/** The image files drawn inside `root`, by name. */
const files = (root: ReturnType<typeof screen.getByTestId> = screen.root) =>
  root
    .findAll((node) => (node.type as unknown) === 'Image' && node.props.source?.testUri)
    .map((node) => node.props.source.testUri.split('/').pop())
const fileFor = (item: string, board: string) => `${item.replaceAll('_', '-')}-${board}.webp`

describe.each([
  ['whiteboard', 'light'],
  ['chalkboard', 'dark'],
] as const)('Equipment stills on the %s', (scheme, board) => {
  it('shows each choice its own', () => {
    render(
      <FirstRunEquipmentScreen
        sport="soccer"
        scheme={scheme}
        preset="gym"
        gear={[]}
        onSelectPreset={jest.fn()}
        onSaveGear={jest.fn()}
        onContinue={jest.fn()}
      />,
      { wrapper }
    )
    expect(files(screen.getByTestId('first-run-equipment-home'))).toEqual([`kit-${board}.webp`])
    expect(files(screen.getByTestId('first-run-equipment-gym'))).toEqual([`rack-${board}.webp`])

    fireEvent.press(screen.getByTestId('first-run-equipment-home'))
    const tiles = HOME_GEAR.map((item) =>
      files(screen.getByTestId(`first-run-equipment-gear-${item}`, HIDDEN))
    )
    expect(tiles).toEqual(HOME_GEAR.map((item) => [fileFor(item, board)]))
  })

  it('loads all of them a step early on web, and none on a phone', () => {
    const { rerender } = render(<EquipmentArtPreload scheme={scheme} />)
    expect(screen.toJSON()).toBeNull()
    const os = jest.replaceProperty(Platform, 'OS', 'web')
    try {
      rerender(<EquipmentArtPreload scheme={scheme} />)
      expect(files().sort()).toEqual(
        ['kit', 'rack', ...HOME_GEAR].map((item) => fileFor(item, board)).sort()
      )
    } finally {
      os.restore()
    }
  })

  it('draws each file at its own shape', () => {
    // A lossy WebP with alpha keeps its size, less one, in bytes 24 to 29.
    const shape = (name: string) => {
      const file = readFileSync(resolve('assets/images/equipment', name))
      return (file.readUIntLE(24, 3) + 1) / (file.readUIntLE(27, 3) + 1)
    }
    expect([shape(`kit-${board}.webp`), shape(`rack-${board}.webp`)]).toEqual([
      KIT_SHAPE,
      RACK_SHAPE,
    ])
    expect(HOME_GEAR.filter((item) => shape(fileFor(item, board)) !== GEAR_SHAPE)).toEqual([])
  })
})

it('keeps the stills from screen readers', () => {
  render(
    <View>
      <KitArt scheme="whiteboard" width={100} />
      <RackArt scheme="whiteboard" width={100} />
      <GearArt scheme="whiteboard" width={100} item="band" />
    </View>
  )
  expect(files()).toHaveLength(3)
  const exposed = screen.root.findAll(
    (node) => (node.type as unknown) === 'Image' && !node.props['aria-hidden']
  )
  expect(exposed).toEqual([])
})
