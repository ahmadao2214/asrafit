import React from 'react'
import { render, fireEvent, act } from '@testing-library/react-native'
import { Alert, Platform } from 'react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../tamagui.config'
import { mockAndroidBack } from '../../jest/androidBack'

// Review round 2, finding A: Start → Back (pause) → Resume could lose work.
// The workout stack keeps Execute mounted under Today, and the installed Expo
// Router hands that same instance back when Resume opens the session again.
// The pause had marked the instance ended, so after Resume it took sets on
// screen, Next stopped on the first lift, Finish said it saved, and nothing
// reached the backend but the original pause.
//
// These tests keep one instance mounted across the whole journey, as the
// router does, and run the real execution hooks against a small in-memory
// backend that the query reads from.

const exercise = (id: string, name: string, sets: number) => ({
  exerciseId: id,
  sets,
  reps: '10',
  restSeconds: 60,
  orderIndex: 0,
  exercise: { _id: id, name, instructions: '', equipment: ['dumbbell'] },
})

const warmupStep = {
  ...exercise('foam_roll_quads', 'Foam Roll Quads', 1),
  section: 'warmup',
  warmupPhase: 'foam_rolling',
}

const lifts = [
  { ...exercise('goblet_squat', 'Goblet Squat', 2), section: 'main' },
  { ...exercise('romanian_deadlift', 'Romanian Deadlift', 1), section: 'main' },
]

const open = () => ({ completed: false, skipped: false })

type Listener = () => void
const mockBackend = {
  session: undefined as any,
  listeners: new Set<Listener>(),
  set(next: any) {
    mockBackend.session = next
    for (const listener of mockBackend.listeners) listener()
  },
  subscribe(listener: Listener) {
    mockBackend.listeners.add(listener)
    return () => mockBackend.listeners.delete(listener)
  },
}

const mockUpdateProgress = jest.fn(async (args: any) => {
  const claimedStart =
    mockBackend.session.workoutStartedAt === undefined &&
    args.exercises.some((row: any) => row.sets.some((set: any) => set.completed && !set.skipped))
  mockBackend.set({
    ...mockBackend.session,
    exercises: args.exercises,
    exerciseOrder: args.exerciseOrder,
    ...(claimedStart && { workoutStartedAt: Date.now() }),
  })
  return { success: true, claimedStart }
})
const mockPause = jest.fn(async (args: any) => {
  mockBackend.set({
    ...mockBackend.session,
    exercises: args.exercises,
    exerciseOrder: args.exerciseOrder,
    pausedAt: Date.now(),
    pauseReason: 'exit',
  })
  return { success: true }
})
const mockResume = jest.fn(async () => {
  const { pausedAt: _pausedAt, pauseReason: _pauseReason, ...rest } = mockBackend.session
  mockBackend.set(rest)
  return { success: true }
})
const mockComplete = jest.fn(async (args: any) => {
  mockBackend.set({ ...mockBackend.session, exercises: args.exercises, status: 'completed' })
  return { success: true }
})
const mockMarkStarted = jest.fn(async () => {
  if (mockBackend.session.workoutStartedAt !== undefined)
    return { marked: false, alreadyStarted: true }
  mockBackend.set({ ...mockBackend.session, workoutStartedAt: Date.now() })
  return { marked: true, alreadyStarted: false }
})

jest.mock('convex/react', () => {
  const ReactActual = jest.requireActual('react')
  return {
    useConvex: () => ({ query: jest.fn() }),
    useQuery: (name: string) => {
      const session = ReactActual.useSyncExternalStore(
        mockBackend.subscribe,
        () => mockBackend.session
      )
      return name === 'getById' ? session : null
    },
    useMutation: (name: string) =>
      ({
        updateProgress: mockUpdateProgress,
        pauseSession: mockPause,
        resumeSession: mockResume,
        completeSession: mockComplete,
        markWorkoutStarted: mockMarkStarted,
      })[name] ?? jest.fn().mockResolvedValue(undefined),
  }
})

