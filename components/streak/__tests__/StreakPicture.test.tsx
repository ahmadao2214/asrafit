import React from 'react'
import { act, fireEvent, render, screen } from '@testing-library/react-native'
import {
  clearMockCanvasCalls,
  mockCanvasCalls,
  recordMockCanvasCalls,
} from '../../../jest/skiaMock'
import { Stage } from '../../../lib/liveMoves/stage'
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
type AthleteProps = { live: boolean; moment: { current: unknown }; onSettled: () => void }
const mockAthlete = jest.fn((_props: AthleteProps) => null)
jest.mock('../StreakAthlete', () => ({
  StreakAthlete: (props: AthleteProps) => mockAthlete(props),
}))

type LiveProps = { live: boolean; onShown: () => void; onFailed: () => void }
const mockCarriers = jest.fn((_props: LiveProps) => null)
jest.mock('../../exercise-figure/LiveAthlete', () => ({
  LiveAthlete: (props: LiveProps) => mockCarriers(props),
}))
const mockHit = jest.fn()
const mockTick = jest.fn()
jest.mock('../../../lib/haptics', () => ({
  hitFeedback: () => mockHit(),
  selectionFeedback: () => mockTick(),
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

  it('has the athlete in the final pose when Reduce Motion is turned on before they are drawn', () => {
    mockGpu.on = true
    const pose = () => mockAthlete.mock.lastCall![0].moment.current
    mockReduced.value = true
    render(picture({ sport: 'running', grow: true })).unmount()
    const final = pose()
    mockReduced.value = false
    const { rerender } = render(picture({ sport: 'running', grow: true }))
    expect(pose()).not.toEqual(final)
    mockReduced.value = true
    rerender(picture({ sport: 'running', grow: true }))
    // They draw themselves once, as soon as they can
    expect(pose()).toEqual(final)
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

describe('the sofa, in General Fitness', () => {
  const sofa = (props: Partial<React.ComponentProps<typeof StreakPicture>> = {}) =>
    picture({ sport: 'general-fitness', ...props })
  const carriers = () => mockCarriers.mock.lastCall![0]
  const finger = (name: string, y: number, timestamp: number) =>
    fireEvent(screen.getByTestId('streak-sofa'), name, {
      nativeEvent: { changedTouches: [{ identifier: 1, locationX: 195, locationY: y, timestamp }] },
    })
  beforeEach(() => {
    mockGpu.on = true
    // Hundreds of frames of real fire take long here; the still ones keep it
    jest.spyOn(Stage.prototype, 'draw').mockImplementation((pen) => {
      pen.beginPath()
      pen.fill()
    })
  })
  afterEach(() => jest.restoreAllMocks())

  it('waits for the athletes, makes its move once and holds still', () => {
    render(sofa({ grow: true }))
    expect(draws()).toBe(false)
    expect(onGrow).not.toHaveBeenCalled()
    act(() => carriers().onShown())
    expect(onGrow).toHaveBeenCalledTimes(1)
    expect(draws()).toBe(true)
    expect(carriers().live).toBe(true)
    wait(9000)
    expect(draws()).toBe(false)
    expect(carriers().live).toBe(false)
    expect(onGrow).toHaveBeenCalledTimes(1)
    expect([mockHit.mock.calls.length, mockTick.mock.calls.length]).toEqual([0, 0])
  })

  it('answers a finger, buzzes, and rests again', () => {
    render(sofa())
    act(() => carriers().onShown())
    expect(draws()).toBe(false)
    finger('responderGrant', 200, 0)
    finger('responderRelease', 200, 60)
    expect(draws()).toBe(true)
    expect(mockTick).toHaveBeenCalled()
    wait(12_000)
    expect(draws()).toBe(false)
  })

  it('lets go when its screen is left with a finger still on it', () => {
    const { rerender } = render(sofa())
    act(() => carriers().onShown())
    finger('responderGrant', 200, 0)
    wait(800)
    mockFocused.value = false
    rerender(sofa())
    finger('responderRelease', 200, 900)
    mockFocused.value = true
    rerender(sofa())
    wait(12_000)
    expect(draws()).toBe(false)
    expect(carriers().live).toBe(false)
  })

  it('is not felt when its screen is left in the middle of a long press', () => {
    const { rerender } = render(sofa())
    act(() => carriers().onShown())
    finger('responderGrant', 200, 0)
    wait(2000)
    mockHit.mockClear()
    mockTick.mockClear()
    mockFocused.value = false
    rerender(sofa())
    expect([mockHit.mock.calls.length, mockTick.mock.calls.length]).toEqual([0, 0])
  })

  it('is at rest once Reduce Motion is turned on with a finger on it', () => {
    const { rerender } = render(sofa())
    act(() => carriers().onShown())
    finger('responderGrant', 200, 0)
    wait(800)
    expect(carriers().live).toBe(true)
    mockReduced.value = true
    rerender(sofa())
    wait(50)
    expect(draws()).toBe(false)
    expect(carriers().live).toBe(false)
    expect(mockHit).not.toHaveBeenCalled()
  })

  it('takes no finger beside the words, or with Reduce Motion', () => {
    jest.mocked(Stage.prototype.draw).mockRestore()
    const { rerender } = render(sofa({ small: true, width: 104, height: 68 }))
    expect(screen.getByTestId('streak-sofa').props.onResponderGrant).toBeUndefined()
    mockReduced.value = true
    rerender(sofa({ grow: true }))
    act(() => carriers().onShown())
    expect(screen.getByTestId('streak-sofa').props.onResponderGrant).toBeUndefined()
    expect(draws()).toBe(false)
    expect(onGrow).toHaveBeenCalledTimes(1)
  })

  it('makes way for the campfire on hold, and comes back after it', () => {
    const { rerender } = render(sofa({ streak: { ...STREAK, fire: 'held' } }))
    expect(screen.queryByTestId('streak-sofa')).toBeNull()
    expect(mockAthlete).toHaveBeenCalled()
    rerender(sofa())
    expect(screen.getByTestId('streak-sofa')).toBeTruthy()
  })

  it('is the fire alone where the athletes can’t be drawn', () => {
    render(sofa({ grow: true }))
    act(() => carriers().onFailed())
    expect(screen.queryByTestId('streak-sofa')).toBeNull()
    act(() => mockAthlete.mock.lastCall![0].onSettled())
    expect(mockCanvasCalls().length).toBeGreaterThan(0)
    expect(onGrow).toHaveBeenCalledTimes(1)
  })
})
