import React from 'react'
import { act, fireEvent, render, within } from '@testing-library/react-native'
import { Alert } from 'react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../tamagui.config'
import { __resetSendsForTests } from '../../lib/keptSets'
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
const mockComplete = jest.fn()

jest.mock('convex/react', () => ({
  useConvex: () => ({ query: async () => null }),
  useQuery: (name: string, args: unknown) =>
    args === 'skip' ? undefined : ({ getById: mockSession, forSession: mockPage }[name] ?? null),
  useMutation: (name: string) =>
    ({ saveRows: mockSaveRows, updateProgress: mockUpdate, completeSession: mockComplete })[name] ??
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
  __resetSendsForTests()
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

// A new element each time: React skips a rerender with the same one
const app = () => (
  <TamaguiProvider config={config}>
    <WorkoutExecutionScreen />
  </TamaguiProvider>
)
async function openEdit() {
  const screen = render(app())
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
  mockComplete.mockResolvedValue({ success: true })
  seed()
})
afterEach(() => {
  jest.useRealTimers()
})

describe('changing the exercises of a started workout', () => {
  it('says "Set by you" only for what is changed here: the clock may have set the rest (regression)', async () => {
    // Three sets of squats in the plan, two after a shorter time before Start
    mockPage.workout.places[placeKey(GYM_SETUP)].rows[1].sets = 3
    mockPage.draft.hand.rows = { '1': { sets: { n: 2, held: true } } }
    const screen = await openEdit()
    const spoken = (slug: string) =>
      screen.getByTestId(`workout-lift-${slug}-press`).props.accessibilityLabel
    expect(spoken('goblet_squat')).toMatch(/^Goblet Squat\. 2 sets/)
    expect(spoken('goblet_squat')).not.toMatch(/Set by you/)

    await screen.tap('workout-lift-bench_press-press')
    await screen.tap('workout-lift-bench_press-sets-more')
    expect(spoken('bench_press')).toMatch(/4 sets.*Set by you$/)
    await screen.tap('workout-add')
    await screen.tap('workout-pick-step_up')
    expect(spoken('step_up')).toMatch(/Set by you$/)
    expect(spoken('goblet_squat')).not.toMatch(/Set by you/)
  })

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
    screen.rerender(app())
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

  describe('Finish while an added exercise is still saving (regression)', () => {
    /** Every set is logged, a Step Up is added, and its save is slow. */
    async function finishDuringSave(
      pressPrimary = (screen: Awaited<ReturnType<typeof openEdit>>) => screen.tap('execute-primary')
    ) {
      mockSession.exercises = mockSession.exercises.map((one: any) => ({
        ...one,
        completed: true,
        sets: one.sets.map(() => logged),
      }))
      let land = () => {}
      mockSaveRows.mockImplementation(
        () =>
          new Promise((resolve) => {
            land = () => resolve({ saved: true })
          })
      )
      const screen = await openEdit()
      await screen.tap('workout-add')
      await screen.tap('workout-pick-step_up')
      await screen.tap('execute-edit-done')
      await act(async () => {
        jest.advanceTimersByTime(SLOW_SAVE_MS)
      })
      await screen.tap('execute-edit-done')
      await screen.tap('execute-queue-close')
      const finish = async () => {
        // Next, then Finish: until the lift is off the screen
        for (let i = 0; i < 3 && screen.queryByTestId('execute-primary'); i++) {
          await pressPrimary(screen)
          if (screen.queryByTestId('execute-edit')) break
        }
      }
      await finish()
      return { screen, finish, land: () => act(async () => land()) }
    }

    it('shows the change first, and goes on to the exercise once it is saved', async () => {
      const { screen, land } = await finishDuringSave()
      expect(screen.queryByTestId('finish')).toBeNull()
      expect(screen.getByTestId('workout-lift-step_up')).toBeTruthy()

      mockSession = {
        ...mockSession,
        rowsVersion: 1,
        template: {
          ...mockSession.template,
          exercises: [...mockSession.template.exercises, row('step_up', 2)],
        },
        exercises: [
          ...mockSession.exercises,
          { exerciseId: 'step_up', completed: false, skipped: false, sets: [open, open] },
        ],
        exerciseOrder: [0, 1, 2],
      }
      await land()
      screen.rerender(app())
      expect(screen.queryByTestId('execute-edit')).toBeNull()
      await screen.tap('execute-queue-close')
      await screen.tap('execute-primary')
      expect(mockComplete).not.toHaveBeenCalled()
      expect(screen.getByText('Step Up')).toBeTruthy()
    })

    it('doesn’t end the workout on a double tap', async () => {
      const { screen } = await finishDuringSave((on) =>
        act(async () => {
          const primary = on.getByTestId('execute-primary')
          fireEvent.press(primary)
          fireEvent.press(primary)
        })
      )
      expect(screen.queryByTestId('finish')).toBeNull()
      expect(screen.getByTestId('execute-edit')).toBeTruthy()
    })

    it('ends the workout when the athlete goes back and presses Finish again', async () => {
      const { screen, finish, land } = await finishDuringSave()
      await screen.tap('execute-edit-done')
      await screen.tap('execute-queue-close')
      await finish()
      expect(screen.getByTestId('finish')).toBeTruthy()
      // The finish is sent after the change
      await land()
      await act(async () => {
        jest.advanceTimersByTime(10_000)
      })
      expect(mockComplete).toHaveBeenCalledTimes(1)
    })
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

  it('says so when the workout can’t change after all', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {})
    mockPage = null
    const screen = await openEdit()
    expect(screen.queryByTestId('execute-edit')).toBeNull()
    expect(screen.getByTestId('execute-queue-drawer')).toBeTruthy()
    expect(alert.mock.calls.map(([title]) => title)).toEqual(['These exercises can’t change now'])
    alert.mockRestore()
  })

  it('leaves out a set that was added but not logged', async () => {
    mockSession.exercises[0].sets = [logged, logged, logged]
    const screen = render(app())
    fireEvent.press(screen.getByTestId('execute-add-set'))
    expect(screen.getByTestId('execute-set-4')).toBeTruthy()
    fireEvent.press(screen.getByTestId('execute-queue-tab'))
    await act(async () => {
      fireEvent.press(screen.getByTestId('execute-queue-edit'))
    })
    await act(async () => {
      fireEvent.press(screen.getByTestId('execute-edit-done'))
    })
    fireEvent.press(screen.getByTestId('execute-queue-close'))
    expect(screen.queryByTestId('execute-set-4')).toBeNull()
  })

  it('keeps a lift that came back open while older saves were still on their way', async () => {
    // The squat was taken out: its log is skipped and no screen shows it
    const out = { completed: true, skipped: true }
    mockSession.rowsVersion = 1
    mockSession.template.exercises[1].dropped = true
    mockSession.exercises[1] = { ...mockSession.exercises[1], skipped: true, sets: [out, out] }
    const answers: (() => void)[] = []
    mockUpdate.mockImplementation(
      () => new Promise((resolve) => answers.push(() => resolve({ success: true })))
    )
    const screen = render(app())
    const log = async () => {
      fireEvent.press(screen.getByTestId('execute-primary'))
      await act(async () => {
        jest.advanceTimersByTime(5000)
      })
    }
    await log()
    expect(answers).toHaveLength(1)
    await log()

    // Back in the workout, with both saves of the older rows unanswered
    mockSession = {
      ...mockSession,
      rowsVersion: 2,
      template: {
        ...mockSession.template,
        exercises: [row('bench_press', 3), row('goblet_squat', 2)],
      },
      exercises: [
        mockSession.exercises[0],
        { exerciseId: 'goblet_squat', completed: false, skipped: false, sets: [open, open] },
      ],
    }
    await act(async () => screen.rerender(app()))
    for (let i = 0; i < 4; i++) {
      await act(async () => {
        answers.splice(0).forEach((answer) => answer())
        jest.advanceTimersByTime(5000)
      })
    }
    const later = mockUpdate.mock.calls.slice(1).map(([args]) => args)
    expect(later.length).toBeGreaterThan(0)
    for (const { exercises, baseExercises } of later) {
      for (const [, squat] of [exercises, baseExercises]) {
        expect(squat.sets.map((set: any) => !!set.skipped)).toEqual([false, false])
      }
    }
    const [bench] = later.at(-1)!.exercises
    expect(bench.sets.map((set: any) => set.completed)).toEqual([true, true, true])
  })

  it('sends a set logged during a slow save only once the log is on the new rows', async () => {
    let answer = (_: { saved: boolean }) => {}
    mockSaveRows.mockImplementation(
      () =>
        new Promise((resolve) => {
          answer = resolve
        })
    )
    const screen = await openEdit()
    await screen.swapSquat()
    await screen.tap('execute-edit-done')
    await act(async () => {
      jest.advanceTimersByTime(SLOW_SAVE_MS)
    })
    await screen.tap('execute-edit-done')
    await screen.tap('execute-queue-close')
    mockUpdate.mockClear()
    await screen.tap('execute-primary')
    await act(async () => {
      jest.advanceTimersByTime(5000)
    })
    // The answer is in, the new rows aren't on screen yet
    await act(async () => answer({ saved: true }))
    expect(mockUpdate).not.toHaveBeenCalled()
    swapped()
    await act(async () => screen.rerender(app()))
    const [{ exercises, baseExercises }] = mockUpdate.mock.calls[0]
    for (const log of [exercises, baseExercises]) {
      expect(log.map((one: any) => one.exerciseId)).toEqual(['bench_press', 'step_up'])
    }
    expect(exercises[0].sets.map((set: any) => set.completed)).toEqual([true, true, false])
  })

  /** The bench is finished and the squat in hand; then the server has a fourth bench set. */
  const finishBench = () => {
    mockSession.exercises[0] = {
      ...mockSession.exercises[0],
      completed: true,
      sets: [logged, logged, logged],
    }
    mockPage.workout.logged = { '0': 3 }
  }
  const benchGotASet = () => {
    mockSession = {
      ...mockSession,
      rowsVersion: 1,
      template: {
        ...mockSession.template,
        exercises: [row('bench_press', 4), row('goblet_squat', 2)],
      },
      exercises: [
        { ...mockSession.exercises[0], completed: false, sets: [logged, logged, logged, open] },
        mockSession.exercises[1],
      ],
    }
  }

  it('goes back to a finished exercise that got another set, or Finish would pass it (regression)', async () => {
    finishBench()
    const screen = await openEdit()
    // The squat is in hand, and has two sets
    expect(screen.queryByTestId('execute-set-3')).toBeNull()
    await screen.tap('workout-lift-bench_press-press')
    await screen.tap('workout-lift-bench_press-sets-more')
    mockSaveRows.mockImplementation(async () => {
      benchGotASet()
      return { saved: true }
    })
    await screen.tap('execute-edit-done')
    await act(async () => screen.rerender(app()))
    await screen.tap('execute-queue-close')
    expect(screen.getByTestId('execute-set-4')).toBeTruthy()
  })

  it('never changes the exercise under an open set, and goes back to it before the end (regression)', async () => {
    finishBench()
    const screen = render(app())
    const tap = (id: string) =>
      act(async () => {
        fireEvent.press(screen.getByTestId(id))
        jest.advanceTimersByTime(1000)
      })
    await tap('execute-set-1')
    const title = () => screen.getByTestId('execute-set-edit-sheet-title')
    expect(title()).toHaveTextContent(/Goblet Squat/)
    // What the athlete chose so far stays too
    await tap('execute-set-edit-reps-decrement')
    benchGotASet()
    await act(async () => screen.rerender(app()))
    expect(title()).toHaveTextContent(/Goblet Squat/)
    expect(screen.getByTestId('execute-set-edit-reps-value')).toHaveTextContent('9')
    expect(screen.queryByTestId('execute-set-4')).toBeNull()

    await tap('execute-set-edit-primary')
    await tap('execute-primary')
    expect(screen.getByTestId('execute-primary')).toHaveTextContent('Next Exercise')
    await tap('execute-primary')
    expect(screen.getByTestId('execute-set-4')).toBeTruthy()
  })

  it('closes an open set when its exercise goes away on another phone', async () => {
    const screen = render(app())
    await act(async () => {
      fireEvent.press(screen.getByTestId('execute-set-2'))
    })
    expect(screen.queryByTestId('execute-set-edit-primary')).toBeTruthy()
    mockSession = {
      ...mockSession,
      rowsVersion: 1,
      template: {
        ...mockSession.template,
        exercises: [row('step_up', 3), row('goblet_squat', 2)],
      },
      exercises: [
        { exerciseId: 'step_up', completed: false, skipped: false, sets: [open, open, open] },
        mockSession.exercises[1],
      ],
    }
    await act(async () => screen.rerender(app()))
    expect(screen.queryByTestId('execute-set-edit-primary')).toBeNull()
  })

  it('goes back to one that was skipped for its equipment and is open now (regression)', async () => {
    const skip = { completed: false, skipped: true }
    mockSession.template.exercises[0].equipmentSkipped = true
    mockSession.exercises[0] = {
      ...mockSession.exercises[0],
      skipped: true,
      sets: [skip, skip, skip],
    }
    const screen = render(app())
    expect(screen.queryByTestId('execute-set-3')).toBeNull()
    mockSession = {
      ...mockSession,
      rowsVersion: 1,
      template: {
        ...mockSession.template,
        exercises: [row('bench_press', 4), row('goblet_squat', 2)],
      },
      exercises: [
        { ...mockSession.exercises[0], skipped: false, sets: [open, open, open, open] },
        mockSession.exercises[1],
      ],
    }
    await act(async () => screen.rerender(app()))
    // After the squat, which is in hand
    for (let i = 0; i < 3; i++) {
      await act(async () => {
        fireEvent.press(screen.getByTestId('execute-primary'))
        jest.advanceTimersByTime(1000)
      })
    }
    expect(screen.getByTestId('execute-set-4')).toBeTruthy()
  })

  it('keeps the finish as it was when another phone changes the rows after it', async () => {
    const screen = render(app())
    for (let i = 0; i < 6; i++) {
      await act(async () => {
        fireEvent.press(screen.getByTestId('execute-primary'))
        jest.advanceTimersByTime(1000)
      })
    }
    const line = screen.getByTestId('finish-line').props.children
    expect(screen.getByTestId('finish-line')).toHaveTextContent(/· 5 sets$/)
    mockSession = {
      ...mockSession,
      rowsVersion: 1,
      template: {
        ...mockSession.template,
        exercises: [row('bench_press', 3, { dropped: true }), row('goblet_squat', 2)],
      },
    }
    await act(async () => screen.rerender(app()))
    expect(screen.getByTestId('finish-line').props.children).toEqual(line)
  })

  it('isn’t offered for a workout started by an older app', () => {
    mockSession.canChangeRows = false
    const screen = render(app())
    fireEvent.press(screen.getByTestId('execute-queue-tab'))
    expect(screen.queryByTestId('execute-queue-edit')).toBeNull()
  })
})
