import React from 'react'
import { StyleSheet, type StyleProp, type ViewStyle } from 'react-native'
import { render } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../../../tamagui.config'
import { Body } from '../../../system'
import { HistorySkeleton } from '../HistorySkeleton'
import { ProfileSkeleton } from '../ProfileSkeleton'
import { RecordShell, type RecordShellProps } from '../RecordShell'
import { SettingsScreen } from '../SettingsScreen'
import { WhatsNewScreen } from '../WhatsNewScreen'

jest.mock('react-native-reanimated', () => jest.requireActual('../../../../jest/reanimatedMock'))

// Android's three-button navigation bar, which the app draws behind
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 24, bottom: 48, left: 0, right: 0 }),
}))

jest.mock('../../../../hooks/useReducedMotion', () => ({
  useReducedMotion: () => true,
}))

const NAVIGATION_BAR = 48
const GAP = 16

function footOf(element: React.ReactElement, testID: string) {
  const rendered = render(<TamaguiProvider config={config}>{element}</TamaguiProvider>)
  const node = rendered.getByTestId(testID, { includeHiddenElements: true })
  return (StyleSheet.flatten(node.props.style as StyleProp<ViewStyle>) ?? {}).paddingBottom
}

const shell = (props: Partial<RecordShellProps>) => (
  <RecordShell sport="soccer" scheme="chalkboard" testID="shell" {...props}>
    <Body>Last line</Body>
  </RecordShell>
)

describe('RecordShell’s foot', () => {
  it('ends App settings, and so Sign out, above Android’s navigation bar', () => {
    expect(
      footOf(<SettingsScreen sport="soccer" scheme="chalkboard" />, 'settings-page')
    ).toBeGreaterThanOrEqual(NAVIGATION_BAR + GAP)
  })

  it('ends What’s new above it too', () => {
    expect(
      footOf(<WhatsNewScreen sport="soccer" scheme="chalkboard" testID="new" />, 'new-page')
    ).toBe(NAVIGATION_BAR + GAP)
  })

  it('leaves the bar to a footer', () => {
    const footer = <Body>Continue</Body>
    expect(footOf(shell({ footer }), 'shell-page')).toBe(GAP)
    expect(footOf(shell({ footer }), 'shell-footer')).toBe(NAVIGATION_BAR + GAP)
  })

  it('leaves the bar to the tab bar, its own or the navigator’s', () => {
    expect(footOf(shell({ activeTab: 'profile' }), 'shell-page')).toBe(GAP)
    expect(footOf(shell({ activeTab: 'profile', hostTabBar: true }), 'shell-page')).toBe(GAP)
    expect(footOf(shell({ hostTabBar: true }), 'shell-page')).toBe(GAP)
  })

  it('leaves the bar to the navigator’s tab bar while History and Profile load', () => {
    const loading = { sport: 'soccer', scheme: 'chalkboard', testID: 'loading' } as const
    expect(footOf(<HistorySkeleton {...loading} />, 'loading-page')).toBe(GAP)
    expect(footOf(<ProfileSkeleton {...loading} />, 'loading-page')).toBe(GAP)
  })
})
