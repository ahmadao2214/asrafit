import React from 'react'
import { act, render, screen } from '@testing-library/react-native'
import { AccessibilityInfo, Platform, StyleSheet } from 'react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../../tamagui.config'
import {
  LOADING_MARK_DELAY_MS,
  rememberAthleteSport,
  resetLoadingMarkHandover,
} from '../../../lib/loadingMark'
import { LANES_LOOP_MS } from '../../../lib/loadingLanes'
import { sportTheme } from '../../../lib/sportTokens'
import { LanesMark } from '../LanesMark'
import { LoadingScreen } from '../LoadingScreen'
import { SmallLoadingMark } from '../SmallLoadingMark'
import { FirstRunLoading } from '../../screens/onboarding/FirstRunLoading'

// the mark is hidden from screen readers, so queries must ask for hidden elements
const HIDDEN = { includeHiddenElements: true }

const mockAnimation = {
  /** How long each loop's first, part-way pass runs. */
  firstPasses: [] as number[],
  repeats: 0,
  cancels: 0,
  /** Animations Reanimated would skip if Reduce Motion was on when the app started. */
  followsStartup: 0,
}

jest.mock('react-native-reanimated', () => {
  const actual = jest.requireActual('../../../jest/reanimatedMock')
  const follow = (reduceMotion?: string) => {
    if (reduceMotion !== actual.ReduceMotion.Never) mockAnimation.followsStartup += 1
  }
  return {
    __esModule: true,
    ...actual,
    withTiming: (to: number, config: { duration: number; reduceMotion?: string }) => {
      follow(config.reduceMotion)
      return { to, duration: config.duration }
    },
    // The pen's place in the loop stays where it was: only the clocks are under test
    withSequence: (reduceMotion: string, first: { duration: number }) => {
      follow(reduceMotion)
      mockAnimation.firstPasses.push(first.duration)
      return 0
    },
    withRepeat: <T,>(
      to: T,
      _reps?: number,
      _reverse?: boolean,
      _callback?: unknown,
      reduceMotion?: string
    ) => {
      follow(reduceMotion)
      mockAnimation.repeats += 1
      return to
    },
    cancelAnimation: () => {
      mockAnimation.cancels += 1
    },
  }
})

let mockReduced: boolean | null = false
jest.mock('../../../hooks/useReducedMotion', () => ({
  useReducedMotion: () => mockReduced,
}))

// undefined: the component is outside a route tree, where the real hook throws
let mockFocused: boolean | undefined
jest.mock('expo-router', () => ({
  useIsFocused: () => {
    if (mockFocused === undefined) throw new Error("Couldn't find a focus context.")
    return mockFocused
  },
}))
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
}))

const app = (ui: React.ReactElement) => <TamaguiProvider config={config}>{ui}</TamaguiProvider>
const renderIt = (ui: React.ReactElement) => render(app(ui))
const wait = (ms: number) => act(() => jest.advanceTimersByTime(ms))
/** What the mark on screen was asked to draw. */
const mark = () => screen.UNSAFE_getByType(LanesMark).props
const flatStyle = (testID: string) =>
  StyleSheet.flatten(screen.getByTestId(testID, HIDDEN).props.style)

beforeEach(() => {
  jest.useFakeTimers()
  mockReduced = false
  mockFocused = undefined
  mockAnimation.followsStartup = 0
  mockAnimation.repeats = 0
  mockAnimation.cancels = 0
  mockAnimation.firstPasses = []
  rememberAthleteSport(null)
  resetLoadingMarkHandover()
})

afterEach(() => {
  jest.useRealTimers()
  rememberAthleteSport(null)
})

