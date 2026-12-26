import React from 'react'
import { AccessibilityInfo, AppState, Platform } from 'react-native'
import { act, fireEvent, render, screen } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import { resetReducedMotionCache } from '../../../hooks/useReducedMotion'
import { hitFeedback } from '../../../lib/haptics'
import { ToyPlay } from '../../../lib/historyToys'
import { TOYS } from '../../../lib/historyToys/scenes'
import { STILL_LINE, TOY_WORDS, toyWords } from '../../../lib/historyToys/words'
import { captureBoundaryError } from '../../../lib/sentry'
import { speaker } from '../../../lib/toySound'
import config from '../../../tamagui.config'
import { HistoryEmptyScreen } from '../../screens/record/HistoryEmptyScreen'
import { HistoryToy } from '../HistoryToy'

jest.mock('react-native-reanimated', () => jest.requireActual('../../../jest/reanimatedMock'))
const mockFocus = { value: true }
jest.mock('expo-router', () => ({ useIsFocused: () => mockFocus.value }))
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
}))
jest.mock('../../../lib/haptics', () => ({ hitFeedback: jest.fn() }))
jest.mock('../../../lib/toySound', () => ({
  speaker: { touch: jest.fn(), play: jest.fn(), stop: jest.fn() },
}))
jest.mock('../../../lib/sentry', () => ({ captureBoundaryError: jest.fn() }))

// A stand-in for react-native-webgpu, with animation frames the test runs by hand
const mockFrames: ((now: number) => void)[] = []
const mockGpu = { there: true }
jest.mock('../../exercise-figure/loadWebGPU', () => {
  const ReactActual = jest.requireActual<typeof import('react')>('react')
  const { View: MockView } = jest.requireActual<typeof import('react-native')>('react-native')
  const Canvas = ReactActual.forwardRef((props: object, ref) => {
    ReactActual.useImperativeHandle(ref, () => ({
      getContext: () => ({
        canvas: {},
        configure: () => {},
        getCurrentTexture: () => ({ createView: () => ({}) }),
        present: () => {},
      }),
    }))
    return ReactActual.createElement(MockView, props)
  })
  const module = {
    Canvas,
    requestAnimationFrame: (cb: (now: number) => void) => mockFrames.push(cb),
    cancelAnimationFrame: () => mockFrames.splice(0),
  }
  return { loadWebGPU: () => (mockGpu.there ? module : null) }
})
/** Whether each scene that was made is the calm one, and which scene it is. */
const mockCalm: boolean[] = []
const mockMade: unknown[] = []
jest.mock('../../../lib/historyToys', () => {
  const actual = jest.requireActual<typeof import('../../../lib/historyToys')>(
    '../../../lib/historyToys'
  )
  class Noted extends actual.ToyPlay {
    constructor(...made: ConstructorParameters<typeof actual.ToyPlay>) {
      super(...made)
      mockMade.push(made[0])
      mockCalm.push(made[3])
    }
  }
  return { ...actual, ToyPlay: Noted }
})
const mockRenderer = { setPalette: jest.fn(), render: jest.fn(), destroy: jest.fn() }
jest.mock('../../../lib/historyToys/webgpuRenderer', () => ({
  createToyRenderer: () => () => mockRenderer,
}))

const device = {
  destroy: jest.fn(),
  lost: new Promise(() => {}),
  addEventListener: () => {},
  pushErrorScope: () => {},
  popErrorScope: async () => null,
  queue: { onSubmittedWorkDone: async () => {} },
}
const flush = () => act(async () => {})
let clock = 0
/** Runs animation frames until the scene stops asking for them. Says how many there were. */
const run = async (seconds: number, fps = 30) => {
  let frames = 0
  await act(async () => {
    for (let left = seconds; left > 0 && mockFrames.length; left -= 1 / fps) {
      clock += 1000 / fps
      frames++
      for (const frame of mockFrames.splice(0)) frame(clock)
      await Promise.resolve()
      await Promise.resolve()
    }
  })
  return frames
}

const told = { onState: jest.fn(), onHeld: jest.fn() }
const toy = (sport = 'running') => (
  <HistoryToy sport={sport} scheme="chalkboard" testID="toy" {...told} />
)
const layOut = (testID: string, height: number) =>
  fireEvent(screen.getByTestId(testID), 'layout', {
    nativeEvent: { layout: { x: 0, y: 0, width: 358, height } },
  })
const open = async (sport?: string, ui = toy(sport), testID = 'toy') => {
  const view = render(ui)
  layOut(testID, 440)
  await flush()
  await flush()
  return view
}
const openScreen = (sport: string, position?: string | null) =>
  open(
    sport,
    <TamaguiProvider config={config}>
      <HistoryEmptyScreen sport={sport} position={position} scheme="chalkboard" hostTabBar />
    </TamaguiProvider>,
    'history-empty-toy'
  )
const touch = (kind: string) =>
  fireEvent(screen.getByTestId(/toy-play$/), kind, {
    nativeEvent: {
      changedTouches: [{ identifier: 1, locationX: 125, locationY: 167, timestamp: 0 }],
    },
  })
