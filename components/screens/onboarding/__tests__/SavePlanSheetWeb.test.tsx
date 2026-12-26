import React from 'react'
import { Platform } from 'react-native'
import { fireEvent, render, userEvent } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import { dragSheet, webConfig } from '../../../../jest/webSheet'
import { SavePlanSheet } from '../SavePlanSheet'

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}))
jest.mock('../../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }))

jest.setTimeout(20000)

function openPlan() {
  const onOpenChange = jest.fn()
  const view = render(
    <TamaguiProvider config={webConfig}>
      <SavePlanSheet open onOpenChange={onOpenChange} step="choose" testID="sheet" />
    </TamaguiProvider>
  )
  /** A finger down and up on what lies around the sheet, through Tamagui's own overlay. */
  const tapOutside = () =>
    userEvent
      .setup({ advanceTimers: jest.advanceTimersByTime })
      .press(view.getByTestId('sheet-overlay'))
  return { view, onOpenChange, tapOutside }
}

describe('Save your plan on web', () => {
  beforeEach(() => {
    jest.useFakeTimers()
    jest.replaceProperty(Platform, 'OS', 'web')
  })
  afterEach(() => {
    jest.restoreAllMocks()
    jest.useRealTimers()
  })

  // Off the screen, after either one, is where the athlete was stuck: the app still had it open

  it('is still there after a swipe on its health disclaimer', () => {
    const { view, onOpenChange } = openPlan()
    fireEvent.press(view.getByTestId('sheet-link-disclaimer'))
    const { top, drag, release } = dragSheet(view, 'sheet-disclaimer')
    const rest = top()
    drag(400)
    release()
    expect(top()).toBe(rest)
    fireEvent.press(view.getByTestId('sheet-disclaimer-back'))
    expect(view.getByTestId('sheet-close')).toBeTruthy()
    expect(onOpenChange).not.toHaveBeenCalled()
  })

  it('goes back to the plan on a tap outside its health disclaimer, and closes on the next', async () => {
    const { view, onOpenChange, tapOutside } = openPlan()
    fireEvent.press(view.getByTestId('sheet-link-disclaimer'))
    await tapOutside()
    expect(view.getByTestId('sheet-close')).toBeTruthy()
    // Tamagui takes its overlay away with a sheet it has hidden
    expect(view.getByTestId('sheet-overlay')).toBeTruthy()
    expect(onOpenChange).not.toHaveBeenCalled()
    await tapOutside()
    expect(onOpenChange.mock.calls).toEqual([[false]])
  })
})
