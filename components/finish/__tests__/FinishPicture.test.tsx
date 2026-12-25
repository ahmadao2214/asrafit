import React from 'react'
import { act, fireEvent, render, screen } from '@testing-library/react-native'
import * as Haptics from 'expo-haptics'
import * as Reanimated from 'react-native-reanimated'
import {
  clearMockCanvasCalls,
  mockCanvasCalls,
  recordMockCanvasCalls,
} from '../../../jest/skiaMock'
import { ChalkDust, type FinishKind } from '../../../lib/finish'
import { Stage } from '../../../lib/liveMoves/stage'
import { SCHEMES, type Scheme } from '../../../lib/sportTokens'

const mockReport = jest.fn()
jest.mock('../../../lib/sentry', () => ({
  captureBoundaryError: (...args: unknown[]) => mockReport(...args),
}))
jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn(() => Promise.resolve()),
  ImpactFeedbackStyle: { Light: 'light', Heavy: 'heavy' },
}))
const mockReduced = { value: false as boolean | null }
jest.mock('../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => mockReduced.value }))

// A full cloud, worked out for hundreds of frames a test, takes Jest over a minute
jest.mock('../../../lib/finish', () => {
  const real = jest.requireActual('../../../lib/finish')
  const withLittleChalk = (Play: new (...args: unknown[]) => object) =>
    class extends Play {
      constructor(room: unknown, _grains: number, events: unknown) {
        super(room, 60, events)
      }
    }
  return {
    ...real,
    BumpPlay: withLittleChalk(real.BumpPlay),
    DropPlay: withLittleChalk(real.DropPlay),
  }
})
const mockFocused = { value: true }
jest.mock('../../../hooks/useScreenFocused', () => ({ useScreenFocused: () => mockFocused.value }))

const mockGpu = { on: false }
const mockLoadWebGPU = jest.fn(() => (mockGpu.on ? {} : null))
jest.mock('../../exercise-figure/loadWebGPU', () => ({ loadWebGPU: () => mockLoadWebGPU() }))
type AthleteProps = { live: boolean; version: number; onShown: () => void; onFailed: () => void }
const mockAthlete = jest.fn((_props: AthleteProps) => null)
jest.mock('../../exercise-figure/LiveAthlete', () => ({
  LiveAthlete: (props: AthleteProps) => mockAthlete(props),
}))
const mockJarLoaded = jest.fn()
jest.mock('../../../lib/liveMoves/jarPlay', () => {
  mockJarLoaded()
  return jest.requireActual('../../../lib/liveMoves/jarPlay')
})

import { FinishPicture } from '../FinishPicture'

const onReady = jest.fn()
const WORDS = { left: 16, height: 150 }
const picture = (
  scheme: Scheme = 'chalkboard',
  words: typeof WORDS | null = WORDS,
  hold = false,
  kind: FinishKind = 'bump'
) => (
  <FinishPicture
    kind={kind}
    scheme={scheme}
    words={words}
    hold={hold}
    onReady={onReady}
    accessibilityLabel="Workout complete"
    testID="picture"
  />
)
const area = () => screen.getByTestId('picture', { includeHiddenElements: true })
const layOut = (width = 390, height = 760) =>
  fireEvent(area(), 'layout', { nativeEvent: { layout: { x: 0, y: 0, width, height } } })
const wait = (ms: number) => act(() => jest.advanceTimersByTime(ms))
/** Whether anything is drawn in the next stretch of time. */
const draws = (ms = 200) => {
  clearMockCanvasCalls()
  wait(ms)
  return mockCanvasCalls().length > 0
}
const touch = (name: string, x: number, y: number, timestamp = 0) =>
  fireEvent(area(), name, {
    nativeEvent: { changedTouches: [{ identifier: 1, locationX: x, locationY: y, timestamp }] },
  })
const tap = () => {
  touch('responderGrant', 195, 280)
  touch('responderRelease', 195, 280, 80)
}
const knocks = () => (Haptics.impactAsync as jest.Mock).mock.calls

describe('FinishPicture', () => {
  beforeEach(() => {
    jest.useFakeTimers()
    jest.clearAllMocks()
    mockReduced.value = false
    mockFocused.value = true
    mockGpu.on = false
    recordMockCanvasCalls(true)
  })
  afterEach(() => {
    recordMockCanvasCalls(false)
    jest.restoreAllMocks()
    jest.useRealTimers()
  })

  it.each(SCHEMES)('plays once on the %s: one knock on the hit, then no more frames', (scheme) => {
    render(picture(scheme))
    layOut()
    wait(1500)
    expect(mockCanvasCalls()).toContain('drawPicture')
    expect(mockCanvasCalls()).not.toContain('drawPoints')
    expect(onReady).not.toHaveBeenCalled()
    wait(1000)
    expect(mockCanvasCalls()).toContain('drawPoints')
    expect(knocks()).toEqual([['heavy']])
    expect(onReady).toHaveBeenCalledTimes(1)
    wait(12_000)
    expect(draws(1000)).toBe(false)
    expect(knocks()).toHaveLength(1)
  })

  it.each(['drop', 'pour'] as const)('plays the %s the same way', (kind) => {
    render(picture('chalkboard', WORDS, false, kind))
    layOut()
    expect(onReady).not.toHaveBeenCalled()
    wait(2000)
    expect(mockCanvasCalls()).toContain('drawPicture')
    // Only the bar throws chalk
    expect(mockCanvasCalls().includes('drawPoints')).toBe(kind === 'drop')
    expect(knocks()).toEqual([['heavy']])
    expect(onReady.mock.calls).toEqual([[true]])
    wait(12_000)
    expect(draws(1000)).toBe(false)
    expect(mockReport).not.toHaveBeenCalled()
  })

  it.each(['drop', 'pour'] as const)('has the %s simply there with Reduce Motion', (kind) => {
    mockReduced.value = true
    render(picture('whiteboard', WORDS, false, kind))
    layOut()
    expect(mockCanvasCalls()).toContain('drawPicture')
    expect(onReady.mock.calls).toEqual([[true]])
    expect(draws(3000)).toBe(false)
    expect(knocks()).toHaveLength(0)
  })

  it.each(['bump', 'drop', 'pour'] as const)(
    'loads nothing to draw an athlete for the %s',
    (kind) => {
      render(picture('chalkboard', WORDS, false, kind))
      layOut()
      wait(3000)
      expect(mockLoadWebGPU).not.toHaveBeenCalled()
    }
  )

  it('waits to know where the words are, so it never moves out of their way', () => {
    const view = render(picture('chalkboard', null))
    layOut()
    expect(draws(1000)).toBe(false)
    view.rerender(picture())
    expect(draws()).toBe(true)
  })

  it('bumps again on a tap, even after it came to rest', () => {
    render(picture())
    layOut()
    wait(15_000)
    tap()
    wait(1000)
    expect(knocks()).toHaveLength(2)
    expect(mockCanvasCalls()).toContain('drawPoints')
  })

  it('lets a finger wipe without bumping', () => {
    const sweep = jest.spyOn(ChalkDust.prototype, 'sweep')
    render(picture())
    layOut()
    wait(3000)
    touch('responderGrant', 195, 280)
    touch('responderMove', 240, 280, 16)
    touch('responderRelease', 240, 280, 32)
    wait(1000)
    expect(sweep).toHaveBeenCalledTimes(1)
    expect(knocks()).toHaveLength(1)
  })

  it.each([true, null])('is simply there with Reduce Motion (%s): no knock, no taps', (setting) => {
    mockReduced.value = setting
    // Until the live setting answers, the one the app started with counts
    if (setting === null) jest.spyOn(Reanimated, 'useReducedMotion').mockReturnValue(true)
    render(picture())
    layOut()
    expect(mockCanvasCalls()).toContain('drawPoints')
    expect(onReady).toHaveBeenCalledTimes(1)
    tap()
    expect(draws(3000)).toBe(false)
    expect(knocks()).toHaveLength(0)
  })

  it('stops, tells Sentry and lets the words show when it cannot draw', () => {
    jest.spyOn(ChalkDust.prototype, 'burst').mockImplementation(() => {
      throw new Error('no chalk')
    })
    render(picture())
    layOut()
    wait(3000)
    expect(onReady).toHaveBeenLastCalledWith(false)
    expect(mockReport).toHaveBeenCalledTimes(1)
    expect(mockReport.mock.calls[0][1]).toEqual({ boundary: 'finish-picture' })
    expect(draws()).toBe(false)
    tap()
    expect(draws()).toBe(false)
  })

  it('throws less chalk on a phone that takes too long over a frame', () => {
    const thin = jest.spyOn(ChalkDust.prototype, 'thin')
    render(picture())
    layOut()
    wait(2500)
    expect(thin).not.toHaveBeenCalled()
    let clock = 0
    jest.spyOn(performance, 'now').mockImplementation(() => (clock += 15))
    wait(200)
    expect(thin).toHaveBeenCalled()
  })

  it('puts up with one pause: that is no slow phone', () => {
    const thin = jest.spyOn(ChalkDust.prototype, 'thin')
    render(picture())
    layOut()
    wait(2500)
    let [clock, reads] = [0, 0]
    // One frame of 60 ms among quick ones
    jest.spyOn(performance, 'now').mockImplementation(() => (clock += ++reads === 2 ? 60 : 1))
    wait(300)
    expect(reads).toBeGreaterThan(10)
    expect(thin).not.toHaveBeenCalled()
  })

  it('stops and never knocks once the athlete is on another screen', () => {
    const view = render(picture())
    layOut()
    wait(1000)
    mockFocused.value = false
    view.rerender(picture())
    expect(draws(5000)).toBe(false)
    expect(knocks()).toHaveLength(0)
    mockFocused.value = true
    view.rerender(picture())
    wait(1500)
    expect(knocks()).toHaveLength(1)
  })

  it('waits to meet while it is held, taps or not, and bumps once it is let go', () => {
    const view = render(picture())
    layOut()
    wait(1000)
    view.rerender(picture('chalkboard', WORDS, true))
    tap()
    expect(draws(5000)).toBe(false)
    expect(knocks()).toHaveLength(0)
    view.rerender(picture())
    wait(1500)
    expect(knocks()).toHaveLength(1)
  })

  it('forgets a finger that was down when it was held, so later taps count', () => {
    const view = render(picture())
    layOut()
    wait(1000)
    touch('responderGrant', 195, 280)
    view.rerender(picture('chalkboard', WORDS, true))
    touch('responderRelease', 195, 280, 80)
    view.rerender(picture())
    wait(3000)
    const next = (name: string) =>
      fireEvent(area(), name, {
        nativeEvent: {
          changedTouches: [{ identifier: 2, locationX: 195, locationY: 280, timestamp: 0 }],
        },
      })
    next('responderGrant')
    next('responderRelease')
    wait(1000)
    expect(knocks()).toHaveLength(2)
  })

  it('lands quietly when it is held in the middle of the swing', () => {
    const view = render(picture())
    layOut()
    wait(1850)
    expect(onReady).not.toHaveBeenCalled()
    view.rerender(picture('chalkboard', WORDS, true))
    wait(1000)
    expect(onReady).toHaveBeenCalledTimes(1)
    expect(knocks()).toHaveLength(0)
  })

  // Halfway down, and with the cooler tipping
  it.each(['drop', 'pour'] as const)('puts the %s off until its hit, then starts over', (kind) => {
    const view = render(picture('chalkboard', WORDS, false, kind))
    layOut()
    wait(700)
    clearMockCanvasCalls()
    view.rerender(picture('chalkboard', WORDS, true, kind))
    // Nothing of it is left on screen, and nothing more comes
    expect(mockCanvasCalls()).not.toContain('drawPicture')
    expect(draws(5000)).toBe(false)
    expect([knocks().length, onReady.mock.calls.length]).toEqual([0, 0])
    view.rerender(picture('chalkboard', WORDS, false, kind))
    wait(2000)
    expect([knocks().length, onReady.mock.calls.length]).toEqual([1, 1])
  })

  it('fills the drink up as fast on a phone that draws nine frames a second', () => {
    jest
      .spyOn(globalThis, 'requestAnimationFrame')
      .mockImplementation((draw) => Number(setTimeout(() => draw(Date.now()), 110)))
    render(picture('chalkboard', WORDS, false, 'pour'))
    layOut()
    wait(2100)
    expect(onReady.mock.calls).toEqual([[true]])
  })

  it('waits for room to play in', () => {
    render(picture('chalkboard', WORDS, false, 'drop'))
    layOut(0, 0)
    expect(draws(3000)).toBe(false)
    layOut()
    wait(2000)
    expect(knocks()).toHaveLength(1)
  })

  it('takes on another color scheme while it is held', () => {
    const view = render(picture('chalkboard', WORDS))
    layOut()
    wait(1000)
    view.rerender(picture('chalkboard', WORDS, true))
    clearMockCanvasCalls()
    view.rerender(picture('whiteboard', WORDS, true))
    expect(mockCanvasCalls()).toContain('drawPicture')
    expect(draws()).toBe(false)
  })

  it('lets chalk already in the air settle while it is held, but bumps no more', () => {
    const view = render(picture())
    layOut()
    wait(2500)
    view.rerender(picture('chalkboard', WORDS, true))
    expect(draws()).toBe(true)
    tap()
    wait(1000)
    expect(onReady).toHaveBeenCalledTimes(1)
    view.rerender(picture())
    tap()
    wait(1000)
    expect(onReady).toHaveBeenCalledTimes(2)
  })

  it('comes to rest after the phone switches to another color scheme', () => {
    const view = render(picture())
    layOut()
    wait(3000)
    view.rerender(picture('whiteboard'))
    wait(12_000)
    expect(draws(1000)).toBe(false)
  })

  it('does not wait longer on a phone that draws nine frames a second', () => {
    jest
      .spyOn(globalThis, 'requestAnimationFrame')
      .mockImplementation((draw) => Number(setTimeout(() => draw(Date.now()), 110)))
    render(picture())
    layOut()
    wait(3600)
    expect(knocks()).toHaveLength(1)
  })

  it('asks for no more frames once it is gone', () => {
    const view = render(picture())
    layOut()
    expect(draws()).toBe(true)
    view.unmount()
    expect(draws()).toBe(false)
  })

  describe('the jar', () => {
    const jar = (hold = false) => picture('chalkboard', WORDS, hold, 'jar')
    const athlete = () => mockAthlete.mock.lastCall![0]
    let fire: jest.SpyInstance
    beforeEach(() => {
      mockGpu.on = true
      // Hundreds of frames of real fire take a minute here; one test keeps it
      fire = jest.spyOn(Stage.prototype, 'draw').mockImplementation((pen) => {
        pen.beginPath()
        pen.fill()
      })
    })

    it('waits for the athlete, opens once with one knock, and comes to rest', () => {
      render(jar())
      layOut()
      wait(1500)
      expect(onReady).not.toHaveBeenCalled()
      act(() => athlete().onShown())
      wait(2000)
      expect([knocks().length, onReady.mock.calls.length]).toEqual([0, 0])
      expect(athlete().live).toBe(true)
      wait(1500)
      expect([knocks().length, onReady.mock.calls.length]).toEqual([1, 1])
      wait(12_000)
      expect(draws(1000)).toBe(false)
      expect(athlete().live).toBe(false)
    })

    it.each([false, true])('has no fire before the athlete is there (still: %s)', (still) => {
      mockReduced.value = still
      render(jar())
      layOut()
      wait(1500)
      // Counted: a failure that prints the calls prints the whole stage
      expect(fire.mock.calls.length).toBe(0)
      act(() => athlete().onShown())
      expect(fire.mock.calls.length).toBeGreaterThan(0)
    })

    it('answers a finger after it came to rest', () => {
      render(jar())
      layOut()
      act(() => athlete().onShown())
      wait(15_000)
      tap()
      expect(draws()).toBe(true)
      expect(athlete().live).toBe(true)
      wait(1000)
      expect(knocks()).toContainEqual(['light'])
    })

    it.each(['has no way to draw them', 'fails to', 'never answers'])(
      'is the Bump where the phone %s',
      (how) => {
        mockGpu.on = how !== 'has no way to draw them'
        render(jar())
        layOut()
        if (how === 'fails to') act(() => athlete().onFailed())
        if (how === 'never answers') wait(2500)
        wait(2500)
        expect(mockCanvasCalls()).toContain('drawPoints')
        expect([knocks().length, onReady.mock.calls.length]).toEqual([1, 1])
      }
    )

    it('is simply open with Reduce Motion: no knock, no taps', () => {
      fire.mockRestore()
      mockReduced.value = true
      render(jar())
      layOut()
      expect(onReady.mock.calls).toEqual([[true]])
      act(() => athlete().onShown())
      tap()
      expect(draws(3000)).toBe(false)
      expect(athlete().live).toBe(false)
      expect(knocks()).toHaveLength(0)
    })

    it('waits while it is held, and opens once it is let go', () => {
      const view = render(jar())
      layOut()
      act(() => athlete().onShown())
      wait(1500)
      view.rerender(jar(true))
      expect(draws(5000)).toBe(false)
      expect(athlete().live).toBe(false)
      expect(knocks()).toHaveLength(0)
      view.rerender(jar())
      wait(3500)
      expect(knocks()).toHaveLength(1)
    })
  })
})

it('loads the jar only for who gets it', () => {
  mockGpu.on = true
  jest.isolateModules(() => {
    mockJarLoaded.mockClear()
    const { FinishPicture: Fresh } =
      require('../FinishPicture') as typeof import('../FinishPicture')
    expect(Fresh).toBeDefined()
    expect(mockJarLoaded).not.toHaveBeenCalled()
  })
})
