import React from 'react'
import { fireEvent, render } from '@testing-library/react-native'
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

let mockTemplate: any = {
  _id: 'template_1',
  name: 'Lower Body Foundation',
  phase: 'SPP',
  week: 1,
  scheduledWeek: 1,
  day: 1,
  estimatedDurationMinutes: 40,
  exercises: [
    exercise('goblet_squat', 'Goblet Squat'),
    exercise('romanian_deadlift', 'Romanian Deadlift'),
  ],
}
let mockUnlocked: any = { phases: ['GPP', 'SPP'] }
let mockReassessment: any = null

jest.mock('convex/react', () => ({
  useQuery: (name: string) =>
    ({
      getWorkoutWithScaling: mockTemplate,
      getUnlockedPhases: mockUnlocked,
      getReassessmentStatus: mockReassessment,
    })[name] ?? null,
  useMutation: () => jest.fn(),
}))

jest.mock('../../convex/_generated/api', () => ({
  api: {
    programTemplates: { getWorkoutWithScaling: 'getWorkoutWithScaling' },
    userMaxes: { setMaxBySlug: 'setMaxBySlug', setMultipleMaxes: 'setMultipleMaxes' },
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
  useRouter: () => ({
    back: jest.fn(),
    push: jest.fn(),
    replace: jest.fn(),
    canGoBack: () => true,
    canDismiss: () => false,
  }),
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
let mockScheme: 'chalkboard' | 'whiteboard' = 'whiteboard'
jest.mock('../../hooks/useSportScheme', () => ({ useSportScheme: () => mockScheme }))

// eslint-disable-next-line import/first
import WorkoutDetailScreen from '../(athlete)/workout/[id]'
// eslint-disable-next-line import/first
import { SPORT_SCHEMES, paint, paintedColors, sportPaint } from '../../jest/sportPaint'

const AllTheProviders = ({ children }: { children: React.ReactNode }) => (
  <TamaguiProvider config={config}>{children}</TamaguiProvider>
)

describe('Workout detail on the sport theme', () => {
  afterEach(() => {
    mockScheme = 'whiteboard'
    mockUnlocked = { phases: ['GPP', 'SPP'] }
    mockReassessment = null
  })

  it.each(SPORT_SCHEMES)(
    'paints the %s instrument with the neutral Start button and the phase as a word',
    (scheme) => {
      mockScheme = scheme
      const colors = sportPaint(scheme)
      const { getByTestId, getAllByRole, queryByText } = render(<WorkoutDetailScreen />, {
        wrapper: AllTheProviders,
      })
      expect(paint(getByTestId('workout-detail')).backgroundColor).toBe(colors.ground)
      expect(getAllByRole('button', { name: 'Start Workout' })).toHaveLength(1)
      expect(paint(getByTestId('workout-detail-primary')).backgroundColor).toBe(colors.button)
      expect(getByTestId('workout-detail-context')).toHaveTextContent('Train · Week 1')
      expect(getByTestId('workout-detail-meta')).toHaveTextContent('40 min · 2 exercises')
      expect(queryByText(/GPP|SPP|SSP/)).toBeNull()
      // The old phase fills (light and dark), deleted in issue #210
      const fills = ['#3B82F6', '#1D4ED8', '#1E3A8A', '#BFDBFE', '#60A5FA']
      const painted = paintedColors(getByTestId('workout-detail'))
      expect(painted.length).toBeGreaterThan(10)
      expect(
        painted.filter((c) =>
          [...fills, '#2563EB', '#EFF6FF', '#DBEAFE', colors.board.toUpperCase()].includes(c)
        )
      ).toEqual([])
    }
  )

  it('shows the grips only while reordering, and opens a lift only while not', () => {
    const { getByLabelText, getByRole, getByTestId, queryAllByTestId, queryByTestId, queryByRole } =
      render(<WorkoutDetailScreen />, { wrapper: AllTheProviders })
    const grips = () => queryAllByTestId(/workout-detail-lift-.*-grip$/)
    expect(grips()).toHaveLength(0)

    fireEvent.press(getByRole('button', { name: 'Reorder exercises' }))
    expect(grips()).toHaveLength(2)
    expect(queryByRole('button', { name: /^Goblet Squat, / })).toBeNull()
    // Nor is it a stop that does nothing: a Pressable takes focus even with no onPress
    expect(getByLabelText(/^Goblet Squat, /).props.focusable).not.toBe(true)
    expect(queryByTestId('workout-detail-lift-sheet')).toBeNull()

    fireEvent.press(getByRole('button', { name: 'Done reordering' }))
    expect(grips()).toHaveLength(0)
    fireEvent.press(getByRole('button', { name: /^Goblet Squat, / }))
    expect(getByTestId('workout-detail-lift-sheet')).toBeTruthy()
  })

  it('moves a lift down from the grip without a drag, and keeps the order after Done', () => {
    const { getByTestId, getAllByTestId } = render(<WorkoutDetailScreen />, {
      wrapper: AllTheProviders,
    })
    fireEvent.press(getByTestId('workout-detail-reorder'))
    const grip = getByTestId('workout-detail-lift-goblet_squat-grip')
    expect(grip.props.accessibilityActions).toEqual([
      { name: 'decrement', label: 'Move up' },
      { name: 'increment', label: 'Move down' },
    ])
    const before = getAllByTestId(/workout-detail-lift-.*-grip$/).map((node) => node.props.testID)
    fireEvent(grip, 'accessibilityAction', { nativeEvent: { actionName: 'increment' } })
    const after = getAllByTestId(/workout-detail-lift-.*-grip$/).map((node) => node.props.testID)
    expect(after).toEqual([before[1], before[0]])

    fireEvent.press(getByTestId('workout-detail-reorder'))
    const rows = getAllByTestId(/workout-detail-lift-.*-value$/).map((node) => node.props.testID)
    expect(rows).toEqual([before[1], before[0]].map((id) => id.replace(/-grip$/, '-value')))
  })

  it('names the locked phase as a word', () => {
    mockTemplate = { ...mockTemplate, phase: 'SSP' }
    try {
      const { getByText, queryByText, queryByTestId } = render(<WorkoutDetailScreen />, {
        wrapper: AllTheProviders,
      })
      expect(getByText(/complete Train to unlock/)).toBeTruthy()
      expect(queryByText(/GPP|SPP|SSP/)).toBeNull()
      // A locked workout can be read but not started
      expect(queryByTestId('workout-detail-primary')).toBeNull()
      expect(queryByTestId('workout-detail-reorder')).toBeNull()
    } finally {
      mockTemplate = { ...mockTemplate, phase: 'SPP' }
    }
  })
})
