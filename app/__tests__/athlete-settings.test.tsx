import { ASSISTANT_ACCESS_VERSION } from '../../lib/assistantAccess'
import { connectorSetupPrompt } from '../../lib/connectorPrompt'
import React from 'react'
import { Platform, Share, StyleSheet } from 'react-native'
import { act, fireEvent, render } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../tamagui.config'

const mockBack = jest.fn()
jest.mock('expo-router', () => ({
  useRouter: () => ({ back: mockBack, push: jest.fn() }),
}))

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
}))

jest.mock('convex/react', () => ({
  useConvex: () => ({}),
  useQuery: () => undefined,
  useQueries: () => ({ status: { eligible: true, granted: true } }),
  useMutation: () => jest.fn(),
  useAction: () => jest.fn(),
}))

// Follows /settings#sign-out through window, which a test posing as web doesn't have
jest.mock('../../components/SignOutButton', () => ({
  useSignOut: () => jest.fn(),
  useSignOutFollow: () => {},
}))

jest.mock('@clerk/clerk-expo', () => ({
  useClerk: () => ({ signOut: jest.fn() }),
}))

// An athlete who allowed assistant access (settings-assistant.test.tsx covers asking)
let mockUser: object | null = null
jest.mock('../../hooks/useAuth', () => ({
  useAuth: () => ({ user: mockUser, isLoading: false, hasCompletedIntake: true }),
}))

import AthleteSettingsScreen from '../(athlete)/settings'
import { TourContext } from '../../components/tour/targets'

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <TamaguiProvider config={config}>{children}</TamaguiProvider>
)

/** Renders App settings with the assistant row opened (#267: it starts closed). */
function renderOpen(...args: Parameters<typeof render>) {
  const screen = render(...args)
  const row = screen.queryByTestId('settings-assistant-row')
  if (row) fireEvent.press(row)
  return screen
}

