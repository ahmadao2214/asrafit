import { act, renderHook } from '@testing-library/react-native'
import { AppState } from 'react-native'

// Whether the workout screen is focused: focus runs the callback, blur its cleanup
let mockFocused = true
jest.mock('expo-router', () => {
  const ReactActual = jest.requireActual('react')
  return {
    useFocusEffect: (cb: () => void | (() => void)) => {
      const focused = mockFocused
      ReactActual.useEffect(() => (focused ? cb() : undefined), [cb, focused])
    },
  }
})

const mockTouch = jest.fn()
const mockPauseAbandoned = jest.fn()
jest.mock('convex/react', () => ({
  useMutation: (name: string) =>
    name === 'touchSession'
      ? mockTouch
      : name === 'pauseAbandonedSession'
        ? mockPauseAbandoned
        : jest.fn(),
}))
jest.mock('../../convex/_generated/api', () => ({
  api: {
    userMaxes: { getMaxesForExercises: 'getMaxesForExercises' },
    workoutCalendar: { getFullProgramCalendar: 'getFullProgramCalendar' },
    gppWorkoutSessions: {
      touchSession: 'touchSession',
      pauseAbandonedSession: 'pauseAbandonedSession',
    },
  },
}))

import { usePauseResume } from '../../hooks/usePauseResume'
import { useSessionHeartbeat } from '../../hooks/useSessionHeartbeat'
import { ABANDONED_AFTER_MS, HEARTBEAT_MS } from '../../lib/sessionTiming'

type Session =
  | { _id: any; status: string; pausedAt?: number; pauseReason?: 'exit' | 'left_open' }
  | null
  | undefined

const running: Session = { _id: 'session_1', status: 'in_progress' }
const paused: Session = { _id: 'session_1', status: 'in_progress', pausedAt: 1 }

const settle = () => act(async () => {})
const originalCurrentState = Object.getOwnPropertyDescriptor(AppState, 'currentState')

