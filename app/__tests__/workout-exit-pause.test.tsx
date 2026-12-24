import React from 'react'
import { render, fireEvent, act } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../tamagui.config'
import { FINISH_GUARD_MS } from '../../lib/finishGuard'
import { mockAndroidBack } from '../../jest/androidBack'

const exercise = (id: string, name: string, sets: number) => ({
  exerciseId: id,
  sets,
  reps: '10',
  restSeconds: 60,
  orderIndex: 0,
  exercise: { _id: id, name, instructions: '', equipment: ['dumbbell'] },
})

const template = {
  _id: 'template_1',
  name: 'Lower Body Foundation',
  phase: 'GPP',
  exercises: [
    exercise('goblet_squat', 'Goblet Squat', 3),
    exercise('romanian_deadlift', 'Romanian Deadlift', 2),
  ],
}

const sets = (logged: number, total: number) =>
  Array.from({ length: total }, (_, i) =>
    i < logged
      ? { completed: true, skipped: false, repsCompleted: 10 }
      : { completed: false, skipped: false }
  )

let mockSession: any
const mockPause = jest.fn().mockResolvedValue({ success: true })
const mockResume = jest.fn().mockResolvedValue({ success: true })
const mockAbandon = jest.fn().mockResolvedValue({ success: true })
const mockReplace = jest.fn()
const mockUpdate = jest.fn().mockResolvedValue({ success: true })
const mockComplete = jest.fn().mockResolvedValue({ success: true })
let mockFocused = true

jest.mock('convex/react', () => ({
  useConvex: () => ({ query: jest.fn() }),
  useQuery: (name: string) => (name === 'getById' ? mockSession : null),
  useMutation: (name: string) =>
    ({
      pauseSession: mockPause,
      resumeSession: mockResume,
      abandonSession: mockAbandon,
      updateProgress: mockUpdate,
      completeSession: mockComplete,
    })[name] ?? jest.fn().mockResolvedValue(undefined),
}))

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
      abandonSession: 'abandonSession',
    },
    userPrograms: { advanceToNextDay: 'advanceToNextDay' },
  },
}))

jest.mock('expo-router', () => ({
  useRouter: () => ({ back: jest.fn(), push: jest.fn(), replace: mockReplace }),
  useLocalSearchParams: () => ({ id: 'session_1' }),
  // Focus runs on mount, while the screen is in front
  useFocusEffect: (cb: () => void) =>
    jest.requireActual('react').useEffect(() => (mockFocused ? cb() : undefined), [cb]),
}))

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

const AllTheProviders = ({ children }: { children: React.ReactNode }) => (
  <TamaguiProvider config={config}>{children}</TamaguiProvider>
)

function renderSession(overrides: Record<string, unknown> = {}) {
  mockSession = {
    _id: 'session_1',
    startedAt: Date.now(),
    status: 'in_progress',
    template,
    exercises: [
      { exerciseId: 'goblet_squat', completed: false, skipped: false, sets: sets(2, 3) },
      { exerciseId: 'romanian_deadlift', completed: false, skipped: false, sets: sets(0, 2) },
    ],
    exerciseOrder: [0, 1],
    ...overrides,
  }
  return render(<WorkoutExecutionScreen />, { wrapper: AllTheProviders })
}