/** A tap on the shoe box, which opens on the second. */
const tapTwice = async () => {
  for (let i = 0; i < 2; i++) {
    touch('responderGrant')
    await run(0.1)
    touch('responderRelease')
    await run(1.2)
  }
}

let reduceMotion: (on: boolean) => void
const appState = Object.getOwnPropertyDescriptor(AppState, 'currentState')!
beforeEach(() => {
  jest.clearAllMocks()
  resetReducedMotionCache()
  mockFrames.length = 0
  mockGpu.there = true
  mockFocus.value = true
  mockRenderer.render.mockReset()
  jest.spyOn(console, 'error').mockImplementation(() => {})
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false)
  jest.spyOn(AccessibilityInfo, 'addEventListener').mockImplementation(((
    _event: string,
    listener: (on: boolean) => void
  ) => {
    reduceMotion = listener
    return { remove: () => {} }
  }) as never)
  Object.defineProperty(globalThis.navigator, 'gpu', {
    configurable: true,
    value: {
      requestAdapter: async () => ({ requestDevice: async () => device }),
      getPreferredCanvasFormat: () => 'bgra8unorm',
    },
  })
})
afterEach(() => {
  jest.restoreAllMocks()
  Object.defineProperty(AppState, 'currentState', appState)
})

it('is one picture to a screen reader, named for the scene', async () => {
  await open()
  expect(screen.getByRole('image').props.accessibilityLabel).toMatch(/shoes/)
})

it.each([
  ['striking', /heavy bag/i, 'martial-arts/striking'],
  ['grappling', /octopus/i, 'martial-arts/grappling'],
  ['mixed', /hamster/i, 'martial-arts/mixed'],
  // No answer, and an id this version doesn't know
  [null, /tea table/i, 'martial-arts'],
  ['fencing', /tea table/i, 'martial-arts'],
] as const)(
  'draws and names the martial arts scene for the style: %s',
  async (position, picture, id) => {
    await openScreen('martial-arts', position)
    expect(mockMade.at(-1)).toBe(TOYS[id])
    expect(screen.getByRole('image').props.accessibilityLabel).toMatch(picture)
    expect(screen.getByTestId('history-empty-body')).toHaveTextContent(
      toyWords('martial-arts', position).opening
    )
  }
)

it('buzzes once and says so when the joke lands, and holds the page only under a finger', async () => {
  await open()
  await run(0.5)
  expect(mockRenderer.render).toHaveBeenCalled()
  touch('responderGrant')
  expect(told.onHeld).toHaveBeenLastCalledWith(true)
  touch('responderRelease')
  expect(told.onHeld).toHaveBeenLastCalledWith(false)
  told.onState.mockClear()
  await tapTwice()
  expect(told.onState.mock.calls).toEqual([['landed']])
  expect(hitFeedback).toHaveBeenCalledTimes(1)
  await run(12)
  expect(told.onState.mock.calls).toEqual([['landed'], ['waiting']])
  expect(hitFeedback).toHaveBeenCalledTimes(1)
})

it('opens in silence, and is heard only from a touch on', async () => {
  await open()
  await run(2)
  expect(speaker.touch).not.toHaveBeenCalled()
  expect(speaker.play).not.toHaveBeenCalled()
  touch('responderGrant')
  expect(speaker.touch).toHaveBeenCalledTimes(1)
  touch('responderRelease')
  // A browser lets a page start its sound only once the finger lifts
  expect(speaker.touch).toHaveBeenCalledTimes(2)
  await tapTwice()
  expect(speaker.play).toHaveBeenCalled()
})

it.each(['another screen', 'the background', 'leaving'])(
  'goes silent at once for %s, with a finger still on it',
  async (where) => {
    let change = () => {}
    const listening = jest.spyOn(AppState, 'addEventListener').mockImplementation(((
      _event: string,
      listener: () => void
    ) => {
      change = listener
      return { remove: () => {} }
    }) as never)
    const view = await open()
    expect(listening).toHaveBeenCalled()
    await run(0.2)
    touch('responderGrant')
    await run(0.1)
    jest.mocked(speaker.stop).mockClear()
    jest.mocked(speaker.play).mockClear()
    if (where === 'leaving') view.unmount()
    else if (where === 'another screen') {
      mockFocus.value = false
      view.rerender(toy())
    } else {
      Object.defineProperty(AppState, 'currentState', { value: 'background', configurable: true })
      await act(async () => change())
    }
    await flush()
    expect(speaker.stop).toHaveBeenCalled()
    await run(3)
    expect(speaker.play).not.toHaveBeenCalled()
  }
)

it('changes the line on History empty while the joke stands', async () => {
  const { opening, payoff } = TOY_WORDS.running
  await openScreen('running')
  await run(0.5)
  expect(screen.getByTestId('history-empty-body')).toHaveTextContent(opening)
  await tapTwice()
  expect(screen.getByTestId('history-empty-body')).toHaveTextContent(payoff)
  await run(12)
  expect(screen.getByTestId('history-empty-body')).toHaveTextContent(opening)
})

