import React from 'react'
import { AccessibilityInfo, Platform, StyleSheet } from 'react-native'
import { act, fireEvent, render } from '@testing-library/react-native'
import { APPEARANCE_KEY } from '../../lib/appearancePreference'
import { sportTheme } from '../../lib/sportTokens'

// The device's own light or dark, which can change while the app is open
const mockDevice = { scheme: 'light', listeners: new Set<() => void>() }
jest.mock('react-native/Libraries/Utilities/useColorScheme', () => ({
  __esModule: true,
  default: () =>
    jest.requireActual<typeof React>('react').useSyncExternalStore(
      (listener) => {
        mockDevice.listeners.add(listener)
        return () => mockDevice.listeners.delete(listener)
      },
      () => mockDevice.scheme
    ),
}))

const mockKeychain = { data: new Map<string, string>(), fail: false }
jest.mock('expo-secure-store', () => ({
  getItem: (key: string) => mockKeychain.data.get(key) ?? null,
  setItem: (key: string, value: string) => {
    if (mockKeychain.fail) throw new Error('keychain locked')
    mockKeychain.data.set(key, value)
  },
}))

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
  SafeAreaProvider: ({ children }: { children: React.ReactNode }) => children,
  SafeAreaInsetsContext: jest.requireActual<typeof React>('react').createContext(null),
}))
jest.mock('convex/react', () => ({
  ConvexReactClient: class {},
  useConvex: () => ({}),
  useConvexConnectionState: () => ({ isWebSocketConnected: true, hasEverConnected: true }),
  useQuery: () => undefined,
  useQueries: () => ({ status: { eligible: false, granted: false } }),
  useMutation: () => jest.fn(),
  useAction: () => jest.fn(),
}))
jest.mock('convex/react-clerk', () => ({
  ConvexProviderWithClerk: ({ children }: { children: React.ReactNode }) => children,
}))
jest.mock('@clerk/clerk-expo', () => ({
  ClerkProvider: ({ children }: { children: React.ReactNode }) => children,
  useAuth: jest.fn(),
  useClerk: () => ({ signOut: jest.fn() }),
}))
jest.mock('@clerk/clerk-expo/token-cache', () => ({ tokenCache: undefined }))
jest.mock('../../components/SentryAthleteSync', () => ({ SentryAthleteSync: () => null }))
jest.mock('../../components/TelemetryLifecycle', () => ({ TelemetryLifecycle: () => null }))
jest.mock('../../components/feedback/BugReportProvider', () => ({
  BugReportProvider: ({ children }: { children: React.ReactNode }) => children,
}))
jest.mock('../../components/launch/LaunchBoundary', () => ({
  LaunchBoundary: ({ children }: { children: React.ReactNode }) => children,
}))
jest.mock('../../hooks/useAuth', () => ({
  useAuth: () => ({ user: null, isLoading: false, hasCompletedIntake: false }),
}))
jest.mock('../../lib/sentry', () => ({ initSentry: jest.fn(), captureBoundaryError: jest.fn() }))
jest.mock('../../lib/observeRuntime', () => ({
  configureObserve: jest.fn(),
  wrapObserveRoot: (root: unknown) => root,
}))
jest.mock('../../hooks/useReducedMotion', () => ({
  primeReducedMotion: jest.fn(),
  useReducedMotion: () => true,
}))
jest.mock('../../tamagui-web.css', () => ({}))
jest.mock('expo-font', () => ({ useFonts: () => [true, null] }))

// What the root layout gives the status bar and the navigator, and the root Tamagui theme
const mockChrome = { statusBar: '', background: '', theme: '' }
jest.mock('expo-status-bar', () => ({
  StatusBar: ({ style }: { style: string }) => {
    mockChrome.statusBar = style
    return null
  },
}))
// The real root layout, with App settings as its one screen
jest.mock('expo-router', () => {
  const Stack = () => {
    mockChrome.theme = jest.requireActual<typeof import('tamagui')>('tamagui').useThemeName()
    const Settings = require('../(athlete)/settings').default
    return <Settings />
  }
  Stack.Screen = () => null
  return {
    useRouter: () => ({ navigate: jest.fn(), push: jest.fn() }),
    DarkTheme: { colors: {} },
    DefaultTheme: { colors: {} },
    ThemeProvider: (props: {
      value: { colors: { background: string } }
      children: React.ReactNode
    }) => {
      mockChrome.background = props.value.colors.background
      return props.children
    },
    SplashScreen: { preventAutoHideAsync: jest.fn(), hide: jest.fn() },
    Stack,
  }
})

