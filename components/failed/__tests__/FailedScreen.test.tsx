import React from 'react'
import { AccessibilityInfo } from 'react-native'
import { act, fireEvent, render, screen } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../../tamagui.config'
import { rememberAthleteSport } from '../../../lib/loadingMark'
import { FeedbackOpener } from '../../feedback/opener'
import { SystemThemeProvider } from '../../system'
import type { BrokenKitProps } from '../brokenKitProps'

let mockReduced: boolean | null = false
jest.mock('../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => mockReduced }))
let mockFocused = true
jest.mock('../../../hooks/useScreenFocused', () => ({ useScreenFocused: () => mockFocused }))
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
}))
const mockKit = jest.fn()
jest.mock('../BrokenKit', () => ({
  BrokenKit: (props: BrokenKitProps) => {
    mockKit(props)
    return null
  },
}))

import { FailedScreen } from '../FailedScreen'
import { FIX_SHOWS_MS } from '../brokenKitProps'

const onRetry = jest.fn()
const open = jest.fn()

const failed = (reporter = false) => (
  <TamaguiProvider config={config}>
    <FeedbackOpener.Provider value={reporter ? { current: 'history', isOpen: false, open } : null}>
      <SystemThemeProvider sport="basketball" scheme="chalkboard">
        <FailedScreen
          testID="failed"
          title="History didn’t load"
          message="Nothing you’ve saved is lost."
          onRetry={onRetry}
        />
      </SystemThemeProvider>
    </FeedbackOpener.Provider>
  </TamaguiProvider>
)

function show(reporter?: boolean) {
  const view = render(failed(reporter))
  fireEvent(screen.getByTestId('failed-art'), 'layout', {
    nativeEvent: { layout: { width: 390, height: 420 } },
  })
  return view
}
const kit = (): BrokenKitProps => mockKit.mock.lastCall[0]

describe('FailedScreen', () => {
  beforeEach(() => {
    jest.useFakeTimers()
    jest.clearAllMocks()
    mockReduced = false
    mockFocused = true
    rememberAthleteSport(null)
  })
  afterEach(() => {
    jest.useRealTimers()
    rememberAthleteSport(null)
  })

  it('draws the athlete’s own kit, and one every athlete uses when the sport is unknown', () => {
    show()
    expect(kit()).toMatchObject({ sport: 'general-fitness', scheme: 'chalkboard', width: 390 })
    act(() => rememberAthleteSport('Swimming'))
    expect(kit().sport).toBe('swimming')
  })

  it('mends the kit, then tries again, once', () => {
    show()
    expect(kit()).toMatchObject({ fixing: false, still: false })
    fireEvent.press(screen.getByTestId('failed-retry'))
    expect(kit().fixing).toBe(true)
    fireEvent.press(screen.getByTestId('failed-retry'))
    act(() => jest.advanceTimersByTime(FIX_SHOWS_MS - 1))
    expect(onRetry).not.toHaveBeenCalled()
    act(() => jest.advanceTimersByTime(1))
    expect(onRetry).toHaveBeenCalledTimes(1)
    // Still failing: broken again, and ready for another go
    expect(kit().fixing).toBe(false)
  })

  it.each([
    ['Reduce Motion is on', () => (mockReduced = true)],
    ['Reduce Motion isn’t known yet', () => (mockReduced = null)],
  ])('holds the picture still and tries at once when %s', (_, arrange) => {
    arrange()
    show()
    expect(kit().still).toBe(true)
    fireEvent.press(screen.getByTestId('failed-retry'))
    expect(onRetry).toHaveBeenCalledTimes(1)
  })

  it('holds the picture still behind another screen', () => {
    mockFocused = false
    show()
    expect(kit().still).toBe(true)
  })

  it('doesn’t try again for a screen the athlete has left', () => {
    const view = show()
    fireEvent.press(screen.getByTestId('failed-retry'))
    view.unmount()
    act(() => jest.advanceTimersByTime(FIX_SHOWS_MS))
    expect(onRetry).not.toHaveBeenCalled()
  })

  it('tells a screen reader what happened, once the athlete is on that screen', () => {
    const say = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation()
    mockFocused = false
    const view = show()
    expect(say).not.toHaveBeenCalled()
    mockFocused = true
    view.rerender(failed())
    expect(say.mock.calls).toEqual([['History didn’t load. Nothing you’ve saved is lost.']])
    say.mockRestore()
  })

  it('opens a bug report about an error, where there is one to open', () => {
    const { unmount } = show()
    expect(screen.queryByText('Report a bug')).toBeNull()
    unmount()
    show(true)
    fireEvent.press(screen.getByTestId('failed-report-bug'))
    expect(open).toHaveBeenCalledWith({ screen: 'history', control: 'error' })
  })
})
