import React from 'react'
import { render, fireEvent, act, within } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../tamagui.config'

// Playtest bug: reordering in the Exercises drawer mid-workout swapped the two
// lifts and then both disappeared. Five main lifts, the first done, the
// athlete on the second; three lifts are upcoming.
const exercise = (id: string, name: string, sets: number, reps: string) => ({
  exerciseId: id,
  sets,
  reps,
  restSeconds: 60,
  orderIndex: 0,
  exercise: { _id: id, name, instructions: '', equipment: ['dumbbell'] },
})

const template = {
  _id: 'template_1',
  name: 'Lower Body Foundation',
  phase: 'GPP',
  exercises: [
    { ...exercise('cat_cow', 'Cat-Cow', 1, '10'), notes: 'Warmup' },
    exercise('goblet_squat', 'Goblet Squat', 3, '12'),
    exercise('romanian_deadlift', 'Romanian Deadlift', 3, '10'),
    exercise('split_squat', 'Split Squat', 3, '8'),
    exercise('glute_bridge', 'Glute Bridge', 3, '12'),
    exercise('dead_bug', 'Dead Bug', 2, '10'),
  ],
}

const sets = (n: number, done = false) =>
  Array.from({ length: n }, () => ({
    completed: done,
    skipped: false,
    repsCompleted: done ? 12 : undefined,
  }))

let mockSession: any
const mockUpdateProgress = jest.fn().mockResolvedValue(undefined)
const mockPauseSession = jest.fn().mockResolvedValue(undefined)

jest.mock('convex/react', () => ({
  useConvex: () => ({ query: async () => null }),
  useQuery: (name: string) => (name === 'getById' ? mockSession : null),
  useMutation: (name: string) =>
    name === 'updateProgress'
      ? mockUpdateProgress
      : name === 'pauseSession'
        ? mockPauseSession
        : jest.fn().mockResolvedValue(undefined),
}))

