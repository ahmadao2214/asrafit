import React from 'react'
import { act, fireEvent, render, screen } from '@testing-library/react-native'
import { AccessibilityInfo, Dimensions, Platform, StyleSheet } from 'react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../../tamagui.config'
import {
  LOADING_MARK_DELAY_MS,
  loadingMarkShows,
  resetLoadingMarkHandover,
} from '../../../lib/loadingMark'
import { LaunchContext } from '../../launch/LaunchContext'
import { TYPE_SCALE } from '../../../lib/typeScale'
import { HistorySkeleton } from '../../screens/record/HistorySkeleton'
import { ProfileSkeleton } from '../../screens/record/ProfileSkeleton'
import { ProgramSkeleton } from '../../screens/training/ProgramSkeleton'
import { TodaySkeleton } from '../../screens/training/TodaySkeleton'
import { SystemThemeProvider, TextScalePreview } from '../../system'
import { Skeleton, SkeletonText } from '../Skeleton'

const mockMotion = { reduced: false as boolean | null, focused: true, repeats: 0, cancels: 0 }
jest.mock('../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => mockMotion.reduced }))
jest.mock('../../../hooks/useScreenFocused', () => ({ useScreenFocused: () => mockMotion.focused }))
jest.mock('react-native-reanimated', () => ({
  __esModule: true,
  ...jest.requireActual('../../../jest/reanimatedMock'),
  withRepeat: <T,>(to: T) => {
    mockMotion.repeats += 1
    return to
  },
  cancelAnimation: () => {
    mockMotion.cancels += 1
  },
}))
const mockNavigate = jest.fn()
jest.mock('expo-router', () => ({ useRouter: () => ({ navigate: mockNavigate }) }))
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
}))

const HIDDEN = { includeHiddenElements: true }

function view(children: React.ReactNode, scale = 1) {
  return (
    <TamaguiProvider config={config}>
      <TextScalePreview scale={scale}>
        <SystemThemeProvider sport="basketball" scheme="whiteboard">
          {children}
        </SystemThemeProvider>
      </TextScalePreview>
    </TamaguiProvider>
  )
}
const skeleton = () =>
  view(
    <Skeleton message="Loading your history…">
      <SkeletonText width={100} />
    </Skeleton>
  )
function wait(ms: number) {
  act(() => {
    jest.advanceTimersByTime(ms)
  })
}

describe('Skeleton', () => {
  beforeEach(() => {
    jest.useFakeTimers()
    jest.clearAllMocks()
    resetLoadingMarkHandover()
    Object.assign(mockMotion, { reduced: false, focused: true, repeats: 0, cancels: 0 })
    jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => {})
  })
  afterEach(() => {
    jest.restoreAllMocks()
    jest.useRealTimers()
  })

  it('shows nothing and says nothing on a fast load', () => {
    render(skeleton())
    wait(LOADING_MARK_DELAY_MS - 1)
    expect(mockMotion.repeats).toBe(0)
    expect(screen.queryByLabelText('Loading your history…')?.props.accessible).toBe(false)
    screen.unmount()
    wait(5000)
    expect(AccessibilityInfo.announceForAccessibility).not.toHaveBeenCalled()
  })

  it('says what is loading once, as one stop, when the shapes show', () => {
    render(skeleton())
    wait(LOADING_MARK_DELAY_MS)
    screen.rerender(skeleton())
    wait(5000)
    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledTimes(1)
    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledWith('Loading your history…')
    expect(screen.getByLabelText('Loading your history…').props.accessible).toBe(true)
  })

  it('takes over from the sign-in check with no blank in between', () => {
    loadingMarkShows()()
    render(skeleton())
    expect(mockMotion.repeats).toBe(1)
    expect(screen.getByLabelText('Loading your history…').props.accessible).toBe(true)
  })

  it('says nothing under the launch art, then once when it lifts', () => {
    loadingMarkShows()()
    const under = (finish: (() => void) | null) => (
      <LaunchContext.Provider value={finish}>{skeleton()}</LaunchContext.Provider>
    )
    render(under(() => {}))
    wait(3000)
    expect(AccessibilityInfo.announceForAccessibility).not.toHaveBeenCalled()
    screen.rerender(under(null))
    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledTimes(1)
  })

  it('fades in from nothing after the delay, and keeps its shapes from screen readers', () => {
    render(skeleton())
    const shapes = () =>
      screen.root.find(
        (n) => typeof n.type === 'string' && n.props.accessibilityElementsHidden === true
      )
    const opacity = () => StyleSheet.flatten(shapes().props.style).opacity
    expect(opacity()).toBe(0)
    wait(LOADING_MARK_DELAY_MS - 1)
    screen.rerender(skeleton())
    expect(opacity()).toBe(0)
    wait(1)
    screen.rerender(skeleton())
    expect(opacity()).toBe(1)
    expect(shapes().props.importantForAccessibility).toBe('no-hide-descendants')
  })

  it('keeps the web live region empty until the shapes show', () => {
    jest.replaceProperty(Platform, 'OS', 'web')
    render(skeleton())
    wait(LOADING_MARK_DELAY_MS - 1)
    expect(screen.queryByText('Loading your history…', HIDDEN)).toBeNull()
    wait(1)
    expect(screen.getByText('Loading your history…', HIDDEN)).toBeTruthy()
  })

  it('breathes, and stops when the content arrives', () => {
    render(skeleton())
    wait(LOADING_MARK_DELAY_MS)
    expect(mockMotion.repeats).toBe(1)
    screen.unmount()
    expect(mockMotion.cancels).toBe(1)
  })

  it.each([true, null])('stands still when Reduce Motion is %s', (reduced) => {
    mockMotion.reduced = reduced
    render(skeleton())
    wait(LOADING_MARK_DELAY_MS + 5000)
    expect(mockMotion.repeats).toBe(0)
  })

  it('waits while its tab is behind another', () => {
    mockMotion.focused = false
    render(skeleton())
    wait(5000)
    expect(mockMotion.repeats).toBe(0)
    expect(AccessibilityInfo.announceForAccessibility).not.toHaveBeenCalled()
  })

  it.each([
    [1, TYPE_SCALE.body.lineHeight],
    // Body stops growing at 1.5
    [3, TYPE_SCALE.body.lineHeight * 1.5],
  ])('holds a line of text at text size %s', (scale, height) => {
    render(view(<SkeletonText width={100} />, scale))
    const heights = screen.root.findAll((n) => {
      const style = StyleSheet.flatten(n.props.style)
      return typeof n.type === 'string' && style?.height === height
    })
    expect(heights.length).toBeGreaterThan(0)
  })
})

