import React from 'react'
import { act, fireEvent, render, screen } from '@testing-library/react-native'
import * as Haptics from 'expo-haptics'
import * as Reanimated from 'react-native-reanimated'
import {
  clearMockCanvasCalls,
  mockCanvasCalls,
  recordMockCanvasCalls,
} from '../../../jest/skiaMock'
import { ChalkDust } from '../../../lib/bump'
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
jest.mock('../../../lib/bump', () => {
  const real = jest.requireActual('../../../lib/bump')
  return {
    ...real,
    BumpPlay: class extends real.BumpPlay {
      constructor(room: unknown, _grains: number, onHit: () => void) {
        super(room, 60, onHit)
      }
    },
  }
})
const mockFocused = { value: true }
jest.mock('../../../hooks/useScreenFocused', () => ({ useScreenFocused: () => mockFocused.value }))

import { Bump } from '../Bump'

const onMet = jest.fn()
const WORDS = { left: 16, height: 150 }
const bump = (scheme: Scheme = 'chalkboard', words: typeof WORDS | null = WORDS, hold = false) => (
  <Bump
    scheme={scheme}
    words={words}
    hold={hold}
    onMet={onMet}
    accessibilityLabel="Workout complete"
    testID="bump"
  />
)
const area = () => screen.getByTestId('bump', { includeHiddenElements: true })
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

describe('Bump', () => {
  beforeEach(() => {
    jest.useFakeTimers()
    jest.clearAllMocks()
    mockReduced.value = false
    mockFocused.value = true
    recordMockCanvasCalls(true)
  })
  afterEach(() => {
    recordMockCanvasCalls(false)
    jest.restoreAllMocks()
    jest.useRealTimers()
  })

  it.each(SCHEMES)('plays once on the %s: one knock on the hit, then no more frames', (scheme) => {
    render(bump(scheme))
    layOut()
    wait(1500)
    expect(mockCanvasCalls()).toContain('drawPicture')
    expect(mockCanvasCalls()).not.toContain('drawPoints')
    expect(onMet).not.toHaveBeenCalled()
    wait(1000)
    expect(mockCanvasCalls()).toContain('drawPoints')
    expect(knocks()).toEqual([['heavy']])
    expect(onMet).toHaveBeenCalledTimes(1)
    wait(12_000)
    expect(draws(1000)).toBe(false)
    expect(knocks()).toHaveLength(1)
  })

  it('waits to know where the words are, so it never moves out of their way', () => {
    const view = render(bump('chalkboard', null))
    layOut()
    expect(draws(1000)).toBe(false)
    view.rerender(bump())
    expect(draws()).toBe(true)
  })

  it('bumps again on a tap, even after it came to rest', () => {
    render(bump())
    layOut()
    wait(15_000)
    tap()
    wait(1000)
    expect(knocks()).toHaveLength(2)
    expect(mockCanvasCalls()).toContain('drawPoints')
  })

  it('lets a finger wipe without bumping', () => {
    const sweep = jest.spyOn(ChalkDust.prototype, 'sweep')
    render(bump())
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
    render(bump())
    layOut()
    expect(mockCanvasCalls()).toContain('drawPoints')
    expect(onMet).toHaveBeenCalledTimes(1)
    tap()
    expect(draws(3000)).toBe(false)
    expect(knocks()).toHaveLength(0)
  })

  it('stops, tells Sentry and lets the words show when it cannot draw', () => {
    jest.spyOn(ChalkDust.prototype, 'burst').mockImplementation(() => {
      throw new Error('no chalk')
    })
    render(bump())
    layOut()
    wait(3000)
    expect(onMet).toHaveBeenCalled()
    expect(mockReport).toHaveBeenCalledTimes(1)
    expect(mockReport.mock.calls[0][1]).toEqual({ boundary: 'finish-bump' })
    expect(draws()).toBe(false)
    tap()
    expect(draws()).toBe(false)
  })

  it('throws less chalk on a phone that takes too long over a frame', () => {
    const thin = jest.spyOn(ChalkDust.prototype, 'thin')
    render(bump())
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
    render(bump())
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
    const view = render(bump())
    layOut()
    wait(1000)
    mockFocused.value = false
    view.rerender(bump())
    expect(draws(5000)).toBe(false)
    expect(knocks()).toHaveLength(0)
    mockFocused.value = true
    view.rerender(bump())
    wait(1500)
    expect(knocks()).toHaveLength(1)
  })

  it('waits to meet while it is held, taps or not, and bumps once it is let go', () => {
    const view = render(bump())
    layOut()
    wait(1000)
    view.rerender(bump('chalkboard', WORDS, true))
    tap()
    expect(draws(5000)).toBe(false)
    expect(knocks()).toHaveLength(0)
    view.rerender(bump())
    wait(1500)
    expect(knocks()).toHaveLength(1)
  })

  it('forgets a finger that was down when it was held, so later taps count', () => {
    const view = render(bump())
    layOut()
    wait(1000)
    touch('responderGrant', 195, 280)
    view.rerender(bump('chalkboard', WORDS, true))
    touch('responderRelease', 195, 280, 80)
    view.rerender(bump())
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
    const view = render(bump())
    layOut()
    wait(1850)
    expect(onMet).not.toHaveBeenCalled()
    view.rerender(bump('chalkboard', WORDS, true))
    wait(1000)
    expect(onMet).toHaveBeenCalledTimes(1)
    expect(knocks()).toHaveLength(0)
  })

  it('takes on another color scheme while it is held', () => {
    const view = render(bump('chalkboard', WORDS))
    layOut()
    wait(1000)
    view.rerender(bump('chalkboard', WORDS, true))
    clearMockCanvasCalls()
    view.rerender(bump('whiteboard', WORDS, true))
    expect(mockCanvasCalls()).toContain('drawPicture')
    expect(draws()).toBe(false)
  })

  it('lets chalk already in the air settle while it is held, but bumps no more', () => {
    const view = render(bump())
    layOut()
    wait(2500)
    view.rerender(bump('chalkboard', WORDS, true))
    expect(draws()).toBe(true)
    tap()
    wait(1000)
    expect(onMet).toHaveBeenCalledTimes(1)
    view.rerender(bump())
    tap()
    wait(1000)
    expect(onMet).toHaveBeenCalledTimes(2)
  })

  it('comes to rest after the phone switches to another color scheme', () => {
    const view = render(bump())
    layOut()
    wait(3000)
    view.rerender(bump('whiteboard'))
    wait(12_000)
    expect(draws(1000)).toBe(false)
  })

  it('does not wait longer on a phone that draws nine frames a second', () => {
    jest
      .spyOn(globalThis, 'requestAnimationFrame')
      .mockImplementation((draw) => Number(setTimeout(() => draw(Date.now()), 110)))
    render(bump())
    layOut()
    wait(3600)
    expect(knocks()).toHaveLength(1)
  })

  it('asks for no more frames once it is gone', () => {
    const view = render(bump())
    layOut()
    expect(draws()).toBe(true)
    view.unmount()
    expect(draws()).toBe(false)
  })
})
