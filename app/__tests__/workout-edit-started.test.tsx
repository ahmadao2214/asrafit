import React from 'react'
import { act, fireEvent, render, within } from '@testing-library/react-native'
import { Alert } from 'react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../tamagui.config'
import { SLOW_SAVE_MS } from '../../hooks/useSlow'
import { GYM_SETUP } from '../../lib/trainingEquipment'
import { placeKey } from '../../lib/workoutDraft'

// Changing the exercises of a workout that has started, from the Exercises
// drawer: the changes go to the server once, on Done, and no logged set is lost.

const NAMES: Record<string, string> = {
  bench_press: 'Bench Press',
  goblet_squat: 'Goblet Squat',
  step_up: 'Step Up',
}
const row = (slug: string, sets: number, over = {}) => ({
  exerciseId: slug,
  sets,
  reps: '10',
  restSeconds: 60,
  orderIndex: 0,
  section: 'main',
  exercise: { _id: slug, name: NAMES[slug], slug, instructions: '', equipment: ['dumbbell'] },
  ...over,
})
const movement = (slug: string, sets: number) => ({
  slug,
  name: NAMES[slug],
  kind: 'lift' as const,
  side: 'knee' as const,
  family: slug as never,
  sets,
  reps: '10',
  restSeconds: 60,
  buildUp: false,
  longRest: false,
})
const open = { completed: false, skipped: false }
const logged = { completed: true, skipped: false, repsCompleted: 10 }

let mockSession: any
let mockPage: any
let mockBack = () => true
const mockSaveRows = jest.fn()
const mockUpdate = jest.fn()

