import React from 'react'
import { render, fireEvent, act } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../tamagui.config'

// Playtest: "It just says Not logged, so if you have partial sets it just
// doesn't log the workout." Sets entered in Set edit must be logged.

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
const mockComplete = jest.fn().mockResolvedValue({ success: true })
const mockUpdateProgress = jest.fn().mockResolvedValue({ success: true })
const mockReplace = jest.fn()

// These tests tap faster than a thumb: no wait between the last set and Finish
jest.mock('../../lib/finishGuard', () => ({ FINISH_GUARD_MS: 0 }))

jest.mock('convex/react', () => ({
  useConvex: () => ({ query: async () => null }),
  useQuery: (name: string) => (name === 'getById' ? mockSession : null),
  useMutation: (name: string) =>
    ({
      completeSession: mockComplete,
      updateProgress: mockUpdateProgress,
    })[name] ?? jest.fn().mockResolvedValue(undefined),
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
    },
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
import { workoutReviewData } from '../../lib/workoutScreens'

const AllTheProviders = ({ children }: { children: React.ReactNode }) => (
  <TamaguiProvider config={config}>{children}</TamaguiProvider>
)

const threeLifts = {
  ...template,
  exercises: [
    exercise('goblet_squat', 'Goblet Squat', 3),
    exercise('romanian_deadlift', 'Romanian Deadlift', 3),
    exercise('split_squat', 'Split Squat', 2),
  ],
}

function renderFresh() {
  mockSession = {
    _id: 'session_1',
    userProgramId: 'program_1',
    startedAt: Date.now() - 10 * 60_000,
    workoutStartedAt: Date.now() - 10 * 60_000,
    status: 'in_progress',
    template: threeLifts,
    exercises: [
      { exerciseId: 'goblet_squat', completed: false, skipped: false, sets: [open, open, open] },
      {
        exerciseId: 'romanian_deadlift',
        completed: false,
        skipped: false,
        sets: [open, open, open],
      },
      { exerciseId: 'split_squat', completed: false, skipped: false, sets: [open, open] },
    ],
    exerciseOrder: [0, 1, 2],
  }
  return render(<WorkoutExecutionScreen />, { wrapper: AllTheProviders })
}

// A full Execute run-through; CI load can push it past the 5s default
jest.setTimeout(20000)

describe('A partly done workout logs every set the athlete entered', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('asks how many on a range of reps, once, and opens at last time’s number', async () => {
    const lunge = {
      ...exercise('reverse_lunge', 'Reverse Lunge', 2),
      scaledReps: '8',
      repsTo: 20,
      repsLast: 15,
      targetWeight: 25,
    }
    mockSession = {
      _id: 'session_1',
      userProgramId: 'program_1',
      startedAt: Date.now(),
      status: 'in_progress',
      template: { ...template, exercises: [lunge] },
      exercises: [{ exerciseId: 'reverse_lunge', ...open, sets: [open, open] }],
      exerciseOrder: [0],
    }
    const { getByTestId, queryByTestId, findByTestId } = render(<WorkoutExecutionScreen />, {
      wrapper: AllTheProviders,
    })
    fireEvent.press(getByTestId('execute-primary'))
    expect(queryByTestId('execute-set-1-done')).toBeNull()
    fireEvent.press(getByTestId('execute-set-edit-reps-increment'))
    fireEvent.press(getByTestId('execute-set-edit-primary'))
    expect(getByTestId('execute-set-1-done')).toBeOnTheScreen()
    // The second copies it
    fireEvent.press(getByTestId('execute-primary'))
    expect(getByTestId('execute-set-2-done')).toBeOnTheScreen()
    fireEvent.press(getByTestId('execute-primary'))
    await findByTestId('finish-line')
    await act(async () => {
      fireEvent.press(getByTestId('finish-primary'))
    })
    const { sets } = mockComplete.mock.calls[0][0].exercises[0]
    expect(sets.map((set: any) => [set.weight, set.repsCompleted])).toEqual([
      [25, 16],
      [25, 16],
    ])
  })

  it('logs a Box Jump from the editor with the load cleared and another with Log Set', async () => {
    const jump = {
      ...exercise('box_jump', 'Box Jump', 2),
      scaledReps: '6',
      exercise: {
        name: 'Box Jump',
        slug: 'box_jump',
        equipment: ['plyo_box'],
        tags: ['plyometric'],
      },
    }
    mockSession = {
      _id: 'session_1',
      userProgramId: 'program_1',
      startedAt: Date.now(),
      status: 'in_progress',
      template: { ...template, name: 'Power & Conditioning', exercises: [jump] },
      exercises: [{ exerciseId: 'box_jump', ...open, sets: [open, open] }],
      exerciseOrder: [0],
    }
    const { getByTestId, findByTestId } = render(<WorkoutExecutionScreen />, {
      wrapper: AllTheProviders,
    })
    fireEvent.press(getByTestId('execute-set-1-edit'))
    fireEvent.changeText(getByTestId('execute-set-edit-load-value'), '')
    fireEvent.press(getByTestId('execute-set-edit-reps-decrement'))
    fireEvent.press(getByTestId('execute-set-edit-primary'))
    expect(getByTestId('execute-set-1-done')).toBeOnTheScreen()
    fireEvent.press(getByTestId('execute-primary'))
    expect(getByTestId('execute-set-2-done')).toBeOnTheScreen()
    fireEvent.press(getByTestId('execute-primary'))
    expect(await findByTestId('finish-line')).toHaveTextContent(/· 2 sets$/)
    await act(async () => {
      fireEvent.press(getByTestId('finish-primary'))
    })
    const sets = mockComplete.mock.calls[0][0].exercises[0].sets
    expect(sets).toEqual([
      { ...open, completed: true, repsCompleted: 5 },
      { ...open, completed: true, repsCompleted: 6 },
    ])
  })

  it('logs the set in hand from Set edit, and finishes with it logged', async () => {
    const { getByTestId, getByText, queryByTestId, findByTestId } = renderFresh()

    // Set 1 of Goblet Squat, done for 8 reps instead of 10, at 20 lb
    fireEvent.press(getByTestId('execute-set-1-edit'))
    expect(getByTestId('execute-set-edit-primary')).toHaveTextContent('Log Set')
    fireEvent.press(getByTestId('execute-set-edit-reps-decrement'))
    fireEvent.press(getByTestId('execute-set-edit-reps-decrement'))
    for (let i = 0; i < 4; i++) fireEvent.press(getByTestId('execute-set-edit-load-increment'))
    fireEvent.press(getByTestId('execute-set-edit-primary'))

    expect(getByTestId('execute-set-1-done')).toBeTruthy()
    expect(getByTestId('execute-set-2-edit').props.accessibilityLabel).toMatch(
      /, Current\. Edit set\.$/
    )
    expect(getByTestId('execute-rest')).toBeTruthy()

    // A later set opened from its row is planned, not logged
    fireEvent.press(getByTestId('execute-set-3-edit'))
    expect(getByTestId('execute-set-edit-primary')).toHaveTextContent('Save')
    fireEvent.press(getByTestId('execute-set-edit-primary'))
    expect(queryByTestId('execute-set-3-done')).toBeNull()

    // Romanian Deadlift: one set with Log Set, then on and finish with sets left
    await act(async () => {
      fireEvent.press(getByTestId('execute-next'))
    })
    fireEvent.press(getByTestId('execute-primary'))
    await act(async () => {
      fireEvent.press(getByTestId('execute-next'))
    })
    await act(async () => {
      fireEvent.press(getByTestId('execute-next'))
    })

    expect(await findByTestId('finish-title')).toBeTruthy()
    expect(getByTestId('finish-line')).toHaveTextContent(/· 2 sets · 20 lb top set$/)

    await act(async () => {
      fireEvent.press(getByTestId('finish-primary'))
    })
    const saved = mockComplete.mock.calls[0][0]
    expect(saved.exercises[0].sets[0]).toMatchObject({
      completed: true,
      skipped: false,
      repsCompleted: 8,
      weight: 20,
    })
    expect(saved.exercises[0].sets[2].completed).toBe(false)
    expect(saved.exercises[1].sets[0]).toMatchObject({ completed: true, repsCompleted: 10 })

    // The review History opens reads the same log
    const review = workoutReviewData({
      name: 'Lower Body Foundation',
      exercises: saved.exercises.map((record: any, index: number) => ({
        exerciseId: record.exerciseId,
        exerciseName: threeLifts.exercises[index].exercise.name,
        prescribedSets: record.sets.length,
        prescribedReps: '10',
        sets: record.sets,
      })),
      plan: [],
    })
    expect(review.lifts.map((lift) => [lift.logged, lift.status, lift.shortfall])).toEqual([
      ['20 lb × 8', 'Partial', '1 of 3 sets'],
      ['10', 'Partial', '1 of 3 sets'],
      ['Not logged', 'Skipped', null],
    ])
    expect(review.meta).toMatch(/2 sets logged/)
  })
})
