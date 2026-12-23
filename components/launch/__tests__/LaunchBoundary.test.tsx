import { useContext, useLayoutEffect } from 'react'
import {
  AccessibilityInfo,
  AppState,
  Dimensions,
  Image,
  Platform,
  Text,
  View,
  type HostInstance,
} from 'react-native'
import { Image as SvgImage } from 'react-native-svg'
import { withTiming } from 'react-native-reanimated'
import { act, render } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../../tamagui.config'
import { LOADING_MARK_DELAY_MS, resetLoadingMarkHandover } from '../../../lib/loadingMark'
import { LaunchBoundary } from '../LaunchBoundary'
import { LaunchArt, LAUNCH_EXIT_MS, exitFrame, markCenter } from '../LaunchArt'
import { drawnFraction } from '../SplashMark'
import { LaunchContext, useTodayLaunch, WelcomeMarkContext } from '../LaunchContext'
import { LoadingGround } from '../LoadingGround'
import { LoadingScreen } from '../../loading'

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
}))
jest.mock('react-native-worklets', () => ({ scheduleOnRN: (fn: () => void) => fn() }))
jest.mock('react-native-reanimated', () => ({
  __esModule: true,
  ...jest.requireActual('../../../jest/reanimatedMock'),
  withTiming: jest.fn((to: number) => to),
}))
let mockSegments: string[] = []
let mockReduced: boolean | null = false
jest.mock('expo-router', () => ({ useSegments: () => mockSegments }))
jest.mock('../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => mockReduced }))
const mockMarkInteractive = jest.fn()
jest.mock('../../../lib/observeRuntime', () => ({
  markObserveInteractive: (...args: unknown[]) => mockMarkInteractive(...args),
}))

function Destination({ status }: { status: 'loading' | 'today' | 'paused' | 'signed-out' }) {
  useTodayLaunch(status)
  return <Text>{status}</Text>
}

function screen(status: 'loading' | 'today' | 'paused' | 'signed-out' = 'loading') {
  return (
    <LaunchBoundary>
      <Destination status={status} />
    </LaunchBoundary>
  )
}

const overlay = { includeHiddenElements: true }
const advance = (ms: number) =>
  act(() => {
    jest.advanceTimersByTime(ms)
  })

function completeDrawing(view: ReturnType<typeof render>) {
  act(() => view.UNSAFE_getByType(LaunchArt).props.onDrawn())
}

function completeExit(view: ReturnType<typeof render>) {
  act(() => view.UNSAFE_getByType(LaunchArt).props.onExited())
}

// Jest's AppState mock has no current state; the app reads it as a string.
const appState = Object.getOwnPropertyDescriptor(AppState, 'currentState')!
const setAppState = (value: string) =>
  Object.defineProperty(AppState, 'currentState', { value, configurable: true, writable: true })

beforeEach(() => {
  mockSegments = []
  mockReduced = false
  mockMarkInteractive.mockClear()
  setAppState('active')
  resetLoadingMarkHandover()
  jest.useFakeTimers()
})
afterEach(() => {
  Object.defineProperty(AppState, 'currentState', appState)
  jest.restoreAllMocks()
  jest.useRealTimers()
})

it('cancels mid-stroke on fast readiness without hiding Today or replaying on refresh', () => {
  const view = render(screen())
  expect(view.getByTestId('launch-art', overlay).props.pointerEvents).toBe('none')
  advance(400)
  mockSegments = ['(athlete)']
  view.rerender(screen('today'))
  expect(view.getByText('today')).toBeTruthy()
  expect(view.queryByTestId('launch-overlay', overlay)).toBeNull()
  view.rerender(screen())
  expect(view.queryByTestId('launch-overlay', overlay)).toBeNull()
})

it('shows the real workout immediately and measures the Start button for the 180 ms handoff', () => {
  const { height } = Dimensions.get('window')
  const node = {
    getBoundingClientRect: () => ({
      left: 16,
      top: height / 2 + 60,
      width: 284,
      height: 48,
      right: 300,
      bottom: height / 2 + 108,
    }),
  } as HostInstance
  function Start() {
    const finish = useContext(LaunchContext)
    useLayoutEffect(() => {
      finish?.(node)
    }, [finish])
    return <Text>Start Workout</Text>
  }
  const view = render(screen())
  advance(660)
  completeDrawing(view)
  mockSegments = ['(athlete)', 'index']
  view.rerender(
    <LaunchBoundary>
      <Start />
    </LaunchBoundary>
  )
  expect(view.getByText('Start Workout')).toBeTruthy()
  expect(view.UNSAFE_getByType(LaunchArt).props.exitTo).toEqual({
    x: 16,
    y: height / 2 + 60,
    width: 284,
    height: 48,
  })
  expect(LAUNCH_EXIT_MS).toBe(180)
  advance(200)
  expect(view.getByTestId('launch-overlay', overlay)).toBeTruthy()
  completeExit(view)
  expect(view.queryByTestId('launch-overlay', overlay)).toBeNull()
})

it('uses Daybreak alone on a rest day', () => {
  const view = render(screen())
  advance(885)
  completeDrawing(view)
  view.rerender(screen('today'))
  expect(view.UNSAFE_getByType(LaunchArt).props.exitTo).toBeNull()
  completeExit(view)
  expect(view.queryByTestId('launch-overlay', overlay)).toBeNull()
})

it.each(['paused', 'signed-out'] as const)('skips the exit for %s', (status) => {
  const view = render(screen())
  advance(1100)
  view.rerender(screen(status))
  expect(view.queryByTestId('launch-overlay', overlay)).toBeNull()
})

it('does not cover deep links, resumed intake steps or later visits', () => {
  mockSegments = ['(athlete)', 'workout', '[id]']
  const view = render(screen())
  expect(view.queryByTestId('launch-overlay', overlay)).toBeNull()
  mockSegments = ['(athlete)']
  view.rerender(screen())
  expect(view.queryByTestId('launch-overlay', overlay)).toBeNull()
  view.unmount()
  mockSegments = []
  const cold = render(screen())
  mockSegments = ['(first-run)', 'sport']
  cold.rerender(screen())
  expect(cold.queryByTestId('launch-overlay', overlay)).toBeNull()
})

it('hands a stalled load back to the underlying screen', () => {
  const view = render(screen())
  advance(3000)
  expect(view.queryByTestId('launch-overlay', overlay)).toBeNull()
})

describe('when sign-in outlasts the launch art', () => {
  const waiting = () => (
    <TamaguiProvider config={config}>
      <LaunchBoundary>
        <LoadingGround testID="ground" />
      </LaunchBoundary>
    </TamaguiProvider>
  )

  it.each([false, true])('carries the mark on with no blank (Reduce Motion %s)', (reduced) => {
    mockReduced = reduced
    const view = render(waiting())
    if (!reduced) completeDrawing(view)
    advance(2999)
    expect(view.getByTestId('launch-overlay', overlay)).toBeTruthy()
    expect(view.queryByTestId('loading-mark', overlay)).toBeNull()
    advance(1)
    expect(view.queryByTestId('launch-overlay', overlay)).toBeNull()
    expect(view.getByTestId('loading-mark', overlay)).toBeTruthy()
    expect(view.getByText('Loading…')).toBeTruthy()
  })

  it.each([false, true])(
    'says nothing under the art, then once when it lifts (Reduce Motion %s)',
    (reduced) => {
      mockReduced = reduced
      const announce = jest
        .spyOn(AccessibilityInfo, 'announceForAccessibility')
        .mockImplementation(() => {})
      announce.mockClear()
      const app = (screens: React.ReactNode) => (
        <TamaguiProvider config={config}>
          <LaunchBoundary>{screens}</LaunchBoundary>
        </TamaguiProvider>
      )
      const view = render(app(null))
      if (!reduced) completeDrawing(view)
      // Signed in: Today's own wait mounts under the finished art
      mockSegments = ['(athlete)']
      view.rerender(app(<LoadingScreen scheme="chalkboard" message="Loading your workout…" />))
      advance(2999)
      expect(announce).not.toHaveBeenCalled()
      advance(1)
      expect(announce.mock.calls).toEqual([['Loading your workout…']])
    }
  )

  it('waits out the delay after art that never drew', () => {
    const view = render(waiting())
    advance(3000)
    expect(view.queryByTestId('loading-mark', overlay)).toBeNull()
    advance(LOADING_MARK_DELAY_MS)
    expect(view.getByTestId('loading-mark', overlay)).toBeTruthy()
  })
})

it('leaves the mark still under Reduce Motion and cancels on a preference change', () => {
  mockReduced = true
  const view = render(screen())
  expect(view.UNSAFE_getByType(Image)).toBeTruthy()
  expect(view.queryByTestId('launch-art', overlay)).toBeNull()
  advance(800)
  view.rerender(screen('today'))
  expect(view.queryByTestId('launch-overlay', overlay)).toBeNull()
  view.unmount()
  mockReduced = false
  const cold = render(screen())
  mockReduced = true
  cold.rerender(screen())
  expect(cold.queryByTestId('launch-overlay', overlay)).toBeNull()
})

it('drops the drawing on backgrounding and never restarts on resume', () => {
  const listener = jest.spyOn(AppState, 'addEventListener')
  const view = render(screen())
  const change = listener.mock.calls.filter(([event]) => event === 'change').at(-1)![1] as (
    state: string
  ) => void
  act(() => change('background'))
  act(() => change('active'))
  expect(view.queryByTestId('launch-overlay', overlay)).toBeNull()
})

it('keeps the approved chalk pace and reaches the measured edge at the end', () => {
  for (const u of [0, 0.15, 0.45, 0.65, 0.94, 1]) {
    expect(drawnFraction(u + 0.067 * Math.sin(2 * Math.PI * u))).toBeCloseTo(u, 5)
  }
  const target = { x: 20, y: 589, width: 350, height: 48 }
  expect(exitFrame(0, 390, markCenter(844), target)).toMatchObject({ y: 259.5, downY: 291 })
  expect(exitFrame(1, 390, markCenter(844), target)).toMatchObject({
    downY: 589,
    veil: 0,
    trail: 0,
    topAlpha: 0,
    downAlpha: 0,
  })
})

it('exits from the rendered center when Today is ready before the mark has shifted', () => {
  jest.spyOn(Dimensions, 'get').mockReturnValue({ width: 390, height: 844, scale: 1, fontScale: 1 })
  const target = { x: 20, y: 589, width: 350, height: 48 }
  const props = { presented: true, onDrawn: jest.fn(), onExited: jest.fn(), welcomeMark: null }
  const view = render(<LaunchArt {...props} today={false} />)
  view.rerender(<LaunchArt {...props} today exitTo={target} />)
  const center = view
    .UNSAFE_getAllByType(View)
    .find((node) => node.props.style?.[0]?.justifyContent === 'center')
  expect(center?.props.style[1].transform).toContainEqual({ translateY: 0 })
  expect(exitFrame(0, 390, 422, target)).toMatchObject({ y: 381.5, downY: 413 })
  expect(exitFrame(0, 390, 361, target)).toMatchObject({ y: 320.5, downY: 352 })
  expect(exitFrame(1, 390, 361, target).downY).toBe(target.y)
})

it.each([0, -61])(
  'skips the handoff before paint when Start overlaps the mark at offset %i',
  (offset) => {
    jest
      .spyOn(Dimensions, 'get')
      .mockReturnValue({ width: 390, height: 844, scale: 1, fontScale: 1 })
    const target = { x: 16, y: 386, width: 358, height: 48 }
    const props = { presented: true, onDrawn: jest.fn(), onExited: jest.fn(), welcomeMark: null }
    // Freeze the move toward Today at the center or halfway to its destination.
    jest.mocked(withTiming).mockReturnValueOnce(offset)
    const view = render(<LaunchArt {...props} today />)
    expect(props.onExited).not.toHaveBeenCalled()
    view.rerender(<LaunchArt {...props} today exitTo={target} />)
    expect(props.onExited).toHaveBeenCalledTimes(1)
  }
)

it('hands off only after the workout query settles, then leaves later updates alone', () => {
  function Pending({ pending }: { pending: boolean }) {
    const { waitingForStart } = useTodayLaunch('today', pending)
    return <Text>{waitingForStart ? 'Loading' : 'Workout'}</Text>
  }
  const frame = (pending: boolean) => (
    <LaunchBoundary>
      <Pending pending={pending} />
    </LaunchBoundary>
  )
  const view = render(frame(true))
  advance(660)
  completeDrawing(view)
  expect(view.getByText('Loading')).toBeTruthy()
  expect(view.UNSAFE_getByType(LaunchArt).props.exitTo).toBeUndefined()
  view.rerender(frame(false))
  expect(view.getByText('Workout')).toBeTruthy()
  completeExit(view)
  view.rerender(frame(true))
  expect(view.getByText('Workout')).toBeTruthy()
})

it('skips Handoff when the tab bar clips the bottom of Start', () => {
  const node = {
    getBoundingClientRect: () => ({
      left: 16,
      top: 386,
      width: 284,
      height: 48,
      right: 300,
      bottom: 434,
    }),
    parentElement: {
      getScrollResponder: () => null,
      scrollTo: () => {},
      getBoundingClientRect: () => ({ top: 0, bottom: 420 }),
    },
  } as unknown as HostInstance
  function Clipped() {
    const finish = useContext(LaunchContext)
    useLayoutEffect(() => finish?.(node), [finish])
    return null
  }
  const view = render(screen())
  advance(700)
  completeDrawing(view)
  view.rerender(
    <LaunchBoundary>
      <Clipped />
    </LaunchBoundary>
  )
  expect(view.UNSAFE_getByType(LaunchArt).props.exitTo).toBeNull()
})

it('starts on an empty ground and can finish drawing while fonts load', () => {
  const hideNative = jest.fn()
  const view = render(<LaunchBoundary hideNative={hideNative}>{null}</LaunchBoundary>)
  const art = view.UNSAFE_getByType(LaunchArt)
  expect(hideNative).toHaveBeenCalledTimes(1)
  expect(art.props.presented).toBe(true)
  expect(view.UNSAFE_queryAllByType(Image)).toHaveLength(0)
  completeDrawing(view)
  advance(3100)
  view.rerender(
    <LaunchBoundary hideNative={hideNative}>
      <Destination status="loading" />
    </LaunchBoundary>
  )
  expect(view.UNSAFE_getByType(LaunchArt)).toBe(art)
  expect(hideNative).toHaveBeenCalledTimes(1)
  advance(3000)
  expect(view.queryByTestId('launch-overlay', overlay)).toBeNull()
})

it('never flashes a still image before the motion preference resolves', () => {
  mockReduced = null
  const view = render(screen())
  expect(view.UNSAFE_queryAllByType(Image)).toHaveLength(0)
  expect(view.queryByTestId('launch-art', overlay)).toBeNull()
  mockReduced = false
  view.rerender(screen())
  expect(view.getByTestId('launch-art', overlay)).toBeTruthy()
})

it.each(['ios', 'web', 'android'] as const)('starts the draw once on %s', (os) => {
  jest.replaceProperty(Platform, 'OS', os)
  const timing = jest.mocked(withTiming)
  timing.mockClear()
  const view = render(screen())
  // Android's memory cache can paint the asset without dispatching onLoad.
  expect(timing).toHaveBeenCalledTimes(os === 'android' ? 1 : 0)
  const ink = view.UNSAFE_getAllByType(SvgImage)[0]
  act(() => ink.props.onLoad())
  expect(timing).toHaveBeenCalledTimes(1)
  expect(timing.mock.calls[0][0]).toBe(660)
})

it('starts once after web decode even if the SVG load event was missed', async () => {
  jest.replaceProperty(Platform, 'OS', 'web')
  const timing = jest.mocked(withTiming)
  timing.mockClear()
  const bitmap = { decode: jest.fn(async () => {}) }
  const querySelector = jest.fn(() => bitmap)
  const priorDocument = Object.getOwnPropertyDescriptor(globalThis, 'document')
  try {
    Object.defineProperty(globalThis, 'document', { configurable: true, value: { querySelector } })
    const view = render(screen())
    const ink = view.UNSAFE_getAllByType(SvgImage)[0]
    expect(querySelector).toHaveBeenCalledWith('#' + ink.props.id)
    expect(bitmap.decode).toHaveBeenCalledTimes(1)
    expect(timing).not.toHaveBeenCalled()
    await act(async () => {})
    expect(timing).toHaveBeenCalledTimes(1)
    act(() => ink.props.onLoad())
    expect(timing).toHaveBeenCalledTimes(1)
  } finally {
    if (priorDocument) Object.defineProperty(globalThis, 'document', priorDocument)
    else Reflect.deleteProperty(globalThis, 'document')
  }
})

it('keeps drawing through the cold welcome redirect, then lands on its measured mark', () => {
  function Welcome() {
    const register = useContext(WelcomeMarkContext)
    useLayoutEffect(() => {
      register?.({
        getBoundingClientRect: () => ({ left: 139, top: 330, width: 112, height: 112 }),
      } as HostInstance)
    }, [register])
    return <Text>Choose your sport</Text>
  }
  const hideNative = jest.fn()
  const view = render(
    <LaunchBoundary laidOut={false} hideNative={hideNative}>
      <Text>Loading</Text>
    </LaunchBoundary>
  )
  const art = view.UNSAFE_getByType(LaunchArt)
  expect(art.props.presented).toBe(false)
  advance(3100)
  mockSegments = ['(first-run)', 'index']
  view.rerender(
    <LaunchBoundary laidOut hideNative={hideNative}>
      <Welcome />
    </LaunchBoundary>
  )
  expect(view.UNSAFE_getByType(LaunchArt)).toBe(art)
  expect(hideNative).toHaveBeenCalledTimes(1)
  expect(art.props.presented).toBe(true)
  advance(2950)
  expect(art.props.welcomeMark).toBeNull()
  completeDrawing(view)
  expect(art.props.welcomeMark).toEqual({ x: 139, y: 330, width: 112, height: 112 })
  advance(250)
  expect(view.getByTestId('launch-overlay', overlay)).toBeTruthy()
  completeExit(view)
  expect(view.queryByTestId('launch-overlay', overlay)).toBeNull()
  expect(view.getByText('Choose your sport')).toBeTruthy()
})

it('keeps the still until the Welcome logo loads with Reduce Motion', () => {
  function Welcome({ loaded }: { loaded: boolean }) {
    const register = useContext(WelcomeMarkContext)
    useLayoutEffect(() => {
      if (loaded)
        register?.({
          getBoundingClientRect: () => ({ left: 139, top: 330, width: 112, height: 112 }),
        } as HostInstance)
    }, [register, loaded])
    return null
  }
  mockReduced = true
  const view = render(screen())
  mockSegments = ['(first-run)']
  view.rerender(
    <LaunchBoundary>
      <Welcome loaded={false} />
    </LaunchBoundary>
  )
  advance(500)
  expect(view.getByTestId('launch-overlay', overlay)).toBeTruthy()
  expect(view.queryByTestId('launch-art', overlay)).toBeNull()
  view.rerender(
    <LaunchBoundary>
      <Welcome loaded />
    </LaunchBoundary>
  )
  expect(view.queryByTestId('launch-overlay', overlay)).toBeNull()
})

it('releases a stalled exit even when its completion event never arrives', () => {
  const view = render(screen())
  completeDrawing(view)
  advance(2950)
  view.rerender(screen('today'))
  advance(180)
  expect(view.getByTestId('launch-overlay', overlay)).toBeTruthy()
  advance(820)
  expect(view.queryByTestId('launch-overlay', overlay)).toBeNull()
})

it('waits for a valid logo layout instead of dropping the stroke on a zero measurement', () => {
  function Welcome({ size }: { size: number }) {
    const register = useContext(WelcomeMarkContext)
    useLayoutEffect(() => {
      register?.({
        getBoundingClientRect: () => ({ left: 139, top: 330, width: size, height: size }),
      } as HostInstance)
    }, [register, size])
    return null
  }
  mockSegments = ['(first-run)']
  const frame = (size: number) => (
    <LaunchBoundary>
      <Welcome size={size} />
    </LaunchBoundary>
  )
  const view = render(frame(0))
  completeDrawing(view)
  advance(250)
  expect(view.UNSAFE_getByType(LaunchArt).props.welcomeMark).toBeNull()
  view.rerender(frame(112))
  expect(view.UNSAFE_getByType(LaunchArt).props.welcomeMark.width).toBe(112)
  completeExit(view)
  expect(view.queryByTestId('launch-overlay', overlay)).toBeNull()
})

it('uncovers a ready Today immediately on layout', () => {
  const hideNative = jest.fn()
  const view = render(
    <LaunchBoundary hideNative={hideNative}>
      <Destination status="today" />
    </LaunchBoundary>
  )
  expect(hideNative).toHaveBeenCalledTimes(1)
  expect(view.queryByTestId('launch-overlay', overlay)).toBeNull()
})

describe('Observe Time to Interactive', () => {
  it('marks Today interactive once its content is ready, before the overlay finishes', () => {
    const view = render(screen())
    advance(660)
    completeDrawing(view)
    expect(mockMarkInteractive).not.toHaveBeenCalled()
    mockSegments = ['(athlete)', 'index']
    view.rerender(screen('loading'))
    expect(mockMarkInteractive).not.toHaveBeenCalled()
    view.rerender(screen('today'))
    expect(mockMarkInteractive).toHaveBeenCalledWith({ params: { entry: '(athlete)' } })
    mockSegments = ['(athlete)', 'program']
    view.rerender(screen('today'))
    expect(mockMarkInteractive).toHaveBeenCalledTimes(1)
  })

  it('marks a route without the launch art interactive once its screens mount', () => {
    mockSegments = ['(athlete)', 'workout', '[id]']
    render(screen())
    expect(mockMarkInteractive).toHaveBeenCalledWith({
      params: { entry: '(athlete)/workout/[id]' },
    })
  })

  it('records nothing for a launch that went to the background', () => {
    setAppState('background')
    mockSegments = ['(athlete)', 'workout', '[id]']
    render(screen())
    expect(mockMarkInteractive).not.toHaveBeenCalled()
  })
})
