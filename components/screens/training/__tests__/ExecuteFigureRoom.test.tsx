import React from 'react'
import { StyleSheet, Text, type StyleProp, type ViewStyle } from 'react-native'
import { render } from '@testing-library/react-native'
import type { ReactTestInstance } from 'react-test-renderer'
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

/** The nearest view at or above `node` whose style sets `key`. */
function styled(node: ReactTestInstance, key: keyof ViewStyle): ReactTestInstance {
  for (let at: ReactTestInstance | null = node; at; at = at.parent) {
    if (typeof at.type === 'string' && flat(at)[key] !== undefined) return at
  }
  throw new Error(`no view above sets ${key}`)
}

/**
 * The space from the lift's name block to the sets when nothing is drawn between them: the
 * block's own bottom padding, the gap under it, the figure's room if there is one, and the
 * gap under that.
 */
function spaceUnderName(view: ReturnType<typeof render>) {
  // the block that holds Exit and the lift's name, and the column it sits in
  const head = styled(view.getByTestId('execute-exit'), 'paddingBottom')
  // the block's own gap is between its rows; the column's is the one under it
  if (!head.parent) throw new Error('the name block has no parent')
  const column = styled(head.parent, 'gap')
  const padding = Number(flat(head).paddingBottom)
  const gap = Number(flat(column).gap)
  const room = view.queryByTestId('execute-figure-room')
  if (!room) return { padding, total: padding + gap }
  return { padding, total: padding + gap + Number(flat(room).minHeight) + gap }
}

/** A figure that cannot draw renders nothing, as `ExecuteDemoFigure` does. */
const Nothing = () => null

describe("the room under the lift's name on Execute", () => {
  it('stays open when Execute is given no figure: 48pt and the gap, 64pt to the sets', () => {
    const view = render(<ExecuteScreen data={workout.EXECUTE} />, { wrapper: AllTheProviders })
    expect(spaceUnderName(view)).toEqual({ padding: 48, total: 64 })
    expect(view.queryByTestId('execute-figure-room')).toBeNull()
  })

  it('goes to the figure: it sits one gap under the name', () => {
    const view = render(<ExecuteScreen data={workout.EXECUTE} figure={<Text>figure</Text>} />, {
      wrapper: AllTheProviders,
    })
    expect(spaceUnderName(view).padding).toBe(0)
    expect(view.getByText('figure')).toBeTruthy()
  })

  it('is as tall as before when the figure draws nothing: still 64pt to the sets', () => {
    const view = render(<ExecuteScreen data={workout.EXECUTE} figure={<Nothing />} />, {
      wrapper: AllTheProviders,
    })
    expect(spaceUnderName(view)).toEqual({ padding: 0, total: 64 })
  })
})