describe('LoadingScreen', () => {
  it('paints only the ground for a fast load, then the mark after the delay', () => {
    renderIt(<LoadingScreen scheme="chalkboard" message="Loading workout…" testID="wait" />)
    expect(screen.queryByTestId('loading-mark', HIDDEN)).toBeNull()
    act(() => jest.advanceTimersByTime(LOADING_MARK_DELAY_MS - 1))
    expect(screen.queryByTestId('loading-mark', HIDDEN)).toBeNull()
    act(() => jest.advanceTimersByTime(1))
    expect(screen.getByTestId('loading-mark', HIDDEN)).toBeTruthy()
  })

  it('gives a screen reader one status once it shows, and hides the mark from it', () => {
    // jest-expo already mocks this as a jest.fn: clear what earlier tests said.
    const announce = jest
      .spyOn(AccessibilityInfo, 'announceForAccessibility')
      .mockImplementation(() => {})
    announce.mockClear()
    try {
      renderIt(<LoadingScreen scheme="chalkboard" message="Loading workout…" testID="wait" />)
      // Before the delay a screen reader hears nothing, as a sighted athlete sees nothing.
      expect(screen.queryByText('Loading workout…')).toBeNull()
      expect(announce).not.toHaveBeenCalled()
      act(() => jest.advanceTimersByTime(LOADING_MARK_DELAY_MS))
      expect(screen.getByText('Loading workout…')).toBeTruthy()
      expect(announce.mock.calls).toEqual([['Loading workout…']])
      const drawn = screen.getByTestId('loading-mark', HIDDEN)
      expect(drawn.props['aria-hidden']).toBe(true)
      const height = flatStyle('loading-mark').height
      act(() => rememberAthleteSport('Soccer'))
      const sport = screen.getByTestId('loading-mark', HIDDEN)
      expect(sport.props['aria-hidden']).toBe(true)
      expect(flatStyle('loading-mark').height).toBe(height)
      expect(announce).toHaveBeenCalledTimes(1)
      expect(screen.getAllByText(/Loading/)).toHaveLength(1)
    } finally {
      announce.mockRestore()
    }
  })

  it('lets the web live region announce the delayed message without waiting for unmount', () => {
    const os = jest.replaceProperty(Platform, 'OS', 'web')
    try {
      renderIt(<LoadingScreen scheme="whiteboard" message="Loading workout…" testID="wait" />)
      expect(screen.queryByText('Loading workout…', HIDDEN)).toBeNull()
      act(() => jest.advanceTimersByTime(LOADING_MARK_DELAY_MS))
      const status = screen.getByTestId('wait')
      expect(status.props['aria-live']).toBe('polite')
      expect(status.props['aria-busy']).toBeUndefined()
      expect(screen.getAllByText('Loading workout…')).toHaveLength(1)
    } finally {
      os.restore()
    }
  })

  describe('when another loading screen takes over', () => {
    const screenFor = (testID: string, scheme: 'chalkboard' | 'whiteboard') =>
      app(<LoadingScreen key={testID} testID={testID} scheme={scheme} />)

    it('carries the pen on at once, from where it was', () => {
      rememberAthleteSport('Soccer')
      const view = render(screenFor('guard', 'chalkboard'))
      wait(LOADING_MARK_DELAY_MS)
      expect(mark().startMs).toBe(0)
      wait(900)
      view.rerender(screenFor('tab', 'whiteboard'))
      expect(screen.getByTestId('tab')).toBeTruthy()
      expect(mark()).toMatchObject({ sport: 'soccer', scheme: 'whiteboard', startMs: 900 })
      // It finishes the loop it came in on before it goes round again
      expect(mockAnimation.firstPasses).toEqual([LANES_LOOP_MS, LANES_LOOP_MS - 900])
    })

    it('carries the pen across a redirect, with a moment between the screens', () => {
      const view = render(screenFor('root', 'chalkboard'))
      wait(LOADING_MARK_DELAY_MS)
      wait(LANES_LOOP_MS)
      view.unmount()
      wait(100)
      render(screenFor('tab', 'chalkboard'))
      expect(mark().startMs).toBe(LANES_LOOP_MS + 100)
      expect(mockAnimation.firstPasses[1]).toBe(LANES_LOOP_MS - 100)
    })

    it('says the same words once, and new words when they change', () => {
      const announce = jest
        .spyOn(AccessibilityInfo, 'announceForAccessibility')
        .mockImplementation(() => {})
      announce.mockClear()
      try {
        const view = render(screenFor('root', 'chalkboard'))
        wait(LOADING_MARK_DELAY_MS)
        view.unmount()
        wait(100)
        const next = render(screenFor('tab', 'chalkboard'))
        expect(mark()).toBeTruthy()
        expect(announce.mock.calls).toEqual([['Loading…']])
        next.rerender(
          app(<LoadingScreen key="own" message="Loading workout…" scheme="chalkboard" />)
        )
        expect(announce.mock.calls).toEqual([['Loading…'], ['Loading workout…']])
        next.unmount()
        wait(1000)
        render(screenFor('later', 'chalkboard'))
        wait(LOADING_MARK_DELAY_MS)
        expect(announce).toHaveBeenCalledTimes(3)
      } finally {
        announce.mockRestore()
      }
    })

    it('holds the carried mark still under Reduce Motion', () => {
      mockReduced = true
      const view = render(screenFor('root', 'chalkboard'))
      wait(LOADING_MARK_DELAY_MS)
      view.unmount()
      render(screenFor('tab', 'chalkboard'))
      expect(mark().still).toBe(true)
      expect(mockAnimation.repeats).toBe(0)
    })

    it('waits out the delay as usual after a mark that never showed, or left a while ago', () => {
      const early = render(screenFor('root', 'chalkboard'))
      early.unmount()
      const late = render(screenFor('tab', 'chalkboard'))
      expect(screen.queryByTestId('loading-mark', HIDDEN)).toBeNull()
      wait(LOADING_MARK_DELAY_MS)
      expect(screen.getByTestId('loading-mark', HIDDEN)).toBeTruthy()
      late.unmount()
      wait(1000)
      render(screenFor('later', 'chalkboard'))
      expect(screen.queryByTestId('loading-mark', HIDDEN)).toBeNull()
    })
  })

  it('says Loading… when the caller names nothing', () => {
    renderIt(<LoadingScreen scheme="whiteboard" />)
    expect(screen.getByText('Loading…', HIDDEN)).toBeTruthy()
  })

  it('stands on the instrument ground, with the words clear of the home indicator', () => {
    renderIt(<LoadingScreen scheme="whiteboard" testID="wait" />)
    expect(flatStyle('wait')).toMatchObject({
      backgroundColor: sportTheme('basketball', 'whiteboard').instrumentBackground.hex,
      paddingBottom: 34 + 34,
    })
  })

  it('fits the mark to the screen it is on, once that is measured', () => {
    renderIt(<LoadingScreen scheme="chalkboard" delayMs={0} testID="wait" />)
    const measured = (width: number, height: number) =>
      act(() =>
        screen
          .getByTestId('wait')
          .props.onLayout({ nativeEvent: { layout: { x: 0, y: 0, width, height } } })
      )
    measured(400, 800)
    expect(mark()).toMatchObject({ width: 400, height: 800, size: 288, centerY: 344 })
    // A screen with no size keeps the last one
    measured(0, 0)
    expect(mark()).toMatchObject({ width: 400, height: 800 })
    // On its side the height is what runs out
    measured(800, 400)
    expect(mark()).toMatchObject({ width: 800, height: 400, size: 200 })
  })

  it.each([true, null])('stands the finished mark still when Reduce Motion is %s', (reduced) => {
    mockReduced = reduced
    renderIt(<LoadingScreen scheme="whiteboard" delayMs={0} />)
    expect(mark().still).toBe(true)
    expect(mockAnimation.repeats).toBe(0)
  })

  it("draws the athlete's remembered sport, and changes to it if it arrives during the wait", () => {
    renderIt(<LoadingScreen scheme="chalkboard" />)
    wait(LOADING_MARK_DELAY_MS)
    expect(mark().sport).toBeNull()
    act(() => rememberAthleteSport('Soccer'))
    expect(mark().sport).toBe('soccer')
    // The pen keeps going: one clock, never restarted
    expect(mockAnimation.repeats).toBe(1)
  })

  it('never shows the First Run a sport remembered from an account that signed out', () => {
    rememberAthleteSport('Soccer')
    const { rerender } = renderIt(<FirstRunLoading scheme="chalkboard" />)
    wait(LOADING_MARK_DELAY_MS)
    expect(mark().sport).toBeNull()
    rerender(app(<FirstRunLoading scheme="chalkboard" sport="football" />))
    expect(mark().sport).toBe('football')
  })

  it.each(['Quidditch', null])('falls back to AsraFit when the sport is %s', (markSport) => {
    rememberAthleteSport('Soccer')
    renderIt(<LoadingScreen scheme="chalkboard" markSport={markSport} delayMs={0} />)
    expect(mark().sport).toBeNull()
  })

  it('loops while it waits and stops when the content arrives', () => {
    const view = renderIt(<LoadingScreen scheme="chalkboard" delayMs={0} />)
    expect(mockAnimation.repeats).toBe(1)
    const before = mockAnimation.cancels
    view.unmount()
    expect(mockAnimation.cancels).toBeGreaterThan(before)
  })

  describe('in a tab that stays mounted behind the focused one', () => {
    const waiting = (delayMs?: number) => (
      <TamaguiProvider config={config}>
        <LoadingScreen scheme="chalkboard" message="Loading…" testID="wait" delayMs={delayMs} />
      </TamaguiProvider>
    )
    let announce: jest.SpyInstance
    beforeEach(() => {
      rememberAthleteSport('Soccer')
      announce = jest
        .spyOn(AccessibilityInfo, 'announceForAccessibility')
        .mockImplementation(() => {})
      announce.mockClear()
    })
    afterEach(() => announce.mockRestore())

    it('says and moves nothing until focused, then waits out the delay', () => {
      mockFocused = false
      const { rerender } = render(waiting())
      act(() => jest.advanceTimersByTime(LOADING_MARK_DELAY_MS * 10))
      expect(screen.queryByTestId('loading-mark', HIDDEN)).toBeNull()
      expect(announce).not.toHaveBeenCalled()
      expect(mockAnimation.repeats).toBe(0)

      mockFocused = true
      rerender(waiting())
      act(() => jest.advanceTimersByTime(LOADING_MARK_DELAY_MS - 1))
      expect(announce).not.toHaveBeenCalled()
      act(() => jest.advanceTimersByTime(1))
      expect(screen.getByTestId('loading-mark', HIDDEN)).toBeTruthy()
      expect(announce.mock.calls).toEqual([['Loading…']])
      expect(mockAnimation.repeats).toBe(1)
    })

    it('drops the wait when focus leaves inside the delay', () => {
      mockFocused = true
      const { rerender } = render(waiting())
      act(() => jest.advanceTimersByTime(LOADING_MARK_DELAY_MS / 2))
      mockFocused = false
      rerender(waiting())
      act(() => jest.advanceTimersByTime(LOADING_MARK_DELAY_MS))
      expect(announce).not.toHaveBeenCalled()
      expect(mockAnimation.repeats).toBe(0)
    })

    it('stops the clocks when focus leaves, and moves and speaks again on return', () => {
      mockFocused = true
      const { rerender } = render(waiting())
      act(() => jest.advanceTimersByTime(LOADING_MARK_DELAY_MS))
      expect(mockAnimation.repeats).toBe(1)
      const before = mockAnimation.cancels
      mockFocused = false
      rerender(waiting())
      expect(mockAnimation.cancels).toBeGreaterThan(before)
      act(() => jest.advanceTimersByTime(LOADING_MARK_DELAY_MS * 10))
      expect(mockAnimation.repeats).toBe(1)
      expect(announce).toHaveBeenCalledTimes(1)
      mockFocused = true
      rerender(waiting())
      expect(mockAnimation.repeats).toBe(2)
      expect(announce).toHaveBeenCalledTimes(2)
    })

    it('stays quiet and still with no delay too', () => {
      mockFocused = false
      render(waiting(0))
      expect(screen.getByTestId('loading-mark', HIDDEN)).toBeTruthy()
      expect(announce).not.toHaveBeenCalled()
      expect(mockAnimation.repeats).toBe(0)
    })

    it('leaves the web live region empty', () => {
      const os = jest.replaceProperty(Platform, 'OS', 'web')
      try {
        mockFocused = false
        const { rerender } = render(waiting(0))
        expect(screen.queryByText('Loading…', HIDDEN)).toBeNull()
        mockFocused = true
        rerender(waiting(0))
        expect(screen.getByText('Loading…')).toBeTruthy()
      } finally {
        os.restore()
      }
    })
  })

  // Reanimated reads Reduce Motion once, at startup. An animation that follows
  // that answer is skipped for an athlete who turned the setting off since.
  it('starts the clocks when Reduce Motion turns off after startup', () => {
    mockReduced = true
    const { rerender } = renderIt(<LoadingScreen scheme="chalkboard" />)
    wait(LOADING_MARK_DELAY_MS)
    expect(mockAnimation.repeats).toBe(0)
    mockReduced = false
    rerender(app(<LoadingScreen scheme="chalkboard" />))
    expect(mockAnimation.repeats).toBe(1)
    expect(mockAnimation.followsStartup).toBe(0)
    mockReduced = true
    rerender(app(<LoadingScreen scheme="chalkboard" />))
    expect(mockAnimation.repeats).toBe(1)
    expect(mark().still).toBe(true)
  })

  it('never shows the mark if the content arrives inside the delay', () => {
    const view = renderIt(<LoadingScreen scheme="chalkboard" />)
    act(() => jest.advanceTimersByTime(LOADING_MARK_DELAY_MS / 2))
    view.unmount()
    act(() => jest.advanceTimersByTime(LOADING_MARK_DELAY_MS))
    expect(mockAnimation.repeats).toBe(0)
  })
})

describe('SmallLoadingMark', () => {
  const small = () => app(<SmallLoadingMark scheme="chalkboard" size={96} />)

  it('draws from its first frame, in finer chalk', () => {
    rememberAthleteSport('Tennis')
    render(small())
    expect(mark()).toMatchObject({ sport: 'tennis', width: 96, height: 96, detail: 0.5 })
    expect(mockAnimation.repeats).toBe(1)
  })

  it.each([true, null])('starts nothing when Reduce Motion is %s', (reduced) => {
    mockReduced = reduced
    render(small())
    expect(screen.getByTestId('loading-mark', HIDDEN)).toBeTruthy()
    expect(mockAnimation.repeats).toBe(0)
  })

  it('stops on a tab the athlete has left, and draws again on return', () => {
    mockFocused = true
    const view = render(small())
    expect(mockAnimation.repeats).toBe(1)
    const before = mockAnimation.cancels
    mockFocused = false
    view.rerender(small())
    expect(mockAnimation.cancels).toBeGreaterThan(before)
    expect(mockAnimation.repeats).toBe(1)
    mockFocused = true
    view.rerender(small())
    expect(mockAnimation.repeats).toBe(2)
  })
})
