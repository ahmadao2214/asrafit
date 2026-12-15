import React from 'react'
import { act, fireEvent, render, within } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../tamagui.config'

const exercise = (id: string, name: string) => ({
  exerciseId: id,
  sets: 3,
  reps: '10',
  restSeconds: 60,
  orderIndex: 0,
  section: 'main',
  exercise: { _id: id, name, instructions: '', equipment: [] },
})

const mockTemplate = {
  _id: 'template_1',
  name: 'Lower Body Foundation',
  phase: 'GPP',
  week: 1,
  day: 1,
  estimatedDurationMinutes: 40,
  exercises: [
    exercise('goblet_squat', 'Goblet Squat'),
    exercise('romanian_deadlift', 'Romanian Deadlift'),
  ],
}
let mockSession: any = null
let mockLastCompleted: any = null

jest.mock('convex/react', () => ({
  useQuery: (name: string) =>
    ({
      getWorkoutWithScaling: mockTemplate,
      getSessionForTemplate: mockSession,
      getLastCompletedSessionForTemplate: mockLastCompleted,
      getUnlockedPhases: { phases: ['GPP'] },
      getReassessmentStatus: null,
    })[name] ?? null,
  useMutation: () => jest.fn(),
}))

jest.mock('../../convex/_generated/api', () => ({
  api: {
    programTemplates: { getWorkoutWithScaling: 'getWorkoutWithScaling' },
    gppWorkoutSessions: {
      getSessionForTemplate: 'getSessionForTemplate',
      getLastCompletedSessionForTemplate: 'getLastCompletedSessionForTemplate',
      getCurrentSession: 'getCurrentSession',
      startSession: 'startSession',
      reorderExercises: 'reorderExercises',
    },
    userPrograms: {
      getUnlockedPhases: 'getUnlockedPhases',
      getReassessmentStatus: 'getReassessmentStatus',
    },
    scheduleOverrides: { setTodayFocus: 'setTodayFocus', getTodayWorkout: 'getTodayWorkout' },
  },
}))

jest.mock('expo-router', () => ({
  useRouter: () => ({ back: jest.fn(), push: jest.fn(), replace: jest.fn(), navigate: jest.fn() }),
  useLocalSearchParams: () => ({ id: 'template_1' }),
}))
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
}))
jest.mock('../../hooks/useAuth', () => ({
  useAuth: () => ({ user: { _id: 'user_1', name: 'Test Athlete' }, isLoading: false }),
}))
jest.mock('react-native-reanimated', () => jest.requireActual('../../jest/reanimatedMock'))
jest.mock('../../hooks/useReducedMotion', () => ({ useReducedMotion: () => false }))
jest.mock('../../hooks/useSportScheme', () => ({ useSportScheme: () => 'whiteboard' }))

const mockBugSheet = jest.fn()
jest.mock('../../components/feedback', () => ({
  BugReportSheet: (props: unknown) => {
    mockBugSheet(props)
    return null
  },
}))
jest.mock('../../components/ReplayExcludedSurface', () => {
  const { createElement } = jest.requireActual('react')
  const { View } = jest.requireActual('react-native')
  return {
    ReplayExcludedSurface: ({ children }: { children: React.ReactNode }) =>
      createElement(View, { testID: 'replay-excluded' }, children),
  }
})

// eslint-disable-next-line import/first
import WorkoutDetailRoute from '../(athlete)/workout/[id]'

const AllTheProviders = ({ children }: { children: React.ReactNode }) => (
  <TamaguiProvider config={config}>{children}</TamaguiProvider>
)

describe('Workout detail: report and replay privacy', () => {
  beforeEach(() => {
    mockBugSheet.mockClear()
    mockSession = null
    mockLastCompleted = null
  })

  it('draws the detail inside the replay-excluded surface', () => {
    const { getByTestId } = render(<WorkoutDetailRoute />, { wrapper: AllTheProviders })
    expect(within(getByTestId('replay-excluded')).getByTestId('workout-detail')).toBeTruthy()
  })

  it('has one report control, labelled for the workout', () => {
    const { getAllByRole } = render(<WorkoutDetailRoute />, { wrapper: AllTheProviders })
    expect(
      getAllByRole('button', { name: /report/i }).map((b) => b.props.accessibilityLabel)
    ).toEqual(['Report a problem with this workout'])
  })

  it('opens a workout_detail bug report filed against the workout and its session', async () => {
    mockSession = { _id: 'session_1', status: 'in_progress', templateId: 'template_1' }
    const { getByTestId } = render(<WorkoutDetailRoute />, { wrapper: AllTheProviders })
    expect(mockBugSheet).not.toHaveBeenCalled()

    await act(async () => {
      fireEvent.press(getByTestId('workout-detail-report'))
    })

    expect(mockBugSheet).toHaveBeenLastCalledWith(
      expect.objectContaining({
        open: true,
        source: 'workout_detail',
        screenRoute: '/(athlete)/workout/[id]',
        workoutContext: { templateId: 'template_1', gppSessionId: 'session_1' },
      })
    )
  })

  describe('a completed workout, opened as its review', () => {
    beforeEach(() => {
      mockSession = { _id: 'session_done', status: 'completed', templateId: 'template_1' }
      mockLastCompleted = {
        _id: 'session_done',
        status: 'completed',
        templateId: 'template_1',
        startedAt: 1_700_000_000_000,
        completedAt: 1_700_002_400_000,
        totalDurationSeconds: 2400,
        exercises: [],
      }
    })

    it('draws the review with one report control, labelled for the workout', () => {
      const { getByTestId, getAllByRole } = render(<WorkoutDetailRoute />, {
        wrapper: AllTheProviders,
      })
      expect(within(getByTestId('replay-excluded')).getByTestId('workout-review')).toBeTruthy()
      expect(
        getAllByRole('button', { name: /report/i }).map((b) => b.props.accessibilityLabel)
      ).toEqual(['Report a problem with this workout'])
    })

    it('files the report against the workout and the completed session', async () => {
      const { getByTestId } = render(<WorkoutDetailRoute />, { wrapper: AllTheProviders })

      await act(async () => {
        fireEvent.press(getByTestId('workout-review-report'))
      })

      expect(mockBugSheet).toHaveBeenLastCalledWith(
        expect.objectContaining({
          open: true,
          source: 'workout_detail',
          screenRoute: '/(athlete)/workout/[id]',
          workoutContext: { templateId: 'template_1', gppSessionId: 'session_done' },
        })
      )
    })
  })
})
