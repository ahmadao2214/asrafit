import React from 'react'
import { StyleSheet, Text, type StyleProp, type ViewStyle } from 'react-native'
import { render } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../../../tamagui.config'
import { ExecuteScreen } from '../ExecuteScreen'
import * as workout from '../../../../stories/workbench/fixtures/workout'

jest.mock('react-native-reanimated', () => jest.requireActual('../../../../jest/reanimatedMock'))
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
}))
jest.mock('../../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => false }))

const AllTheProviders = ({ children }: { children: React.ReactNode }) => (
  <TamaguiProvider config={config}>{children}</TamaguiProvider>
)
const flat = (node: { props: { style?: unknown } }): ViewStyle =>
  StyleSheet.flatten(node.props.style as StyleProp<ViewStyle>) ?? {}

/** A figure that cannot draw renders nothing, as `ExecuteDemoFigure` does. */
const Nothing = () => null

describe("the room under the lift's name on Execute", () => {
  it('stays open, 48pt, when Execute is given no figure', () => {
    const view = render(<ExecuteScreen data={workout.EXECUTE} />, { wrapper: AllTheProviders })
    expect(flat(view.getByTestId('execute-head')).paddingBottom).toBe(48)
    expect(view.queryByTestId('execute-figure-room')).toBeNull()
  })

  it('goes to the figure: it sits one gap under the name', () => {
    const view = render(<ExecuteScreen data={workout.EXECUTE} figure={<Text>figure</Text>} />, {
      wrapper: AllTheProviders,
    })
    expect(flat(view.getByTestId('execute-head')).paddingBottom).toBe(0)
    expect(view.getByText('figure')).toBeTruthy()
  })

  it('is as tall as before when the figure draws nothing: 16 + 32 + 16 for 48 + 16', () => {
    const view = render(<ExecuteScreen data={workout.EXECUTE} figure={<Nothing />} />, {
      wrapper: AllTheProviders,
    })
    expect(flat(view.getByTestId('execute-head')).paddingBottom).toBe(0)
    expect(flat(view.getByTestId('execute-figure-room')).minHeight).toBe(32)
  })
})