describe('Exiting a workout', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('pauses the session with its logged sets instead of abandoning it', async () => {
    const { getByTestId, findByTestId } = renderSession()

    fireEvent.press(getByTestId('execute-exit'))
    const pause = await findByTestId('execute-pause-primary')
    await act(async () => {
      fireEvent.press(pause)
    })

    expect(mockAbandon).not.toHaveBeenCalled()
    expect(mockPause).toHaveBeenCalledTimes(1)
    const saved = mockPause.mock.calls[0][0]
    expect(saved.sessionId).toBe('session_1')
    expect(saved.exercises[0].sets.map((s: any) => s.completed)).toEqual([true, true, false])
    expect(mockReplace).toHaveBeenCalledWith('/(athlete)')
  })

  it('tells the athlete where to pick it back up', async () => {
    const { getByTestId, findByText } = renderSession()
    fireEvent.press(getByTestId('execute-exit'))
    expect(await findByText(/Pick up where you left off from Today/)).toBeTruthy()
  })

  it('ends the pause when a paused session opens again', () => {
    renderSession({ pausedAt: Date.now() - 60_000 })
    expect(mockResume).toHaveBeenCalledWith({ sessionId: 'session_1' })
  })

  it("doesn't undo the pause when Exit's own save comes back to a still-mounted screen", async () => {
    const { getByTestId, findByTestId, rerender } = renderSession()
    fireEvent.press(getByTestId('execute-exit'))
    const pause = await findByTestId('execute-pause-primary')
    await act(async () => {
      fireEvent.press(pause)
    })
    // The query now reports the pause while the screen is still mounted
    mockSession = { ...mockSession, pausedAt: Date.now() }
    rerender(<WorkoutExecutionScreen />)
    expect(mockResume).not.toHaveBeenCalled()
  })

  it("doesn't call resume for a session that isn't paused", () => {
    renderSession()
    expect(mockResume).not.toHaveBeenCalled()
  })

  it('keeps going when the athlete backs out of the dialog', async () => {
    const { getByTestId, findByTestId, queryByTestId } = renderSession()
    fireEvent.press(getByTestId('execute-exit'))
    fireEvent.press(await findByTestId('execute-pause-keep-going'))
    expect(queryByTestId('execute-pause-dialog')).toBeNull()
    expect(mockPause).not.toHaveBeenCalled()
    expect(mockReplace).not.toHaveBeenCalled()
  })

  // The pause already carries the log: a set logged after it was lost
  it("can't be backed out of, or logged into, while the pause is on its way", async () => {
    let land!: (result: unknown) => void
    mockPause.mockReturnValueOnce(new Promise((resolve) => (land = resolve)))
    const back = mockAndroidBack()
    try {
      const { getByTestId, findByTestId } = renderSession()
      fireEvent.press(getByTestId('execute-exit'))
      const pause = await findByTestId('execute-pause-primary')
      await act(async () => {
        fireEvent.press(pause)
      })
      fireEvent.press(getByTestId('execute-pause-keep-going'))
      expect(getByTestId('execute-pause-dialog')).toBeTruthy()
      act(() => void back.press())
      expect(getByTestId('execute-pause-dialog')).toBeTruthy()
      await act(async () => {
        fireEvent.press(getByTestId('execute-primary', { includeHiddenElements: true }))
        fireEvent.press(getByTestId('execute-pause-primary'))
      })
      await act(async () => land({ success: true, pausedAt: Date.now() }))
      expect(mockPause).toHaveBeenCalledTimes(1)
      expect(mockReplace).toHaveBeenCalledWith('/(athlete)')
    } finally {
      back.restore()
    }
  })
})

describe('A second tap on the last set', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it("doesn't finish the workout, and a tap after a moment does", async () => {
    const now = jest.spyOn(Date, 'now')
    try {
      const { getByTestId } = renderSession({
        exercises: [
          { exerciseId: 'goblet_squat', completed: true, skipped: false, sets: sets(3, 3) },
          { exerciseId: 'romanian_deadlift', completed: false, skipped: false, sets: sets(1, 2) },
        ],
      })
      const tapAt = async (ms: number) => {
        now.mockReturnValue(ms)
        await act(async () => {
          fireEvent.press(getByTestId('execute-primary'))
        })
      }
      const at = Date.now()
      await tapAt(at)
      await tapAt(at + FINISH_GUARD_MS - 1)
      expect(mockComplete).not.toHaveBeenCalled()
      await tapAt(at + FINISH_GUARD_MS)
      expect(mockComplete).toHaveBeenCalledTimes(1)
    } finally {
      now.mockRestore()
    }
  })
})

describe('A session that can no longer be logged', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('says a workout discarded elsewhere is gone, and goes to Today', () => {
    const view = renderSession()
    expect(view.getByTestId('execute-exit')).toBeTruthy()
    mockSession = { ...mockSession, status: 'abandoned' }
    view.rerender(<WorkoutExecutionScreen />)
    expect(view.getByText('This workout was discarded.')).toBeTruthy()
    expect(view.queryByTestId('execute-exit')).toBeNull()
    fireEvent.press(view.getByText('Go to Today'))
    expect(mockReplace).toHaveBeenCalledWith('/(athlete)')
    expect(mockPause).not.toHaveBeenCalled()
  })

  // The stack can keep an earlier Execute under the one the athlete finishes on
  it.each([true, false])('goes to Today for a completed session only in front (%s)', (front) => {
    mockFocused = front
    try {
      renderSession({ status: 'completed', completedAt: Date.now() })
      expect(mockReplace.mock.calls.length > 0).toBe(front)
    } finally {
      mockFocused = true
    }
  })

  it('stops loading when the session does not exist', () => {
    mockSession = null
    const { getByText } = render(<WorkoutExecutionScreen />, { wrapper: AllTheProviders })
    expect(getByText('Workout not found')).toBeTruthy()
    fireEvent.press(getByText('Go to Today'))
    expect(mockReplace).toHaveBeenCalledWith('/(athlete)')
  })

  it('stops loading when the session is there but its workout is gone', () => {
    const { getByText } = renderSession({ template: null })
    expect(getByText('Workout not found')).toBeTruthy()
    fireEvent.press(getByText('Go to Today'))
    expect(mockReplace).toHaveBeenCalledWith('/(athlete)')
  })
})