jest.mock('convex/react', () => ({
  useConvex: () => ({ query: async () => null }),
  useQuery: (name: string, args: unknown) =>
    args === 'skip' ? undefined : ({ getById: mockSession, forSession: mockPage }[name] ?? null),
  useMutation: (name: string) =>
    ({ saveRows: mockSaveRows, updateProgress: mockUpdate })[name] ??
    jest.fn().mockResolvedValue({ success: true }),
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
  useRouter: () => ({ back: jest.fn(), push: jest.fn(), replace: jest.fn() }),
  useLocalSearchParams: () => ({ id: 'session_1' }),
  useFocusEffect: (cb: () => void) => jest.requireActual('react').useEffect(cb, [cb]),
}))
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
}))
jest.mock('react-native-reanimated', () => jest.requireActual('../../jest/reanimatedMock'))
jest.mock('../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }))
jest.mock('../../hooks/useAthleteTheme', () => ({
  useAthleteTheme: () => ({ sport: 'basketball', scheme: 'whiteboard', program: undefined }),
}))
jest.mock('../../hooks/useAndroidBack', () => ({
  useAndroidBack: (back: () => boolean) => {
    mockBack = back
  },
}))

import WorkoutExecutionScreen from '../(athlete)/workout/execute/[id]'

const plan = [movement('bench_press', 3), movement('goblet_squat', 2)]
/** One of three bench sets is logged. */
function seed() {
  mockSession = {
    _id: 'session_1',
    userProgramId: 'program_1',
    startedAt: Date.now() - 60_000,
    workoutStartedAt: Date.now() - 60_000,
    status: 'in_progress',
    canChangeRows: true,
    setRoom: null,
    template: {
      _id: 'template_1',
      name: 'Lower Body Foundation',
      phase: 'GPP',
      exercises: [row('bench_press', 3), row('goblet_squat', 2)],
    },
    exercises: [
      { exerciseId: 'bench_press', completed: false, skipped: false, sets: [logged, open, open] },
      { exerciseId: 'goblet_squat', completed: false, skipped: false, sets: [open, open] },
    ],
    exerciseOrder: [0, 1],
  }
  mockPage = {
    rowsVersion: 0,
    workout: {
      athlete: { ageGroup: '18-35', yearsOfExperience: 5, phase: 'GPP', week: 1 },
      places: {
        [placeKey(GYM_SETUP)]: {
          rows: plan.map((one, i) => ({ ...one, id: String(i), own: one })),
          choices: [{ ...movement('step_up', 2), needs: [], recommended: true }],
        },
      },
      logged: { '0': 1 },
    },
    draft: {
      place: GYM_SETUP,
      time: { is: 'plan' },
      hand: { rows: {}, added: [], never: [] },
      order: ['0', '1'],
    },
    details: { rows: [{}, {}], own: [{}, {}], choices: [{}] },
  }
}
/** The server once the squat was swapped: the row holds another exercise and an open log. */
function swapped() {
  mockSession = {
    ...mockSession,
    rowsVersion: 1,
    template: {
      ...mockSession.template,
      exercises: [row('bench_press', 3), row('step_up', 2)],
    },
    exercises: [
      mockSession.exercises[0],
      { exerciseId: 'step_up', completed: false, skipped: false, sets: [open, open] },
    ],
  }
}

const app = (
  <TamaguiProvider config={config}>
    <WorkoutExecutionScreen />
  </TamaguiProvider>
)
async function openEdit() {
  const screen = render(app)
  fireEvent.press(screen.getByTestId('execute-queue-tab'))
  await act(async () => {
    fireEvent.press(screen.getByTestId('execute-queue-edit'))
  })
  const tap = (id: string) =>
    act(async () => {
      // The + and − are one adjustable control to a screen reader, and hidden from it
      fireEvent.press(screen.getByTestId(id, { includeHiddenElements: true }))
    })
  const swapSquat = async () => {
    await tap('workout-lift-goblet_squat-press')
    await tap('workout-lift-goblet_squat-swap')
    await tap('workout-pick-step_up')
  }
  return { ...screen, tap, swapSquat }
}

beforeEach(() => {
  jest.useFakeTimers()
  jest.clearAllMocks()
  mockUpdate.mockResolvedValue({ success: true })
  mockSaveRows.mockResolvedValue({ saved: true })
  seed()
})
afterEach(() => {
  jest.useRealTimers()
})

describe('changing the exercises of a started workout', () => {
  it('sends the changes once, on Done, and goes back to the list with every logged set', async () => {
    const screen = await openEdit()
    await screen.swapSquat()
    await screen.tap('workout-lift-bench_press-press')
    await screen.tap('workout-lift-bench_press-sets-more')
    expect(mockSaveRows).not.toHaveBeenCalled()

    mockSaveRows.mockImplementation(async () => {
      swapped()
      return { saved: true }
    })
    await screen.tap('execute-edit-done')
    screen.rerender(app)
    expect(mockSaveRows.mock.calls).toEqual([
      [
        {
          sessionId: 'session_1',
          rowsVersion: 0,
          hand: expect.objectContaining({
            rows: { '0': { sets: { n: 4, held: true } }, '1': { swap: 'step_up' } },
          }),
        },
      ],
    ])
    expect(screen.queryByTestId('execute-edit')).toBeNull()
    const list = within(screen.getByTestId('execute-queue-drawer'))
    expect(list.getByText('Step Up')).toBeTruthy()
    expect(list.queryByText('Goblet Squat')).toBeNull()

    // The next save is on the new rows, with the set logged before the change
    await screen.tap('execute-queue-close')
    await screen.tap('execute-primary')
    await act(async () => {
      jest.advanceTimersByTime(5000)
    })
    const saved = mockUpdate.mock.calls.at(-1)![0].exercises
    expect(saved.map((one: any) => one.exerciseId)).toEqual(['bench_press', 'step_up'])
    expect(saved[0].sets.map((set: any) => set.completed)).toEqual([true, true, false])
  })

  it('offers no swap and no remove once a set is logged, and keeps that set', async () => {
    const screen = await openEdit()
    await screen.tap('workout-lift-bench_press-press')
    expect(screen.queryByTestId('workout-lift-bench_press-swap')).toBeNull()
    expect(screen.queryByTestId('workout-lift-bench_press-remove')).toBeNull()
    for (let i = 0; i < 3; i++) await screen.tap('workout-lift-bench_press-sets-less')
    expect(
      screen.getByTestId('workout-lift-bench_press-sets-value', { includeHiddenElements: true })
    ).toHaveTextContent('1')
    expect(screen.getByTestId('execute-edit-note')).toHaveTextContent('Sets you logged stay.')
  })

  it('skips the rest of an exercise: it stays, ticked, with what was logged', async () => {
    const screen = await openEdit()
    await screen.tap('workout-lift-bench_press-press')
    await screen.tap('workout-lift-bench_press-sets-more')
    await screen.tap('workout-lift-bench_press-skip-rest')
    expect(screen.getByTestId('workout-lift-bench_press-line')).toHaveTextContent('Last 2 skipped')
    // The extra set went with it, so there is nothing to send
    await screen.tap('execute-edit-done')
    expect(mockSaveRows).not.toHaveBeenCalled()
    await act(async () => {
      jest.advanceTimersByTime(5000)
    })
    const [bench] = mockUpdate.mock.calls.at(-1)![0].exercises
    expect(bench.sets.map((set: any) => [set.completed, set.skipped])).toEqual([
      [true, false],
      [expect.any(Boolean), true],
      [expect.any(Boolean), true],
    ])
  })

  it('keeps the changes when the save fails, to try again or discard', async () => {
    const screen = await openEdit()
    await screen.swapSquat()
    mockSaveRows.mockRejectedValue(new Error('no'))
    await screen.tap('execute-edit-done')
    expect(screen.getByTestId('execute-edit-note')).toHaveTextContent('Couldn’t save your change.')
    expect(screen.getByTestId('workout-lift-step_up')).toBeTruthy()
    await screen.tap('execute-edit-done')
    expect(mockSaveRows).toHaveBeenCalledTimes(2)
    await screen.tap('execute-edit-discard')
    expect(screen.queryByTestId('execute-edit')).toBeNull()
    await screen.tap('execute-queue-edit')
    expect(screen.getByTestId('workout-lift-goblet_squat')).toBeTruthy()
  })

  it('lets the athlete go on while a save is slow, sends it once, and tells them if it fails', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {})
    let fail = (_: Error) => {}
    mockSaveRows.mockImplementation(
      () =>
        new Promise((_, reject) => {
          fail = reject
        })
    )
    const screen = await openEdit()
    await screen.swapSquat()
    await screen.tap('execute-edit-done')
    await screen.tap('execute-edit-done')
    act(() => void mockBack())
    expect(screen.getByTestId('execute-edit')).toBeTruthy()
    await act(async () => {
      jest.advanceTimersByTime(SLOW_SAVE_MS)
    })
    expect(screen.getByTestId('execute-edit-done')).toHaveTextContent('Back to workout')
    await screen.tap('execute-edit-done')
    expect(screen.queryByTestId('execute-edit')).toBeNull()

    await act(async () => fail(new Error('no')))
    expect(alert).toHaveBeenCalledTimes(1)
    await screen.tap('execute-queue-edit')
    expect(screen.getByTestId('workout-lift-step_up')).toBeTruthy()
    expect(mockSaveRows).toHaveBeenCalledTimes(1)
    alert.mockRestore()
  })

  it('shows the workout as it is now when another phone changed it first', async () => {
    const screen = await openEdit()
    await screen.swapSquat()
    mockSaveRows.mockResolvedValue({ saved: false })
    await screen.tap('execute-edit-done')
    expect(screen.getByTestId('execute-edit-note')).toHaveTextContent(
      'Changed on your other phone.'
    )
    expect(screen.getByTestId('workout-lift-goblet_squat')).toBeTruthy()
  })

  it('goes back without a save when nothing changed, by Done or by Android Back', async () => {
    const screen = await openEdit()
    await act(async () => void mockBack())
    expect(screen.queryByTestId('execute-edit')).toBeNull()
    expect(screen.getByTestId('execute-queue-drawer')).toBeTruthy()
    expect(mockSaveRows).not.toHaveBeenCalled()
  })

  it('isn’t offered for a workout started by an older app', () => {
    mockSession.canChangeRows = false
    const screen = render(app)
    fireEvent.press(screen.getByTestId('execute-queue-tab'))
    expect(screen.queryByTestId('execute-queue-edit')).toBeNull()
  })
})
