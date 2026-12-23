import React from 'react'
import { Platform } from 'react-native'
import { act, render, fireEvent, waitFor } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../tamagui.config'
import SettingsScreen from '../(athlete)/settings'
import {
  __resetSessionReplayForTests,
  activeSessionReplay,
  registerReplayRecorder,
  syncSessionReplay,
} from '../../lib/sessionReplay'

const mockNavigate = jest.fn()
const mockUpdatePreferences = jest.fn()
const mockCurrent = jest.fn()
const mockSettle = jest.fn()
const mockPauseForOptOut = jest.fn(() => mockSettle)
let mockAgeGroup: string = '18-35'
let mockAnalyticsOptOut = false
let mockUserId = 'user_123'
let mockPosthogReplayOptIn = false
let mockSentryReplayOptIn = false

jest.mock('expo-router', () => ({
  useRouter: () => ({ back: jest.fn(), push: jest.fn(), navigate: mockNavigate }),
}))

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
}))

jest.mock('convex/react', () => ({
  useConvex: () => ({ watchQuery: () => ({ localQueryResult: mockCurrent }) }),
  useQuery: () => ({ ageGroup: mockAgeGroup }),
  useQueries: () => ({ status: { eligible: true, granted: false } }),
  useMutation: () => mockUpdatePreferences,
  useAction: () => jest.fn(),
}))

jest.mock('../../lib/analytics', () => ({
  analytics: { pauseForOptOut: () => mockPauseForOptOut() },
}))

// With the replay switch on, the screen draws Sentry's mask. Loading the real SDK for it
// takes seconds on a cold cache and runs a test past its time limit.
jest.mock('@sentry/react-native', () => ({ Mask: jest.requireActual('react-native').View }))

// The Delete account sheet signs out through Clerk.
// Follows /settings#sign-out through window, which a test posing as web doesn't have
jest.mock('../../components/SignOutButton', () => ({
  useSignOut: () => jest.fn(),
  useSignOutFollow: () => {},
}))

jest.mock('@clerk/clerk-expo', () => ({
  useClerk: () => ({ signOut: jest.fn() }),
}))

jest.mock('../../hooks/useAuth', () => ({
  useAuth: () => ({
    user: {
      _id: mockUserId,
      name: 'Alex',
      email: 'alex@example.com',
      analyticsOptOut: mockAnalyticsOptOut,
      sessionReplayOptIn: mockPosthogReplayOptIn,
      sentryReplayOptIn: mockSentryReplayOptIn,
    },
    isLoading: false,
    hasCompletedIntake: true,
  }),
}))

const AllTheProviders = ({ children }: { children: React.ReactNode }) => (
  <TamaguiProvider config={config}>{children}</TamaguiProvider>
)