describe('App settings', () => {
  const saved = process.env.EXPO_PUBLIC_CONVEX_URL
  beforeEach(() => {
    mockUser = {
      _id: 'user_1',
      assistantAccess: { version: ASSISTANT_ACCESS_VERSION, allowedAt: 1 },
    }
  })
  afterEach(() => {
    process.env.EXPO_PUBLIC_CONVEX_URL = saved
  })

  it('shows the connector address for this deployment', () => {
    process.env.EXPO_PUBLIC_CONVEX_URL = 'https://accomplished-tapir-54.convex.cloud'
    const { getByTestId, getByText } = renderOpen(<AthleteSettingsScreen />, { wrapper })
    expect(getByTestId('settings-address').props.children).toBe(
      'https://accomplished-tapir-54.convex.site/mcp'
    )
    expect(getByText(/add a custom connector/)).toBeTruthy()
    expect(getByText(/waits for you to accept/)).toBeTruthy()
  })

  it('renders the record SettingsScreen, with no Privacy, assistant or Account rows when signed out', () => {
    mockUser = null
    process.env.EXPO_PUBLIC_CONVEX_URL = 'https://accomplished-tapir-54.convex.cloud'
    const { getByTestId, queryByTestId, queryByText } = renderOpen(<AthleteSettingsScreen />, {
      wrapper,
    })
    expect(getByTestId('settings-title')).toHaveTextContent('App settings')
    expect(queryByTestId('settings-privacy-group')).toBeNull()
    expect(queryByTestId('settings-account')).toBeNull()
    expect(queryByTestId('settings-assistant-row')).toBeNull()
    expect(queryByText(/sign out/i)).toBeNull()
  })

  it('starts the app tour, and waits while it can’t start', () => {
    const replay = jest.fn()
    const at = (canReplay: boolean) => (
      <TourContext.Provider value={{ active: false, canReplay, replay } as never}>
        <AthleteSettingsScreen />
      </TourContext.Provider>
    )
    const { getByTestId, rerender } = render(at(false), { wrapper })
    fireEvent.press(getByTestId('settings-replay-tour'))
    expect(replay).not.toHaveBeenCalled()
    rerender(at(true))
    fireEvent.press(getByTestId('settings-replay-tour'))
    expect(replay).toHaveBeenCalledTimes(1)
  })

  it('says so when the build has no address', () => {
    delete process.env.EXPO_PUBLIC_CONVEX_URL
    const { getByText, queryByTestId } = renderOpen(<AthleteSettingsScreen />, { wrapper })
    expect(queryByTestId('settings-address')).toBeNull()
    expect(queryByTestId('settings-copy-prompt')).toBeNull()
    expect(getByText('This build has no connector address.')).toBeTruthy()
  })

  it('has one share action, the setup prompt; the address is selectable text with no action of its own', () => {
    process.env.EXPO_PUBLIC_CONVEX_URL = 'https://accomplished-tapir-54.convex.cloud'
    const { getByTestId, queryByTestId, queryByLabelText, getAllByRole } = renderOpen(
      <AthleteSettingsScreen />,
      {
        wrapper,
      }
    )
    // React Native's Text reads userSelect from the style as `selectable`
    expect(StyleSheet.flatten(getByTestId('settings-address').props.style).userSelect).toBe('text')
    expect(queryByTestId('settings-copy')).toBeNull()
    expect(queryByTestId('settings-copy-status')).toBeNull()
    expect(queryByLabelText('Share connector address')).toBeNull()
    expect(queryByLabelText('Copy connector address')).toBeNull()
    // Native: the share sheet opens with the prompt, which has the address in it
    const shares = getAllByRole('button').filter((node) =>
      /share|copy/i.test(String(node.props.accessibilityLabel))
    )
    expect(shares.map((node) => node.props.accessibilityLabel)).toEqual(['Share setup prompt'])
  })

  it('shares the setup prompt, with the address in it, on native', async () => {
    process.env.EXPO_PUBLIC_CONVEX_URL = 'https://accomplished-tapir-54.convex.cloud'
    const share = jest
      .spyOn(Share, 'share')
      .mockResolvedValue({ action: 'sharedAction', activityType: undefined })
    const { getByLabelText } = renderOpen(<AthleteSettingsScreen />, { wrapper })
    await act(async () => {
      fireEvent.press(getByLabelText('Share setup prompt'))
    })
    expect(share).toHaveBeenCalledWith({
      message: connectorSetupPrompt('https://accomplished-tapir-54.convex.site/mcp'),
    })
    share.mockRestore()
  })

  /** Runs `body` as the web build, with `writeText` standing in for the clipboard. */
  async function onWeb(writeText: jest.Mock, body: () => Promise<void>) {
    process.env.EXPO_PUBLIC_CONVEX_URL = 'https://accomplished-tapir-54.convex.cloud'
    const os = Platform.OS
    Platform.OS = 'web'
    const nav = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
    Object.defineProperty(globalThis, 'navigator', {
      value: { clipboard: { writeText } },
      configurable: true,
    })
    try {
      jest.useFakeTimers()
      await body()
    } finally {
      jest.useRealTimers()
      Platform.OS = os
      if (nav) Object.defineProperty(globalThis, 'navigator', nav)
    }
  }

  it('copies the setup prompt on web, says Copied, then goes back', async () => {
    const writeText = jest.fn().mockResolvedValue(undefined)
    await onWeb(writeText, async () => {
      const { getByLabelText, getByTestId, getByText } = renderOpen(<AthleteSettingsScreen />, {
        wrapper,
      })
      await act(async () => {
        fireEvent.press(getByLabelText('Copy setup prompt'))
      })
      expect(writeText).toHaveBeenCalledWith(
        connectorSetupPrompt('https://accomplished-tapir-54.convex.site/mcp')
      )
      expect(getByTestId('settings-copy-prompt-status').props.children).toBe('Setup prompt copied')
      expect(getByText('Copied')).toBeTruthy()
      await act(async () => {
        jest.advanceTimersByTime(2000)
      })
      expect(getByTestId('settings-copy-prompt-status').props.children).toBe('')
      expect(getByText('Copy setup prompt')).toBeTruthy()
    })
  })

  it("says it couldn't copy when the browser refuses the clipboard", async () => {
    const writeText = jest.fn().mockRejectedValue(new Error('denied'))
    const error = jest.spyOn(console, 'error').mockImplementation(() => {})
    await onWeb(writeText, async () => {
      const { getByLabelText, getByTestId, getByText, queryByText } = renderOpen(
        <AthleteSettingsScreen />,
        { wrapper }
      )
      await act(async () => {
        fireEvent.press(getByLabelText('Copy setup prompt'))
      })
      expect(queryByText('Copied')).toBeNull()
      expect(getByText("Couldn't copy")).toBeTruthy()
      expect(getByTestId('settings-copy-prompt-status').props.children).toBe(
        "Couldn't copy the setup prompt. Use the address above instead."
      )
      await act(async () => {
        jest.advanceTimersByTime(2000)
      })
      expect(getByText('Copy setup prompt')).toBeTruthy()
    })
    error.mockRestore()
  })
})