jest.mock('../../convex/_generated/api', () => ({
  api: {
    workoutFinish: { getBeforeFinish: 'getBeforeFinish' },
    sessionEdits: { forSession: 'forSession', save: 'saveRows' },
    gppWorkoutSessions: {
      getById: 'getById',
      getLastCompletedSessionForTemplate: 'getLastCompleted',
      updateProgress: 'updateProgress',
      completeSession: 'completeSession',
      pauseSession: 'pauseSession',
      resumeSession: 'resumeSession',
      markWorkoutStarted: 'markWorkoutStarted',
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
// Execute reads the athlete's sport and scheme (useAthleteTheme); here the sport is the default
// and the scheme is whatever useSportScheme gives (mocked or real).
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

const warmupDone = {
  exerciseId: 'cat_cow',
  completed: true,
  skipped: true,
  sets: [{ completed: true, skipped: true }],
}

// Goblet Squat done; Romanian Deadlift in hand
const midWorkout = {
  _id: 'session_1',
  startedAt: Date.now(),
  workoutStartedAt: Date.now(),
  status: 'in_progress',
  template,
  exercises: [
    warmupDone,
    { exerciseId: 'goblet_squat', completed: true, skipped: false, sets: sets(3, true) },
    { exerciseId: 'romanian_deadlift', completed: false, skipped: false, sets: sets(3) },
    { exerciseId: 'split_squat', completed: false, skipped: false, sets: sets(3) },
    { exerciseId: 'glute_bridge', completed: false, skipped: false, sets: sets(3) },
    { exerciseId: 'dead_bug', completed: false, skipped: false, sets: sets(2) },
  ],
  exerciseOrder: [1, 2, 3, 4, 5],
}

/** The drawer's rows, top to bottom, by the exercise name each shows. */
function drawerNames(getByTestId: (id: string) => any): string[] {
  const list = getByTestId('execute-queue-list')
  return within(list)
    .getAllByTestId(/^execute-queue-item-/)
    .map((node: any) => String(node.props.accessibilityLabel).split(',')[0])
}

function moveDown(getByTestId: (id: string) => any, exerciseId: string) {
  fireEvent(getByTestId(`execute-queue-grip-${exerciseId}`), 'accessibilityAction', {
    nativeEvent: { actionName: 'increment' },
  })
}

describe('Reordering upcoming lifts in the Exercises drawer mid-workout', () => {
  beforeEach(() => {
    jest.useFakeTimers()
    mockUpdateProgress.mockClear()
    mockPauseSession.mockClear()
  })
  afterEach(() => {
    jest.useRealTimers()
  })

  it('swaps the two lifts and keeps every lift in the drawer and on Execute', async () => {
    mockSession = midWorkout
    const { getByTestId, queryByTestId } = render(<WorkoutExecutionScreen />, {
      wrapper: AllTheProviders,
    })
    expect(getByTestId('execute-title')).toHaveTextContent('Romanian Deadlift')
    expect(getByTestId('execute-queue-tab-value')).toHaveTextContent('2/5')

    fireEvent.press(getByTestId('execute-queue-tab'))
    expect(drawerNames(getByTestId)).toEqual([
      'Warm-up',
      'Goblet Squat',
      'Romanian Deadlift',
      'Split Squat',
      'Glute Bridge',
      'Dead Bug',
    ])

    // Split Squat (first upcoming) one down, below Glute Bridge
    moveDown(getByTestId, 'split_squat')
    expect(drawerNames(getByTestId)).toEqual([
      'Warm-up',
      'Goblet Squat',
      'Romanian Deadlift',
      'Glute Bridge',
      'Split Squat',
      'Dead Bug',
    ])
    // Both swapped lifts are still upcoming rows the athlete can see and move
    expect(getByTestId('execute-queue-grip-glute_bridge')).toBeTruthy()
    expect(getByTestId('execute-queue-grip-split_squat')).toBeTruthy()

    // The lift in hand did not change, and Execute's Next agrees with the drawer
    fireEvent.press(getByTestId('execute-queue-close'))
    expect(queryByTestId('execute-queue-drawer')).toBeNull()
    expect(getByTestId('execute-title')).toHaveTextContent('Romanian Deadlift')
    expect(getByTestId('execute-queue-tab-value')).toHaveTextContent('2/5')
    expect(getByTestId('execute-next')).toHaveTextContent(/Glute Bridge/)

    // The new order is saved by template index
    await act(async () => {
      fireEvent.press(getByTestId('execute-exit'))
    })
    await act(async () => {
      fireEvent.press(getByTestId('execute-pause-primary'))
    })
    const paused = mockPauseSession.mock.calls.at(-1)?.[0]
    expect(paused.exerciseOrder).toEqual([1, 2, 4, 3, 5])
  })

  it('takes an order saved elsewhere mid-workout and never writes the old one back', async () => {
    mockSession = midWorkout
    const { getByTestId, rerender } = render(<WorkoutExecutionScreen />, {
      wrapper: AllTheProviders,
    })
    // Log a set on the lift in hand
    fireEvent.press(getByTestId('execute-primary'))

    // Chat saves a new order: Dead Bug next, Split Squat last
    mockSession = { ...midWorkout, exerciseOrder: [1, 2, 5, 4, 3] }
    rerender(<WorkoutExecutionScreen />)
    expect(getByTestId('execute-title')).toHaveTextContent('Romanian Deadlift')
    expect(getByTestId('execute-queue-tab-value')).toHaveTextContent('2/5')
    expect(getByTestId('execute-next')).toHaveTextContent(/Dead Bug/)
    expect(getByTestId('execute-set-1-done')).toBeTruthy()

    // The autosave of that set leaves the new order alone
    await act(async () => {
      jest.advanceTimersByTime(2500)
    })
    const saved = mockUpdateProgress.mock.calls.at(-1)?.[0]
    expect(saved.exercises[2].sets[0].completed).toBe(true)
    expect(saved.exerciseOrder).toBeUndefined()

    // So does Exit
    await act(async () => {
      fireEvent.press(getByTestId('execute-exit'))
    })
    await act(async () => {
      fireEvent.press(getByTestId('execute-pause-primary'))
    })
    const paused = mockPauseSession.mock.calls.at(-1)?.[0]
    expect(paused.exerciseOrder).toBeUndefined()
  })

  it("keeps the athlete's reorder over the server's until it is saved", async () => {
    mockSession = midWorkout
    const { getByTestId, rerender } = render(<WorkoutExecutionScreen />, {
      wrapper: AllTheProviders,
    })
    fireEvent.press(getByTestId('execute-queue-tab'))
    moveDown(getByTestId, 'split_squat')
    fireEvent.press(getByTestId('execute-queue-close'))

    // An unrelated update arrives with the server's old order still in it
    mockSession = {
      ...midWorkout,
      pausedAt: undefined,
      exercises: [...midWorkout.exercises],
    }
    rerender(<WorkoutExecutionScreen />)
    expect(getByTestId('execute-next')).toHaveTextContent(/Glute Bridge/)

    await act(async () => {
      jest.advanceTimersByTime(2500)
    })
    expect(mockUpdateProgress.mock.calls.at(-1)?.[0].exerciseOrder).toEqual([1, 2, 4, 3, 5])
  })

  // Convex updates what the screen reads in the same step as it answers a save
  it.each([
    ['its own order', [1, 2, 4, 3, 5], /Glute Bridge/],
    ['the order another phone moved back', [1, 2, 3, 4, 5], /Split Squat/],
    ['the order another phone moved on', [1, 2, 5, 4, 3], /Dead Bug/],
  ])('shows %s once its move is saved', async (_, saved, next) => {
    mockSession = midWorkout
    let land!: (answer: object) => void
    mockUpdateProgress.mockImplementationOnce(() => new Promise((resolve) => (land = resolve)))
    const { getByTestId, rerender } = render(<WorkoutExecutionScreen />, {
      wrapper: AllTheProviders,
    })
    fireEvent.press(getByTestId('execute-queue-tab'))
    moveDown(getByTestId, 'split_squat')
    fireEvent.press(getByTestId('execute-queue-close'))
    await act(async () => {
      jest.advanceTimersByTime(2500)
    })
    expect(getByTestId('execute-next')).toHaveTextContent(/Glute Bridge/)
    await act(async () => {
      // Moved back, the workout is the same as before, and nothing new comes
      if (saved.join() !== midWorkout.exerciseOrder.join()) {
        mockSession = { ...midWorkout, exerciseOrder: saved }
        rerender(<WorkoutExecutionScreen />)
      }
      land({ success: true })
    })
    expect(getByTestId('execute-next')).toHaveTextContent(next)
  })

  it('shows the order a second save puts back over the other phone’s', async () => {
    mockSession = midWorkout
    const answers: ((answer: object) => void)[] = []
    const answer = () => new Promise<object>((resolve) => answers.push(resolve))
    mockUpdateProgress.mockImplementationOnce(answer).mockImplementationOnce(answer)
    const { getByTestId, rerender } = render(<WorkoutExecutionScreen />, {
      wrapper: AllTheProviders,
    })
    fireEvent.press(getByTestId('execute-queue-tab'))
    moveDown(getByTestId, 'split_squat')
    fireEvent.press(getByTestId('execute-queue-close'))
    await act(async () => jest.advanceTimersByTime(2500))
    // A set logged while the first save is out: the second one waits in line with the same order
    fireEvent.press(getByTestId('execute-primary'))
    await act(async () => jest.advanceTimersByTime(2500))
    // The other phone moved it back, so the first answer brings nothing new
    await act(async () => answers[0]({ success: true }))
    expect(getByTestId('execute-next')).toHaveTextContent(/Split Squat/)
    expect(mockUpdateProgress.mock.calls.at(-1)?.[0].exerciseOrder).toEqual([1, 2, 4, 3, 5])
    await act(async () => {
      answers[1]({ success: true })
      for (let i = 0; i < 20; i++) await Promise.resolve()
      mockSession = { ...midWorkout, exerciseOrder: [1, 2, 4, 3, 5] }
      rerender(<WorkoutExecutionScreen />)
    })
    expect(getByTestId('execute-next')).toHaveTextContent(/Glute Bridge/)
  })

  it('resumes in the reordered order after leaving', () => {
    mockSession = { ...midWorkout, exerciseOrder: [1, 2, 4, 3, 5] }
    const { getByTestId } = render(<WorkoutExecutionScreen />, { wrapper: AllTheProviders })
    expect(getByTestId('execute-title')).toHaveTextContent('Romanian Deadlift')
    expect(getByTestId('execute-next')).toHaveTextContent(/Glute Bridge/)
    fireEvent.press(getByTestId('execute-queue-tab'))
    expect(drawerNames(getByTestId)).toEqual([
      'Warm-up',
      'Goblet Squat',
      'Romanian Deadlift',
      'Glute Bridge',
      'Split Squat',
      'Dead Bug',
    ])
  })
})
