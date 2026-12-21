import React from 'react'
import { fireEvent, render } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../tamagui.config'
import AthleteLayout, { AthleteTabBar } from '../(athlete)/_layout'
import { sportTheme } from '../../lib/sportTokens'

jest.mock('expo-router', () => ({
  Tabs: Object.assign(
    jest.fn(({ children }: { children: React.ReactNode }) => children),
    { Screen: jest.fn(() => null) }
  ),
}))

jest.mock('../../components/tour/AppTourProvider', () => ({
  AppTourProvider: ({ children }: { children: React.ReactNode }) => children,
}))

jest.mock('../../components/AuthGuard', () => ({
  AthleteOnlyRoute: ({ children }: { children: React.ReactNode }) => children,
}))

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}))
jest.mock('../../hooks/useSportScheme', () => ({ useSportScheme: () => 'whiteboard' }))
// The athlete's sport as useAthleteTheme gives it (#264): basketball unless a test says otherwise
const mockTheme: { sport: string; sportPending: boolean } = {
  sport: 'basketball',
  sportPending: false,
}
jest.mock('../../hooks/useAthleteTheme', () => ({
  useAthleteTheme: () => ({ ...mockTheme, scheme: 'whiteboard', program: undefined }),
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
    ])
    const props = Tabs.mock.calls[0][0]
    expect(props.screenOptions.headerShown).toBe(false)
    expect(typeof props.tabBar).toBe('function')
  })

  it.each(['index', 'program', 'workout', 'training-science', 'settings'])(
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
    expect(getByTestId(`tab-${tab}`).props.accessibilityState).toMatchObject({ selected: true })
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

    it("paints the active tab in a soccer athlete's marker, not basketball's", () => {
      mockTheme.sport = 'soccer'
      const { getByTestId } = render(
        <AthleteTabBar state={stateAt('history')} navigateToTab={jest.fn()} />,
        { wrapper }
      )
      expect(labelColor(getByTestId)).toBe(sportTheme('soccer', 'whiteboard').marker.hex)
      expect(labelColor(getByTestId)).not.toBe(sportTheme('basketball', 'whiteboard').marker.hex)
    })

    it('repaints when the sport changes, without a remount', () => {
      const props = { state: stateAt('profile'), navigateToTab: jest.fn() }
      const { getByTestId, rerender } = render(<AthleteTabBar {...props} />, { wrapper })
      const color = () => labelColor(getByTestId, 'profile')
      expect(color()).toBe(sportTheme('basketball', 'whiteboard').marker.hex)
      mockTheme.sport = 'track'
      rerender(<AthleteTabBar {...props} />)
      expect(color()).toBe(sportTheme('track', 'whiteboard').marker.hex)
    })

    it('draws nothing while the sport is unknown, never the default sport', () => {
      mockTheme.sportPending = true
      const { queryByTestId } = render(
        <AthleteTabBar state={stateAt('history')} navigateToTab={jest.fn()} />,
        { wrapper }
      )
      expect(queryByTestId('athlete-tab-bar')).toBeNull()
    })
  })
})