describe('the four tabs', () => {
  beforeEach(() => {
    jest.useFakeTimers()
    jest.clearAllMocks()
    resetLoadingMarkHandover()
    Object.assign(mockMotion, { reduced: true, focused: true })
    jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => {})
  })
  afterEach(() => {
    jest.restoreAllMocks()
    jest.useRealTimers()
  })

  it.each([
    ['today', <TodaySkeleton key="t" scheme="chalkboard" />, 'Loading your workout…'],
    ['program', <ProgramSkeleton key="p" scheme="chalkboard" />, 'Loading your program…'],
    [
      'history',
      <HistorySkeleton key="h" sport="soccer" scheme="chalkboard" />,
      'Loading your history…',
    ],
    [
      'profile',
      <ProfileSkeleton key="f" sport="soccer" scheme="chalkboard" />,
      'Loading your profile…',
    ],
  ])('%s shows its shapes, never the loading mark too', (tab, element, message) => {
    render(view(element))
    wait(LOADING_MARK_DELAY_MS)
    expect(screen.getByTestId(`${tab}-loading`)).toBeTruthy()
    expect(screen.queryByTestId('loading-mark', HIDDEN)).toBeNull()
    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledTimes(1)
    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledWith(message)
    // Nothing in it can be pressed or read out as content, but the tab bar
    expect(screen.queryAllByRole('button')).toEqual([])
    const bar = /^(Today|Program|History|Profile)$/
    expect(screen.queryAllByText(/./).filter((n) => !bar.test(String(n.props.children)))).toEqual(
      []
    )
  })

  // The layout draws the bar for History and Profile
  it.each([
    ['Today', <TodaySkeleton key="t" scheme="chalkboard" />],
    ['Program', <ProgramSkeleton key="p" scheme="chalkboard" />],
  ])('%s keeps a working tab bar from its first frame, on its own tab', (tab, element) => {
    render(view(element))
    expect(screen.getByRole('tab', { selected: true }).props.accessibilityLabel).toBe(tab)
    fireEvent.press(screen.getByRole('tab', { name: 'History' }))
    expect(mockNavigate).toHaveBeenCalledWith('/(athlete)/history')
  })

  it.each([
    [1, 0],
    [2, 3],
  ])('profile lays out the maxes as Profile does at text size %s', (scale, rows) => {
    const size = { width: 390, height: 844, scale: 3, fontScale: 1 }
    jest.spyOn(Dimensions, 'get').mockReturnValue(size)
    render(view(<ProfileSkeleton sport="soccer" scheme="chalkboard" />, scale))
    const names = screen.root.findAll(
      (n) => typeof n.type === 'string' && StyleSheet.flatten(n.props.style)?.width === '45%'
    )
    expect(names).toHaveLength(rows)
  })
})
