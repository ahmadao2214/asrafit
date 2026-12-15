import { act, renderHook } from '@testing-library/react-native'
import { AppState } from 'react-native'

// Whether Today is the focused screen. The athlete tabs keep Today mounted
// under the workout, so mounted is not the same as focused.
let mockFocused = true
jest.mock('expo-router', () => ({
  useIsFocused: () => mockFocused,
}))

const mockPauseAbandoned = jest.fn()
jest.mock('convex/react', () => ({
  useMutation: () => mockPauseAbandoned,
}))
jest.mock('../../convex/_generated/api', () => ({
  api: { gppWorkoutSessions: { pauseAbandonedSession: 'pauseAbandonedSession' } },
}))

import { usePauseAbandonedSession } from '../../hooks/usePauseAbandonedSession'

type Session = { _id: any; status: string; pausedAt?: number } | null | undefined

const left: Session = { _id: 'session_1', status: 'in_progress' }
const paused: Session = { _id: 'session_1', status: 'in_progress', pausedAt: 1 }

/** Flush the mutation's promise and what it schedules. */
const settle = () => act(async () => {})

const originalCurrentState = Object.getOwnPropertyDescriptor(AppState, 'currentState')

describe('pausing a workout left without Exit, from Today', () => {
  let appStateHandlers: ((state: string) => void)[]
  let appState: string

  const sendAppState = (state: string) => {
    appState = state
    act(() => appStateHandlers.forEach((handler) => handler(state)))
  }

  beforeEach(() => {
    jest.useFakeTimers()
    mockFocused = true
    appState = 'active'
    mockPauseAbandoned.mockReset()
    mockPauseAbandoned.mockResolvedValue({ paused: true })
    appStateHandlers = []
    Object.defineProperty(AppState, 'currentState', {
      configurable: true,
      get: () => appState,
    })
    jest.spyOn(AppState, 'addEventListener').mockImplementation(((
      _type: string,
      handler: (state: string) => void
    ) => {
      appStateHandlers.push(handler)
      return {
        remove: () => {
          appStateHandlers = appStateHandlers.filter((h) => h !== handler)
        },
      }
    }) as any)
  })

  afterEach(() => {
    jest.useRealTimers()
    jest.restoreAllMocks()
    if (originalCurrentState) Object.defineProperty(AppState, 'currentState', originalCurrentState)
    else delete (AppState as any).currentState
  })

  const render = (session: Session) =>
    renderHook(({ s }: { s: Session }) => usePauseAbandonedSession(s), {
      initialProps: { s: session },
    })

  it('asks once when Today is focused on a session in progress and not paused', async () => {
    const { rerender } = render(left)
    await settle()
    expect(mockPauseAbandoned).toHaveBeenCalledTimes(1)
    expect(mockPauseAbandoned).toHaveBeenCalledWith({ sessionId: 'session_1' })
    // Re-renders with the same session don't ask again
    rerender({ s: { ...left! } })
    rerender({ s: { ...left! } })
    await settle()
    expect(mockPauseAbandoned).toHaveBeenCalledTimes(1)
  })

  it('asks about the first session that loads after focus', async () => {
    const { rerender } = render(undefined)
    await settle()
    expect(mockPauseAbandoned).not.toHaveBeenCalled()
    rerender({ s: left })
    await settle()
    expect(mockPauseAbandoned).toHaveBeenCalledTimes(1)
  })

  it("doesn't ask for a paused session, a finished one, or none", async () => {
    render(paused)
    render({ _id: 'session_2', status: 'completed' })
    render(null)
    render(undefined)
    await settle()
    expect(mockPauseAbandoned).not.toHaveBeenCalled()
  })

  it('session goes paused → running while Today is focused: no new call', async () => {
    // Paused when Today gained focus; then resumed on another device
    const { rerender } = render(paused)
    await settle()
    rerender({ s: left })
    await settle()
    rerender({ s: paused })
    rerender({ s: left })
    await settle()
    expect(mockPauseAbandoned).not.toHaveBeenCalled()
  })

  it("doesn't ask again when a session it paused runs again", async () => {
    const { rerender } = render(left)
    await settle()
    rerender({ s: paused })
    rerender({ s: left })
    await settle()
    expect(mockPauseAbandoned).toHaveBeenCalledTimes(1)
  })

  it("doesn't ask while Execute is focused (resting with the phone locked)", async () => {
    mockFocused = false
    render(left)
    await settle()
    // The phone unlocks into the workout: Today still isn't focused
    sendAppState('active')
    await settle()
    expect(mockPauseAbandoned).not.toHaveBeenCalled()
    expect(appStateHandlers).toHaveLength(0)
  })

  it("doesn't ask while the app is in the background", async () => {
    appState = 'background'
    render(left)
    await settle()
    expect(mockPauseAbandoned).not.toHaveBeenCalled()
    // It asks when the athlete comes back to it
    sendAppState('active')
    await settle()
    expect(mockPauseAbandoned).toHaveBeenCalledTimes(1)
  })

  it("doesn't ask while iOS has the app inactive", async () => {
    appState = 'inactive'
    render(left)
    await settle()
    expect(mockPauseAbandoned).not.toHaveBeenCalled()
  })

  describe('on the web', () => {
    const { Platform } = jest.requireActual('react-native')
    let hidden = false
    beforeEach(() => {
      hidden = false
      jest.replaceProperty(Platform, 'OS', 'web')
      ;(global as any).document = {
        get hidden() {
          return hidden
        },
      }
    })
    afterEach(() => {
      delete (global as any).document
    })

    it("doesn't ask from a hidden tab, and asks once it's shown", async () => {
      hidden = true
      render(left)
      await settle()
      expect(mockPauseAbandoned).not.toHaveBeenCalled()
      hidden = false
      sendAppState('active')
      await settle()
      expect(mockPauseAbandoned).toHaveBeenCalledTimes(1)
    })

    it('asks from a visible tab', async () => {
      render(left)
      await settle()
      expect(mockPauseAbandoned).toHaveBeenCalledTimes(1)
    })
  })

  it('asks again each time Today gains focus', async () => {
    mockPauseAbandoned.mockResolvedValue({ paused: false })
    const { rerender } = render(left)
    await settle()
    mockFocused = false
    rerender({ s: left })
    mockFocused = true
    rerender({ s: left })
    await settle()
    expect(mockPauseAbandoned).toHaveBeenCalledTimes(2)
  })

  it('asks again when the app comes back to the foreground on Today', async () => {
    mockPauseAbandoned.mockResolvedValue({ paused: false })
    render(left)
    await settle()
    sendAppState('background')
    await settle()
    expect(mockPauseAbandoned).toHaveBeenCalledTimes(1)
    sendAppState('active')
    await settle()
    expect(mockPauseAbandoned).toHaveBeenCalledTimes(2)
  })

  it('sets no timer when the session is too recent: the next focus or foreground asks again', async () => {
    mockPauseAbandoned.mockResolvedValue({ paused: false })
    const { rerender } = render(left)
    await settle()
    expect(mockPauseAbandoned).toHaveBeenCalledTimes(1)
    act(() => jest.advanceTimersByTime(60 * 60_000))
    await settle()
    expect(mockPauseAbandoned).toHaveBeenCalledTimes(1)
    sendAppState('active')
    await settle()
    expect(mockPauseAbandoned).toHaveBeenCalledTimes(2)
    mockFocused = false
    rerender({ s: left })
    mockFocused = true
    rerender({ s: left })
    await settle()
    expect(mockPauseAbandoned).toHaveBeenCalledTimes(3)
  })

  it('asks once at a time when iOS flips inactive → active quickly', async () => {
    let answer: (value: unknown) => void = () => {}
    mockPauseAbandoned.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)))
    render(left)
    await settle()
    for (let flip = 0; flip < 3; flip++) {
      sendAppState('inactive')
      sendAppState('active')
    }
    await settle()
    expect(mockPauseAbandoned).toHaveBeenCalledTimes(1)
    answer({ paused: false })
    await settle()
    sendAppState('active')
    await settle()
    expect(mockPauseAbandoned).toHaveBeenCalledTimes(2)
  })

  it('stops once the session reads paused', async () => {
    const { rerender } = render(left)
    await settle()
    rerender({ s: paused })
    sendAppState('active')
    await settle()
    expect(mockPauseAbandoned).toHaveBeenCalledTimes(1)
  })

  it('logs a failure and shows nothing', async () => {
    const error = jest.spyOn(console, 'error').mockImplementation(() => {})
    mockPauseAbandoned.mockRejectedValue(new Error('offline'))
    render(left)
    await settle()
    expect(error).toHaveBeenCalledWith('Failed to pause a workout left open:', expect.any(Error))
    act(() => jest.advanceTimersByTime(5 * 60_000))
    await settle()
    expect(mockPauseAbandoned).toHaveBeenCalledTimes(1)
  })
})