jest.mock('../../convex/_generated/api', () => ({
  api: {
    userMaxes: { getMaxesForExercises: 'getMaxesForExercises' },
    workoutCalendar: { getFullProgramCalendar: 'getFullProgramCalendar' },
    gppWorkoutSessions: {
      getById: 'getById',
      getLastCompletedSessionForTemplate: 'getLastCompleted',
      updateProgress: 'updateProgress',
      completeSession: 'completeSession',
      pauseSession: 'pauseSession',
      resumeSession: 'resumeSession',
      markWorkoutStarted: 'markWorkoutStarted',
    },
  },
}))

// The route's focus: runs on mount, and again each time the test brings the
// still-mounted screen back into focus, as the router does on Resume.
const mockFocus = new Set<() => void>()
let mockParams: { id: string; from?: string; entry?: string } = { id: 'session_1' }
const mockReplace = jest.fn()
const mockBack = jest.fn()
jest.mock('expo-router', () => {
  const ReactActual = jest.requireActual('react')
  return {
    useRouter: () => ({ back: mockBack, push: jest.fn(), replace: mockReplace }),
    useLocalSearchParams: () => mockParams,
    useFocusEffect: (cb: () => void) =>
      ReactActual.useEffect(() => {
        cb()
        mockFocus.add(cb)
        return () => {
          mockFocus.delete(cb)
        }
      }, [cb]),
  }
})

// What the screen asks of keep-awake on each render (the hook's own tests
// cover that true → false lets the screen lock)
const mockKeepAwakeAsks = jest.fn()
jest.mock('../../hooks/useKeepScreenAwake', () => ({
  useKeepScreenAwake: (active: boolean) => mockKeepAwakeAsks(active),
}))
const keepAwakeNow = () => mockKeepAwakeAsks.mock.calls.at(-1)?.[0]

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
}))
jest.mock('react-native-reanimated', () => jest.requireActual('../../jest/reanimatedMock'))
jest.mock('../../hooks/useReducedMotion', () => ({ useReducedMotion: () => false }))
// Execute reads the athlete's sport and scheme (useAthleteTheme); here the sport is the default
// and the scheme is whatever useSportScheme gives (mocked or real), as before.
jest.mock('../../hooks/useAthleteTheme', () => ({
  useAthleteTheme: () => ({
    sport: 'basketball',
    scheme: (
      require('../../hooks/useSportScheme') as typeof import('../../hooks/useSportScheme')
    ).useSportScheme(),
    program: undefined,
  }),
}))

import WorkoutExecutionScreen from '../(athlete)/workout/execute/[id]'
import { AUTOSAVE_DELAY_MS } from '../../hooks/useSetLog'
import { PAUSE_TIMEOUT_MS } from '../../hooks/usePauseResume'
import { PAUSE_FAILED_MESSAGE, PAUSE_FAILED_TITLE } from '../../hooks/useExecuteScreen'

const AllTheProviders = ({ children }: { children: React.ReactNode }) => (
  <TamaguiProvider config={config}>{children}</TamaguiProvider>
)

/**
 * A session as `startSession` creates it. `withWarmupRecords` keeps the
 * warm-up's records too (open), as the server saves a new session; without it
 * the session holds the lifts only, as older builds saved them.
 */
function startSession(exercises: readonly any[], { withWarmupRecords = false } = {}) {
  const main = withWarmupRecords ? exercises : exercises.filter((e) => e.section !== 'warmup')
  mockBackend.set({
    _id: 'session_1',
    templateId: 'template_1',
    userProgramId: 'program_1',
    startedAt: Date.now() - 10 * 60_000,
    status: 'in_progress',
    template: { _id: 'template_1', name: 'Lower Body Foundation', phase: 'GPP', exercises },
    exercises: main.map((e) => ({
      exerciseId: e.exerciseId,
      completed: false,
      skipped: false,
      sets: Array.from({ length: e.sets }, open),
    })),
  })
}

/** The athlete opens the session again: the router refocuses the same instance. */
async function reopen(params: typeof mockParams) {
  mockParams = params
  await act(async () => {
    const callbacks = [...mockFocus]
    for (const cb of callbacks) cb()
  })
}

