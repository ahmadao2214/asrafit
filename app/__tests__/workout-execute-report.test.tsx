import React from 'react'
import { act, fireEvent, render } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../tamagui.config'
import { mockAndroidBack } from '../../jest/androidBack'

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

const BASE_SESSION = {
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

// Two lifts that share a name, queued second-first: the lift in hand is the
// second template exercise, so only its own id can name it
const DUPLICATE_NAMES_SESSION = {
  ...BASE_SESSION,
  template: {
    ...BASE_SESSION.template,
    exercises: [
      exercise('goblet_squat_a', 'Goblet Squat', 3),
      { ...exercise('goblet_squat_b', 'Goblet Squat', 2), orderIndex: 1 },
    ],
  },
  exercises: [
    { exerciseId: 'goblet_squat_a', completed: false, skipped: false, sets: sets(0, 3) },
    { exerciseId: 'goblet_squat_b', completed: false, skipped: false, sets: sets(1, 2) },
  ],
  exerciseOrder: [1, 0],
}

let mockSession: typeof BASE_SESSION = BASE_SESSION
const mockQueryNames: string[] = []

jest.mock('convex/react', () => ({
  useConvex: () => ({ query: jest.fn() }),
  useQuery: (name: string) => {
    mockQueryNames.push(name)
    return name === 'getById' ? mockSession : null
  },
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
  BugReportSheet: (props: { onOpenChange: (open: boolean) => void }) => {
    mockBugSheet(props)
    // Closes on Back like the SystemSheet it stands in for
    jest
      .requireActual('../../hooks/useAndroidBackSheet')
      .useAndroidBackSheet(true, () => props.onOpenChange(false))
    const { View } = jest.requireActual('react-native')
    return <View testID="report-open" />
  },
}))

// eslint-disable-next-line import/first
import { BugReporter } from '../../components/feedback/BugAction'
import WorkoutExecutionScreen from '../(athlete)/workout/execute/[id]'

const AllTheProviders = ({ children }: { children: React.ReactNode }) => (
  <TamaguiProvider config={config}>{children}</TamaguiProvider>
)

describe('Execute: report the lift in hand', () => {
  beforeEach(() => {
    mockBugSheet.mockClear()
    mockQueryNames.length = 0
    mockSession = BASE_SESSION
  })

  it('dismisses the report on Back before pausing the workout', () => {
    const back = mockAndroidBack()
    try {
      const { getByTestId, queryByTestId } = render(<WorkoutExecutionScreen />, {
        wrapper: AllTheProviders,
      })
      fireEvent.press(getByTestId('execute-report'))
      expect(getByTestId('report-open')).toBeTruthy()
      expect(back.press()).toBe(true)
      expect(queryByTestId('report-open')).toBeNull()
      expect(queryByTestId('execute-pause-primary')).toBeNull()
      expect(getByTestId('execute-set-2-hero')).toBeTruthy()
      expect(back.press()).toBe(true)
      expect(getByTestId('execute-pause-primary')).toBeTruthy()
    } finally {
      back.restore()
    }
  })

  it('has one report control, named for the lift in hand', () => {
    const { getAllByRole } = render(<WorkoutExecutionScreen />, { wrapper: AllTheProviders })
    expect(
      getAllByRole('button', { name: /report/i }).map((b) => b.props.accessibilityLabel)
    ).toEqual(['Report a problem with Goblet Squat'])
  })

  it('opens a workout_execute bug report with the workout, exercise and one-based set', async () => {
    const { getByTestId } = render(<WorkoutExecutionScreen />, { wrapper: AllTheProviders })
    expect(mockBugSheet).not.toHaveBeenCalled()

    await act(async () => {
      fireEvent.press(getByTestId('execute-report'))
    })

    expect(mockBugSheet).toHaveBeenLastCalledWith(
      expect.objectContaining({
        open: true,
        source: 'workout_execute',
        screenRoute: 'workout_execute',
        workoutContext: {
          workoutName: 'Lower Body Foundation',
          setNumber: 2,
          exerciseName: 'Goblet Squat',
        },
      })
    )
  })

  it('uses the reordered lift without exposing its id when two lifts share a name', async () => {
    mockSession = DUPLICATE_NAMES_SESSION
    const { getByTestId } = render(<WorkoutExecutionScreen />, { wrapper: AllTheProviders })

    await act(async () => {
      fireEvent.press(getByTestId('execute-report'))
    })

    expect(mockBugSheet).toHaveBeenLastCalledWith(
      expect.objectContaining({
        workoutContext: {
          workoutName: 'Lower Body Foundation',
          setNumber: 2,
          exerciseName: 'Goblet Squat',
        },
      })
    )
  })

  it('keeps a way to report a workout with no exercises', () => {
    mockSession = {
      ...BASE_SESSION,
      template: { ...BASE_SESSION.template, exercises: [] },
      exercises: [],
      exerciseOrder: [],
    }
    const open = jest.fn()
    const { getByRole, getByTestId } = render(
      <BugReporter.Provider value={{ current: 'workout_execute', reporting: false, open }}>
        <WorkoutExecutionScreen />
      </BugReporter.Provider>,
      { wrapper: AllTheProviders }
    )
    expect(getByTestId('execute-empty')).toBeTruthy()
    fireEvent.press(getByRole('button', { name: /report/i }))
    expect(open).toHaveBeenCalledWith({ screen: 'workout_execute', control: 'screen' })
  })

  it('keeps the set edit sheet free of its own report control', async () => {
    const open = jest.fn()
    const { getByTestId, queryByRole } = render(
      <BugReporter.Provider value={{ current: 'workout_execute', reporting: false, open }}>
        <WorkoutExecutionScreen />
      </BugReporter.Provider>,
      { wrapper: AllTheProviders }
    )
    fireEvent.press(getByTestId('execute-set-3-edit'))
    await act(async () => {})
    expect(getByTestId('execute-set-edit-load-increment')).toBeTruthy()
    expect(queryByRole('button', { name: /report/i })).toBeNull()
    expect(open).not.toHaveBeenCalled()
  })

  it('reads the session only through the screen hook, with no second subscription', () => {
    render(<WorkoutExecutionScreen />, { wrapper: AllTheProviders })
    // The hook reads both once per render; a second session read in the route
    // would double the first count
    const sessionReads = mockQueryNames.filter((name) => name === 'getById').length
    const hookRenders = mockQueryNames.filter((name) => name === 'getLastCompleted').length
    expect(hookRenders).toBeGreaterThan(0)
    expect(sessionReads).toBe(hookRenders)
  })
})
