import React from 'react'
import { Platform } from 'react-native'
import { act, render, fireEvent, waitFor } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../tamagui.config'
import SettingsScreen from '../(athlete)/settings'

const mockNavigate = jest.fn()
const mockUpdatePreferences = jest.fn()
const mockCurrent = jest.fn()
const mockSettle = jest.fn()
const mockPauseForOptOut = jest.fn(() => mockSettle)
let mockAgeGroup: string = '18-35'
let mockAnalyticsOptOut = false
let mockUserId = 'user_123'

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

// The Delete account sheet signs out through Clerk.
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
      sessionReplayOptIn: false,
    },
    isLoading: false,
    hasCompletedIntake: true,
  }),
}))

const AllTheProviders = ({ children }: { children: React.ReactNode }) => (
  <TamaguiProvider config={config}>{children}</TamaguiProvider>
)

/** Renders on web with the replay env flag on, the only place the replay row may appear. */
function renderOnWeb() {
  const os = Platform.OS
  const env = process.env.EXPO_PUBLIC_POSTHOG_REPLAY_ENABLED
  Platform.OS = 'web'
  process.env.EXPO_PUBLIC_POSTHOG_REPLAY_ENABLED = '1'
  try {
    return render(<SettingsScreen />, { wrapper: AllTheProviders })
  } finally {
    Platform.OS = os
    process.env.EXPO_PUBLIC_POSTHOG_REPLAY_ENABLED = env
  }
}

describe('SettingsScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockAgeGroup = '18-35'
    mockUserId = 'user_123'
    mockAnalyticsOptOut = false
    mockUpdatePreferences.mockResolvedValue({})
  })

  it('renders App settings with Privacy and Connect your AI assistant sections, and routes back explicitly to Profile (S9)', () => {
    const { getByText, getByTestId, getByLabelText } = render(<SettingsScreen />, {
      wrapper: AllTheProviders,
    })

    expect(getByTestId('settings-title')).toHaveTextContent('App settings')
    expect(getByText('Privacy')).toBeTruthy()
    expect(getByText('Connect your AI assistant')).toBeTruthy()
    expect(getByText('Share usage analytics')).toBeTruthy()
    expect(getByTestId('settings-analytics-supporting').props.children).toMatch(
      /linked to your account/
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

  it('shows the opted-out line when analytics is off', () => {
    mockAnalyticsOptOut = true
    const { getByTestId } = render(<SettingsScreen />, { wrapper: AllTheProviders })
    expect(getByTestId('settings-analytics-supporting').props.children).toMatch(
      /No new usage events/
    )
    expect(getByTestId('settings-analytics').props.accessibilityState).toMatchObject({
      checked: false,
    })
  })

  it('keeps replay unavailable on adult web even when the old flag is set', () => {
    expect(renderOnWeb().queryByTestId('settings-replay')).toBeNull()
  })

  it('never shows the replay opt-in to a 14-17 athlete', () => {
    mockAgeGroup = '14-17'
    const { queryByTestId } = renderOnWeb()
    expect(queryByTestId('settings-replay')).toBeNull()
  })

  it('hides the replay opt-in on native, even for 18+ athletes', () => {
    const env = process.env.EXPO_PUBLIC_POSTHOG_REPLAY_ENABLED
    process.env.EXPO_PUBLIC_POSTHOG_REPLAY_ENABLED = '1'
    try {
      const { queryByTestId } = render(<SettingsScreen />, { wrapper: AllTheProviders })
      expect(queryByTestId('settings-replay')).toBeNull()
    } finally {
      process.env.EXPO_PUBLIC_POSTHOG_REPLAY_ENABLED = env
    }
  })

  it('hides the replay opt-in when EXPO_PUBLIC_POSTHOG_REPLAY_ENABLED is off', () => {
    const os = Platform.OS
    Platform.OS = 'web'
    try {
      const { queryByTestId } = render(<SettingsScreen />, { wrapper: AllTheProviders })
      expect(queryByTestId('settings-replay')).toBeNull()
    } finally {
      Platform.OS = os
    }
  })
})