async function press(screen: ReturnType<typeof render>, testID: string) {
  await act(async () => {
    fireEvent.press(screen.getByTestId(testID))
  })
}

async function pauseAndExit(screen: ReturnType<typeof render>) {
  await press(screen, 'execute-exit')
  await press(screen, 'execute-pause-primary')
}

const loggedCount = (session: any, index: number) => {
  const exercises = session.exercises.filter((e: any) => e.exerciseId !== 'foam_roll_quads')
  return exercises[index].sets.filter((s: any) => s.completed && !s.skipped).length
}

describe('Back while the workout loads, then Resume before that pause lands (#446)', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockFocus.clear()
    mockParams = { id: 'session_1' }
  })

  /** Leaves while loading with the pause held back, then resumes with the session running. */
  async function leaveAndResume() {
    startSession(lifts)
    const running = mockBackend.session
    mockBackend.session = undefined
    let settle!: (outcome: 'lands' | 'fails') => void
    mockPause.mockImplementationOnce(
      () =>
        new Promise((resolve, reject) => {
          settle = (outcome) => {
            if (outcome === 'fails') return reject(new Error('offline'))
            const pausedAt = Date.now()
            mockBackend.set({ ...mockBackend.session, pausedAt, pauseReason: 'exit' })
            resolve({ success: true, pausedAt } as never)
          }
        })
    )
    const back = mockAndroidBack()
    const screen = render(<WorkoutExecutionScreen />, { wrapper: AllTheProviders })
    await act(async () => {
      back.press()
    })
    back.restore()
    expect(mockReplace).toHaveBeenCalledWith('/(athlete)')
    await reopen({ id: 'session_1' })
    await act(async () => mockBackend.set(running))
    expect(screen.getByTestId('execute-title')).toHaveTextContent('Goblet Squat')
    return { settle }
  }

  it("ends the pause when it lands, so the clock doesn't stop", async () => {
    const { settle } = await leaveAndResume()
    expect(mockResume).not.toHaveBeenCalled()
    await act(async () => settle('lands'))
    expect(mockResume).toHaveBeenCalledTimes(1)
    expect(mockBackend.session.pausedAt).toBeUndefined()

    // An Exit on another device after that still stands
    await act(async () =>
      mockBackend.set({ ...mockBackend.session, pausedAt: Date.now() + 1, pauseReason: 'exit' })
    )
    expect(mockResume).toHaveBeenCalledTimes(1)
    expect(mockBackend.session.pausedAt).toBeDefined()
  })

  it('leaves the running workout alone when the pause fails', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
    const { settle } = await leaveAndResume()
    await act(async () => settle('fails'))
    expect(mockResume).not.toHaveBeenCalled()
    expect(mockBackend.session.pausedAt).toBeUndefined()
    warn.mockRestore()
  })
})

