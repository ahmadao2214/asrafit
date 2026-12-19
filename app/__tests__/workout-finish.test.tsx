import React from 'react'
import { render, fireEvent, act } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../tamagui.config'

// Finishing a workout: the last lift leads to the finish summary, and Done on
// the summary completes the session.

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
    exercise('goblet_squat', 'Goblet Squat', 2),
    exercise('romanian_deadlift', 'Romanian Deadlift', 1),
  ],
}

const logged = { completed: true, skipped: false, repsCompleted: 10, weight: 35 }
const open = { completed: false, skipped: false }

let mockSession: any
// The program calendar: `undefined` while loading, null with no program
let mockCalendar: any = null
const mockComplete = jest.fn().mockResolvedValue({ success: true })
const mockAdvance = jest.fn().mockResolvedValue({})
const mockUpdateProgress = jest.fn().mockResolvedValue({ success: true })
const mockReplace = jest.fn()

jest.mock('convex/react', () => ({
  useQuery: (name: string) =>
    name === 'getById' ? mockSession : name === 'getFullProgramCalendar' ? mockCalendar : null,
  useMutation: (name: string) =>
    ({
      completeSession: mockComplete,
      advanceToNextDay: mockAdvance,
      updateProgress: mockUpdateProgress,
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
    },
    userPrograms: { advanceToNextDay: 'advanceToNextDay' },
  },
}))

