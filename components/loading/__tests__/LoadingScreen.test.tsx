import React from 'react'
import { act, render, screen } from '@testing-library/react-native'
import { AccessibilityInfo, Platform } from 'react-native'
import { Path } from 'react-native-svg'
import { TamaguiProvider } from 'tamagui'
import config from '../../../tamagui.config'
import {
  DRAW_IN_MS,
  LOADING_MARK_DELAY_MS,
  LOADING_MARK_VARIANTS,
  NEUTRAL_MARK,
  rememberAthleteSport,
} from '../../../lib/loadingMark'
import { SPORT_MARKS } from '../../../lib/sportMarks'
import { sportTheme } from '../../../lib/sportTokens'
import { LoadingScreen } from '../LoadingScreen'
import { FirstRunLoading } from '../../screens/onboarding/FirstRunLoading'

// the mark is hidden from screen readers, so queries must ask for hidden elements
const HIDDEN = { includeHiddenElements: true }

const mockAnimation = {
  repeats: 0,
  cancels: 0,
  delays: [] as number[],
}

jest.mock('react-native-reanimated', () => {
  const actual = jest.requireActual('../../../jest/reanimatedMock')
  return {
    __esModule: true,
    ...actual,
    withRepeat: <T,>(to: T) => {
      mockAnimation.repeats += 1
      return to
    },
    cancelAnimation: () => {
      mockAnimation.cancels += 1
    },
    withDelay: <T,>(ms: number, to: T) => {
      mockAnimation.delays.push(ms)
      return to
    },
  }
})

let mockReduced: boolean | null = false
jest.mock('../../../hooks/useReducedMotion', () => ({
  useReducedMotion: () => mockReduced,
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
  mockAnimation.repeats = 0
  mockAnimation.cancels = 0
  mockAnimation.delays = []
  rememberAthleteSport(null)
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
    renderIt(<LoadingScreen scheme="whiteboard" delayMs={0} />)
    const line = screen.getByTestId('loading-mark-ground', HIDDEN)
    expect(flatStyle(line.props.style).opacity).toBeCloseTo(0.4)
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

  it('draws the neutral ball in the words while the sport is unknown', () => {
    renderIt(<LoadingScreen scheme="chalkboard" delayMs={0} />)
    const drawn = paths()
    expect(drawn.map((p) => p.d)).toEqual([NEUTRAL_MARK[0].d])
    expect(drawn[0].stroke).toBe(sportTheme('basketball', 'chalkboard').chalk.hex)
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
    expect(paths().map((p) => p.d)).toEqual([NEUTRAL_MARK[0].d])
    act(() => rememberAthleteSport('Soccer'))
    expect(paths().map((p) => p.d)).toEqual(SPORT_MARKS.soccer.map((layer) => layer.d))
  })

  it('never shows the First Run a sport remembered from an account that signed out', () => {
    rememberAthleteSport('Soccer')
    const { rerender } = renderIt(<FirstRunLoading scheme="chalkboard" />)
    act(() => jest.advanceTimersByTime(LOADING_MARK_DELAY_MS))
    expect(paths().map((p) => p.d)).toEqual([NEUTRAL_MARK[0].d])
    rerender(
      <TamaguiProvider config={config}>
        <FirstRunLoading scheme="chalkboard" sport="football" />
      </TamaguiProvider>
    )
    expect(paths().map((p) => p.d)).toEqual(SPORT_MARKS.football.map((layer) => layer.d))
  })

  it('falls back to the neutral ball for a sport the app does not know, or none at all', () => {
    rememberAthleteSport('Soccer')
    const { rerender } = renderIt(
      <LoadingScreen scheme="chalkboard" markSport="Quidditch" delayMs={0} />
    )
    expect(paths().map((p) => p.d)).toEqual([NEUTRAL_MARK[0].d])
    rerender(
      <TamaguiProvider config={config}>
        <LoadingScreen scheme="chalkboard" markSport={null} delayMs={0} />
      </TamaguiProvider>
    )
    expect(paths().map((p) => p.d)).toEqual([NEUTRAL_MARK[0].d])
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

  it('treats a Reduce Motion answer still on its way as reduced: nothing starts moving', () => {
    mockReduced = null
    renderIt(<LoadingScreen scheme="chalkboard" delayMs={0} />)
    expect(mockAnimation.repeats).toBe(0)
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

  it('never shows the mark if the content arrives inside the delay', () => {
    const view = renderIt(<LoadingScreen scheme="chalkboard" />)
    act(() => jest.advanceTimersByTime(LOADING_MARK_DELAY_MS / 2))
    view.unmount()
    act(() => jest.advanceTimersByTime(LOADING_MARK_DELAY_MS))
    expect(mockAnimation.repeats).toBe(0)
  })
})
