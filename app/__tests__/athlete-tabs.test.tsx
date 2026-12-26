import React from 'react'
import { fireEvent, render } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../tamagui.config'
import AthleteLayout, { AthleteTabBar } from '../(athlete)/_layout'
import { sportTheme } from '../../lib/sportTokens'
import {
  isProgramTripOpen,
  openWorkoutFromProgram,
  resetProgramReturn,
} from '../../lib/programReturn'

jest.mock('expo-router', () => ({
  Tabs: Object.assign(
    jest.fn(({ children }: { children: React.ReactNode }) => children),
    { Screen: jest.fn(() => null) }
  ),
}))

jest.mock('../../components/tour/AppTourProvider', () => ({
  AppTourProvider: ({ children }: { children: React.ReactNode }) => children,
}))

jest.mock('../../components/KeptSetsSender', () => ({ KeptSetsSender: () => null }))

jest.mock('../../components/AuthGuard', () => ({
  AthleteOnlyRoute: ({ children }: { children: React.ReactNode }) => children,
}))

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}))
jest.mock('../../hooks/useSportScheme', () => ({
  useSportScheme: () => 'whiteboard',
}))
// The athlete's sport as useAthleteTheme gives it (#264): basketball unless a test says otherwise
const mockTheme: { sport: string; sportPending: boolean } = {
  sport: 'basketball',
  sportPending: false,
}
jest.mock('../../hooks/useAthleteTheme', () => ({
  useAthleteTheme: () => ({
    ...mockTheme,
    scheme: 'whiteboard',
    program: undefined,
  }),
}))

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <TamaguiProvider config={config}>{children}</TamaguiProvider>
)

const ROUTES = [
  'index',
  'program',
  'history',
  'profile',
  'workout',
  'training-science',
  'settings',
  'whats-new',
].map((name) => ({
  key: `${name}-key`,
  name,
}))

function stateAt(name: string) {
  return { index: ROUTES.findIndex((r) => r.name === name), routes: ROUTES }
}

describe('athlete tab layout', () => {
  beforeEach(() => jest.clearAllMocks())

  it('declares every athlete route, with the system tab bar and no header', () => {
    render(<AthleteLayout />)
    const { Tabs } = jest.requireMock('expo-router')
    const names = Tabs.Screen.mock.calls.map(([props]: [{ name: string }]) => props.name)
    expect(names).toEqual([
      'index',
      'program',
      'history',
      'profile',
      'workout',
      'training-science',
      'settings',
      'whats-new',
    ])
    const props = Tabs.mock.calls[0][0]
    expect(props.screenOptions.headerShown).toBe(false)
    expect(typeof props.tabBar).toBe('function')
  })

  it('ends a trip out of Program when another tab shows, not at the workout', () => {
    render(<AthleteLayout />)
    const { screenListeners } = jest.requireMock('expo-router').Tabs.mock.calls[0][0]
    const show = (name: string) => screenListeners({ route: { name } }).focus()
    openWorkoutFromProgram()
    show('workout')
    expect(isProgramTripOpen()).toBe(true)
    show('index')
    expect(isProgramTripOpen()).toBe(false)
    resetProgramReturn()
  })

  it.each(['index', 'program', 'workout', 'training-science', 'settings', 'whats-new'])(
    'draws no layout tab bar on %s',
    (name) => {
      const { queryByTestId } = render(
        <AthleteTabBar state={stateAt(name)} navigateToTab={jest.fn()} />,
        { wrapper }
      )
      expect(queryByTestId('athlete-tab-bar')).toBeNull()
    }
  )

  it.each([
    ['history', 'history'],
    ['profile', 'profile'],
  ])('lights the right tab on %s and navigates by route key', (name, tab) => {
    const navigateToTab = jest.fn()
    const { getByTestId } = render(
      <AthleteTabBar state={stateAt(name)} navigateToTab={navigateToTab} />,
      { wrapper }
    )
    expect(getByTestId('athlete-tab-bar')).toBeTruthy()
    expect(getByTestId(`tab-${tab}`).props.accessibilityState).toMatchObject({
      selected: true,
    })
    fireEvent.press(getByTestId('tab-program'))
    expect(navigateToTab).toHaveBeenCalledWith('program-key')
  })

  it('paints the active tab in the marker, never Electric Blue', () => {
    const { getByTestId } = render(
      <AthleteTabBar state={stateAt('history')} navigateToTab={jest.fn()} />,
      { wrapper }
    )
    const label = getByTestId('tab-history-label')
    const color = (
      Array.isArray(label.props.style) ? Object.assign({}, ...label.props.style) : label.props.style
    )?.color
    expect(color).toBe(sportTheme('basketball', 'whiteboard').marker.hex)
    expect(String(color).toUpperCase()).not.toBe('#2563EB')
  })

  describe("on the athlete's sport (#264)", () => {
    const labelColor = (getByTestId: (id: string) => any, tab = 'history') => {
      const label = getByTestId(`tab-${tab}-label`)
      return (
        Array.isArray(label.props.style)
          ? Object.assign({}, ...label.props.style)
          : label.props.style
      )?.color
    }

    afterEach(() => {
      mockTheme.sport = 'basketball'
      mockTheme.sportPending = false
    })

    it('paints the active tab the same for every sport', () => {
      const props = { state: stateAt('profile'), navigateToTab: jest.fn() }
      const { getByTestId, rerender } = render(<AthleteTabBar {...props} />, {
        wrapper,
      })
      const color = () => labelColor(getByTestId, 'profile')
      const accent = sportTheme('basketball', 'whiteboard').marker.hex
      expect(color()).toBe(accent)
      mockTheme.sport = 'soccer'
      rerender(<AthleteTabBar {...props} />)
      expect(color()).toBe(accent)
    })

    it('is there, and works, while the sport is still unknown', () => {
      mockTheme.sportPending = true
      const navigateToTab = jest.fn()
      const { getByTestId } = render(
        <AthleteTabBar state={stateAt('history')} navigateToTab={navigateToTab} />,
        { wrapper }
      )
      fireEvent.press(getByTestId('tab-program'))
      expect(navigateToTab).toHaveBeenCalledWith('program-key')
    })
  })
})
