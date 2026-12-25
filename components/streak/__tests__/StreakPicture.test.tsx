import React from 'react'
import { StyleSheet, View, type HostInstance } from 'react-native'
import { act, fireEvent, render, screen } from '@testing-library/react-native'
import {
  clearMockCanvasCalls,
  mockCanvasCalls,
  recordMockCanvasCalls,
} from '../../../jest/skiaMock'
import type { Streak } from '../../../lib/streak'

const mockReport = jest.fn()
jest.mock('../../../lib/sentry', () => ({
  captureBoundaryError: (...args: unknown[]) => mockReport(...args),
}))
const mockReduced = { value: false as boolean | null }
jest.mock('../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => mockReduced.value }))
const mockFocused = { value: true }
jest.mock('../../../hooks/useScreenFocused', () => ({ useScreenFocused: () => mockFocused.value }))
const mockGpu = { on: false }
jest.mock('../../exercise-figure/loadWebGPU', () => ({
  loadWebGPU: () => (mockGpu.on ? {} : null),
}))
const mockAthlete = jest.fn((_props: { live: boolean; onSettled: () => void }) => null)
jest.mock('../StreakAthlete', () => ({
  StreakAthlete: (props: { live: boolean; onSettled: () => void }) => mockAthlete(props),
}))
const mockHit = jest.fn()
const mockTick = jest.fn()
jest.mock('../../../lib/haptics', () => ({
  hitFeedback: () => mockHit(),
  selectionFeedback: () => mockTick(),
}))

import { StreakPicture } from '../StreakPicture'
import type { ToyRoom } from '../useToy'

const STREAK: Streak = { weeks: 6, fire: 'burning', thisWeek: { trained: 2, toKeep: 2 } }
const onGrow = jest.fn()
const picture = (props: Partial<React.ComponentProps<typeof StreakPicture>> = {}) => (
  <StreakPicture
    streak={STREAK}
    sport="basketball"
    scheme="chalkboard"
    athlete="standard"
    ground="#110c08"
    width={390}
    height={300}
    onGrow={onGrow}
    {...props}
  />
)
const wait = (ms: number) => act(() => jest.advanceTimersByTime(ms))
/** Whether anything is drawn in the next stretch of time. */
const draws = (ms = 200) => {
  clearMockCanvasCalls()
  wait(ms)
  return mockCanvasCalls().length > 0
}
/** Waits until nothing is drawn any more, or as long as any play may last. */
const rest = () => {
  for (let i = 0; i < 28 && draws(500); i++);
}

/** The longest step the picture takes at once: every frame costs a real drawing. */
const FRAME_MS = 50

beforeEach(() => {
  jest.useFakeTimers()
  jest
    .spyOn(globalThis, 'requestAnimationFrame')
    .mockImplementation(
      (tick) => setTimeout(() => tick(performance.now()), FRAME_MS) as unknown as number
    )
  jest.spyOn(globalThis, 'cancelAnimationFrame').mockImplementation((id) => clearTimeout(id!))
  recordMockCanvasCalls(true)
  jest.clearAllMocks()
  mockReduced.value = false
  mockFocused.value = true
  mockGpu.on = false
})
afterEach(() => {
  recordMockCanvasCalls(false)
  jest.restoreAllMocks()
  jest.useRealTimers()
})

describe('StreakPicture', () => {
  it('is drawn once and holds still', () => {
    render(picture())
    expect(mockCanvasCalls().length).toBeGreaterThan(0)
    expect(draws()).toBe(false)
    expect(onGrow).not.toHaveBeenCalled()
  })

  it('grows once, then holds still', () => {
    const { rerender } = render(picture({ grow: true }))
    expect(onGrow).toHaveBeenCalledTimes(1)
    expect(draws()).toBe(true)
    // Today renders again with the same answer: the move goes on
    rerender(picture({ grow: true }))
    wait(5000)
    expect(draws()).toBe(false)
    expect(onGrow).toHaveBeenCalledTimes(1)
  })

  it('waits to grow until the screen is in front', () => {
    mockFocused.value = false
    const { rerender } = render(picture({ grow: true }))
    expect(draws()).toBe(false)
    expect(onGrow).not.toHaveBeenCalled()
    mockFocused.value = true
    rerender(picture({ grow: true }))
    expect(onGrow).toHaveBeenCalledTimes(1)
    expect(draws()).toBe(true)
  })

  it('with Reduce Motion shows the final picture, and that counts as its one time', () => {
    mockReduced.value = true
    render(picture({ grow: true }))
    expect(mockCanvasCalls().length).toBeGreaterThan(0)
    expect(draws()).toBe(false)
    expect(onGrow).toHaveBeenCalledTimes(1)
  })

  it('waits for the athlete, so the fire is never alone first, but not for long', () => {
    mockGpu.on = true
    const ready = render(picture({ sport: 'running', grow: true }))
    expect(draws()).toBe(false)
    act(() => mockAthlete.mock.lastCall![0].onSettled())
    expect(onGrow).toHaveBeenCalledTimes(1)
    expect(mockAthlete.mock.lastCall![0].live).toBe(true)
    ready.unmount()

    render(picture({ sport: 'running' }))
    expect(draws()).toBe(false)
    expect(draws(1500)).toBe(true)
  })

  it('draws the fire where the phone can’t draw the athlete', () => {
    render(picture({ sport: 'running' }))
    expect(mockCanvasCalls().length).toBeGreaterThan(0)
  })

  it('leaves its place empty when it can’t be drawn, and nothing waits for it', () => {
    const quiet = jest.spyOn(console, 'error').mockImplementation(() => {})
    mockGpu.on = true
    mockAthlete.mockImplementation(() => {
      throw new Error('no picture')
    })
    const { toJSON } = render(picture({ sport: 'running', grow: true }))
    expect(toJSON()).toMatchObject({
      props: { style: { width: 390, height: 300 } },
      children: null,
    })
    expect(mockReport).toHaveBeenCalledTimes(1)
    expect(onGrow).toHaveBeenCalledTimes(1)
    mockAthlete.mockImplementation(() => null)
    quiet.mockRestore()
  })
})

describe('playing with it', () => {
  const toyOnScreen = () => screen.queryByTestId('streak-toy', { includeHiddenElements: true })
  const finger = (name: string, timestamp: number, [x, y] = [50, 50], identifier = 1) => {
    const touch = { identifier, locationX: x, locationY: y, pageX: x, pageY: y, timestamp }
    fireEvent(toyOnScreen()!, name, {
      nativeEvent: { ...touch, changedTouches: [touch] },
    })
  }
  const FIRST: Streak = { weeks: 0, fire: 'unlit', thisWeek: { trained: 1, toKeep: 2 } }

  it.each([
    ['after the first workout', FIRST],
    ['once the fire burns', STREAK],
  ])('answers a tap %s, buzzes, and rests again', (_, streak) => {
    render(picture({ streak }))
    expect(draws()).toBe(false)
    finger('responderGrant', 0)
    finger('responderRelease', 60)
    expect(draws()).toBe(true)
    expect(mockTick).toHaveBeenCalled()
    rest()
    expect(draws()).toBe(false)
  })

  it('answers a finger on an athlete too', () => {
    render(picture({ sport: 'wrestling', streak: FIRST }))
    wait(2000)
    expect(draws()).toBe(false)
    finger('responderGrant', 2000)
    finger('responderRelease', 2060)
    expect(draws()).toBe(true)
    wait(14_000)
    expect(draws()).toBe(false)
  })

  it('follows the first finger only', () => {
    render(picture())
    finger('responderGrant', 0)
    finger('responderEnd', 40, [50, 50], 2)
    wait(9000)
    // Still held, so it still burns
    expect(draws()).toBe(true)
    finger('responderRelease', 9000)
    rest()
    expect(draws()).toBe(false)
  })

  it('lets go when its screen is left with a finger still on it', () => {
    const { rerender } = render(picture())
    finger('responderGrant', 0)
    wait(500)
    mockFocused.value = false
    rerender(picture())
    expect(draws()).toBe(false)
    mockFocused.value = true
    rerender(picture())
    expect(draws()).toBe(true)
    rest()
    expect(draws()).toBe(false)
  })

  it('waits until its move is over', () => {
    render(picture({ grow: true }))
    // Nothing is there to take the finger, so the page scrolls with it
    expect(toyOnScreen()).toBeNull()
    wait(1500)
    finger('responderGrant', 1500)
    finger('responderRelease', 1560)
    expect(mockTick).toHaveBeenCalledTimes(1)
  })

  describe('in a room', () => {
    const NUDGED = { x: 9, y: 9, turn: 9 }
    const held = jest.fn()
    let top = -80
    const at = (y: () => number, height: number) =>
      ({
        current: {
          measureInWindow: (answer: (...box: number[]) => void) => answer(0, y(), 390, height),
        },
      }) as unknown as React.RefObject<HostInstance | null>
    const nudge = {
      value: NUDGED,
      get: () => nudge.value,
      set: (to: typeof NUDGED) => (nudge.value = to),
    }
    const room = {
      frame: at(() => top, 700),
      number: at(() => 320, 60),
      hold: held,
      nudge,
    } as unknown as ToyRoom
    /** The canvas over the whole room: where it is, as long as somebody plays. */
    const stageTop = () => {
      const stage = screen.queryByTestId('streak-toy-stage', { includeHiddenElements: true })
      return stage && StyleSheet.flatten(stage.props.style).top
    }
    const settle = () => act(async () => {})

    beforeEach(() => {
      top = -80
      nudge.value = NUDGED
      jest
        .spyOn(View.prototype as never, 'measureInWindow' as never)
        .mockImplementation(((answer: (...box: number[]) => void) =>
          answer(0, 0, 390, 300)) as never)
    })

    it('is drawn over all of it while somebody plays, and follows a page that scrolls', async () => {
      render(picture({ room }))
      expect(stageTop()).toBeNull()
      finger('responderGrant', 0)
      await settle()
      finger('responderRelease', 60)
      wait(100)
      expect(stageTop()).toBe(-80)
      top = -30
      wait(400)
      await settle()
      expect(stageTop()).toBe(-30)
      rest()
      expect(stageTop()).toBeNull()
    })

    it('keeps the page still only while a finger holds it', () => {
      const { unmount } = render(picture({ room }))
      expect(held).not.toHaveBeenCalledWith(true)
      finger('responderGrant', 0)
      expect(held).toHaveBeenLastCalledWith(true)
      wait(500)
      expect(held).toHaveBeenLastCalledWith(true)
      finger('responderRelease', 500)
      expect(held).toHaveBeenLastCalledWith(false)
      finger('responderGrant', 600)
      finger('responderTerminate', 700)
      expect(held).toHaveBeenLastCalledWith(false)
      finger('responderGrant', 800)
      unmount()
      expect(held).toHaveBeenLastCalledWith(false)
    })

    it('lets the page scroll again when its screen is left with a finger on it', () => {
      const { rerender } = render(picture({ room }))
      finger('responderGrant', 0)
      wait(500)
      expect(held).toHaveBeenLastCalledWith(true)
      mockFocused.value = false
      rerender(picture({ room }))
      expect(held).toHaveBeenLastCalledWith(false)
    })

    it('puts the number back when Reduce Motion or leaving ends it', () => {
      const { rerender, unmount } = render(picture({ room }))
      finger('responderGrant', 0)
      nudge.value = NUDGED
      mockReduced.value = true
      rerender(picture({ room }))
      expect(nudge.value).toEqual({ x: 0, y: 0, turn: 0 })
      expect(held).toHaveBeenLastCalledWith(false)
      nudge.value = NUDGED
      unmount()
      expect(nudge.value).toEqual({ x: 0, y: 0, turn: 0 })
    })
  })

  it('takes no finger with Reduce Motion, on hold, or beside the words', () => {
    const { rerender } = render(picture({ small: true, width: 104, height: 68 }))
    expect(toyOnScreen()).toBeNull()
    rerender(picture({ streak: { ...STREAK, fire: 'held' } }))
    expect(toyOnScreen()).toBeNull()
    rerender(picture())
    expect(toyOnScreen()).toBeTruthy()
    mockReduced.value = true
    rerender(picture({ grow: true }))
    expect(toyOnScreen()).toBeNull()
  })
})
