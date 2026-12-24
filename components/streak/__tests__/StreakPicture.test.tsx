import React from 'react'
import { act, render } from '@testing-library/react-native'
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

import { StreakPicture } from '../StreakPicture'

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

beforeEach(() => {
  jest.useFakeTimers()
  recordMockCanvasCalls(true)
  jest.clearAllMocks()
  mockReduced.value = false
  mockFocused.value = true
  mockGpu.on = false
})
afterEach(() => {
  recordMockCanvasCalls(false)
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
