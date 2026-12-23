import React from 'react'
import { act, render, screen } from '@testing-library/react-native'
import { AccessibilityInfo, Image, Platform } from 'react-native'
import { Image as SvgImage, Path } from 'react-native-svg'
import { TamaguiProvider } from 'tamagui'
import config from '../../../tamagui.config'
import {
  DRAW_IN_MS,
  LOADING_MARK_DELAY_MS,
  LOADING_MARK_VARIANTS,
  rememberAthleteSport,
  resetLoadingMarkHandover,
} from '../../../lib/loadingMark'
import { SPORT_MARKS } from '../../../lib/sportMarks'
import { sportTheme } from '../../../lib/sportTokens'
import { InlineLoadingMark } from '../InlineLoadingMark'
import { LoadingScreen } from '../LoadingScreen'
import { FirstRunLoading } from '../../screens/onboarding/FirstRunLoading'

// the mark is hidden from screen readers, so queries must ask for hidden elements
const HIDDEN = { includeHiddenElements: true }

const mockAnimation = {
  drawings: 0,
  repeats: 0,
  cancels: 0,
  delays: [] as number[],
  /** False: the drawing was cut short, as when the content arrives in the middle of it. */
  finishes: true,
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
    withTiming: (
      to: number,
      config: { duration: number; reduceMotion?: string },
      callback?: (finished?: boolean) => void
    ) => {
      follow(config.reduceMotion)
      if (to === 660 && config.duration === 660) mockAnimation.drawings += 1
      callback?.(mockAnimation.finishes)
      return to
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
    withDelay: <T,>(ms: number, to: T, reduceMotion?: string) => {
      follow(reduceMotion)
      mockAnimation.delays.push(ms)
      return to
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

function renderIt(ui: React.ReactElement) {
  return render(<TamaguiProvider config={config}>{ui}</TamaguiProvider>)
}

interface PathProps {
  d: string
  stroke?: string
  strokeWidth?: number
  strokeDasharray?: unknown
  strokeDashoffset?: number
  strokeOpacity?: number
  fill?: string
  fillOpacity?: number
  fillRule?: string
}

function paths() {
  return screen.UNSAFE_queryAllByType(Path).map((node) => node.props as PathProps)
}

/** What a path looks like on screen: a fully offered dash of 0 offset is a solid line. */
function looks(path: PathProps) {
  const dashed = typeof path.strokeDasharray === 'string' ? path.strokeDasharray : undefined
  return {
    d: path.d,
    stroke: path.stroke ?? 'none',
    strokeWidth: path.stroke && path.stroke !== 'none' ? path.strokeWidth : undefined,
    dash: dashed,
    strokeOpacity: path.strokeOpacity ?? 1,
    fill: path.fill ?? 'none',
    fillOpacity: path.fill && path.fill !== 'none' ? (path.fillOpacity ?? 1) : undefined,
    fillRule: path.fill && path.fill !== 'none' ? (path.fillRule ?? 'nonzero') : undefined,
  }
}

function flatStyle(style: unknown): Record<string, unknown> {
  return Array.isArray(style)
    ? Object.assign({}, ...style.flat(Infinity))
    : (style as Record<string, unknown>)
}

beforeEach(() => {
  jest.useFakeTimers()
  mockReduced = false
  mockFocused = undefined
  mockAnimation.followsStartup = 0
  mockAnimation.drawings = 0
  mockAnimation.repeats = 0
  mockAnimation.cancels = 0
  mockAnimation.finishes = true
  mockAnimation.delays = []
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
      const mark = screen.getByTestId('loading-mark', HIDDEN)
      expect(mark.props['aria-hidden']).toBe(true)
      const height = flatStyle(mark.props.style).height
      act(() => rememberAthleteSport('Soccer'))
      const sport = screen.getByTestId('loading-mark', HIDDEN)
      expect(sport.props['aria-hidden']).toBe(true)
      expect(flatStyle(sport.props.style).height).toBe(height)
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

  it('keeps the ground line at 40% opacity when the mark is at rest', () => {
    mockReduced = true
    renderIt(<LoadingScreen scheme="whiteboard" markSport="football" delayMs={0} />)
    const line = screen.getByTestId('loading-mark-ground', HIDDEN)
    expect(flatStyle(line.props.style).opacity).toBeCloseTo(0.4)
  })

  describe('when another loading screen takes over', () => {
    const screenFor = (testID: string, scheme: 'chalkboard' | 'whiteboard') => (
      <TamaguiProvider config={config}>
        <LoadingScreen key={testID} testID={testID} scheme={scheme} />
      </TamaguiProvider>
    )

    it('carries the sport mark on at once, hopping, without a second drawing', () => {
      rememberAthleteSport('Soccer')
      const view = render(screenFor('guard', 'chalkboard'))
      act(() => jest.advanceTimersByTime(LOADING_MARK_DELAY_MS))
      expect(mockAnimation.delays).toEqual([DRAW_IN_MS])
      view.rerender(screenFor('tab', 'whiteboard'))
      expect(screen.getByTestId('tab')).toBeTruthy()
      expect(screen.getByTestId('loading-mark', HIDDEN)).toBeTruthy()
      expect(mockAnimation.repeats).toBe(2)
      expect(mockAnimation.delays).toEqual([DRAW_IN_MS])
    })

    it('carries the finished logo across a redirect, hopping, without a second drawing', () => {
      const view = render(screenFor('root', 'chalkboard'))
      act(() => jest.advanceTimersByTime(LOADING_MARK_DELAY_MS))
      view.unmount()
      act(() => jest.advanceTimersByTime(100))
      render(screenFor('tab', 'chalkboard'))
      act(() => screen.UNSAFE_getByType(SvgImage).props.onLoad?.())
      expect(paths().map((path) => path.strokeDashoffset)).toEqual([0, 0, 0, 0])
      expect(mockAnimation.drawings).toBe(0)
      expect(mockAnimation.repeats).toBe(1)
    })

    it('holds the carried logo still under Reduce Motion', () => {
      mockReduced = true
      const view = render(screenFor('root', 'chalkboard'))
      act(() => jest.advanceTimersByTime(LOADING_MARK_DELAY_MS))
      view.unmount()
      render(screenFor('tab', 'chalkboard'))
      expect(screen.getByTestId('loading-mark', HIDDEN)).toBeTruthy()
      expect(mockAnimation.repeats).toBe(0)
    })

    it('waits out the delay as usual after a mark that never showed, or left a while ago', () => {
      const early = render(screenFor('root', 'chalkboard'))
      early.unmount()
      const late = render(screenFor('tab', 'chalkboard'))
      expect(screen.queryByTestId('loading-mark', HIDDEN)).toBeNull()
      act(() => jest.advanceTimersByTime(LOADING_MARK_DELAY_MS))
      expect(screen.getByTestId('loading-mark', HIDDEN)).toBeTruthy()
      late.unmount()
      act(() => jest.advanceTimersByTime(1000))
      render(screenFor('later', 'chalkboard'))
      expect(screen.queryByTestId('loading-mark', HIDDEN)).toBeNull()
    })
  })

  it('says Loading… when the caller names nothing', () => {
    renderIt(<LoadingScreen scheme="whiteboard" />)
    expect(screen.getByText('Loading…', HIDDEN)).toBeTruthy()
  })

  it('stands on the instrument ground, or the board ground when asked', () => {
    const { rerender } = renderIt(<LoadingScreen scheme="whiteboard" testID="wait" />)
    expect(flatStyle(screen.getByTestId('wait').props.style).backgroundColor).toBe(
      sportTheme('basketball', 'whiteboard').instrumentBackground.hex
    )
    rerender(
      <TamaguiProvider config={config}>
        <LoadingScreen scheme="whiteboard" ground="board" testID="wait" />
      </TamaguiProvider>
    )
    expect(flatStyle(screen.getByTestId('wait').props.style).backgroundColor).toBe(
      sportTheme('basketball', 'whiteboard').boardSurface.hex
    )
  })

  it.each(['chalkboard', 'whiteboard'] as const)(
    'draws the %s splash logo once, then hops it until unmount',
    (scheme) => {
      const view = renderIt(<LoadingScreen scheme={scheme} delayMs={0} />)
      const ink = screen.UNSAFE_getByType(SvgImage)
      expect(ink.props.href).toEqual(
        scheme === 'chalkboard'
          ? require('../../../assets/images/splash-icon.png')
          : require('../../../assets/images/splash-whiteboard.png')
      )
      expect(paths().map((path) => path.strokeOpacity)).toEqual([0, 0, 0, 0])
      expect(mockAnimation.drawings).toBe(0)
      act(() => ink.props.onLoad())
      act(() => ink.props.onLoad())
      expect(mockAnimation.drawings).toBe(1)
      expect(mockAnimation.repeats).toBe(1)
      view.rerender(
        <TamaguiProvider config={config}>
          <LoadingScreen scheme={scheme} delayMs={0} />
        </TamaguiProvider>
      )
      expect(paths().map((path) => path.strokeDashoffset)).toEqual([0, 0, 0, 0])
      const before = mockAnimation.cancels
      view.unmount()
      // the drawing and the hop
      expect(mockAnimation.cancels).toBe(before + 2)
    }
  )

  it('never starts the hop from a drawing that was cut short', () => {
    mockAnimation.finishes = false
    renderIt(<LoadingScreen scheme="chalkboard" delayMs={0} />)
    act(() => screen.UNSAFE_getByType(SvgImage).props.onLoad())
    expect(mockAnimation.drawings).toBe(1)
    expect(mockAnimation.repeats).toBe(0)
  })

  it.each([true, null])('shows a complete logo when Reduce Motion is %s', (reduced) => {
    mockReduced = reduced
    renderIt(<LoadingScreen scheme="whiteboard" delayMs={0} />)
    expect(screen.UNSAFE_getByType(Image).props.source).toEqual(
      require('../../../assets/images/splash-whiteboard.png')
    )
    expect(paths()).toEqual([])
    expect(mockAnimation.drawings).toBe(0)
    expect(mockAnimation.repeats).toBe(0)
  })

  it("draws the athlete's remembered sport in its own marker", () => {
    rememberAthleteSport('Soccer')
    renderIt(<LoadingScreen scheme="chalkboard" delayMs={0} />)
    const drawn = paths()
    expect(drawn.map((p) => p.d)).toEqual(SPORT_MARKS.soccer.map((layer) => layer.d))
    expect(drawn[0].stroke).toBe(sportTheme('soccer', 'chalkboard').marker.hex)
  })

  it('redraws in the athlete sport when their program arrives during a long wait', () => {
    renderIt(<LoadingScreen scheme="chalkboard" />)
    act(() => jest.advanceTimersByTime(LOADING_MARK_DELAY_MS))
    expect(screen.UNSAFE_getByType(SvgImage).props.href).toEqual(
      require('../../../assets/images/splash-icon.png')
    )
    act(() => screen.UNSAFE_getByType(SvgImage).props.onLoad())
    expect(mockAnimation.drawings).toBe(1)
    const before = mockAnimation.cancels
    act(() => rememberAthleteSport('Soccer'))
    expect(mockAnimation.cancels).toBeGreaterThan(before)
    expect(mockAnimation.delays).toEqual([DRAW_IN_MS])
    // the logo's hop, then the sport's
    expect(mockAnimation.repeats).toBe(2)
    expect(paths().map((p) => p.d)).toEqual(SPORT_MARKS.soccer.map((layer) => layer.d))
  })

  it('never shows the First Run a sport remembered from an account that signed out', () => {
    rememberAthleteSport('Soccer')
    const { rerender } = renderIt(<FirstRunLoading scheme="chalkboard" />)
    act(() => jest.advanceTimersByTime(LOADING_MARK_DELAY_MS))
    expect(screen.UNSAFE_getByType(SvgImage).props.href).toEqual(
      require('../../../assets/images/splash-icon.png')
    )
    rerender(
      <TamaguiProvider config={config}>
        <FirstRunLoading scheme="chalkboard" sport="football" />
      </TamaguiProvider>
    )
    expect(paths().map((p) => p.d)).toEqual(SPORT_MARKS.football.map((layer) => layer.d))
  })

  it('falls back to AsraFit for a sport the app does not know, or none at all', () => {
    rememberAthleteSport('Soccer')
    const { rerender } = renderIt(
      <LoadingScreen scheme="chalkboard" markSport="Quidditch" delayMs={0} />
    )
    expect(screen.UNSAFE_getByType(SvgImage).props.href).toEqual(
      require('../../../assets/images/splash-icon.png')
    )
    rerender(
      <TamaguiProvider config={config}>
        <LoadingScreen scheme="chalkboard" markSport={null} delayMs={0} />
      </TamaguiProvider>
    )
    expect(screen.UNSAFE_getByType(SvgImage).props.href).toEqual(
      require('../../../assets/images/splash-icon.png')
    )
  })

  it.each(LOADING_MARK_VARIANTS)(
    'loops the %s mark while it waits and stops it when the content arrives',
    (variant) => {
      rememberAthleteSport('Basketball')
      const view = renderIt(<LoadingScreen scheme="chalkboard" variant={variant} delayMs={0} />)
      expect(screen.getByTestId('loading-mark', HIDDEN)).toBeTruthy()
      expect(mockAnimation.repeats).toBe(1)
      expect(paths().length).toBeGreaterThan(0)
      const before = mockAnimation.cancels
      view.unmount()
      expect(mockAnimation.cancels).toBeGreaterThan(before)
    }
  )

  it.each(LOADING_MARK_VARIANTS)('holds the %s mark still under Reduce Motion', (variant) => {
    mockReduced = true
    rememberAthleteSport('Basketball')
    renderIt(<LoadingScreen scheme="chalkboard" variant={variant} delayMs={0} />)
    expect(screen.getByTestId('loading-mark', HIDDEN)).toBeTruthy()
    expect(mockAnimation.repeats).toBe(0)
    // the still mark is the whole drawing, not an empty frame
    expect(paths().map((p) => p.d)).toEqual(
      expect.arrayContaining(SPORT_MARKS.basketball.map((l) => l.d))
    )
  })

  it('ships Draw → Hop: draws the mark in once, then loops the hop after it', () => {
    rememberAthleteSport('Soccer')
    renderIt(<LoadingScreen scheme="chalkboard" delayMs={0} />)
    expect(screen.getByTestId('loading-mark', HIDDEN)).toBeTruthy()
    expect(mockAnimation.delays).toEqual([DRAW_IN_MS])
    expect(mockAnimation.repeats).toBe(1)
  })

  it.each(['soccer', 'cricket', 'weightlifting', 'track-sprints-jumps'])(
    "ends the %s draw-in on the hop's resting mark: same paths, colours, weights and fills",
    (sport) => {
      rememberAthleteSport(sport)
      // a fresh element each time, so React renders it again rather than bailing out
      const drawHop = () => (
        <TamaguiProvider config={config}>
          <LoadingScreen scheme="whiteboard" variant="draw-hop" delayMs={0} />
        </TamaguiProvider>
      )
      const { rerender } = render(drawHop())
      // The stand-in reads animated props at render. The first render is the
      // draw-in's first frame: nothing on the page yet.
      const first = paths().map(looks)
      const visible = first.filter(
        (p) =>
          (p.stroke !== 'none' && p.strokeOpacity > 0) ||
          (p.fill !== 'none' && (p.fillOpacity ?? 0) > 0)
      )
      expect(visible).toEqual([])
      // The effect has run the clocks to their end: the next render is the last draw-in frame.
      rerender(drawHop())
      const drawnIn = paths().map(looks)
      // every pen stroke is all the way in: its dash starts where the path does
      const offset = paths().filter((p) => (p.strokeDashoffset ?? 0) !== 0)
      expect(offset).toEqual([])
      rerender(
        <TamaguiProvider config={config}>
          <LoadingScreen scheme="whiteboard" variant="hop" delayMs={0} />
        </TamaguiProvider>
      )
      expect(drawnIn).toEqual(paths().map(looks))
    }
  )

  describe('in a tab that stays mounted behind the focused one', () => {
    const wait = (delayMs?: number) => (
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
      const { rerender } = render(wait())
      act(() => jest.advanceTimersByTime(LOADING_MARK_DELAY_MS * 10))
      expect(screen.queryByTestId('loading-mark', HIDDEN)).toBeNull()
      expect(announce).not.toHaveBeenCalled()
      expect(mockAnimation.repeats).toBe(0)

      mockFocused = true
      rerender(wait())
      act(() => jest.advanceTimersByTime(LOADING_MARK_DELAY_MS - 1))
      expect(announce).not.toHaveBeenCalled()
      act(() => jest.advanceTimersByTime(1))
      expect(screen.getByTestId('loading-mark', HIDDEN)).toBeTruthy()
      expect(announce.mock.calls).toEqual([['Loading…']])
      expect(mockAnimation.repeats).toBe(1)
    })

    it('drops the wait when focus leaves inside the delay', () => {
      mockFocused = true
      const { rerender } = render(wait())
      act(() => jest.advanceTimersByTime(LOADING_MARK_DELAY_MS / 2))
      mockFocused = false
      rerender(wait())
      act(() => jest.advanceTimersByTime(LOADING_MARK_DELAY_MS))
      expect(announce).not.toHaveBeenCalled()
      expect(mockAnimation.repeats).toBe(0)
    })

    it('stops the clocks when focus leaves, and moves and speaks again on return', () => {
      mockFocused = true
      const { rerender } = render(wait())
      act(() => jest.advanceTimersByTime(LOADING_MARK_DELAY_MS))
      expect(mockAnimation.repeats).toBe(1)
      const before = mockAnimation.cancels
      mockFocused = false
      rerender(wait())
      expect(mockAnimation.cancels).toBeGreaterThan(before)
      act(() => jest.advanceTimersByTime(LOADING_MARK_DELAY_MS * 10))
      expect(mockAnimation.repeats).toBe(1)
      expect(announce).toHaveBeenCalledTimes(1)
      mockFocused = true
      rerender(wait())
      expect(mockAnimation.repeats).toBe(2)
      expect(announce).toHaveBeenCalledTimes(2)
    })

    it('stays quiet and still with no delay too', () => {
      mockFocused = false
      render(wait(0))
      expect(screen.getByTestId('loading-mark', HIDDEN)).toBeTruthy()
      expect(announce).not.toHaveBeenCalled()
      expect(mockAnimation.repeats).toBe(0)
    })

    it('leaves the web live region empty', () => {
      const os = jest.replaceProperty(Platform, 'OS', 'web')
      try {
        mockFocused = false
        const { rerender } = render(wait(0))
        expect(screen.queryByText('Loading…', HIDDEN)).toBeNull()
        mockFocused = true
        rerender(wait(0))
        expect(screen.getByText('Loading…')).toBeTruthy()
      } finally {
        os.restore()
      }
    })
  })

  // Reanimated reads Reduce Motion once, at startup. An animation that follows
  // that answer is skipped for an athlete who turned the setting off since.
  it.each(LOADING_MARK_VARIANTS)(
    'starts the %s clocks when Reduce Motion turns off after startup',
    (variant) => {
      rememberAthleteSport('Soccer')
      const wait = () => (
        <TamaguiProvider config={config}>
          <LoadingScreen scheme="chalkboard" variant={variant} />
        </TamaguiProvider>
      )
      mockReduced = true
      const { rerender } = render(wait())
      act(() => jest.advanceTimersByTime(LOADING_MARK_DELAY_MS))
      expect(mockAnimation.repeats).toBe(0)
      mockReduced = false
      rerender(wait())
      expect(mockAnimation.repeats).toBe(1)
      expect(mockAnimation.followsStartup).toBe(0)
      mockReduced = true
      rerender(wait())
      expect(mockAnimation.repeats).toBe(1)
    }
  )

  it('draws the logo when Reduce Motion turns off after startup', () => {
    mockReduced = true
    const { rerender } = renderIt(<LoadingScreen scheme="chalkboard" delayMs={0} />)
    mockReduced = false
    rerender(
      <TamaguiProvider config={config}>
        <LoadingScreen scheme="chalkboard" delayMs={0} />
      </TamaguiProvider>
    )
    act(() => screen.UNSAFE_getByType(SvgImage).props.onLoad())
    expect(mockAnimation.drawings).toBe(1)
    expect(mockAnimation.followsStartup).toBe(0)
  })

  it('never shows the mark if the content arrives inside the delay', () => {
    const view = renderIt(<LoadingScreen scheme="chalkboard" />)
    act(() => jest.advanceTimersByTime(LOADING_MARK_DELAY_MS / 2))
    view.unmount()
    act(() => jest.advanceTimersByTime(LOADING_MARK_DELAY_MS))
    expect(mockAnimation.repeats).toBe(0)
  })
})

describe('InlineLoadingMark', () => {
  const mark = () => (
    <TamaguiProvider config={config}>
      <InlineLoadingMark color="#fff" ground="#000" />
    </TamaguiProvider>
  )

  it('hops from its first frame', () => {
    render(mark())
    expect(mockAnimation.repeats).toBe(1)
  })

  it.each([true, null])('starts nothing when Reduce Motion is %s', (reduced) => {
    mockReduced = reduced
    render(mark())
    expect(screen.getByTestId('loading-mark', HIDDEN)).toBeTruthy()
    expect(mockAnimation.repeats).toBe(0)
  })

  it('stops on a tab the athlete has left, and hops again on return', () => {
    mockFocused = true
    const view = render(mark())
    expect(mockAnimation.repeats).toBe(1)
    const before = mockAnimation.cancels
    mockFocused = false
    view.rerender(mark())
    expect(mockAnimation.cancels).toBeGreaterThan(before)
    expect(mockAnimation.repeats).toBe(1)
    mockFocused = true
    view.rerender(mark())
    expect(mockAnimation.repeats).toBe(2)
  })
})