it.each([
  ['ios', 1],
  ['android', 0],
] as const)('says the payoff aloud on %s %i times, beside the live region', async (os, times) => {
  jest.replaceProperty(Platform, 'OS', os)
  const say = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => {})
  await openScreen('running')
  await run(0.5)
  expect(say).not.toHaveBeenCalled()
  await tapTwice()
  await run(12)
  expect(say).toHaveBeenCalledTimes(times)
  if (times) expect(say).toHaveBeenCalledWith(TOY_WORDS.running.payoff)
})

it('goes on with the same scene when the offline line takes some of its room', async () => {
  await open()
  const made = mockCalm.length
  told.onState.mockClear()
  layOut('toy', 418)
  await flush()
  await run(0.2)
  expect(mockCalm).toHaveLength(made)
  expect(told.onState).not.toHaveBeenCalled()
  expect(screen.getByTestId('toy-play')).toHaveStyle({ height: 418 })
})

it('stops drawing when nothing moves, and starts again at a touch', async () => {
  await open()
  await act(async () => reduceMotion(true))
  await flush()
  await run(30)
  expect(mockFrames).toHaveLength(0)
  touch('responderGrant')
  await flush()
  expect(mockFrames.length).toBeGreaterThan(0)
})

it('draws up to 60 frames a second while it is played with, and 30 while it waits', async () => {
  await open()
  const drawnInASecond = async () => {
    mockRenderer.render.mockClear()
    await run(1, 60)
    return mockRenderer.render.mock.calls.length
  }
  expect(await drawnInASecond()).toBe(30)
  touch('responderGrant')
  touch('responderRelease')
  expect(await drawnInASecond()).toBe(60)
  await run(12)
  expect(await drawnInASecond()).toBe(30)
})

it('comes to rest when nobody plays, is drawn again on coming back to the tab, and wakes', async () => {
  const view = await open('golf')
  await run(50)
  expect(mockFrames).toHaveLength(1)
  await run(12)
  expect(mockFrames).toHaveLength(0)
  const show = async (focused: boolean) => {
    mockRenderer.render.mockClear()
    mockFocus.value = focused
    view.rerender(toy('golf'))
    await flush()
  }
  await show(false)
  expect(mockRenderer.render).not.toHaveBeenCalled()
  await show(true)
  expect(mockRenderer.render).toHaveBeenCalledTimes(1)
  expect(mockFrames).toHaveLength(0)
  touch('responderGrant')
  touch('responderRelease')
  await flush()
  mockRenderer.render.mockClear()
  await run(1)
  expect(mockRenderer.render.mock.calls.length).toBeGreaterThan(20)
})

it('stops drawing on another screen, and lets go of the page', async () => {
  const view = await open()
  await run(0.2)
  touch('responderGrant')
  mockFocus.value = false
  view.rerender(toy())
  await flush()
  expect(told.onHeld).toHaveBeenLastCalledWith(false)
  mockRenderer.render.mockClear()
  await run(1)
  expect(mockRenderer.render).not.toHaveBeenCalled()
})

it('follows Reduce Motion as it is switched', async () => {
  await open()
  expect(mockCalm.at(-1)).toBe(false)
  await act(async () => reduceMotion(true))
  expect(mockCalm.at(-1)).toBe(true)
  await act(async () => reduceMotion(false))
  expect(mockCalm.at(-1)).toBe(false)
})

it('shows the sport’s still mark where nothing can draw a scene', async () => {
  mockGpu.there = false
  await openScreen('soccer')
  expect(screen.getByTestId('history-empty-toy-still')).toBeTruthy()
  expect(screen.queryByTestId('history-empty-toy-play')).toBeNull()
  // The scene's joke would mean nothing beside it
  expect(screen.getByTestId('history-empty-body')).toHaveTextContent(STILL_LINE)
  expect(screen.queryByRole('image')).toBeNull()
})

it('shows the still mark, and reports it, when drawing fails', async () => {
  mockRenderer.render.mockImplementation(() => {
    throw new Error('GPU went away')
  })
  await open()
  await run(0.2)
  expect(screen.getByTestId('toy-still')).toBeTruthy()
  expect(captureBoundaryError).toHaveBeenCalledWith(
    expect.objectContaining({ message: 'GPU went away' }),
    { boundary: 'history-toy' }
  )
})

it('shows the still mark, not a crash, when a touch breaks a scene', async () => {
  jest.spyOn(ToyPlay.prototype, 'down').mockImplementation(() => {
    throw new Error('broken scene')
  })
  await open()
  await run(0.2)
  touch('responderGrant')
  await flush()
  expect(screen.getByTestId('toy-still')).toBeTruthy()
})

it('lets go of the GPU and the page when it leaves', async () => {
  const view = await open()
  await run(0.2)
  touch('responderGrant')
  view.unmount()
  expect(mockRenderer.destroy).toHaveBeenCalledTimes(1)
  expect(device.destroy).toHaveBeenCalledTimes(1)
  expect(told.onHeld).toHaveBeenLastCalledWith(false)
})