describe('a pause from another device, on an open workout screen', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockFocus.clear()
    mockParams = { id: 'session_1' }
  })
  afterEach(() => {
    jest.useRealTimers()
  })

  it('an Exit there stands until the athlete logs a set here, which resumes first and then saves', async () => {
    jest.useFakeTimers()
    startSession(lifts)
    const screen = render(<WorkoutExecutionScreen />, { wrapper: AllTheProviders })
    await act(async () => {})
    expect(screen.getByTestId('execute-title')).toHaveTextContent('Goblet Squat')

    // The athlete tapped Exit on the phone; this screen is open and visible
    await act(async () => {
      mockBackend.set({ ...mockBackend.session, pausedAt: Date.now(), pauseReason: 'exit' })
    })
    // Heartbeats come and go: nothing un-pauses it
    await act(async () => {
      jest.advanceTimersByTime(5 * 60_000)
    })
    expect(mockResume).not.toHaveBeenCalled()
    expect(mockBackend.session.pausedAt).toBeDefined()

    // The athlete logs a set here: the session resumes, then the set saves
    const savesBefore = mockUpdateProgress.mock.calls.length
    await press(screen, 'execute-primary')
    expect(mockResume).toHaveBeenCalledTimes(1)
    await act(async () => {
      jest.advanceTimersByTime(AUTOSAVE_DELAY_MS)
    })
    expect(mockUpdateProgress.mock.calls.length).toBe(savesBefore + 1)
    expect(mockResume.mock.invocationCallOrder[0]).toBeLessThan(
      mockUpdateProgress.mock.invocationCallOrder[savesBefore]
    )
    expect(mockBackend.session.pausedAt).toBeUndefined()
    expect(loggedCount(mockBackend.session, 0)).toBe(1)
  })

  it('lets the screen lock while an Exit from another device holds, and keeps it on again once resumed', async () => {
    jest.useFakeTimers()
    startSession(lifts)
    const screen = render(<WorkoutExecutionScreen />, { wrapper: AllTheProviders })
    await act(async () => {})
    expect(keepAwakeNow()).toBe(true)
    await act(async () => {
      mockBackend.set({ ...mockBackend.session, pausedAt: Date.now(), pauseReason: 'exit' })
    })
    expect(keepAwakeNow()).toBe(false)
    await act(async () => {
      jest.advanceTimersByTime(5 * 60_000)
    })
    expect(keepAwakeNow()).toBe(false)
    // The athlete logs a set here: resumed, and the screen stays on again
    await press(screen, 'execute-primary')
    expect(keepAwakeNow()).toBe(true)
  })

  it('a pause from Today taking the workout for left open is resumed at once', async () => {
    jest.useFakeTimers()
    startSession(lifts)
    render(<WorkoutExecutionScreen />, { wrapper: AllTheProviders })
    await act(async () => {})
    await act(async () => {
      mockBackend.set({ ...mockBackend.session, pausedAt: Date.now(), pauseReason: 'left_open' })
    })
    expect(mockResume).toHaveBeenCalledTimes(1)
    expect(mockBackend.session.pausedAt).toBeUndefined()
  })

  it('an Exit there stands when this screen regains focus; logging a set here resumes it', async () => {
    jest.useFakeTimers()
    startSession(lifts)
    const screen = render(<WorkoutExecutionScreen />, { wrapper: AllTheProviders })
    await act(async () => {})
    await act(async () => {
      mockBackend.set({ ...mockBackend.session, pausedAt: Date.now(), pauseReason: 'exit' })
    })
    await reopen({ id: 'session_1' })
    expect(mockResume).not.toHaveBeenCalled()
    // The header says why the clock stands still
    expect(screen.getByTestId('execute-clock')).toHaveTextContent(/^Paused /)
    await press(screen, 'execute-primary')
    expect(mockResume).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('execute-clock')).not.toHaveTextContent(/Paused/)
  })
})

