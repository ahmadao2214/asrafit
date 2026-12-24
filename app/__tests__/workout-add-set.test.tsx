import React from 'react'
import { render, fireEvent, act } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../tamagui.config'
import { AUTOSAVE_DELAY_MS } from '../../hooks/useSetLog'

// "+ Add set": an opt-in extra set is logged like any other; one left
// unlogged is dropped when the athlete moves on, finishes or pauses.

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
const mockPause = jest.fn().mockResolvedValue({ success: true })

// These tests tap faster than a thumb: no wait between the last set and Finish
jest.mock('../../lib/finishGuard', () => ({ FINISH_GUARD_MS: 0 }))

jest.mock('convex/react', () => ({
  useConvex: () => ({ query: jest.fn() }),
  useQuery: (name: string) => (name === 'getById' ? mockSession : null),
  useMutation: (name: string) =>
    ({
      completeSession: mockComplete,
      updateProgress: mockUpdateProgress,
      pauseSession: mockPause,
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

const AllTheProviders = ({ children }: { children: React.ReactNode }) => (
  <TamaguiProvider config={config}>{children}</TamaguiProvider>
)

/** Goblet Squat (2 sets) both logged at 35 lb; Romanian Deadlift (1 set) to go. */
function seedSession() {
  mockSession = {
    _id: 'session_1',
    userProgramId: 'program_1',
    startedAt: Date.now() - 20 * 60_000,
    workoutStartedAt: Date.now() - 20 * 60_000,
    status: 'in_progress',
    template,
    exercises: [
      { exerciseId: 'goblet_squat', completed: false, skipped: false, sets: [logged, open] },
      { exerciseId: 'romanian_deadlift', completed: false, skipped: false, sets: [open] },
    ],
    exerciseOrder: [0, 1],
  }
}

function renderAllLogged() {
  seedSession()
  const screen = render(<WorkoutExecutionScreen />, { wrapper: AllTheProviders })
  // Log set 2 of Goblet Squat: every prescribed set is logged
  fireEvent.press(screen.getByTestId('execute-primary'))
  return screen
}

describe('+ Add set', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('adds a set after every set is logged; Log Set logs it and it counts at the finish', async () => {
    const { getByTestId, getByText, queryByTestId, findByTestId } = renderAllLogged()
    expect(getByTestId('execute-primary')).toHaveTextContent('Next Exercise')
    expect(queryByTestId('execute-set-3')).toBeNull()

    fireEvent.press(getByTestId('execute-add-set'))
    // The new set is in hand, at the last set's load, and the button logs again
    expect(getByTestId('execute-set-3-edit').props.accessibilityLabel).toBe(
      'Set 3, 10 reps, 35 lb, Current. Edit set.'
    )
    expect(getByTestId('execute-primary')).toHaveTextContent('Log Set')
    fireEvent.press(getByTestId('execute-primary'))
    expect(getByTestId('execute-set-3-done')).toBeTruthy()
    expect(getByTestId('execute-primary')).toHaveTextContent('Next Exercise')

    await act(async () => {
      fireEvent.press(getByTestId('execute-primary'))
    })
    fireEvent.press(getByTestId('execute-primary'))
    await act(async () => {
      fireEvent.press(getByTestId('execute-primary'))
    })
    expect(await findByTestId('finish-title')).toBeTruthy()
    expect(getByText('Every planned set logged.')).toBeTruthy()
    expect(getByTestId('finish-logged')).toHaveTextContent(/35 lb × 10, 10, 10/)

    await act(async () => {
      fireEvent.press(getByTestId('finish-primary'))
    })
    const saved = mockComplete.mock.calls[0][0]
    expect(saved.exercises[0].sets).toHaveLength(3)
    expect(saved.exercises[0].sets[2]).toMatchObject({
      completed: true,
      weight: 35,
      repsCompleted: 10,
    })
    // The plan isn't changed: the template still prescribes 2
    expect(template.exercises[0].sets).toBe(2)
  })

  it('drops an added set left unlogged when the athlete moves on, so the lift stays done', async () => {
    const { getByTestId, getByText, findByTestId } = renderAllLogged()
    fireEvent.press(getByTestId('execute-add-set'))
    expect(getByTestId('execute-set-3')).toBeTruthy()

    // On to Romanian Deadlift without logging the added set
    await act(async () => {
      fireEvent.press(getByTestId('execute-next'))
    })
    expect(getByTestId('execute-title')).toHaveTextContent('Romanian Deadlift')
    fireEvent.press(getByTestId('execute-queue-tab'))
    expect(getByText('1 of 2 done')).toBeTruthy()
    fireEvent.press(getByTestId('execute-queue-close'))

    fireEvent.press(getByTestId('execute-primary'))
    await act(async () => {
      fireEvent.press(getByTestId('execute-primary'))
    })
    expect(await findByTestId('finish-title')).toBeTruthy()
    expect(getByText('Every planned set logged.')).toBeTruthy()
    await act(async () => {
      fireEvent.press(getByTestId('finish-primary'))
    })
    const saved = mockComplete.mock.calls[0][0]
    expect(saved.exercises[0]).toMatchObject({ completed: true })
    expect(saved.exercises[0].sets).toHaveLength(2)
  })

  it('leaves an unlogged added set out of the finish and the pause', async () => {
    const finish = renderAllLogged()
    fireEvent.press(finish.getByTestId('execute-add-set'))
    await act(async () => {
      fireEvent.press(finish.getByTestId('execute-next'))
    })
    // On the last lift, add a set and finish without it
    fireEvent.press(finish.getByTestId('execute-primary'))
    fireEvent.press(finish.getByTestId('execute-add-set'))
    await act(async () => {
      fireEvent.press(finish.getByTestId('execute-next'))
    })
    expect(await finish.findByTestId('finish-title')).toBeTruthy()
    expect(finish.getByText('Every planned set logged.')).toBeTruthy()
    finish.unmount()

    const paused = renderAllLogged()
    fireEvent.press(paused.getByTestId('execute-add-set'))
    await act(async () => {
      fireEvent.press(paused.getByTestId('execute-exit'))
    })
    await act(async () => {
      fireEvent.press(paused.getByTestId('execute-pause-primary'))
    })
    const saved = mockPause.mock.calls.at(-1)?.[0]
    expect(saved.exercises[0].sets).toHaveLength(2)
    expect(saved.exercises[0].completed).toBe(true)
  })

  it('clears an extra logged and autosaved on this screen', async () => {
    jest.useFakeTimers()
    try {
      const { getByTestId } = renderAllLogged()
      fireEvent.press(getByTestId('execute-add-set'))
      fireEvent.press(getByTestId('execute-primary'))
      await act(async () => {
        jest.advanceTimersByTime(AUTOSAVE_DELAY_MS)
      })
      expect(mockUpdateProgress.mock.calls.at(-1)?.[0].exercises[0].sets[2]).toMatchObject({
        completed: true,
      })
      fireEvent.press(getByTestId('execute-set-3-edit'))
      fireEvent.press(getByTestId('execute-set-edit-unlog'))
      await act(async () => {
        jest.advanceTimersByTime(AUTOSAVE_DELAY_MS)
      })
      const saved = mockUpdateProgress.mock.calls.at(-1)?.[0]
      expect(saved.baseExercises[0].sets[2]).toMatchObject({ completed: true })
      expect(saved.exercises[0].sets[2]).toEqual(open)
    } finally {
      jest.useRealTimers()
    }
  })

  it.each([
    { removed: 3, extras: [logged], expected: [open] },
    { removed: 3, extras: [logged, logged], expected: [open, logged] },
    { removed: 4, extras: [logged, logged], expected: [logged, open] },
  ])(
    'sends the clear for saved set $removed in its original slot on Exit',
    async ({ removed, extras, expected }) => {
      seedSession()
      mockSession.exercises[0] = {
        ...mockSession.exercises[0],
        sets: [logged, logged, ...extras],
        completed: true,
      }
      mockSession.exercises[1] = {
        ...mockSession.exercises[1],
        sets: [logged],
        completed: true,
      }
      const { getByTestId } = render(<WorkoutExecutionScreen />, { wrapper: AllTheProviders })
      fireEvent.press(getByTestId(`execute-set-${removed}-edit`))
      fireEvent.press(getByTestId('execute-set-edit-unlog'))
      await act(async () => {
        fireEvent.press(getByTestId('execute-exit'))
      })
      await act(async () => {
        fireEvent.press(getByTestId('execute-pause-primary'))
      })
      const saved = mockPause.mock.calls.at(-1)?.[0]
      expect(saved.baseExercises[0].sets[2]).toEqual(logged)
      expect(saved.exercises[0].sets).toEqual([logged, logged, ...expected])
    }
  )

  it('stops offering the row at four extra sets', () => {
    const { getByTestId, queryByTestId } = renderAllLogged()
    for (let i = 0; i < 4; i++) {
      fireEvent.press(getByTestId('execute-add-set'))
      fireEvent.press(getByTestId('execute-primary'))
    }
    expect(getByTestId('execute-set-6-done')).toBeTruthy()
    expect(queryByTestId('execute-add-set')).toBeNull()
  })
})
