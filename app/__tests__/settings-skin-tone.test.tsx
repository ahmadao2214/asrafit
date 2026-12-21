import React from 'react'
import { AccessibilityInfo, Platform } from 'react-native'
import { act, fireEvent, render } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../tamagui.config'
import { ASSISTANT_ACCESS_VERSION } from '../../lib/assistantAccess'
import { SKIN_TONE_KEY_PREFIX } from '../../lib/exerciseFigure/skinTone'
import { skinToneStore } from '../../lib/exerciseFigure/skinToneStorage'
import { SKIN_TONE_NOT_SAVED } from '../../components/screens/record/SettingsScreen'
import { SKIN_TONE_NOT_KEPT, SKIN_TONE_SAVE_ERROR } from '../../components/settings/SkinToneSheet'

jest.mock('expo-router', () => ({
  useRouter: () => ({ back: jest.fn(), push: jest.fn() }),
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
jest.mock('@clerk/clerk-expo', () => ({
  useClerk: () => ({ signOut: jest.fn() }),
}))
// The preview is covered by SkinToneSheet.test.tsx; here it only takes up room
jest.mock('../../components/exercise-figure/ExerciseDemoFigure', () => ({
  ExerciseDemoFigure: () => null,
}))

// The device's keychain: a write fails while `mockKeychain.fail` is true
const mockKeychain = { data: new Map<string, string>(), fail: false }
jest.mock('expo-secure-store', () => ({
  getItemAsync: async (key: string) => mockKeychain.data.get(key) ?? null,
  setItemAsync: async (key: string, value: string) => {
    if (mockKeychain.fail) throw new Error('keychain locked')
    mockKeychain.data.set(key, value)
  },
  deleteItemAsync: async (key: string) => {
    if (mockKeychain.fail) throw new Error('keychain locked')
    mockKeychain.data.delete(key)
  },
}))

let mockUser: { _id: string; assistantAccess: object } | null = null
jest.mock('../../hooks/useAuth', () => ({
  useAuth: () => ({ user: mockUser, isLoading: false, hasCompletedIntake: true }),
}))

import AthleteSettingsScreen from '../(athlete)/settings'

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <TamaguiProvider config={config}>{children}</TamaguiProvider>
)
const athlete = (id: string) => ({
  _id: id,
  assistantAccess: { version: ASSISTANT_ACCESS_VERSION, allowedAt: 1 },
})
const flush = () => act(async () => {})

describe('App settings: skin tone saves that fail (#250)', () => {
  const os = Platform.OS
  let announce: jest.SpyInstance
  beforeEach(async () => {
    mockKeychain.data.clear()
    mockKeychain.fail = false
    mockUser = athlete('user_1')
    await skinToneStore.bind(null)
    await skinToneStore.bind('user_1')
    announce = jest
      .spyOn(AccessibilityInfo, 'announceForAccessibility')
      .mockImplementation(() => {})
  })
  afterEach(async () => {
    announce.mockRestore()
    Object.defineProperty(Platform, 'OS', { value: os, configurable: true })
    await act(async () => {
      await skinToneStore.bind(null)
    })
  })

  it('a save that fails after Done shows on the row, is said once, and outlasts leaving Settings', async () => {
    const view = render(<AthleteSettingsScreen />, { wrapper })
    await flush()
    fireEvent.press(view.getByTestId('settings-skin-tone'))
    await flush()
    // the write is still pending when the sheet closes
    mockKeychain.fail = true
    fireEvent.press(view.getByTestId('settings-skin-tone-e'))
    fireEvent.press(view.getByTestId('settings-skin-tone-done'))
    await flush()
    const row = view.getByTestId('settings-skin-tone')
    expect(row.props.accessibilityLabel).toBe(
      `Skin tone, Dark, ${SKIN_TONE_NOT_SAVED.toLowerCase()}`
    )
    expect(view.getByTestId('settings-skin-tone-supporting')).toHaveTextContent(SKIN_TONE_NOT_SAVED)
    expect(announce.mock.calls).toEqual([[SKIN_TONE_NOT_KEPT]])
    expect(mockKeychain.data.has(SKIN_TONE_KEY_PREFIX + 'user_1')).toBe(false)

    // Settings left and opened again: the note is still there, and nothing is said again
    view.unmount()
    const again = render(<AthleteSettingsScreen />, { wrapper })
    await flush()
    expect(again.getByTestId('settings-skin-tone-supporting')).toHaveTextContent(
      SKIN_TONE_NOT_SAVED
    )
    expect(announce).toHaveBeenCalledTimes(1)

    // opened: the sheet says it, and the row behind it doesn't
    fireEvent.press(again.getByTestId('settings-skin-tone'))
    await flush()
    expect(again.getByText(SKIN_TONE_SAVE_ERROR)).toBeTruthy()
    expect(again.queryByTestId('settings-skin-tone-supporting')).toBeNull()
    expect(announce).toHaveBeenCalledTimes(1)

    // a retry that is kept clears both
    mockKeychain.fail = false
    fireEvent.press(again.getByTestId('settings-skin-tone-e'))
    await flush()
    expect(again.queryByText(SKIN_TONE_SAVE_ERROR)).toBeNull()
    fireEvent.press(again.getByTestId('settings-skin-tone-done'))
    await flush()
    expect(again.queryByTestId('settings-skin-tone-supporting')).toBeNull()
    expect(again.getByTestId('settings-skin-tone').props.accessibilityLabel).toBe('Skin tone, Dark')
    expect(mockKeychain.data.get(SKIN_TONE_KEY_PREFIX + 'user_1')).toBe('e')
  })

  it('a failure while the sheet is open is said by the sheet alone (iOS)', async () => {
    Object.defineProperty(Platform, 'OS', { value: 'ios', configurable: true })
    const view = render(<AthleteSettingsScreen />, { wrapper })
    await flush()
    fireEvent.press(view.getByTestId('settings-skin-tone'))
    await flush()
    mockKeychain.fail = true
    fireEvent.press(view.getByTestId('settings-skin-tone-d'))
    await flush()
    expect(view.getByText(SKIN_TONE_SAVE_ERROR)).toBeTruthy()
    // closing shows the row's note, without saying it a second time
    fireEvent.press(view.getByTestId('settings-skin-tone-done'))
    await flush()
    expect(view.getByTestId('settings-skin-tone-supporting')).toHaveTextContent(SKIN_TONE_NOT_SAVED)
    expect(announce.mock.calls).toEqual([[SKIN_TONE_SAVE_ERROR]])
  })

  it("never shows one athlete's failed save to the next account", async () => {
    const view = render(<AthleteSettingsScreen />, { wrapper })
    await flush()
    fireEvent.press(view.getByTestId('settings-skin-tone'))
    await flush()
    mockKeychain.fail = true
    fireEvent.press(view.getByTestId('settings-skin-tone-e'))
    fireEvent.press(view.getByTestId('settings-skin-tone-done'))
    await flush()
    expect(view.getByTestId('settings-skin-tone-supporting')).toBeTruthy()
    view.unmount()

    mockUser = athlete('user_2')
    await act(async () => {
      await skinToneStore.bind('user_2')
    })
    const next = render(<AthleteSettingsScreen />, { wrapper })
    await flush()
    expect(next.queryByTestId('settings-skin-tone-supporting')).toBeNull()
    expect(next.getByTestId('settings-skin-tone').props.accessibilityLabel).toBe(
      'Skin tone, Medium light'
    )
    fireEvent.press(next.getByTestId('settings-skin-tone'))
    await flush()
    expect(next.queryByText(SKIN_TONE_SAVE_ERROR)).toBeNull()
  })
})
