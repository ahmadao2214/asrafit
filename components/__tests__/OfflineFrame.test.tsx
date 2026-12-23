import React from 'react'
import { AccessibilityInfo, AppState, Text } from 'react-native'
import { act, render } from '@testing-library/react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { TamaguiProvider } from 'tamagui'
import config from '../../tamagui.config'
import { NEVER_CONNECTED_AFTER_MS, OFFLINE_AFTER_MS } from '../../hooks/useOffline'
import { OFFLINE_LINE } from '../../lib/saveMessages'

let mockConnection = { isWebSocketConnected: true, hasEverConnected: true }
jest.mock('convex/react', () => ({ useConvexConnectionState: () => mockConnection }))
jest.mock('react-native-safe-area-context', () => {
  const { createContext, useContext } = jest.requireActual('react')
  const SafeAreaInsetsContext = createContext({ top: 44, bottom: 34, left: 0, right: 0 })
  return { SafeAreaInsetsContext, useSafeAreaInsets: () => useContext(SafeAreaInsetsContext) }
})

import { OfflineFrame } from '../OfflineFrame'

const mounted = jest.fn()
function Screen() {
  React.useEffect(() => mounted(), [])
  return <Text testID="screen">{`top ${useSafeAreaInsets().top}`}</Text>
}
const tree = () => (
  <TamaguiProvider config={config}>
    <OfflineFrame>
      <Screen />
    </OfflineFrame>
  </TamaguiProvider>
)

let appState: (state: string) => void = () => {}
const wait = (ms: number) => act(() => jest.advanceTimersByTime(ms))

describe('OfflineFrame', () => {
  let announce: jest.SpyInstance
  beforeEach(() => {
    jest.useFakeTimers()
    mounted.mockClear()
    mockConnection = { isWebSocketConnected: true, hasEverConnected: true }
    AppState.currentState = 'active'
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_, listener) => {
      appState = (state) => {
        AppState.currentState = state as typeof AppState.currentState
        listener(state as never)
      }
      return { remove: () => {} } as never
    })
    announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation()
    // React Native's own mock, whose calls outlive restoreAllMocks
    announce.mockClear()
  })
  afterEach(() => {
    jest.restoreAllMocks()
    jest.useRealTimers()
  })

  const show = () => {
    const view = render(tree())
    const connect = (next: Partial<typeof mockConnection>) => {
      mockConnection = { ...mockConnection, ...next }
      view.rerender(tree())
    }
    return { ...view, connect }
  }

  it('says so once the connection has been gone a while, and clears on reconnect', () => {
    const { connect, queryByTestId, getByTestId } = show()
    connect({ isWebSocketConnected: false })
    wait(OFFLINE_AFTER_MS - 1)
    expect(queryByTestId('offline-line')).toBeNull()
    wait(1)
    expect(getByTestId('offline-line')).toHaveTextContent(OFFLINE_LINE)
    // The line stands under the status bar, so the screen leaves no room for it
    expect(getByTestId('screen')).toHaveTextContent('top 0')
    wait(60_000)
    expect(announce).toHaveBeenCalledTimes(1)

    connect({ isWebSocketConnected: true })
    expect(queryByTestId('offline-line')).toBeNull()
    expect(getByTestId('screen')).toHaveTextContent('top 44')
    // The screens under it stay as they are
    expect(mounted).toHaveBeenCalledTimes(1)
  })

  it('stays quiet through a blip and a normal cold start', () => {
    mockConnection = { isWebSocketConnected: false, hasEverConnected: false }
    const { connect, queryByTestId } = show()
    wait(OFFLINE_AFTER_MS + 1000)
    expect(queryByTestId('offline-line')).toBeNull()
    connect({ isWebSocketConnected: true, hasEverConnected: true })
    connect({ isWebSocketConnected: false })
    wait(OFFLINE_AFTER_MS - 1)
    connect({ isWebSocketConnected: true })
    wait(OFFLINE_AFTER_MS)
    expect(queryByTestId('offline-line')).toBeNull()
  })

  it('says so on a cold start that never connects', () => {
    mockConnection = { isWebSocketConnected: false, hasEverConnected: false }
    const { getByTestId } = show()
    wait(NEVER_CONNECTED_AFTER_MS)
    expect(getByTestId('offline-line')).toBeTruthy()
  })

  it('does not count time in the background, and starts again on each return', () => {
    const { connect, queryByTestId, getByTestId } = show()
    act(() => appState('background'))
    connect({ isWebSocketConnected: false })
    wait(10 * 60_000)
    act(() => appState('active'))
    expect(queryByTestId('offline-line')).toBeNull()
    wait(OFFLINE_AFTER_MS)
    expect(getByTestId('offline-line')).toBeTruthy()
    act(() => appState('background'))
    act(() => appState('active'))
    expect(queryByTestId('offline-line')).toBeNull()
  })
})