describe('Resume after Back', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockFocus.clear()
  })

  afterEach(() => {
    jest.useRealTimers()
  })

  it("saves what is logged after Today's Resume, moves through both lifts, and completes", async () => {
    jest.useFakeTimers()
    startSession(lifts)
    mockParams = { id: 'session_1', entry: 'direct' }
    const screen = render(<WorkoutExecutionScreen />, { wrapper: AllTheProviders })

    // Start from Today's card, log one set, then Back: the pause saves it
    expect(screen.getByTestId('execute-title')).toHaveTextContent('Goblet Squat')
    await press(screen, 'execute-primary')
    await pauseAndExit(screen)
    expect(mockPause).toHaveBeenCalledTimes(1)
    expect(mockReplace).toHaveBeenLastCalledWith('/(athlete)')
    expect(loggedCount(mockBackend.session, 0)).toBe(1)
    expect(mockBackend.session.pausedAt).toBeDefined()

    // Today's Resume opens the same session with neither `from` nor `entry`
    await reopen({ id: 'session_1' })
    expect(mockResume).toHaveBeenCalledWith({ sessionId: 'session_1' })
    expect(mockBackend.session.pausedAt).toBeUndefined()
    // Reopening shows the set the pause saved
    expect(screen.getByTestId('execute-title')).toHaveTextContent('Goblet Squat')
    expect(screen.getByTestId('execute-set-2-edit').props.accessibilityLabel).toMatch(
      /, Current\. Edit set\.$/
    )

    // A set logged after Resume reaches the backend
    await press(screen, 'execute-primary')
    await act(async () => {
      jest.advanceTimersByTime(AUTOSAVE_DELAY_MS)
    })
    expect(mockUpdateProgress).toHaveBeenCalled()
    expect(loggedCount(mockBackend.session, 0)).toBe(2)

    // Next moves on to the second lift instead of stopping on the first
    await press(screen, 'execute-next')
    expect(screen.queryByTestId('finish-title')).toBeNull()
    expect(screen.getByTestId('execute-title')).toHaveTextContent('Romanian Deadlift')

    // Finish sends the completion with every set
    await press(screen, 'execute-primary')
    await press(screen, 'execute-next')
    expect(screen.getByTestId('finish-title')).toHaveTextContent('Session complete')
    await press(screen, 'finish-primary')
    expect(mockComplete).toHaveBeenCalledTimes(1)
    const saved = mockComplete.mock.calls[0][0]
    expect(saved.sessionId).toBe('session_1')
    expect(saved.exercises.map((e: any) => e.sets.filter((s: any) => s.completed).length)).toEqual([
      2, 1,
    ])
    expect(mockBackend.session.status).toBe('completed')
    // Only one pause was ever sent
    expect(mockPause).toHaveBeenCalledTimes(1)
  })

  it("stays on the workout when the pause doesn't save, and keeps saving", async () => {
    jest.useFakeTimers()
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {})
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      startSession(lifts)
      mockParams = { id: 'session_1', entry: 'direct' }
      const screen = render(<WorkoutExecutionScreen />, { wrapper: AllTheProviders })
      await press(screen, 'execute-primary')

      // The pause fails (offline): no navigation, the athlete is told, nothing is lost
      mockPause.mockRejectedValueOnce(new Error('offline'))
      await pauseAndExit(screen)
      expect(mockReplace).not.toHaveBeenCalled()
      expect(mockBack).not.toHaveBeenCalled()
      expect(alert).toHaveBeenCalledWith(PAUSE_FAILED_TITLE, PAUSE_FAILED_MESSAGE)
      expect(screen.getByTestId('execute-title')).toHaveTextContent('Goblet Squat')
      expect(screen.getByTestId('execute-set-2-edit').props.accessibilityLabel).toMatch(
        /, Current\. Edit set\.$/
      )

      // Saving runs again: the next set autosaves with the first one
      await press(screen, 'execute-primary')
      await act(async () => {
        jest.advanceTimersByTime(AUTOSAVE_DELAY_MS)
      })
      expect(mockUpdateProgress).toHaveBeenCalled()
      expect(loggedCount(mockBackend.session, 0)).toBe(2)

      // A later pause that saves still leaves for Today
      await pauseAndExit(screen)
      expect(mockReplace).toHaveBeenLastCalledWith('/(athlete)')
      expect(loggedCount(mockBackend.session, 0)).toBe(2)
    } finally {
      alert.mockRestore()
      warn.mockRestore()
    }
  })

  it('saves the sets a failed pause held without waiting for another set', async () => {
    jest.useFakeTimers()
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {})
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      startSession(lifts)
      mockParams = { id: 'session_1', entry: 'direct' }
      const screen = render(<WorkoutExecutionScreen />, { wrapper: AllTheProviders })
      // Logged, then Exit before the autosave fires
      await press(screen, 'execute-primary')
      mockPause.mockRejectedValueOnce(new Error('offline'))
      await pauseAndExit(screen)
      expect(alert).toHaveBeenCalledWith(PAUSE_FAILED_TITLE, PAUSE_FAILED_MESSAGE)
      expect(mockUpdateProgress).not.toHaveBeenCalled()
      await act(async () => {
        jest.advanceTimersByTime(AUTOSAVE_DELAY_MS)
      })
      expect(mockUpdateProgress).toHaveBeenCalledTimes(1)
      expect(loggedCount(mockBackend.session, 0)).toBe(1)
    } finally {
      alert.mockRestore()
      warn.mockRestore()
    }
  })

  it("stays on the workout when the pause doesn't settle in time, then resumes it if it lands", async () => {
    jest.useFakeTimers()
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {})
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      startSession(lifts)
      mockParams = { id: 'session_1', entry: 'direct' }
      const screen = render(<WorkoutExecutionScreen />, { wrapper: AllTheProviders })
      await press(screen, 'execute-primary')

      let land: () => void = () => {}
      mockPause.mockImplementationOnce(
        (args: any) =>
          new Promise((resolve) => {
            land = () => {
              mockBackend.set({
                ...mockBackend.session,
                exercises: args.exercises,
                pausedAt: Date.now(),
              })
              resolve({ success: true })
            }
          })
      )
      await pauseAndExit(screen)
      expect(alert).not.toHaveBeenCalled()
      await act(async () => {
        jest.advanceTimersByTime(PAUSE_TIMEOUT_MS)
      })
      expect(alert).toHaveBeenCalledWith(PAUSE_FAILED_TITLE, PAUSE_FAILED_MESSAGE)
      expect(mockReplace).not.toHaveBeenCalled()
      expect(screen.getByTestId('execute-title')).toHaveTextContent('Goblet Squat')

      // The pause lands late: the session isn't left paused under the athlete
      await act(async () => land())
      expect(mockResume).toHaveBeenCalledWith({ sessionId: 'session_1' })
      expect(mockBackend.session.pausedAt).toBeUndefined()
    } finally {
      alert.mockRestore()
      warn.mockRestore()
    }
  })

  it('resumes a late pause that landed while a second Exit was in flight, when that Exit fails too', async () => {
    jest.useFakeTimers()
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {})
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      startSession(lifts)
      mockParams = { id: 'session_1', entry: 'direct' }
      const screen = render(<WorkoutExecutionScreen />, { wrapper: AllTheProviders })
      await press(screen, 'execute-primary')

      // The first pause doesn't settle in time: the athlete stays
      let landFirst: () => void = () => {}
      mockPause.mockImplementationOnce(
        (args: any) =>
          new Promise((resolve) => {
            landFirst = () => {
              mockBackend.set({
                ...mockBackend.session,
                exercises: args.exercises,
                pausedAt: Date.now(),
              })
              resolve({ success: true })
            }
          })
      )
      await pauseAndExit(screen)
      await act(async () => {
        jest.advanceTimersByTime(PAUSE_TIMEOUT_MS)
      })
      expect(alert).toHaveBeenCalledTimes(1)

      // A second Exit; the first pause lands while it is in flight
      let failSecond: () => void = () => {}
      mockPause.mockImplementationOnce(
        () =>
          new Promise((_resolve, reject) => {
            failSecond = () => reject(new Error('offline'))
          })
      )
      await pauseAndExit(screen)
      await act(async () => landFirst())
      // The second Exit may still pause: nothing is undone yet
      expect(mockResume).not.toHaveBeenCalled()
      expect(mockBackend.session.pausedAt).toBeDefined()

      // It fails: the athlete is still on the workout, so its clock runs again
      await act(async () => failSecond())
      expect(alert).toHaveBeenCalledTimes(2)
      expect(mockReplace).not.toHaveBeenCalled()
      expect(mockResume).toHaveBeenCalledWith({ sessionId: 'session_1' })
      expect(mockBackend.session.pausedAt).toBeUndefined()
    } finally {
      alert.mockRestore()
      warn.mockRestore()
    }
  })

  it("says the pause didn't save on the web too, where Alert.alert does nothing", async () => {
    jest.useFakeTimers()
    const nativeAlert = jest.spyOn(Alert, 'alert').mockImplementation(() => {})
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
    const webAlert = jest.fn()
    const previousAlert = (globalThis as any).window?.alert
    ;(globalThis as any).window.alert = webAlert
    try {
      startSession(lifts)
      mockParams = { id: 'session_1', entry: 'direct' }
      const screen = render(<WorkoutExecutionScreen />, { wrapper: AllTheProviders })
      await press(screen, 'execute-primary')
      mockPause.mockRejectedValueOnce(new Error('offline'))
      await press(screen, 'execute-exit')
      // The web from here (the Pause dialog is already up)
      const os = jest.replaceProperty(Platform, 'OS', 'web')
      try {
        await press(screen, 'execute-pause-primary')
      } finally {
        os.restore()
      }
      expect(webAlert).toHaveBeenCalledWith(`${PAUSE_FAILED_TITLE}\n\n${PAUSE_FAILED_MESSAGE}`)
      expect(nativeAlert).not.toHaveBeenCalled()
      expect(mockReplace).not.toHaveBeenCalled()
    } finally {
      ;(globalThis as any).window.alert = previousAlert
      nativeAlert.mockRestore()
      warn.mockRestore()
    }
  })

  it('can leave again after Resume: the second Back pauses what was added', async () => {
    startSession(lifts)
    mockParams = { id: 'session_1', entry: 'direct' }
    const screen = render(<WorkoutExecutionScreen />, { wrapper: AllTheProviders })

    await press(screen, 'execute-primary')
    await pauseAndExit(screen)
    await reopen({ id: 'session_1' })
    await press(screen, 'execute-primary')
    await pauseAndExit(screen)

    expect(mockPause).toHaveBeenCalledTimes(2)
    expect(loggedCount(mockPause.mock.calls[1][0], 0)).toBe(2)
    expect(loggedCount(mockBackend.session, 0)).toBe(2)
  })

  it("resumes from the workout detail's Resume after a Back from the warm-up", async () => {
    jest.useFakeTimers()
    startSession([warmupStep, ...lifts])
    mockParams = { id: 'session_1', from: 'today' }
    const screen = render(<WorkoutExecutionScreen />, { wrapper: AllTheProviders })

    // Back from the warm-up pauses and returns to the detail under Execute
    expect(screen.getByTestId('warmup-skip')).toBeTruthy()
    await press(screen, 'warmup-screen-back')
    expect(mockPause).toHaveBeenCalledTimes(1)
    expect(mockBack).toHaveBeenCalledTimes(1)

    // The detail's Resume opens the same session from the same tab
    await reopen({ id: 'session_1', from: 'today' })
    expect(mockResume).toHaveBeenCalledWith({ sessionId: 'session_1' })
    await press(screen, 'warmup-skip')
    expect(screen.getByTestId('execute-title')).toHaveTextContent('Goblet Squat')

    await press(screen, 'execute-primary')
    await act(async () => {
      jest.advanceTimersByTime(AUTOSAVE_DELAY_MS)
    })
    expect(mockUpdateProgress).toHaveBeenCalled()
    expect(loggedCount(mockBackend.session, 0)).toBe(1)

    await press(screen, 'execute-primary')
    await press(screen, 'execute-next')
    expect(screen.getByTestId('execute-title')).toHaveTextContent('Romanian Deadlift')
    await press(screen, 'execute-primary')
    await press(screen, 'execute-next')
    await press(screen, 'finish-primary')
    expect(mockComplete).toHaveBeenCalledTimes(1)
    const main = mockComplete.mock.calls[0][0].exercises.filter(
      (e: any) => e.exerciseId !== 'foam_roll_quads'
    )
    expect(main.map((e: any) => e.sets.filter((s: any) => s.completed).length)).toEqual([2, 1])
  })

  describe('a warm-up already done or skipped stays behind the athlete', () => {
    const warmupRecord = (session: any) =>
      session.exercises.find((e: any) => e.exerciseId === 'foam_roll_quads')

    it.each([
      ['finished', 'warmup-complete'],
      ['skipped', 'warmup-skip'],
    ])('%s, then Exit before a set: Resume opens on the first lift', async (_how, control) => {
      jest.useFakeTimers()
      startSession([warmupStep, ...lifts], { withWarmupRecords: true })
      mockParams = { id: 'session_1', from: 'today' }
      const screen = render(<WorkoutExecutionScreen />, { wrapper: AllTheProviders })

      expect(screen.getByTestId('warmup-skip')).toBeTruthy()
      await press(screen, control)
      expect(screen.getByTestId('execute-title')).toHaveTextContent('Goblet Squat')
      // Both save at once. Only a completed warm-up claims the analytics marker.
      if (control === 'warmup-complete') {
        expect(mockMarkStarted).toHaveBeenCalledWith({ sessionId: 'session_1' })
        expect(mockBackend.session.workoutStartedAt).toBeDefined()
      } else {
        expect(mockMarkStarted).not.toHaveBeenCalled()
        expect(mockBackend.session.workoutStartedAt).toBeUndefined()
      }
      expect(mockUpdateProgress).toHaveBeenCalledTimes(1)
      expect(warmupRecord(mockBackend.session)).toMatchObject({ completed: true, skipped: true })

      // Exit (pause) with nothing logged, then Resume: the screen loads again
      await pauseAndExit(screen)
      await reopen({ id: 'session_1', from: 'today' })
      expect(screen.queryByTestId('warmup-skip')).toBeNull()
      expect(screen.getByTestId('execute-title')).toHaveTextContent('Goblet Squat')
      await press(screen, 'execute-primary')
      if (control === 'warmup-skip') expect(mockBackend.session.workoutStartedAt).toBeUndefined()
      await act(async () => {
        jest.advanceTimersByTime(AUTOSAVE_DELAY_MS)
      })
      expect(mockMarkStarted).toHaveBeenCalledTimes(control === 'warmup-complete' ? 1 : 0)
      expect(mockBackend.session.workoutStartedAt).toBeDefined()
    })

    it('survives the screen mounting again (the app reopened) without a pause', async () => {
      startSession([warmupStep, ...lifts], { withWarmupRecords: true })
      mockParams = { id: 'session_1', entry: 'direct' }
      const first = render(<WorkoutExecutionScreen />, { wrapper: AllTheProviders })
      await press(first, 'warmup-complete')
      first.unmount()

      const again = render(<WorkoutExecutionScreen />, { wrapper: AllTheProviders })
      expect(again.queryByTestId('warmup-skip')).toBeNull()
      expect(again.getByTestId('execute-title')).toHaveTextContent('Goblet Squat')
    })

    it('a Back from the warm-up before finishing it opens on the warm-up again', async () => {
      startSession([warmupStep, ...lifts], { withWarmupRecords: true })
      mockParams = { id: 'session_1', from: 'today' }
      const screen = render(<WorkoutExecutionScreen />, { wrapper: AllTheProviders })

      await press(screen, 'warmup-screen-back')
      expect(mockPause).toHaveBeenCalledTimes(1)
      expect(mockMarkStarted).not.toHaveBeenCalled()
      expect(warmupRecord(mockBackend.session)).toMatchObject({ completed: false, skipped: false })
      await reopen({ id: 'session_1', from: 'today' })
      expect(screen.getByTestId('warmup-skip')).toBeTruthy()
    })
  })

  it('resumes from the workout detail after a Pause & exit mid-workout', async () => {
    startSession(lifts)
    mockParams = { id: 'session_1', from: 'program' }
    const screen = render(<WorkoutExecutionScreen />, { wrapper: AllTheProviders })

    await press(screen, 'execute-primary')
    await pauseAndExit(screen)
    await reopen({ id: 'session_1', from: 'program' })

    expect(screen.getByTestId('execute-set-2-edit').props.accessibilityLabel).toMatch(
      /, Current\. Edit set\.$/
    )
    await press(screen, 'execute-primary')
    await press(screen, 'execute-next')
    expect(mockUpdateProgress).toHaveBeenCalled()
    expect(loggedCount(mockUpdateProgress.mock.calls.at(-1)![0], 0)).toBe(2)
    expect(screen.getByTestId('execute-title')).toHaveTextContent('Romanian Deadlift')
  })

  it("doesn't restart the visit when focus returns without the athlete having left", async () => {
    startSession(lifts)
    mockParams = { id: 'session_1', entry: 'direct' }
    const screen = render(<WorkoutExecutionScreen />, { wrapper: AllTheProviders })

    await press(screen, 'execute-primary')
    await reopen({ id: 'session_1', entry: 'direct' })
    // The set logged on screen (not yet autosaved) is still there
    expect(screen.getByTestId('execute-set-2-edit').props.accessibilityLabel).toMatch(
      /, Current\. Edit set\.$/
    )
    expect(mockResume).not.toHaveBeenCalled()
  })
})
