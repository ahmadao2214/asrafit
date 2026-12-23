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

jest.mock('convex/react', () => ({
  useConvex: () => ({ query: jest.fn() }),
  useQuery: (name: string) => (name === 'getById' ? mockSession : null),
  useMutation: (name: string) =>
    ({
      pauseSession: mockPause,
      resumeSession: mockResume,
      abandonSession: mockAbandon,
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
  // Focus runs once, on mount
  useFocusEffect: (cb: () => void) => jest.requireActual('react').useEffect(cb, [cb]),
}))

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
}))

jest.mock('react-native-reanimated', () => jest.requireActual('../../jest/reanimatedMock'))
jest.mock('../../hooks/useReducedMotion', () => ({
  useReducedMotion: () => false,
}))
// Execute reads the athlete's sport and scheme (useAthleteTheme); here the sport is the default
// and the scheme is whatever useSportScheme gives (mocked or real), as before.
const mockAthlete = { sport: 'basketball', sportPending: false }
// the figure's hook, watched: Execute must hand it the athlete's sport and scheme
const mockDemoFigure = jest.fn()
jest.mock('../../components/screens/training/ExerciseDemoCard', () => {
  const actual = jest.requireActual<
    typeof import('../../components/screens/training/ExerciseDemoCard')
  >('../../components/screens/training/ExerciseDemoCard')
  return {
    ...actual,
    useExecuteDemoFigure: (...args: Parameters<typeof actual.useExecuteDemoFigure>) => {
      mockDemoFigure(...args)
      return actual.useExecuteDemoFigure(...args)
    },
  }
})
jest.mock('../../hooks/useAthleteTheme', () => ({
  useAthleteTheme: () => ({
    sport: mockAthlete.sport,
    sportPending: mockAthlete.sportPending,
    scheme: (
      require('../../hooks/useSportScheme') as typeof import('../../hooks/useSportScheme')
    ).useSportScheme(),
    program: undefined,
  }),
}))
let mockScheme: 'chalkboard' | 'whiteboard' = 'whiteboard'
jest.mock('../../hooks/useSportScheme', () => ({
  useSportScheme: () => mockScheme,
}))

import WorkoutExecutionScreen from '../(athlete)/workout/execute/[id]'
import { SPORT_SCHEMES, paint, paintedColors, sportPaint } from '../../jest/sportPaint'
import { sportTheme } from '../../lib/sportTokens'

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
      {
        exerciseId: 'goblet_squat',
        completed: false,
        skipped: false,
        sets: sets(2, 3),
      },
      {
        exerciseId: 'romanian_deadlift',
        completed: false,
        skipped: false,
        sets: sets(0, 2),
      },
    ],
    exerciseOrder: [0, 1],
    ...overrides,
  }
  return render(<WorkoutExecutionScreen />, { wrapper: AllTheProviders })
}

// Execute is an instrument screen on the sport theme: a workout logger on the
// instrument ground, with no court and no phase colours.
describe('Workout execution on the sport theme', () => {
  afterEach(() => {
    mockScheme = 'whiteboard'
    mockAthlete.sport = 'basketball'
    mockAthlete.sportPending = false
  })

  it.each(SPORT_SCHEMES)(
    "hands the exercise figure the athlete's sport and the %s scheme",
    (scheme) => {
      mockScheme = scheme
      mockAthlete.sport = 'soccer'
      mockDemoFigure.mockClear()
      renderSession()
      expect(mockDemoFigure).toHaveBeenCalled()
      expect(mockDemoFigure.mock.calls.at(-1)?.slice(1)).toEqual([
        'soccer',
        scheme,
        expect.any(Function),
      ])
    }
  )

  it.each(SPORT_SCHEMES)(
    'paints the %s instrument ground and the neutral Log Set button',
    (scheme) => {
      mockScheme = scheme
      const colors = sportPaint(scheme)
      const { getByTestId, getAllByRole } = renderSession()
      expect(paint(getByTestId('execute')).backgroundColor).toBe(colors.ground)
      expect(getAllByRole('button', { name: 'Log Set' })).toHaveLength(1)
      expect(paint(getByTestId('execute-primary')).backgroundColor).toBe(colors.button)
    }
  )

  it.each(SPORT_SCHEMES)(
    'keeps phase fills, Electric Blue and the board off the %s logger',
    (scheme) => {
      mockScheme = scheme
      const colors = sportPaint(scheme)
      const { getByTestId, queryByTestId, queryByText, queryByRole } = renderSession()
      // The old phase fills (light and dark), deleted in issue #210
      const fills = ['#3B82F6', '#1D4ED8', '#1E3A8A', '#BFDBFE', '#60A5FA']
      const painted = paintedColors(getByTestId('execute'))
      expect(painted.length).toBeGreaterThan(10)
      expect(
        painted.filter((c) => [...fills, '#2563EB', colors.board.toUpperCase()].includes(c))
      ).toEqual([])
      expect([
        queryByTestId('program-board'),
        queryByRole('image'),
        queryByText(/GPP|SPP|SSP|SCORE/),
      ]).toEqual([null, null, null])
    }
  )

  it('strokes the set in hand with the marker and fills nothing', () => {
    mockScheme = 'chalkboard'
    const colors = sportPaint('chalkboard')
    const { getByTestId } = renderSession()
    // Two of three sets are logged, so set 3 is the one in hand
    const row = paint(getByTestId('execute-set-3'))
    expect([row.borderColor ?? row.borderTopColor, row.backgroundColor]).toEqual([
      colors.marker,
      undefined,
    ])
  })

  // One accent: the sport changes the court, never the pen
  it.each(
    SPORT_SCHEMES.flatMap((scheme) =>
      (['soccer', 'track'] as const).map((sport) => [sport, scheme] as const)
    )
  )("strokes a %s athlete's set in hand with the %s accent", (sport, scheme) => {
    mockScheme = scheme
    mockAthlete.sport = sport
    const { getByTestId } = renderSession()
    const row = paint(getByTestId('execute-set-3'))
    expect(row.borderColor ?? row.borderTopColor).toBe(sportTheme('basketball', scheme).marker.hex)
  })

  it("holds the loading screen while the athlete's sport is unknown", () => {
    mockAthlete.sportPending = true
    const { getByTestId, queryByTestId } = renderSession()
    expect(getByTestId('execute-loading')).toBeTruthy()
    expect(queryByTestId('execute')).toBeNull()
  })
})
