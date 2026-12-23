import React from 'react'
import { Text } from 'react-native'
import { act, fireEvent, render } from '@testing-library/react-native'

const mockCaptureBoundaryError = jest.fn()

jest.mock('../../lib/sentry', () => ({
  captureBoundaryError: (...args: unknown[]) => mockCaptureBoundaryError(...args),
}))

const mockDevice = { scheme: 'light' }
jest.mock('react-native/Libraries/Utilities/useColorScheme', () => ({
  __esModule: true,
  default: () => mockDevice.scheme,
}))
const mockStatusBar = jest.fn()
jest.mock('expo-status-bar', () => ({
  StatusBar: ({ style }: { style: string }) => {
    mockStatusBar(style)
    return null
  },
}))

jest.mock('expo-router', () => {
  const ReactLocal = require('react')
  const { Text: RNText } = require('react-native')
  return {
    ErrorBoundary: ({ error }: { error: Error }) =>
      ReactLocal.createElement(RNText, { testID: 'expo-router-dev-boundary' }, error.message),
  }
})

import { appearanceStore } from '../../lib/appearanceStorage'
import { RootErrorBoundary } from '../RootErrorBoundary'

describe('RootErrorBoundary', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockDevice.scheme = 'light'
    appearanceStore.choose('system')
  })

  it('reports the error to Sentry and delegates to Expo Router ErrorBoundary in dev', () => {
    const err = new Error('Root crash in dev')
    const retry = jest.fn(() => Promise.resolve())

    const { getByTestId } = render(<RootErrorBoundary error={err} retry={retry} />)

    expect(getByTestId('expo-router-dev-boundary').props.children).toBe('Root crash in dev')
    expect(mockCaptureBoundaryError).toHaveBeenCalledWith(err, { boundary: 'root' })
  })

  it('can retry a text-only report without providers or leaking the exception', async () => {
    const previous = process.env.EXPO_PUBLIC_CONVEX_URL
    process.env.EXPO_PUBLIC_CONVEX_URL = 'https://example.convex.cloud'
    const request = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce({ status: 200, json: async () => ({ ok: false }) } as Response)
      .mockResolvedValueOnce({ status: 200, json: async () => ({ ok: true }) } as Response)
    try {
      const { getByText, getByLabelText, getByTestId } = render(
        <RootErrorBoundary
          error={new Error('user@example.com')}
          retry={jest.fn()}
          forceProductionFallback
        />
      )
      fireEvent.press(getByTestId('root-report-bug'))
      expect(getByText(/App error · Error screen button · Blocking/)).toBeTruthy()
      fireEvent.changeText(getByLabelText('Short summary'), 'App failed to load')
      fireEvent.changeText(getByLabelText('What happened?'), 'It stopped after launch')
      await act(async () => {
        fireEvent.press(getByText('Send bug report'))
      })
      expect(getByText('Could not send your report. Try again.')).toBeTruthy()
      expect(getByLabelText('Short summary').props.value).toBe('App failed to load')
      await act(async () => {
        fireEvent.press(getByText('Send bug report'))
      })
      expect(getByText('Bug report sent')).toBeTruthy()
      expect(JSON.parse(String(request.mock.calls[1][1]?.body))).toEqual({
        title: 'App failed to load',
        details: 'It stopped after launch',
        severity: 'blocking',
        screenRoute: 'root_error',
        control: 'error',
        appVersion: expect.any(String),
        platform: expect.any(String),
      })
    } finally {
      request.mockRestore()
      if (previous === undefined) delete process.env.EXPO_PUBLIC_CONVEX_URL
      else process.env.EXPO_PUBLIC_CONVEX_URL = previous
    }
  })

  it('renders a standalone fallback without Tamagui/SafeArea providers in production and retries', () => {
    const err = new Error('Root crash in prod')
    const retry = jest.fn(() => Promise.resolve())

    const { getByTestId, getByText } = render(
      <RootErrorBoundary error={err} retry={retry} forceProductionFallback />
    )

    expect(getByTestId('root-error-fallback')).toBeTruthy()
    expect(getByText('Something went wrong')).toBeTruthy()
    expect(mockCaptureBoundaryError).toHaveBeenCalledWith(err, { boundary: 'root' })

    fireEvent.press(getByText('Try again'))
    expect(retry).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['whiteboard', 'dark', 'dark'],
    ['chalkboard', 'light', 'light'],
    ['system', 'light', 'dark'],
    ['system', 'dark', 'light'],
  ] as const)('on %s with a %s device, gives the status bar %s icons', (choice, device, icons) => {
    mockDevice.scheme = device
    appearanceStore.choose(choice)
    render(
      <RootErrorBoundary
        error={new Error('Root crash')}
        retry={jest.fn()}
        forceProductionFallback
      />
    )
    expect(mockStatusBar).toHaveBeenLastCalledWith(icons)
  })
})
