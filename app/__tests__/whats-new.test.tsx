import React from 'react'
import { act, fireEvent, render, screen } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../tamagui.config'
import { mockAndroidBack } from '../../jest/androidBack'
import { SettingsScreen } from '../../components/screens/record/SettingsScreen'
import { useHasNewChanges } from '../../hooks/useHasNewChanges'
import { WHATS_NEW } from '../../lib/whatsNew'

const mockNavigate = jest.fn()
jest.mock('expo-router', () => ({
  useRouter: () => ({ navigate: mockNavigate }),
  useIsFocused: () => true,
  useFocusEffect: (effect: () => void) =>
    jest.requireActual('react').useEffect(() => effect(), [effect]),
}))
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
}))
jest.mock('../../hooks/useAthleteTheme', () => ({
  useAthleteTheme: () => ({ sport: 'soccer', scheme: 'whiteboard' }),
}))
// A device that last opened an older entry
jest.mock('expo-secure-store', () => ({ getItem: () => 'equipment-choice', setItem: jest.fn() }))

// Opening the list lasts as long as the app runs, so each test starts the app again
let mockStore: typeof import('../../lib/whatsNewStorage').whatsNewStore
jest.mock('../../lib/whatsNewStorage', () => ({
  get whatsNewStore() {
    return mockStore
  },
}))

import WhatsNewPage from '../(athlete)/whats-new'

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <TamaguiProvider config={config}>{children}</TamaguiProvider>
)

function Row() {
  return <SettingsScreen sport="soccer" scheme="whiteboard" hasNewChanges={useHasNewChanges()} />
}

describe('What’s new', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    jest.isolateModules(() => {
      mockStore = jest.requireActual('../../lib/whatsNewStorage').whatsNewStore
    })
  })

  it('marks the App settings row until the list is opened', () => {
    const settings = render(<Row />, { wrapper })
    expect(settings.getByLabelText('What’s new, new changes')).toBeTruthy()
    expect(settings.getByTestId('settings-whats-new-dot')).toBeTruthy()
    settings.unmount()

    render(<WhatsNewPage />, { wrapper }).unmount()

    const again = render(<Row />, { wrapper })
    expect(again.getByLabelText('What’s new')).toBeTruthy()
    expect(again.queryByTestId('settings-whats-new-dot')).toBeNull()
  })

  it('lists every change, and goes back to App settings', () => {
    render(<WhatsNewPage />, { wrapper })
    for (const { title, line } of WHATS_NEW) {
      expect(screen.getByText(title)).toBeTruthy()
      expect(screen.getByText(line)).toBeTruthy()
    }
    fireEvent.press(screen.getByTestId('whats-new-back'))
    expect(mockNavigate).toHaveBeenCalledWith('/(athlete)/settings')
  })

  it('goes back to App settings on Android’s Back', () => {
    const back = mockAndroidBack()
    render(<WhatsNewPage />, { wrapper })
    act(() => void back.press())
    expect(mockNavigate).toHaveBeenCalledWith('/(athlete)/settings')
    back.restore()
  })
})
