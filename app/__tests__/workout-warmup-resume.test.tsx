import React from 'react'
import { render, fireEvent, act } from '@testing-library/react-native'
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

const warmup = (id: string, name: string) => ({
  ...exercise(id, name, 1),
  section: 'warmup',
  warmupPhase: 'foam_rolling',
})

const template = {
  _id: 'template_1',
  name: 'Lower Body Foundation',
  phase: 'GPP',
  exercises: [
    warmup('foam_roll_quads', 'Foam Roll Quads'),
    { ...exercise('goblet_squat', 'Goblet Squat', 3), section: 'main' },
    { ...exercise('romanian_deadlift', 'Romanian Deadlift', 2), section: 'main' },
  ],
}

/** The warmup as every save after the first auto-save stores it */
const warmupPlaceholder = {
  exerciseId: 'foam_roll_quads',
  completed: true,
  skipped: true,
  sets: [{ completed: true, skipped: true }],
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
const mockBack = jest.fn()
let mockParams: { id: string; from?: string; entry?: string } = { id: 'session_1' }

jest.mock('convex/react', () => ({
  useConvex: () => ({ query: jest.fn() }),
  useQuery: (name: string) => (name === 'getById' ? mockSession : null),
  useMutation: (name: string) =>
    ({ pauseSession: mockPause, resumeSession: mockResume, abandonSession: mockAbandon })[name] ??
    jest.fn().mockResolvedValue(undefined),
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
  useRouter: () => ({ back: mockBack, push: jest.fn(), replace: mockReplace }),
  useLocalSearchParams: () => mockParams,
  // Focus runs once, on mount
  useFocusEffect: (cb: () => void) => jest.requireActual('react').useEffect(cb, [cb]),
}))

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
}))
jest.mock('react-native-reanimated', () => jest.requireActual('../../jest/reanimatedMock'))
jest.mock('../../hooks/useSportScheme', () => ({ useSportScheme: () => 'chalkboard' }))
jest.mock('../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }))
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
    templateId: 'template_1',
    startedAt: Date.now(),
    status: 'in_progress',
    template,
    exercises: [
      warmupPlaceholder,
      { exerciseId: 'goblet_squat', completed: false, skipped: false, sets: sets(0, 3) },
      { exerciseId: 'romanian_deadlift', completed: false, skipped: false, sets: sets(0, 2) },
    ],
    exerciseOrder: [1, 2],
    ...overrides,
  }
  return render(<WorkoutExecutionScreen />, { wrapper: AllTheProviders })
}

describe('Resuming a workout with a warmup', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('shows the warmup again when only the warmup placeholders were saved (regression)', () => {
    // The first auto-save writes the warmup as done-and-skipped; an athlete
    // who left during the warmup used to come back past it
    const { queryByTestId } = renderSession()
    expect(queryByTestId('warmup-skip')).toBeTruthy()
    expect(queryByTestId('execute-title')).toBeNull()
  })

  it('skips the warmup once a set of the workout is logged', () => {
    const { queryByTestId } = renderSession({
      exercises: [
        warmupPlaceholder,
        { exerciseId: 'goblet_squat', completed: false, skipped: false, sets: sets(1, 3) },
        { exerciseId: 'romanian_deadlift', completed: false, skipped: false, sets: sets(0, 2) },
      ],
    })
    expect(queryByTestId('warmup-skip')).toBeNull()
    expect(queryByTestId('execute-title')).toBeTruthy()
  })

  it('shows the warmup on a fresh start', () => {
    const { queryByTestId } = renderSession({
      exercises: [
        { exerciseId: 'foam_roll_quads', completed: false, skipped: false, sets: [] },
        { exerciseId: 'goblet_squat', completed: false, skipped: false, sets: [] },
        { exerciseId: 'romanian_deadlift', completed: false, skipped: false, sets: [] },
      ],
    })
    expect(queryByTestId('warmup-skip')).toBeTruthy()
  })
})

// Founder, iPhone 17: Back from the warm-up opened a finished session's
// summary, and a workout finished days later read about 21,000 minutes. The
// warm-up's Back popped the route without pausing, so the session kept its
// clock running (activeSeconds counts wall time since startedAt, less pauses).
describe('Back from the warm-up', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockParams = { id: 'session_1' }
  })

  async function pressBack(rendered: ReturnType<typeof renderSession>) {
    await act(async () => {
      fireEvent.press(rendered.getByTestId('warmup-screen-back'))
    })
  }

  it('pauses the session, so the time away is not workout time', async () => {
    const rendered = renderSession()
    await pressBack(rendered)
    expect(mockPause).toHaveBeenCalledTimes(1)
    expect(mockPause.mock.calls[0][0].sessionId).toBe('session_1')
    expect(mockAbandon).not.toHaveBeenCalled()
  })

  it.each(['program', 'today'])(
    'goes back to the workout detail that opened it (detail opened from %s)',
    async (from) => {
      mockParams = { id: 'session_1', from }
      const rendered = renderSession()
      await pressBack(rendered)
      expect(mockPause).toHaveBeenCalledTimes(1)
      expect(mockBack).toHaveBeenCalledTimes(1)
      expect(mockReplace).not.toHaveBeenCalled()
    }
  )

  // Today's Start Workout opens Execute with no detail under it. The workout
  // stack holds only this screen and tabs keep no history, so a plain back()
  // was declined and stranded the athlete on a paused warm-up.
  it("pauses, then goes to Today when Today's card started it directly", async () => {
    mockParams = { id: 'session_1', entry: 'direct' }
    const order: string[] = []
    mockPause.mockImplementationOnce(async () => {
      order.push('pause')
      return { success: true }
    })
    mockReplace.mockImplementationOnce(() => order.push('navigate'))
    const rendered = renderSession()
    await pressBack(rendered)
    expect(order).toEqual(['pause', 'navigate'])
    expect(mockBack).not.toHaveBeenCalled()
    expect(mockReplace).toHaveBeenCalledWith('/(athlete)')
  })

  it("opens the workout's detail in its place when Today's Resume opened it", async () => {
    // Nothing of this workout is under the screen; a plain back could land
    // on an older session's finished summary
    const rendered = renderSession()
    await pressBack(rendered)
    expect(mockBack).not.toHaveBeenCalled()
    expect(mockReplace).toHaveBeenCalledWith({
      pathname: '/(athlete)/workout/[id]',
      params: { id: 'template_1' },
    })
  })

  it('pauses before it navigates', async () => {
    const order: string[] = []
    mockPause.mockImplementationOnce(async () => {
      order.push('pause')
      return { success: true }
    })
    mockReplace.mockImplementationOnce(() => order.push('navigate'))
    const rendered = renderSession()
    await pressBack(rendered)
    expect(order).toEqual(['pause', 'navigate'])
  })
})