import RootLayout from '../_layout'
import { RootErrorFallback } from '../../components/RootErrorBoundary'
import {
  APPEARANCE_NOT_KEPT,
  APPEARANCE_SAVE_ERROR,
} from '../../components/settings/AppearanceSheet'
import { NOT_SAVED } from '../../components/screens/record/SettingsScreen'
import { appearanceStore } from '../../lib/appearanceStorage'

const ground = (board: 'whiteboard' | 'chalkboard') =>
  sportTheme('basketball', board).instrumentBackground.hex
const LIGHT = { statusBar: 'dark', background: ground('whiteboard'), theme: 'light' }
const DARK = { statusBar: 'light', background: ground('chalkboard'), theme: 'dark' }
const setDevice = (scheme: 'light' | 'dark') =>
  act(() => {
    mockDevice.scheme = scheme
    for (const listener of mockDevice.listeners) listener()
  })

describe('App settings: Appearance (#261)', () => {
  const convexUrl = process.env.EXPO_PUBLIC_CONVEX_URL
  // Provider loads with the layout and warns without one
  beforeAll(() => {
    process.env.EXPO_PUBLIC_CONVEX_URL = 'https://example.convex.cloud'
  })
  afterAll(() => {
    if (convexUrl === undefined) delete process.env.EXPO_PUBLIC_CONVEX_URL
    else process.env.EXPO_PUBLIC_CONVEX_URL = convexUrl
  })
  beforeEach(() => {
    mockKeychain.fail = false
    mockDevice.scheme = 'light'
    appearanceStore.choose('system')
  })

  it('repaints the whole app on each choice, ignores the device on a board, and rejoins it', () => {
    const view = render(<RootLayout />)
    const value = () => view.getByTestId('settings-appearance-value')
    expect(value()).toHaveTextContent('Use device')
    expect(mockChrome).toEqual(LIGHT)
    setDevice('dark')
    expect(mockChrome).toEqual(DARK)

    fireEvent.press(view.getByTestId('settings-appearance'))
    fireEvent.press(view.getByTestId('settings-appearance-whiteboard'))
    expect(value()).toHaveTextContent('Whiteboard')
    expect(mockChrome).toEqual(LIGHT)
    expect(mockKeychain.data.get(APPEARANCE_KEY)).toBe('whiteboard')

    fireEvent.press(view.getByTestId('settings-appearance-chalkboard'))
    expect(value()).toHaveTextContent('Chalkboard')
    expect(mockChrome).toEqual(DARK)
    setDevice('light')
    expect(mockChrome).toEqual(DARK)

    fireEvent.press(view.getByTestId('settings-appearance-system'))
    expect(value()).toHaveTextContent('Use device')
    expect(mockChrome).toEqual(LIGHT)
  })

  it('is one radio group whose choice shows without color', () => {
    const view = render(<RootLayout />)
    fireEvent.press(view.getByTestId('settings-appearance'))
    fireEvent.press(view.getByTestId('settings-appearance-chalkboard'))
    const options = ['system', 'whiteboard', 'chalkboard']
    const checked = options.map((id) => {
      const radio = view.getByTestId(`settings-appearance-${id}`)
      expect(radio.props.accessibilityRole ?? radio.props.role).toBe('radio')
      return radio.props.accessibilityState.checked ?? radio.props['aria-checked']
    })
    expect(checked).toEqual([false, false, true])
    // the dot is there only on the chosen row (it is hidden from screen readers)
    const dots = options.map((id) =>
      Boolean(view.queryByTestId(`settings-appearance-${id}-dot`, { includeHiddenElements: true }))
    )
    expect(dots).toEqual([false, false, true])
  })

  it('keeps a choice it cannot save on screen, and says so until a save works', () => {
    const view = render(<RootLayout />)
    fireEvent.press(view.getByTestId('settings-appearance'))
    mockKeychain.fail = true
    fireEvent.press(view.getByTestId('settings-appearance-chalkboard'))
    expect(mockChrome).toEqual(DARK)
    expect(view.getByText(APPEARANCE_SAVE_ERROR)).toBeTruthy()
    fireEvent.press(view.getByTestId('settings-appearance-done'))
    expect(view.getByTestId('settings-appearance-supporting')).toHaveTextContent(NOT_SAVED)
    expect(view.getByTestId('settings-appearance').props.accessibilityLabel).toBe(
      'Appearance, Chalkboard, not saved on this device'
    )
    mockKeychain.fail = false
    fireEvent.press(view.getByTestId('settings-appearance'))
    fireEvent.press(view.getByTestId('settings-appearance-chalkboard'))
    expect(view.queryByText(APPEARANCE_SAVE_ERROR)).toBeNull()
  })

  describe('saying a failed save', () => {
    const os = Platform.OS
    let announce: jest.SpyInstance
    beforeEach(() => {
      announce = jest
        .spyOn(AccessibilityInfo, 'announceForAccessibility')
        .mockImplementation(() => {})
      // already a mock in React Native's Jest setup, so it holds earlier tests' calls
      announce.mockClear()
    })
    afterEach(() => {
      announce.mockRestore()
      Object.defineProperty(Platform, 'OS', { value: os, configurable: true })
    })

    // Android too: FeedbackError's alert role is not a live region there
    it.each(['ios', 'android'])('tells the %s screen reader once per failure', (platform) => {
      Object.defineProperty(Platform, 'OS', { value: platform, configurable: true })
      const view = render(<RootLayout />)
      fireEvent.press(view.getByTestId('settings-appearance'))
      fireEvent.press(view.getByTestId('settings-appearance-whiteboard'))
      expect(announce).not.toHaveBeenCalled()

      mockKeychain.fail = true
      fireEvent.press(view.getByTestId('settings-appearance-chalkboard'))
      expect(announce.mock.calls).toEqual([[APPEARANCE_SAVE_ERROR]])
      // closing and reopening on the same failure adds nothing
      fireEvent.press(view.getByTestId('settings-appearance-done'))
      fireEvent.press(view.getByTestId('settings-appearance'))
      expect(announce).toHaveBeenCalledTimes(1)

      // a save that works, then a new failure
      mockKeychain.fail = false
      fireEvent.press(view.getByTestId('settings-appearance-chalkboard'))
      mockKeychain.fail = true
      fireEvent.press(view.getByTestId('settings-appearance-whiteboard'))
      expect(announce.mock.calls).toEqual([[APPEARANCE_SAVE_ERROR], [APPEARANCE_SAVE_ERROR]])
    })

    it.each(['ios', 'android'])('tells it on %s when the sheet has already closed', (platform) => {
      Object.defineProperty(Platform, 'OS', { value: platform, configurable: true })
      const view = render(<RootLayout />)
      fireEvent.press(view.getByTestId('settings-appearance'))
      fireEvent.press(view.getByTestId('settings-appearance-done'))
      mockKeychain.fail = true
      act(() => appearanceStore.choose('chalkboard'))
      expect(announce.mock.calls).toEqual([[APPEARANCE_NOT_KEPT]])

      // leaving App settings and coming back doesn't repeat it
      view.unmount()
      render(<RootLayout />)
      expect(announce).toHaveBeenCalledTimes(1)
    })
  })

  it('opens on the saved board from the first render', () => {
    mockKeychain.data.set(APPEARANCE_KEY, 'chalkboard')
    jest.isolateModules(() => {
      const reopened = require('../../lib/appearanceStorage')
      expect(reopened.appearanceStore.get()).toBe('chalkboard')
    })
  })

  it('paints the crash screen in the chosen board, not the device scheme', () => {
    appearanceStore.choose('chalkboard')
    const view = render(<RootErrorFallback onRetry={jest.fn()} />)
    const root = view.toJSON() as unknown as { props: { style: object } }
    expect(StyleSheet.flatten(root.props.style)).toMatchObject({
      backgroundColor: ground('chalkboard'),
    })
  })
})
