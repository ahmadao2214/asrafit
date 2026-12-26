import React from 'react'
import { StyleSheet, View, type HostInstance } from 'react-native'
import { act, fireEvent, render, screen } from '@testing-library/react-native'
import {
  clearMockCanvasCalls,
  mockCanvasCalls,
  recordMockCanvasCalls,
} from '../../../jest/skiaMock'
import { Stage } from '../../../lib/liveMoves/stage'
import { AthleteToy } from '../../../lib/streakPicture/toy/athleteToy'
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

const mockSpeaker = { touch: jest.fn(), play: jest.fn(), stop: jest.fn() }
jest.mock('../../../lib/toySound', () => ({
  ...jest.requireActual<typeof import('../../../lib/toySound')>('../../../lib/toySound'),
  get speaker() {
    return mockSpeaker
  },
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
  const finger = (name: string, y: number, timestamp: number, identifier = 1) =>
    fireEvent(screen.getByTestId('streak-sofa'), name, {
      nativeEvent: { changedTouches: [{ identifier, locationX: 195, locationY: y, timestamp }] },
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

  it('keeps the page still under a finger, and lets it go after', () => {
    const hold = jest.fn()
    const room = { hold } as unknown as ToyRoom
    const { unmount } = render(sofa({ room }))
    act(() => carriers().onShown())
    finger('responderGrant', 200, 0)
    expect(hold).toHaveBeenLastCalledWith(true)
    finger('responderRelease', 200, 60)
    expect(hold).toHaveBeenLastCalledWith(false)
    finger('responderGrant', 200, 400)
    unmount()
    expect(hold).toHaveBeenLastCalledWith(false)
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

  it('is heard from a finger and not from its own move', () => {
    render(sofa({ grow: true }))
    act(() => carriers().onShown())
    wait(8000)
    expect(mockSpeaker.play).not.toHaveBeenCalled()
    finger('responderGrant', 200, 8000)
    finger('responderStart', 200, 8000)
    finger('responderRelease', 200, 8060)
    wait(1500)
    expect(mockSpeaker.play).toHaveBeenCalled()
  })

  it('takes only the finger that holds it for the sound, not the tap of a second one', () => {
    render(sofa())
    act(() => carriers().onShown())
    finger('responderGrant', 200, 0)
    finger('responderStart', 200, 0)
    expect(mockSpeaker.touch).toHaveBeenCalledTimes(1)
    wait(500)
    finger('responderStart', 220, 500, 2)
    finger('responderEnd', 220, 560, 2)
    expect(mockSpeaker.touch).toHaveBeenCalledTimes(1)
    wait(1500)
    finger('responderEnd', 200, 2060)
    finger('responderRelease', 200, 2060)
    expect(mockSpeaker.touch).toHaveBeenCalledTimes(2)
    wait(1500)
    expect(mockSpeaker.play).toHaveBeenCalled()
  })

  it('is not felt when its screen is left in the middle of a long press', () => {
    const { rerender } = render(sofa())
    act(() => carriers().onShown())
    finger('responderGrant', 200, 0)
    wait(2000)
    mockHit.mockClear()
    mockTick.mockClear()
    mockFocused.value = false
    mockSpeaker.play.mockClear()
    rerender(sofa())
    expect([mockHit.mock.calls.length, mockTick.mock.calls.length]).toEqual([0, 0])
    expect(mockSpeaker.play).not.toHaveBeenCalled()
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

  it.each(['basketball', 'wrestling'] as const)(
    'is heard only from a finger, and not from another screen: %s',
    (sport) => {
      const { rerender } = render(picture({ sport, grow: true }))
      wait(6000)
      expect(mockSpeaker.touch).not.toHaveBeenCalled()
      expect(mockSpeaker.play).not.toHaveBeenCalled()
      finger('responderGrant', 6000)
      finger('responderRelease', 6060)
      wait(1500)
      expect(mockSpeaker.touch).toHaveBeenCalledTimes(2)
      expect(mockSpeaker.play).toHaveBeenCalled()
      rest()
      finger('responderGrant', 30_000)
      wait(1000)
      mockSpeaker.play.mockClear()
      mockSpeaker.stop.mockClear()
      mockFocused.value = false
      rerender(picture({ sport, grow: true }))
      expect(mockSpeaker.stop).toHaveBeenCalled()
      wait(3000)
      expect(mockSpeaker.play).not.toHaveBeenCalled()
    }
  )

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

  const ATHLETES = [
    'martial-arts',
    'gymnastics',
    'cheerleading',
    'weightlifting',
    'wrestling',
    'track-sprints-jumps',
    'running',
    'swimming',
  ] as const
  /** At rest again, with nothing gone wrong on the way. */
  const restsAgain = () => {
    rest()
    expect(mockReport).not.toHaveBeenCalled()
    expect(draws()).toBe(false)
    expect(mockAthlete.mock.lastCall![0].live).toBe(false)
  }

  // The sparks of a hot landing are ovals turned the way they fly, which the phone's pen refused:
  // the athlete froze in the middle of a kick, and nothing woke them until the app was closed
  it.each(ATHLETES)('%s: many quick taps, then a long hold, and it still rests again', (sport) => {
    render(picture({ sport }))
    let now = 2000
    wait(now)
    // In the middle of the move, as it lands, and as it ends
    for (const apart of [90, 250, 140, 400, 60, 700, 200, 1100, 90, 90]) {
      finger('responderGrant', now)
      finger('responderStart', now)
      wait(50)
      finger('responderEnd', now + 50)
      finger('responderRelease', now + 50)
      wait(apart)
      now += 50 + apart
    }
    restsAgain()
    finger('responderGrant', now)
    wait(2500)
    finger('responderRelease', now + 2500)
    expect(draws()).toBe(true)
    restsAgain()
  })

  it('takes quick taps with a second finger and with touches the phone takes away', () => {
    render(picture({ sport: 'martial-arts' }))
    wait(2000)
    for (let i = 0; i < 12; i++) {
      const now = 2000 + i * 200
      finger('responderGrant', now)
      finger('responderStart', now + 10, [60, 60], 2)
      wait(50)
      finger('responderEnd', now + 50, [60, 60], 2)
      // React Native says a touch that was taken away has ended first
      finger('responderEnd', now + 60)
      if (i % 3) finger('responderRelease', now + 60)
      else finger('responderTerminate', now + 60)
      wait(150)
    }
    restsAgain()
  })

  describe('when something goes wrong in a frame', () => {
    const tap = (at: number) => {
      finger('responderGrant', at)
      wait(50)
      finger('responderRelease', at + 50)
    }
    const pose = () => (mockAthlete.mock.lastCall![0].moment.current as { frame: number }).frame
    let still = 0
    const kick = () => {
      render(picture({ sport: 'martial-arts' }))
      wait(2000)
      still = pose()
      tap(2000)
      wait(200)
    }
    const fail = () => {
      throw new Error('no frame')
    }
    afterEach(() => jest.restoreAllMocks())

    it('leaves out the frames it can’t draw, says so once, and finishes the move', () => {
      kick()
      jest
        .spyOn(AthleteToy.prototype, 'over')
        .mockImplementationOnce(fail)
        .mockImplementationOnce(fail)
      expect(draws()).toBe(true)
      expect(mockReport).toHaveBeenCalledTimes(1)
      rest()
      expect(draws()).toBe(false)
      expect(mockAthlete.mock.lastCall![0].live).toBe(false)
    })

    it('is back at rest when the move can’t go on, and can be played with again', () => {
      kick()
      expect(pose()).not.toBe(still)
      const broken = jest.spyOn(AthleteToy.prototype, 'advance').mockImplementation(fail)
      wait(100)
      broken.mockRestore()
      expect(pose()).toBe(still)
      expect(mockReport).toHaveBeenCalledTimes(1)
      expect(draws()).toBe(false)
      expect(mockAthlete.mock.lastCall![0].live).toBe(false)
      tap(9000)
      expect(draws()).toBe(true)
      rest()
      expect(draws()).toBe(false)
    })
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