describe('the workout heartbeat', () => {
  let appStateHandlers: ((state: string) => void)[]
  let appState: string
  let renders: number
  const endedRef = { current: false }

  const sendAppState = (state: string) => {
    appState = state
    act(() => appStateHandlers.forEach((handler) => handler(state)))
  }
  const tick = async (ms: number) => {
    act(() => jest.advanceTimersByTime(ms))
    await settle()
  }

  beforeEach(() => {
    jest.useFakeTimers()
    mockFocused = true
    appState = 'active'
    endedRef.current = false
    renders = 0
    mockTouch.mockReset()
    mockTouch.mockResolvedValue({ touched: true })
    mockPauseAbandoned.mockReset()
    mockPauseAbandoned.mockResolvedValue({ paused: false })
    appStateHandlers = []
    Object.defineProperty(AppState, 'currentState', { configurable: true, get: () => appState })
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
    renderHook(
      ({ s }: { s: Session }) => {
        renders += 1
        useSessionHeartbeat({ session: s, endedRef })
      },
      { initialProps: { s: session } }
    )

  it('checks a running session once, then beats every 30 seconds', async () => {
    render(running)
    await settle()
    expect(mockPauseAbandoned).toHaveBeenCalledTimes(1)
    expect(mockPauseAbandoned).toHaveBeenCalledWith({ sessionId: 'session_1' })
    expect(mockTouch).toHaveBeenCalledTimes(1)
    expect(mockTouch).toHaveBeenCalledWith({ sessionId: 'session_1' })
    await tick(HEARTBEAT_MS)
    expect(mockTouch).toHaveBeenCalledTimes(2)
    await tick(HEARTBEAT_MS * 3)
    expect(mockTouch).toHaveBeenCalledTimes(5)
    expect(mockPauseAbandoned).toHaveBeenCalledTimes(1)
  })

  it("asks whether it was left open before the first beat, so the beat can't hide it", async () => {
    let answer: (value: unknown) => void = () => {}
    mockPauseAbandoned.mockReturnValue(new Promise((resolve) => (answer = resolve)))
    render(running)
    await settle()
    await tick(HEARTBEAT_MS * 2)
    expect(mockPauseAbandoned).toHaveBeenCalledTimes(1)
    expect(mockTouch).not.toHaveBeenCalled()
    answer({ paused: false })
    await settle()
    expect(mockTouch).toHaveBeenCalledTimes(1)
  })

  it('waits for the session to load before the check', async () => {
    const { rerender } = render(undefined)
    await settle()
    expect(mockPauseAbandoned).not.toHaveBeenCalled()
    expect(mockTouch).not.toHaveBeenCalled()
    rerender({ s: running })
    await settle()
    expect(mockPauseAbandoned).toHaveBeenCalledTimes(1)
    expect(mockTouch).toHaveBeenCalledTimes(1)
  })

  it("doesn't check or beat a session that opens paused, and beats once it's resumed", async () => {
    const { rerender } = render(paused)
    await settle()
    await tick(HEARTBEAT_MS * 2)
    expect(mockPauseAbandoned).not.toHaveBeenCalled()
    expect(mockTouch).not.toHaveBeenCalled()
    rerender({ s: running })
    await tick(HEARTBEAT_MS)
    expect(mockTouch).toHaveBeenCalledTimes(1)
    expect(mockPauseAbandoned).not.toHaveBeenCalled()
  })

  it("doesn't beat while the session is paused", async () => {
    const { rerender } = render(running)
    await settle()
    expect(mockTouch).toHaveBeenCalledTimes(1)
    rerender({ s: paused })
    await tick(HEARTBEAT_MS * 4)
    expect(mockTouch).toHaveBeenCalledTimes(1)
  })

  it('stops once the athlete exits or finishes', async () => {
    render(running)
    await settle()
    endedRef.current = true
    await tick(HEARTBEAT_MS * 4)
    expect(mockTouch).toHaveBeenCalledTimes(1)
  })

  it('stops on blur and starts again on focus', async () => {
    const { rerender } = render(running)
    await settle()
    mockFocused = false
    rerender({ s: running })
    await tick(HEARTBEAT_MS * 4)
    expect(mockTouch).toHaveBeenCalledTimes(1)
    mockFocused = true
    rerender({ s: running })
    await settle()
    expect(mockTouch).toHaveBeenCalledTimes(2)
    await tick(HEARTBEAT_MS)
    expect(mockTouch).toHaveBeenCalledTimes(3)
    // Focus again is not a new visit: no second check
    expect(mockPauseAbandoned).toHaveBeenCalledTimes(1)
  })

  it('stops in the background (phone locked mid-rest) and beats again on return, without a check', async () => {
    render(running)
    await settle()
    sendAppState('background')
    await tick(5 * 60_000)
    expect(mockTouch).toHaveBeenCalledTimes(1)
    sendAppState('active')
    await settle()
    expect(mockTouch).toHaveBeenCalledTimes(2)
    // Back from the lock screen: nothing pauses
    expect(mockPauseAbandoned).toHaveBeenCalledTimes(1)
  })

  it('checks again before beating on a return after long enough away to count as left', async () => {
    render(running)
    await settle()
    sendAppState('background')
    await tick(ABANDONED_AFTER_MS)
    let answer: (value: unknown) => void = () => {}
    mockPauseAbandoned.mockReturnValue(new Promise((resolve) => (answer = resolve)))
    sendAppState('active')
    await tick(HEARTBEAT_MS)
    expect(mockPauseAbandoned).toHaveBeenCalledTimes(2)
    // A beat now would count the hours away as workout
    expect(mockTouch).toHaveBeenCalledTimes(1)
    answer({ paused: false })
    await settle()
    expect(mockTouch).toHaveBeenCalledTimes(2)
  })

  it("doesn't stack intervals when iOS flips inactive → active again and again", async () => {
    render(running)
    await settle()
    for (let flip = 0; flip < 3; flip++) {
      sendAppState('inactive')
      sendAppState('active')
    }
    await settle()
    const afterFlips = mockTouch.mock.calls.length
    await tick(HEARTBEAT_MS)
    expect(mockTouch.mock.calls.length).toBe(afterFlips + 1)
    await tick(HEARTBEAT_MS)
    expect(mockTouch.mock.calls.length).toBe(afterFlips + 2)
  })

  it("doesn't start while the app is in the background", async () => {
    appState = 'background'
    render(running)
    await settle()
    await tick(HEARTBEAT_MS * 3)
    expect(mockTouch).not.toHaveBeenCalled()
  })

  it('stops on unmount', async () => {
    const { unmount } = render(running)
    await settle()
    unmount()
    await tick(HEARTBEAT_MS * 4)
    expect(mockTouch).toHaveBeenCalledTimes(1)
  })

  it('never re-renders the workout screen', async () => {
    render(running)
    await settle()
    const before = renders
    await tick(HEARTBEAT_MS * 5)
    sendAppState('background')
    sendAppState('active')
    await settle()
    expect(renders).toBe(before)
  })

  it('logs a failed beat or check and keeps going', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
    const error = jest.spyOn(console, 'error').mockImplementation(() => {})
    mockPauseAbandoned.mockRejectedValue(new Error('offline'))
    mockTouch.mockRejectedValue(new Error('offline'))
    render(running)
    await settle()
    expect(error).toHaveBeenCalledWith('Failed to check a workout left open:', expect.any(Error))
    expect(warn).toHaveBeenCalledWith('Workout heartbeat failed:', expect.any(Error))
    await tick(HEARTBEAT_MS)
    expect(mockTouch).toHaveBeenCalledTimes(2)
  })

  /** The heartbeat and the pause/resume, wired as useWorkoutExecution wires them. */
  const renderScreen = (session: Session, resumeSession: jest.Mock) => {
    const resumeIfPausedRef = { current: () => {} }
    const claimRef = { current: () => {} }
    const hook = renderHook(
      ({ s }: { s: Session }) => {
        const { isLive } = useSessionHeartbeat({
          session: s,
          endedRef,
          onPaused: () => resumeIfPausedRef.current(),
        })
        const { resumeIfPaused, claim } = usePauseResume({
          session: s,
          endedRef,
          cancelPendingSave: jest.fn(),
          scheduleSave: jest.fn(),
          pauseSession: jest.fn(),
          resumeSession,
          canResume: isLive,
        })
        resumeIfPausedRef.current = resumeIfPaused
        claimRef.current = claim
      },
      { initialProps: { s: session } }
    )
    return { ...hook, claim: () => act(() => claimRef.current()) }
  }
  const leftOpenAt = (pausedAt: number): Session => ({
    ...running!,
    pausedAt,
    pauseReason: 'left_open',
  })
  const exitedAt = (pausedAt: number): Session => ({ ...running!, pausedAt, pauseReason: 'exit' })

  it('a reload on a workout left overnight: paused at its last save, then resumed the usual way', async () => {
    const resumeSession = jest.fn().mockResolvedValue({ success: true })
    mockPauseAbandoned.mockResolvedValue({ paused: true })
    const { rerender } = renderScreen(running, resumeSession)
    await settle()
    expect(mockPauseAbandoned).toHaveBeenCalledTimes(1)
    // The server paused it at its last save: the screen resumes it, so the
    // night is left out of the clock
    rerender({ s: leftOpenAt(1_000) })
    await settle()
    expect(resumeSession).toHaveBeenCalledWith({ sessionId: 'session_1' })
    rerender({ s: running })
    await tick(HEARTBEAT_MS)
    expect(mockTouch).toHaveBeenCalled()
    expect(mockPauseAbandoned).toHaveBeenCalledTimes(1)
  })

  it('still resumes a paused session the athlete opens (Resume on Today), Exit or not', async () => {
    const resumeSession = jest.fn().mockResolvedValue({ success: true })
    renderScreen(exitedAt(1_000), resumeSession)
    await settle()
    expect(resumeSession).toHaveBeenCalledTimes(1)
  })

  it('a legacy pause with no reason resumes on open', async () => {
    const resumeSession = jest.fn().mockResolvedValue({ success: true })
    renderScreen(paused, resumeSession)
    await settle()
    expect(resumeSession).toHaveBeenCalledTimes(1)
  })

  it('a left-open pause arriving on an open, visible Execute resumes at once', async () => {
    const resumeSession = jest.fn().mockResolvedValue({ success: true })
    const { rerender } = renderScreen(running, resumeSession)
    await settle()
    rerender({ s: leftOpenAt(2_000) })
    await settle()
    expect(resumeSession).toHaveBeenCalledTimes(1)
  })

  it('an Exit arriving on an open, visible Execute stands: no resume, and beats leave it', async () => {
    const resumeSession = jest.fn().mockResolvedValue({ success: true })
    const { rerender } = renderScreen(running, resumeSession)
    await settle()
    const touchesBefore = mockTouch.mock.calls.length
    rerender({ s: exitedAt(2_000) })
    await tick(HEARTBEAT_MS * 10)
    expect(resumeSession).not.toHaveBeenCalled()
    // touchSession isn't even sent while it reads paused
    expect(mockTouch.mock.calls.length).toBe(touchesBefore)
  })

  it('an Exit elsewhere ends when the athlete acts on this screen', async () => {
    const resumeSession = jest.fn().mockResolvedValue({ success: true })
    const { rerender, claim } = renderScreen(running, resumeSession)
    await settle()
    rerender({ s: exitedAt(2_000) })
    await settle()
    expect(resumeSession).not.toHaveBeenCalled()
    claim()
    expect(resumeSession).toHaveBeenCalledTimes(1)
  })

  it('an Exit stands through a blur and a refocus: only acting here resumes it', async () => {
    const resumeSession = jest.fn().mockResolvedValue({ success: true })
    const { rerender, claim } = renderScreen(running, resumeSession)
    await settle()
    rerender({ s: exitedAt(2_000) })
    await settle()
    mockFocused = false
    rerender({ s: exitedAt(2_000) })
    await tick(HEARTBEAT_MS * 3)
    mockFocused = true
    rerender({ s: exitedAt(2_000) })
    await tick(HEARTBEAT_MS * 3)
    expect(resumeSession).not.toHaveBeenCalled()
    claim()
    expect(resumeSession).toHaveBeenCalledTimes(1)
  })

  it('an Exit stands through an iOS inactive → active flip with nobody there (an alert, a call screen, Face ID)', async () => {
    const resumeSession = jest.fn().mockResolvedValue({ success: true })
    const { rerender } = renderScreen(running, resumeSession)
    await settle()
    rerender({ s: exitedAt(2_000) })
    await settle()
    for (let flip = 0; flip < 3; flip++) {
      sendAppState('inactive')
      sendAppState('active')
      await settle()
    }
    await tick(HEARTBEAT_MS * 5)
    expect(resumeSession).not.toHaveBeenCalled()
  })

  it('an unfocused Execute leaves a left-open pause alone, and resumes it when the athlete returns', async () => {
    const resumeSession = jest.fn().mockResolvedValue({ success: true })
    const { rerender } = renderScreen(running, resumeSession)
    await settle()
    mockFocused = false
    rerender({ s: running })
    rerender({ s: leftOpenAt(2_000) })
    await tick(HEARTBEAT_MS * 3)
    expect(resumeSession).not.toHaveBeenCalled()
    mockFocused = true
    rerender({ s: leftOpenAt(2_000) })
    await settle()
    expect(resumeSession).toHaveBeenCalledTimes(1)
  })

  it('an Exit stands through a background → active return (a display waking, a tab shown)', async () => {
    const resumeSession = jest.fn().mockResolvedValue({ success: true })
    const { rerender, claim } = renderScreen(running, resumeSession)
    await settle()
    sendAppState('background')
    // The athlete exited on the phone: this tab must not undo it
    rerender({ s: exitedAt(3_000) })
    await tick(HEARTBEAT_MS * 3)
    sendAppState('active')
    await tick(HEARTBEAT_MS * 3)
    expect(resumeSession).not.toHaveBeenCalled()
    // The athlete logs a set on this tab
    claim()
    expect(resumeSession).toHaveBeenCalledTimes(1)
  })

  it('a left-open pause read in the background resumes on the return to the foreground', async () => {
    const resumeSession = jest.fn().mockResolvedValue({ success: true })
    const { rerender } = renderScreen(running, resumeSession)
    await settle()
    sendAppState('background')
    rerender({ s: leftOpenAt(3_500) })
    await tick(HEARTBEAT_MS * 2)
    expect(resumeSession).not.toHaveBeenCalled()
    sendAppState('active')
    await settle()
    expect(resumeSession).toHaveBeenCalledTimes(1)
  })

  it('two visible Executes: one exits, the other stays paused until someone acts on it (no ping-pong)', async () => {
    const resumeSession = jest.fn().mockResolvedValue({ success: true })
    const { rerender, claim } = renderScreen(running, resumeSession)
    await settle()
    // The phone exits: this laptop screen reads the Exit
    rerender({ s: exitedAt(6_000) })
    await tick(HEARTBEAT_MS * 20)
    expect(resumeSession).not.toHaveBeenCalled()
    expect(mockPauseAbandoned).toHaveBeenCalledTimes(1) // the open-time check only
    // The athlete picks the laptop up and logs a set
    claim()
    expect(resumeSession).toHaveBeenCalledTimes(1)
    rerender({ s: running })
    await tick(HEARTBEAT_MS)
    expect(resumeSession).toHaveBeenCalledTimes(1)
  })

  it("a beat retries a failed left-open resume, but never the athlete's own Exit", async () => {
    const resumeSession = jest
      .fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue({})
    const error = jest.spyOn(console, 'error').mockImplementation(() => {})
    const { rerender, claim } = renderScreen(running, resumeSession)
    await settle()
    rerender({ s: leftOpenAt(4_000) })
    await settle()
    expect(resumeSession).toHaveBeenCalledTimes(1)
    // That resume failed: the next beat sends it again
    await tick(HEARTBEAT_MS)
    expect(resumeSession).toHaveBeenCalledTimes(2)
    expect(error).toHaveBeenCalledWith('Failed to resume workout:', expect.any(Error))
    // The athlete's own Exit on this screen: nothing undoes it
    rerender({ s: running })
    endedRef.current = true
    rerender({ s: exitedAt(5_000) })
    claim()
    sendAppState('background')
    sendAppState('active')
    await tick(HEARTBEAT_MS * 3)
    expect(resumeSession).toHaveBeenCalledTimes(2)
  })
})
