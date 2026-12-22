import React from 'react'
import { StyleSheet, Text, type StyleProp, type ViewStyle } from 'react-native'
import { act, render } from '@testing-library/react-native'
import type { ReactTestInstance } from 'react-test-renderer'
import { TamaguiProvider } from 'tamagui'
import { nativeViewsAbove } from '../../../../jest/nativeFlattening'
import config from '../../../../tamagui.config'
import { BugReportProvider } from '../../../feedback/BugReportProvider'
import { ExecuteScreen } from '../ExecuteScreen'
import * as workout from './fixtures/workout'

jest.mock('react-native-reanimated', () => jest.requireActual('../../../../jest/reanimatedMock'))
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
}))
jest.mock('expo-router', () => ({ useSegments: () => ['(athlete)', 'workout', 'execute', '[id]'] }))
jest.mock('../../../../hooks/useAuth', () => ({ useAuth: () => ({ user: null, clerkUser: null }) }))
jest.mock('convex/react', () => ({ useMutation: () => jest.fn() }))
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

// Android empties a canvas that leaves the window, and under Reduce Motion nothing draws it
// again: the figure went blank when a sheet opened (#466).
describe('the figure when something opens over Execute', () => {
  const over = (props: Partial<React.ComponentProps<typeof ExecuteScreen>>) => (
    // every sheet also hides the whole app from the provider at its root
    <BugReportProvider>
      <ExecuteScreen
        data={workout.EXECUTE}
        figure={<Text testID="figure">figure</Text>}
        setEdit={{ open: false, data: workout.SET_EDIT }}
        {...props}
      />
    </BugReportProvider>
  )
  const covers: [string, Partial<React.ComponentProps<typeof ExecuteScreen>>][] = [
    ['the set sheet', { setEdit: { open: true, data: workout.SET_EDIT } }],
    ['the queue drawer', { queue: { data: workout.EXECUTE_QUEUE } }],
    ['the pause dialog', { pause: {} }],
  ]

  it.each(covers)('keeps its place in the native view tree under %s', async (_, props) => {
    const view = render(over({}), { wrapper: AllTheProviders })
    const figure = () => view.getByTestId('figure', { includeHiddenElements: true })
    const closed = nativeViewsAbove(figure())
    view.rerender(over(props))
    await act(async () => {})
    // it is covered now, or this proves nothing
    expect(view.queryByTestId('figure')).toBeNull()
    expect(nativeViewsAbove(figure())).toEqual(closed)
    view.rerender(over({}))
    await act(async () => {})
    expect(nativeViewsAbove(figure())).toEqual(closed)
  })
})