jest.mock('expo-router', () => ({
  useRouter: () => ({ back: jest.fn(), push: jest.fn(), replace: mockReplace }),
  useLocalSearchParams: () => ({ id: 'session_1' }),
  // Focus runs once, on mount
  useFocusEffect: (cb: () => void) => jest.requireActual('react').useEffect(cb, [cb]),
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

/** A session on its last lift, with one set left to log. */
function renderLastLift(overrides: Record<string, unknown> = {}) {
  mockSession = {
    _id: 'session_1',
    userProgramId: 'program_1',
    startedAt: Date.now() - 30 * 60_000,
    status: 'in_progress',
    template,
    exercises: [
      { exerciseId: 'goblet_squat', completed: true, skipped: false, sets: [logged, logged] },
      { exerciseId: 'romanian_deadlift', completed: false, skipped: false, sets: [open] },
    ],
    exerciseOrder: [0, 1],
    ...overrides,
  }
  return render(<WorkoutExecutionScreen />, { wrapper: AllTheProviders })
}

describe('Finishing a workout', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockAdvance.mockResolvedValue({})
  })

  it('opens on the last lift and offers to finish once its set is logged', () => {
    const { getByTestId, getAllByRole } = renderLastLift()
    expect(getByTestId('execute-title')).toHaveTextContent('Romanian Deadlift')
    expect(getByTestId('execute-next')).toHaveTextContent(/Finish workout/)
    fireEvent.press(getByTestId('execute-primary'))
    expect(getByTestId('execute-set-1-done')).toBeTruthy()
    expect(getAllByRole('button', { name: 'Finish Workout' })).toHaveLength(1)
    // The last set of a lift starts no rest
    expect(mockComplete).not.toHaveBeenCalled()
  })

  it('shows the summary with the strip, and completes the session on Done', async () => {
    const { getByTestId, getByText, queryAllByRole, findByTestId } = renderLastLift()
    fireEvent.press(getByTestId('execute-primary'))
    await act(async () => {
      fireEvent.press(getByTestId('execute-primary'))
    })

    expect(await findByTestId('finish-title')).toHaveTextContent('Session complete')
    expect(getByText('Every planned set logged.')).toBeTruthy()
    expect(getByText('35 lb')).toBeTruthy()
    // The strip is a Pure Board, named for the deck's opening card: the day's volume
    expect(queryAllByRole('image')).toHaveLength(0)
    expect(getByTestId('finish-strip').props.accessibilityRole).toBe('button')
    expect(getByTestId('finish-strip').props.accessibilityLabel).toMatch(
      /^Total volume, [\d,]+ lb moved\.$/
    )
    // Nothing is completed until Done
    expect(mockComplete).not.toHaveBeenCalled()

    await act(async () => {
      fireEvent.press(getByTestId('finish-primary'))
    })
    const saved = mockComplete.mock.calls[0][0]
    expect(saved.sessionId).toBe('session_1')
    expect(saved.exercises[1].sets[0]).toMatchObject({ completed: true, repsCompleted: 10 })
    // With the session just completed, so a redo of a done workout doesn't move the program on
    expect(mockAdvance).toHaveBeenCalledWith({ programId: 'program_1', sessionId: 'session_1' })
    expect(mockReplace).toHaveBeenCalledWith('/(athlete)')
  })

  it('can finish with sets left, and the summary says so', async () => {
    const { getByTestId, getByText, findByTestId } = renderLastLift()
    await act(async () => {
      fireEvent.press(getByTestId('execute-next'))
    })
    expect(await findByTestId('finish-title')).toBeTruthy()
    expect(getByText('2 of 3 planned sets logged.')).toBeTruthy()
    expect(getByText('Not logged')).toBeTruthy()
  })

  it('offers the check-in when the phase is over, and says the check-in moves the athlete on', async () => {
    mockAdvance.mockResolvedValue({ triggerReassessment: true, completedPhase: 'GPP' })
    const { getByTestId, findByTestId, getByText, queryByText } = renderLastLift()
    await act(async () => {
      fireEvent.press(getByTestId('execute-next'))
    })
    await act(async () => {
      fireEvent.press(await findByTestId('finish-primary'))
    })

    expect(getByText('Your Build phase is over')).toBeTruthy()
    // The check-in has no repeat choice: it unlocks the next phase
    expect(getByText('A 3-step check-in unlocks Train.')).toBeTruthy()
    expect(queryByText(/repeat/i)).toBeNull()
    expect(mockReplace).not.toHaveBeenCalled()
    fireEvent.press(getByTestId('finish-prompt-primary'))
    expect(mockReplace).toHaveBeenCalledWith('/(reassessment)/celebration')
  })

  it('after the last phase, the prompt says the check-in starts a new Build cycle', async () => {
    mockAdvance.mockResolvedValue({ triggerReassessment: true, completedPhase: 'SSP' })
    const { getByTestId, findByTestId, getByText, queryByText } = renderLastLift()
    await act(async () => {
      fireEvent.press(getByTestId('execute-next'))
    })
    await act(async () => {
      fireEvent.press(await findByTestId('finish-primary'))
    })
    expect(getByText('Your Sharpen phase is over')).toBeTruthy()
    // The backend starts Build again by itself after Sharpen: no choice to make
    expect(getByText('Check in to start a new Build cycle.')).toBeTruthy()
    expect(queryByText("Check in to choose what's next.")).toBeNull()
  })

  it('goes back to Today when completing fails', async () => {
    const error = jest.spyOn(console, 'error').mockImplementation(() => {})
    try {
      mockComplete.mockRejectedValueOnce(new Error('offline'))
      const { getByTestId, findByTestId } = renderLastLift()
      await act(async () => {
        fireEvent.press(getByTestId('execute-next'))
      })
      await act(async () => {
        fireEvent.press(await findByTestId('finish-primary'))
      })
      expect(mockReplace).toHaveBeenCalledWith('/(athlete)')
    } finally {
      error.mockRestore()
    }
  })

  it('says so when the workout has no exercises', () => {
    const { getByText } = renderLastLift({
      template: { ...template, exercises: [] },
      exercises: [],
    })
    expect(getByText('No exercises found in this workout')).toBeTruthy()
  })

  it('waits on the instrument ground while the session loads', () => {
    mockSession = undefined
    const { getByText } = render(<WorkoutExecutionScreen />, { wrapper: AllTheProviders })
    expect(getByText('Loading workout…', { includeHiddenElements: true })).toBeTruthy() // hidden from screen readers until the 450 ms delay
  })

  it('fills in the week when the calendar lands just after the summary froze', async () => {
    mockCalendar = undefined
    const slot = (templateId: string, day: number, isCompleted: boolean) => ({
      templateId,
      phase: 'GPP',
      week: 3,
      day,
      isCompleted,
    })
    const { getByTestId, findByTestId, rerender } = renderLastLift({ templateId: 'template_1' })
    fireEvent.press(getByTestId('execute-primary'))
    await act(async () => {
      fireEvent.press(getByTestId('execute-primary'))
    })
    await findByTestId('finish-title')
    // Still loading: no week card is made up, the deck opens on the day's volume
    expect(getByTestId('finish-strip').props.accessibilityLabel).toMatch(/^Total volume/)

    mockCalendar = {
      calendarData: {
        '2026-11-23': { workouts: [slot('template_a', 1, true), slot('template_b', 2, true)] },
        '2026-11-27': { workouts: [slot('template_1', 3, false)] },
      },
      trainingDays: [1, 3, 5],
      currentPhase: 'GPP',
      currentWeek: 3,
      currentDay: 3,
    }
    await act(async () => {
      rerender(<WorkoutExecutionScreen />)
    })
    // The week this session closes opens the deck now
    expect(getByTestId('finish-strip').props.accessibilityLabel).toBe(
      'Week 3 complete, 3 of 3 sessions.'
    )
    // The logged sets stayed as they were frozen
    expect(getByTestId('finish-title')).toHaveTextContent('Session complete')
    mockCalendar = null
  })
})
