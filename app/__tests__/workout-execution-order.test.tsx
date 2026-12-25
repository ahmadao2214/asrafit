import React from 'react'
import { render, fireEvent, act } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../tamagui.config'

// A session resumed after the athlete reordered: Romanian Deadlift (3 sets)
// was moved first. The template keeps Goblet Squat (6 sets) first.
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
    exercise('goblet_squat', 'Goblet Squat', 6, '12'),
    exercise('romanian_deadlift', 'Romanian Deadlift', 3, '10'),
  ],
}

const freshSets = (n: number) =>
  Array.from({ length: n }, () => ({ completed: false, skipped: false }))

let mockSession: any
const mockUpdateProgress = jest.fn().mockResolvedValue(undefined)

jest.mock('convex/react', () => ({
  useConvex: () => ({ query: async () => null }),
  useQuery: (name: string) => (name === 'getById' ? mockSession : null),
  useMutation: (name: string) => (name === 'updateProgress' ? mockUpdateProgress : jest.fn()),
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
      abandonSession: 'abandonSession',
    },
    userPrograms: { advanceToNextDay: 'advanceToNextDay' },
  },
}))

jest.mock('expo-router', () => ({
  useRouter: () => ({ back: jest.fn(), push: jest.fn(), replace: jest.fn() }),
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

// Whether this device can run WebGPU (Jest has none): only the live-demo test says yes
const mockGpu = { available: false }
jest.mock('../../components/exercise-figure/loadWebGPU', () => ({
  loadWebGPU: () => (mockGpu.available ? {} : null),
}))

jest.mock('../../components/exercise-figure/ExerciseDemoFigure', () => ({
  ExerciseDemoFigure: ({ onUnavailable }: { onUnavailable: () => void }) => {
    const { Pressable } = require('react-native')
    return <Pressable testID="gpu-failure" onPress={onUnavailable} />
  },
}))

import WorkoutExecutionScreen from '../(athlete)/workout/execute/[id]'
import { setFigureInWorkout } from '../../components/exercise-figure/figureSwitch'

const AllTheProviders = ({ children }: { children: React.ReactNode }) => (
  <TamaguiProvider config={config}>{children}</TamaguiProvider>
)

function renderSession(session: any) {
  mockSession = session
  const result = render(<WorkoutExecutionScreen />, { wrapper: AllTheProviders })
  // A session with no main sets logged yet opens on Warm-up; skip past it to test execution order
  const skipWarmup = result.queryByTestId('warmup-skip')
  if (skipWarmup) {
    fireEvent.press(skipWarmup)
  }
  return result
}

describe('Workout execution after reordering', () => {
  beforeEach(() => {
    jest.useFakeTimers()
    mockUpdateProgress.mockClear()
  })
  afterEach(() => {
    jest.useRealTimers()
  })

  const session = (exercises: any[], exerciseOrder?: number[]) => ({
    _id: 'session_1',
    startedAt: Date.now(),
    status: 'in_progress',
    template,
    exercises,
    exerciseOrder,
  })
  // Warmup done, so the screen resumes on the main exercises
  const warmupDone = {
    exerciseId: 'cat_cow',
    completed: true,
    skipped: true,
    sets: [{ completed: true, skipped: true }],
  }
  const inTemplateOrder = [
    warmupDone,
    { exerciseId: 'goblet_squat', completed: false, skipped: false, sets: freshSets(6) },
    { exerciseId: 'romanian_deadlift', completed: false, skipped: false, sets: freshSets(3) },
  ]

  it("shows the reordered exercise with its own sets, not the first template exercise's", () => {
    const { getByTestId, queryByTestId } = renderSession(session(inTemplateOrder, [2, 1]))

    expect(getByTestId('execute-title')).toHaveTextContent('Romanian Deadlift')
    expect(getByTestId('execute-set-1-edit').props.accessibilityLabel).toMatch(
      /, Current\. Edit set\.$/
    )
    expect(getByTestId('execute-set-3')).toBeTruthy()
    expect(queryByTestId('execute-set-4')).toBeNull()
    // Goblet Squat follows, with its own prescription
    expect(getByTestId('execute-next')).toHaveTextContent(/Goblet Squat.*6 × 12/)
  })

  it("repairs a save that put Goblet Squat's sets in Romanian Deadlift's slot", () => {
    const { getByTestId, queryByTestId } = renderSession(
      session(
        [
          warmupDone,
          { exerciseId: 'romanian_deadlift', completed: false, skipped: false, sets: freshSets(3) },
          { exerciseId: 'goblet_squat', completed: false, skipped: false, sets: freshSets(6) },
        ],
        [2, 1]
      )
    )

    expect(getByTestId('execute-title')).toHaveTextContent('Romanian Deadlift')
    expect(getByTestId('execute-set-3')).toBeTruthy()
    expect(queryByTestId('execute-set-4')).toBeNull()
  })

  it('logs a set against the exercise on screen and saves it in template order', async () => {
    const { getByTestId } = renderSession(session(inTemplateOrder, [2, 1]))

    fireEvent.press(getByTestId('execute-primary'))
    expect(getByTestId('execute-set-2-edit').props.accessibilityLabel).toMatch(
      /, Current\. Edit set\.$/
    )
    expect(getByTestId('execute-set-1-done')).toBeTruthy()
    await act(async () => {
      jest.advanceTimersByTime(2500)
    })

    const saved = mockUpdateProgress.mock.calls.at(-1)?.[0]
    // The order came from the server: a save leaves it there
    expect(saved.exerciseOrder).toBeUndefined()
    expect(saved.exercises.map((e: any) => e.exerciseId)).toEqual([
      'cat_cow',
      'goblet_squat',
      'romanian_deadlift',
    ])
    expect(saved.exercises[2].sets[0]).toMatchObject({ completed: true, repsCompleted: 10 })
    expect(saved.exercises[1].sets.every((set: any) => !set.completed)).toBe(true)
  })

  it('shows every main exercise when the saved order left one out', async () => {
    // The old detail screen sent main-relative positions: 0 is the warmup
    const { getByTestId, queryByTestId } = renderSession(session(inTemplateOrder, [0, 1]))

    // Goblet Squat first, Romanian Deadlift appended rather than dropped
    expect(getByTestId('execute-title')).toHaveTextContent('Goblet Squat')
    expect(getByTestId('execute-set-6')).toBeTruthy()
    await act(async () => {
      fireEvent.press(getByTestId('execute-next'))
    })
    expect(getByTestId('execute-title')).toHaveTextContent('Romanian Deadlift')
    expect(getByTestId('execute-set-3')).toBeTruthy()
    expect(queryByTestId('execute-set-4')).toBeNull()
  })

  it('opens the exercise queue from the side tab and jumps to the exercise picked', () => {
    const { getByTestId, queryByTestId, getByText } = renderSession(session(inTemplateOrder))

    expect(queryByTestId('execute-queue-drawer')).toBeNull()
    expect(getByTestId('execute-queue-tab-value')).toHaveTextContent('1/2')
    fireEvent.press(getByTestId('execute-queue-tab'))
    expect(getByTestId('execute-queue-drawer')).toBeTruthy()
    expect(getByText('0 of 2 done')).toBeTruthy()
    // The warm-up is behind the athlete
    expect(getByTestId('execute-queue-item-warmup')).toBeTruthy()

    fireEvent.press(getByTestId('execute-queue-item-romanian_deadlift'))
    expect(queryByTestId('execute-queue-drawer')).toBeNull()
    expect(getByTestId('execute-title')).toHaveTextContent('Romanian Deadlift')
  })

  it('rests after a set, and the rest can be skipped', () => {
    const { getByTestId, queryByTestId } = renderSession(session(inTemplateOrder))

    expect(queryByTestId('execute-rest')).toBeNull()
    fireEvent.press(getByTestId('execute-primary'))
    expect(getByTestId('execute-rest-elapsed')).toHaveTextContent('0:00')
    act(() => {
      jest.advanceTimersByTime(14_000)
    })
    expect(getByTestId('execute-rest-elapsed')).toHaveTextContent('0:14')
    fireEvent.press(getByTestId('execute-skip-rest'))
    expect(queryByTestId('execute-rest')).toBeNull()
  })

  it('ends the rest when the set it follows is un-logged (regression)', () => {
    const { getByTestId, queryByTestId } = renderSession(session(inTemplateOrder))

    fireEvent.press(getByTestId('execute-primary'))
    expect(getByTestId('execute-rest')).toBeTruthy()
    fireEvent.press(getByTestId('execute-set-1-edit'))
    fireEvent.press(getByTestId('execute-set-edit-unlog'))
    expect(queryByTestId('execute-set-1-done')).toBeNull()
    expect(queryByTestId('execute-rest')).toBeNull()
  })

  it('keeps the rest when an earlier set is un-logged', () => {
    const { getByTestId, queryByTestId } = renderSession(session(inTemplateOrder))

    fireEvent.press(getByTestId('execute-primary'))
    fireEvent.press(getByTestId('execute-primary'))
    act(() => {
      jest.advanceTimersByTime(14_000)
    })
    // Set 2 was still done, so its rest still counts
    fireEvent.press(getByTestId('execute-set-1-edit'))
    fireEvent.press(getByTestId('execute-set-edit-unlog'))
    expect(queryByTestId('execute-set-1-done')).toBeNull()
    expect(getByTestId('execute-rest-elapsed')).toHaveTextContent('0:14')

    // Logged again from the sheet, set 1 has a rest of its own, which goes with it
    fireEvent.press(getByTestId('execute-set-1-edit'))
    fireEvent.press(getByTestId('execute-set-edit-primary'))
    expect(getByTestId('execute-rest-elapsed')).toHaveTextContent('0:00')
    fireEvent.press(getByTestId('execute-set-1-edit'))
    fireEvent.press(getByTestId('execute-set-edit-unlog'))
    expect(queryByTestId('execute-rest')).toBeNull()
  })

  it('opens the coaching cues from the arrow, without the prescription', () => {
    const withCues = {
      ...template,
      exercises: template.exercises.map((entry) =>
        entry.exerciseId === 'goblet_squat'
          ? {
              ...entry,
              exercise: {
                ...entry.exercise,
                instructions: 'Hold the bell at your chest. Sit between your heels.',
              },
            }
          : entry
      ),
    }
    const { getByTestId, getByRole, queryByTestId, getByText } = renderSession({
      ...session(inTemplateOrder),
      template: withCues,
    })
    fireEvent.press(getByRole('button', { name: 'Goblet Squat. Coaching cues.' }))
    expect(getByTestId('execute-exercise-info-cues')).toBeTruthy()
    expect(getByText('Hold the bell at your chest.')).toBeTruthy()
    // The set rows carry the reps and load: no prescription here, and nothing to start
    expect(queryByTestId('execute-exercise-info-prescription')).toBeNull()
    expect(queryByTestId('execute-exercise-info-primary')).toBeNull()
    fireEvent.press(getByTestId('execute-exercise-info-back'))
    expect(getByTestId('execute-title')).toHaveTextContent('Goblet Squat')
  })

  it('has no arrow on a lift with no cues: the name is not a button', () => {
    const { getByTestId, queryByTestId } = renderSession(session(inTemplateOrder))
    expect(getByTestId('execute-title')).toHaveTextContent('Goblet Squat')
    expect(queryByTestId('execute-title-button')).toBeNull()
  })

  it.each([
    ['execute-demo', ''],
    ['execute-exercise-info-figure', ''],
    ['execute-demo', 'Hold the bell at your chest.'],
  ])('keeps only usable navigation after %s fails with cues "%s"', (stage, instructions) => {
    mockGpu.available = true
    try {
      const { getByTestId, queryByTestId } = renderSession({
        ...session(inTemplateOrder),
        template: {
          ...template,
          exercises: template.exercises.map((entry) => ({
            ...entry,
            exercise: { ...entry.exercise, slug: entry.exerciseId, instructions },
          })),
        },
      })
      if (stage !== 'execute-demo') fireEvent.press(getByTestId('execute-title-button'))
      fireEvent(getByTestId(`${stage}-room`), 'layout', { nativeEvent: { layout: { width: 320 } } })
      fireEvent.press(getByTestId('gpu-failure'))
      expect(getByTestId('execute-title')).toHaveTextContent('Goblet Squat')
      expect(queryByTestId('execute-demo-room')).toBeNull()
      if (instructions) {
        fireEvent.press(getByTestId('execute-title-button'))
        expect(getByTestId('execute-exercise-info-cues')).toBeTruthy()
        expect(queryByTestId('execute-exercise-info-figure')).toBeNull()
      } else {
        expect(queryByTestId('execute-title-button')).toBeNull()
      }
    } finally {
      mockGpu.available = false
    }
  })

  it('opens a live form demo by default on a lift with a motion and no cues', () => {
    const withSlug = {
      ...template,
      exercises: template.exercises.map((entry) =>
        entry.exerciseId === 'goblet_squat'
          ? { ...entry, exercise: { ...entry.exercise, slug: 'goblet_squat' } }
          : entry
      ),
    }
    // a device without WebGPU: a lift with no cues has nothing to open, demo or not
    const plain = renderSession({ ...session(inTemplateOrder), template: withSlug })
    expect(plain.queryByTestId('execute-title-button')).toBeNull()
    expect(plain.queryByTestId('execute-demo-room')).toBeNull()
    plain.unmount()

    mockGpu.available = true
    try {
      const { getByTestId, queryByTestId } = renderSession({
        ...session(inTemplateOrder),
        template: withSlug,
      })
      // the figure's stage sits on Execute, and the arrow opens a form demo, not cues
      expect(getByTestId('execute-demo-room')).toBeTruthy()
      expect(getByTestId('execute-title-button').props.accessibilityLabel).toBe(
        'Goblet Squat. Form demo.'
      )
      fireEvent.press(getByTestId('execute-title-button'))
      expect(getByTestId('execute-exercise-info-figure')).toBeTruthy()
      // a developer turns the switch off with the sheet open: nothing is left to show, so it closes
      act(() => setFigureInWorkout(false))
      expect(queryByTestId('execute-exercise-info')).toBeNull()
      expect(getByTestId('execute-title')).toHaveTextContent('Goblet Squat')
    } finally {
      mockGpu.available = false
      act(() => setFigureInWorkout(true))
    }
  })

  it('plans a later set with Save, the only button, without logging it', () => {
    const { getByTestId, queryByTestId } = renderSession(session(inTemplateOrder))
    fireEvent.press(getByTestId('execute-set-3-edit'))
    expect(getByTestId('execute-set-edit-primary')).toHaveTextContent('Save')
    expect(queryByTestId('execute-set-edit-save-without-logging')).toBeNull()
    fireEvent.press(getByTestId('execute-set-edit-load-increment'))
    fireEvent.press(getByTestId('execute-set-edit-primary'))
    expect(queryByTestId('execute-set-3-done')).toBeNull()
    expect(getByTestId('execute-set-3-load')).toHaveTextContent('5 lb')
    // The set in hand is still set 1, with no load
    expect(getByTestId('execute-set-1-add-load')).toBeTruthy()
  })

  it('edits a logged set through the Set edit sheet', async () => {
    const { getByTestId } = renderSession(session(inTemplateOrder))

    fireEvent.press(getByTestId('execute-primary'))
    fireEvent.press(getByTestId('execute-set-1-edit'))
    expect(getByTestId('execute-set-edit-reps-value')).toHaveTextContent('12')
    fireEvent.press(getByTestId('execute-set-edit-reps-decrement'))
    fireEvent.press(getByTestId('execute-set-edit-load-increment'))
    fireEvent.press(getByTestId('execute-set-edit-primary'))
    // Still one set logged: an edit changes the set, it doesn't log another
    expect(getByTestId('execute-set-2-edit').props.accessibilityLabel).toMatch(
      /, Current\. Edit set\.$/
    )
    await act(async () => {
      jest.advanceTimersByTime(2500)
    })

    const saved = mockUpdateProgress.mock.calls.at(-1)?.[0]
    expect(saved.exercises[1].sets[0]).toMatchObject({
      completed: true,
      repsCompleted: 11,
      weight: 5,
    })
    // The sheet shows 7 when a set has no RPE, but nobody chose it
    expect(saved.exercises[1].sets[0].rpe).toBeUndefined()
    expect(saved.exercises[1].sets[1].completed).toBe(false)
  })

  it.each([
    ['tapped where the sheet already shows it', ['7']],
    ['chosen after trying another', ['8', '7']],
  ])('saves an RPE of 7 the athlete picked: %s', async (_how, taps) => {
    const { getByTestId } = renderSession(session(inTemplateOrder))
    fireEvent.press(getByTestId('execute-primary'))
    fireEvent.press(getByTestId('execute-set-1-edit'))
    for (const rpe of taps) fireEvent.press(getByTestId(`execute-set-edit-rpe-${rpe}`))
    fireEvent.press(getByTestId('execute-set-edit-primary'))
    await act(async () => {
      jest.advanceTimersByTime(2500)
    })
    const saved = mockUpdateProgress.mock.calls.at(-1)?.[0]
    expect(saved.exercises[1].sets[0]).toMatchObject({ completed: true, rpe: 7 })
  })

  it('adds a load to the set in hand with Save without logging, and Log Set logs at it', async () => {
    const { getByTestId, queryByTestId } = renderSession(session(inTemplateOrder))

    // No load yet: the set in hand offers "+ load", and its row opens the sheet
    expect(getByTestId('execute-set-1-add-load')).toBeTruthy()
    fireEvent.press(getByTestId('execute-set-1-edit'))
    expect(getByTestId('execute-set-edit-primary')).toHaveTextContent('Log Set')
    fireEvent.press(getByTestId('execute-set-edit-load-increment'))
    fireEvent.press(getByTestId('execute-set-edit-load-increment'))
    fireEvent.press(getByTestId('execute-set-edit-save-without-logging'))

    // Planned, not logged: no set done, no rest, and the set in hand shows the load
    expect(getByTestId('execute-set-1-edit').props.accessibilityLabel).toMatch(
      /, Current\. Edit set\.$/
    )
    expect(queryByTestId('execute-set-1-done')).toBeNull()
    expect(queryByTestId('execute-rest')).toBeNull()
    expect(queryByTestId('execute-set-1-add-load')).toBeNull()
    // The sets after it take the load too
    expect(getByTestId('execute-set-1-load')).toHaveTextContent('10 lb')
    expect(getByTestId('execute-set-6-load')).toHaveTextContent('10 lb')

    // The plan is saved with progress, still unlogged
    await act(async () => {
      jest.advanceTimersByTime(2500)
    })
    const planned = mockUpdateProgress.mock.calls.at(-1)?.[0]
    expect(planned.exercises[1].sets[0]).toMatchObject({ completed: false, weight: 10 })
    expect(planned.exercises[1].sets[5]).toMatchObject({ completed: false, weight: 10 })

    // Log Set logs set 1 at the planned load and starts the rest
    fireEvent.press(getByTestId('execute-primary'))
    expect(getByTestId('execute-set-2-edit').props.accessibilityLabel).toMatch(
      /, Current\. Edit set\.$/
    )
    expect(getByTestId('execute-rest')).toBeTruthy()
    await act(async () => {
      jest.advanceTimersByTime(2500)
    })
    const logged = mockUpdateProgress.mock.calls.at(-1)?.[0]
    expect(logged.exercises[1].sets[0]).toMatchObject({
      completed: true,
      repsCompleted: 12,
      weight: 10,
    })
    expect(logged.exercises[1].sets[1].completed).toBe(false)
  })
})
