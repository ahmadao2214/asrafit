import React from 'react'
import { StyleSheet, type StyleProp, type ViewStyle } from 'react-native'
import { render } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../../../tamagui.config'
import { Body, SystemThemeProvider } from '../../../system'
import { TrainingScreen, type TrainingScreenProps } from '../TrainingParts'

jest.mock('react-native-reanimated', () => jest.requireActual('../../../../jest/reanimatedMock'))

// Android's three-button navigation bar, which the app draws behind
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 24, bottom: 48, left: 0, right: 0 }),
}))

const NAVIGATION_BAR = 48
const GAP = 16

function footOf(props: Partial<TrainingScreenProps>, testID: string) {
  const rendered = render(
    <TamaguiProvider config={config}>
      <SystemThemeProvider sport="soccer" scheme="chalkboard">
        <TrainingScreen
          sport="soccer"
          scheme="chalkboard"
          ground="instrument"
          testID="screen"
          {...props}
        >
          <Body>Last line</Body>
        </TrainingScreen>
      </SystemThemeProvider>
    </TamaguiProvider>
  )
  const { style } = rendered.getByTestId(testID).props
  return (StyleSheet.flatten(style as StyleProp<ViewStyle>) ?? {}).paddingBottom
}

describe('TrainingScreen’s foot', () => {
  it('ends a page with no footer and no tab bar above Android’s navigation bar', () => {
    // A finished workout's review, whose last line is "Do workout again"
    expect(footOf({}, 'screen-page')).toBe(NAVIGATION_BAR + GAP)
  })

  it('leaves the bar to a footer or the tab bar', () => {
    const footer = <Body>Start</Body>
    expect(footOf({ footer }, 'screen-page')).toBe(GAP)
    expect(footOf({ footer }, 'screen-footer')).toBe(NAVIGATION_BAR + GAP)
    expect(footOf({ activeTab: 'today' }, 'screen-page')).toBe(GAP)
  })
})
