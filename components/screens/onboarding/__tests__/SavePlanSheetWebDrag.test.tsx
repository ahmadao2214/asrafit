import React from 'react'
import { Platform } from 'react-native'
import { fireEvent, render } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import { dragSheet, webConfig } from '../../../../jest/webSheet'
import { SavePlanSheet } from '../SavePlanSheet'

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}))
jest.mock('../../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }))

jest.setTimeout(20000)

describe('Save your plan dragged on web', () => {
  beforeEach(() => {
    jest.useFakeTimers()
    jest.replaceProperty(Platform, 'OS', 'web')
  })
  afterEach(() => {
    jest.restoreAllMocks()
    jest.useRealTimers()
  })

  it('is still there after a swipe on its health disclaimer', () => {
    const onOpenChange = jest.fn()
    const view = render(
      <TamaguiProvider config={webConfig}>
        <SavePlanSheet open onOpenChange={onOpenChange} step="choose" testID="sheet" />
      </TamaguiProvider>
    )
    fireEvent.press(view.getByTestId('sheet-link-disclaimer'))
    const { top, drag, release } = dragSheet(view, 'sheet-disclaimer')
    const rest = top()
    drag(400)
    release()
    // Off the screen here is where the athlete was stuck: the app still had the sheet open
    expect(top()).toBe(rest)
    fireEvent.press(view.getByTestId('sheet-disclaimer-back'))
    expect(view.getByTestId('sheet-close')).toBeTruthy()
    expect(onOpenChange).not.toHaveBeenCalled()
  })
})