describe('SettingsScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockAgeGroup = '18-35'
    mockUserId = 'user_123'
    mockAnalyticsOptOut = false
    mockPosthogReplayOptIn = false
    mockSentryReplayOptIn = false
    mockUpdatePreferences.mockResolvedValue({})
    // A save left pending by an earlier test must not hold replay here
    __resetSessionReplayForTests()
  })

  it('renders App settings with Data & privacy, and routes back explicitly to Profile (S9)', () => {
    const { getByText, getByTestId, getByLabelText } = render(<SettingsScreen />, {
      wrapper: AllTheProviders,
    })

    expect(getByTestId('settings-title')).toHaveTextContent('App settings')
    expect(getByText('Data & privacy')).toBeTruthy()
    expect(getByText('Share usage analytics')).toBeTruthy()
    expect(getByTestId('settings-analytics-supporting').props.children).toBe(
      'App activity and workout stats.'
    )

    fireEvent.press(getByLabelText('Back'))
    expect(mockNavigate).toHaveBeenCalledWith('/(athlete)/profile')
  })

  it('analytics is a real switch named by its row label, with no chevron and no On/Off text', () => {
    const { getByTestId, queryByTestId } = render(<SettingsScreen />, { wrapper: AllTheProviders })
    const row = getByTestId('settings-analytics')
    expect(row.props.accessibilityRole).toBe('switch')
    expect(row.props.accessibilityState).toMatchObject({ checked: true })
    expect(row.props.accessibilityLabel).toBe('Share usage analytics')
    expect(getByTestId('settings-analytics-switch', { hidden: true })).toBeTruthy()
    expect(queryByTestId('settings-analytics-value')).toBeNull()
    expect(queryByTestId('settings-analytics-trail')).toBeNull()
  })

  it('turning analytics off saves the opt-out to Convex for the lifecycle subscription', async () => {
    const { getByTestId } = render(<SettingsScreen />, { wrapper: AllTheProviders })
    await act(async () => {
      fireEvent.press(getByTestId('settings-analytics'))
    })
    await waitFor(() => {
      expect(mockUpdatePreferences).toHaveBeenCalledWith({ analyticsOptOut: true })
      expect(mockPauseForOptOut).toHaveBeenCalledTimes(1)
    })
  })

  it('stops locally before the opt-out reaches the server', async () => {
    let finish!: () => void
    mockUpdatePreferences.mockReturnValueOnce(
      new Promise<void>((resolve) => {
        finish = resolve
      })
    )
    const { getByTestId } = render(<SettingsScreen />, { wrapper: AllTheProviders })
    fireEvent.press(getByTestId('settings-analytics'))
    expect(mockPauseForOptOut).toHaveBeenCalledTimes(1)
    expect(mockSettle).not.toHaveBeenCalled()
    await act(async () => {
      finish()
    })
    expect(mockPauseForOptOut).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['user_123', false, 'superseded'],
    ['user_123', true, 'saved'],
    ['other', false, 'saved'],
  ])(
    'settles after a successful save with latest preference for %s set to %s',
    async (id, out, result) => {
      mockUpdatePreferences.mockResolvedValueOnce({
        _id: 'user_123',
        clerkId: 'account',
        analyticsOptOut: true,
      })
      mockCurrent.mockReturnValueOnce({ _id: id, analyticsOptOut: out })
      const screen = render(<SettingsScreen />, { wrapper: AllTheProviders })
      await act(async () => {
        fireEvent.press(screen.getByTestId('settings-analytics'))
      })
      expect(mockSettle).toHaveBeenCalledWith(result)
    }
  )

  it('never re-enables capture from a previous account’s delayed save', async () => {
    mockAnalyticsOptOut = true
    let finish!: () => void
    mockUpdatePreferences.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve
        })
    )
    const screen = render(<SettingsScreen />, { wrapper: AllTheProviders })
    fireEvent.press(screen.getByTestId('settings-analytics'))
    expect(mockUpdatePreferences).toHaveBeenCalledWith({ analyticsOptOut: false })
    mockUserId = 'other_user'
    screen.rerender(<SettingsScreen />)
    await act(async () => finish())
    expect(mockPauseForOptOut).not.toHaveBeenCalled()
    expect(screen.getByTestId('settings-analytics').props.accessibilityState.checked).toBe(false)
  })

  it('says the preference was not saved when the mutation fails', async () => {
    mockUpdatePreferences.mockRejectedValue(new Error('network'))
    jest.spyOn(console, 'error').mockImplementation(() => {})
    const { getByTestId } = render(<SettingsScreen />, { wrapper: AllTheProviders })
    await act(async () => {
      fireEvent.press(getByTestId('settings-analytics'))
    })
    expect(getByTestId('settings-privacy-error')).toHaveTextContent(/Couldn't save your preference/)
    expect(mockSettle).toHaveBeenCalledWith('failed')
    expect(getByTestId('settings-analytics').props.accessibilityState.checked).toBe(true)
  })

  it.each([
    [false, 'on'],
    [true, 'off'],
  ])('keeps one description, without the provider, when opt-out is %s', (out, state) => {
    mockAnalyticsOptOut = out
    const { getByTestId } = render(<SettingsScreen />, { wrapper: AllTheProviders })
    expect(getByTestId('settings-analytics-supporting').props.children).toBe(
      'App activity and workout stats.'
    )
    expect(getByTestId('settings-analytics').props.accessibilityLabel).toBe('Share usage analytics')
    expect(getByTestId('settings-analytics').props.accessibilityState).toMatchObject({
      checked: !out,
    })
    expect(getByTestId(`settings-analytics-${state}`)).toBeTruthy()
  })

  describe('session replay switch', () => {
    const FLAGS = [
      'EXPO_PUBLIC_POSTHOG_WEB_REPLAY',
      'EXPO_PUBLIC_SENTRY_MOBILE_REPLAY',
      'EXPO_PUBLIC_POSTHOG_REPLAY_ENABLED',
    ] as const
    const saved = FLAGS.map((flag) => process.env[flag])
    const os = Platform.OS
    afterEach(() => {
      Platform.OS = os
      FLAGS.forEach((flag, i) => {
        if (saved[i] === undefined) delete process.env[flag]
        else process.env[flag] = saved[i]
      })
      __resetSessionReplayForTests()
      jest.restoreAllMocks()
    })

    it('is hidden in every build that does not switch replay on, including the retired flag', () => {
      Platform.OS = 'web'
      process.env.EXPO_PUBLIC_POSTHOG_REPLAY_ENABLED = '1'
      expect(
        render(<SettingsScreen />, { wrapper: AllTheProviders }).queryByTestId('settings-replay')
      ).toBeNull()
      Platform.OS = 'ios'
      expect(
        render(<SettingsScreen />, { wrapper: AllTheProviders }).queryByTestId('settings-replay')
      ).toBeNull()
    })

    it('on web names PostHog and saves only the PostHog consent', async () => {
      Platform.OS = 'web'
      process.env.EXPO_PUBLIC_POSTHOG_WEB_REPLAY = '1'
      process.env.EXPO_PUBLIC_SENTRY_MOBILE_REPLAY = '1'
      const { getByTestId } = render(<SettingsScreen />, { wrapper: AllTheProviders })
      const row = getByTestId('settings-replay')
      expect(row.props.accessibilityLabel).toBe('Help test with masked screen replays')
      expect(getByTestId('settings-replay-supporting').props.children).toMatch(/^PostHog/)
      await act(async () => {
        fireEvent.press(row)
      })
      expect(mockUpdatePreferences).toHaveBeenCalledWith({ sessionReplayOptIn: true })
      expect(mockUpdatePreferences).not.toHaveBeenCalledWith(
        expect.objectContaining({ sentryReplayOptIn: expect.anything() })
      )
    })

    it('on a phone names Sentry and saves only the Sentry consent', async () => {
      Platform.OS = 'ios'
      process.env.EXPO_PUBLIC_POSTHOG_WEB_REPLAY = '1'
      process.env.EXPO_PUBLIC_SENTRY_MOBILE_REPLAY = '1'
      mockPosthogReplayOptIn = true // a web yes does not turn the phone's switch on
      const { getByTestId } = render(<SettingsScreen />, { wrapper: AllTheProviders })
      const row = getByTestId('settings-replay')
      expect(row.props.accessibilityLabel).toBe('Send masked screen replays when something breaks')
      expect(row.props.accessibilityState).toMatchObject({ checked: false })
      expect(getByTestId('settings-replay-supporting').props.children).toMatch(/^Sentry/)
      await act(async () => {
        fireEvent.press(row)
      })
      expect(mockUpdatePreferences).toHaveBeenCalledWith({ sentryReplayOptIn: true })
    })

    it('is never offered on Android, where replay waits for a new build', () => {
      Platform.OS = 'android'
      process.env.EXPO_PUBLIC_SENTRY_MOBILE_REPLAY = '1'
      expect(
        render(<SettingsScreen />, { wrapper: AllTheProviders }).queryByTestId('settings-replay')
      ).toBeNull()
    })

    it('is never offered to a 14-17 athlete, or while analytics is off', () => {
      Platform.OS = 'ios'
      process.env.EXPO_PUBLIC_SENTRY_MOBILE_REPLAY = '1'
      mockAgeGroup = '14-17'
      expect(
        render(<SettingsScreen />, { wrapper: AllTheProviders }).queryByTestId('settings-replay')
      ).toBeNull()
      mockAgeGroup = '18-35'
      mockAnalyticsOptOut = true
      expect(
        render(<SettingsScreen />, { wrapper: AllTheProviders }).queryByTestId('settings-replay')
      ).toBeNull()
    })

    // Settings is an excluded route, so nothing records here. What matters is
    // leaving Settings before the save lands: TelemetryLifecycle then syncs
    // with the old consent, and the withdrawal must still win.
    function pendingSave() {
      let finish!: () => void
      let fail!: (error: Error) => void
      mockUpdatePreferences.mockReturnValueOnce(
        new Promise<void>((resolve, reject) => {
          finish = resolve
          fail = reject
        })
      )
      return { finish: () => finish(), fail: (error: Error) => fail(error) }
    }

    function sentryRecorder() {
      const recorder = { start: jest.fn(), stop: jest.fn() }
      registerReplayRecorder('sentry', recorder)
      return recorder
    }

    it('turning the switch off keeps recording stopped after leaving Settings, until the save lands', async () => {
      Platform.OS = 'ios'
      process.env.EXPO_PUBLIC_SENTRY_MOBILE_REPLAY = '1'
      mockSentryReplayOptIn = true
      const recorder = sentryRecorder()
      const save = pendingSave()
      const { getByTestId } = render(<SettingsScreen />, { wrapper: AllTheProviders })
      fireEvent.press(getByTestId('settings-replay'))
      expect(mockUpdatePreferences).toHaveBeenCalledWith({ sentryReplayOptIn: false })
      // Back to Program while the gate still reads the old yes
      syncSessionReplay('sentry', 'user_123')
      expect(recorder.start).not.toHaveBeenCalled()
      expect(activeSessionReplay()).toBe(null)
      await act(async () => save.finish())
      // The saved no reaches the gate
      syncSessionReplay(null, 'user_123')
      expect(recorder.start).not.toHaveBeenCalled()
    })

    it('turning analytics off keeps recording stopped after leaving Settings, until the save lands', async () => {
      Platform.OS = 'ios'
      const recorder = sentryRecorder()
      const save = pendingSave()
      const { getByTestId } = render(<SettingsScreen />, { wrapper: AllTheProviders })
      fireEvent.press(getByTestId('settings-analytics'))
      syncSessionReplay('sentry', 'user_123')
      expect(recorder.start).not.toHaveBeenCalled()
      await act(async () => save.finish())
    })

    it('stops a recording already running when analytics is turned off', () => {
      Platform.OS = 'ios'
      const recorder = sentryRecorder()
      syncSessionReplay('sentry', 'user_123')
      const { getByTestId } = render(<SettingsScreen />, { wrapper: AllTheProviders })
      fireEvent.press(getByTestId('settings-analytics'))
      expect(recorder.stop).toHaveBeenCalledTimes(1)
      expect(activeSessionReplay()).toBe(null)
    })

    it('a failed save releases the hold, since the consent never changed', async () => {
      Platform.OS = 'ios'
      process.env.EXPO_PUBLIC_SENTRY_MOBILE_REPLAY = '1'
      mockSentryReplayOptIn = true
      jest.spyOn(console, 'error').mockImplementation(() => {})
      const recorder = sentryRecorder()
      const save = pendingSave()
      const { getByTestId, findByText } = render(<SettingsScreen />, { wrapper: AllTheProviders })
      fireEvent.press(getByTestId('settings-replay'))
      syncSessionReplay('sentry', 'user_123')
      expect(recorder.start).not.toHaveBeenCalled()
      await act(async () => save.fail(new Error('offline')))
      await findByText("Couldn't save your preference. Try again.")
      syncSessionReplay('sentry', 'user_123')
      expect(recorder.start).toHaveBeenCalledTimes(1)
    })
  })
})
