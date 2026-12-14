import React from 'react'
import { act, fireEvent, render } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../tamagui.config'

const exercise = (id: string, name: string, sets: number) => ({
  exerciseId: id,
  sets,
  reps: '10',
  restSeconds: 60,
  orderIndex: 0,
  exercise: { _id: id, name, instructions: '', equipment: ['dumbbell'] },
})

const sets = (logged: number, total: number) =>
  Array.from({ length: total }, (_, i) =>
    i < logged
      ? { completed: true, skipped: false, repsCompleted: 10 }
      : { completed: false, skipped: false }
  )

const mockSession = {
  _id: 'session_1',
  templateId: 'template_1',
  startedAt: Date.now(),
  status: 'in_progress',
  template: {
    _id: 'template_1',
    name: 'Lower Body Foundation',
    phase: 'GPP',
    exercises: [
      exercise('goblet_squat', 'Goblet Squat', 3),
      exercise('romanian_deadlift', 'Romanian Deadlift', 2),
    ],
  },
  exercises: [
    { exerciseId: 'goblet_squat', completed: false, skipped: false, sets: sets(1, 3) },
    { exerciseId: 'romanian_deadlift', completed: false, skipped: false, sets: sets(0, 2) },
  ],
  exerciseOrder: [0, 1],
}

jest.mock('convex/react', () => ({
  useQuery: (name: string) => (name === 'getById' ? mockSession : null),
  useMutation: () => jest.fn().mockResolvedValue(undefined),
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
  useRouter: () => ({ back: jest.fn(), push: jest.fn(), replace: jest.fn() }),
  useLocalSearchParams: () => ({ id: 'session_1' }),
  useFocusEffect: (cb: () => void) => jest.requireActual('react').useEffect(cb, [cb]),
}))
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
}))
jest.mock('react-native-reanimated', () => jest.requireActual('../../jest/reanimatedMock'))
jest.mock('../../hooks/useReducedMotion', () => ({ useReducedMotion: () => false }))
jest.mock('../../hooks/useSportScheme', () => ({ useSportScheme: () => 'whiteboard' }))
// Execute reads the athlete's sport for the form demo (useAthleteTheme); here it is the default
jest.mock('../../hooks/useAthleteTheme', () => ({
  useAthleteTheme: () => ({ sport: 'basketball', scheme: 'whiteboard', program: undefined }),
}))

const mockBugSheet = jest.fn()
jest.mock('../../components/feedback', () => ({
  BugReportSheet: (props: unknown) => {
    mockBugSheet(props)
    return null
  },
}))

// eslint-disable-next-line import/first
import WorkoutExecutionScreen from '../(athlete)/workout/execute/[id]'

const AllTheProviders = ({ children }: { children: React.ReactNode }) => (
  <TamaguiProvider config={config}>{children}</TamaguiProvider>
)

describe('Execute: report the lift in hand', () => {
  beforeEach(() => mockBugSheet.mockClear())

  it('has one report control, named for the lift in hand', () => {
    const { getAllByRole } = render(<WorkoutExecutionScreen />, { wrapper: AllTheProviders })
    expect(
      getAllByRole('button', { name: /report/i }).map((b) => b.props.accessibilityLabel)
    ).toEqual(['Report a problem with Goblet Squat'])
  })

  it('opens a workout_execute bug report with the session, workout and exercise', async () => {
    const { getByTestId } = render(<WorkoutExecutionScreen />, { wrapper: AllTheProviders })
    expect(mockBugSheet).not.toHaveBeenCalled()

    await act(async () => {
      fireEvent.press(getByTestId('execute-report'))
    })

    expect(mockBugSheet).toHaveBeenLastCalledWith(
      expect.objectContaining({
        open: true,
        source: 'workout_execute',
        screenRoute: '/(athlete)/workout/execute/[id]',
        workoutContext: {
          gppSessionId: 'session_1',
          templateId: 'template_1',
          exerciseId: 'goblet_squat',
          exerciseName: 'Goblet Squat',
        },
      })
    )
  })
})
