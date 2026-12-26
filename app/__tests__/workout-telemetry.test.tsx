import React from 'react'
import { Alert } from 'react-native'
import { render, renderHook, fireEvent, act } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../tamagui.config'
import { __resetSendsForTests } from '../../lib/keptSets'

// The workout analytics events on Execute: workout_started (once per session,
// on a finished warm-up or the first logged set, only when this call set the
// start marker), workout_paused (only when the pause saved) and
// workout_completed (once the session is saved complete). And the header's
// workout clock, which reads the same active time the events and the saved
// duration use.

let mockCapturePeriod: symbol | null = Symbol()
const mockTrackWorkoutStarted = jest.fn()
const mockTrackWorkoutCompleted = jest.fn()
const mockTrackWorkoutPaused = jest.fn()

// These tests tap faster than a thumb: no wait between the last set and Finish
jest.mock('../../lib/finishGuard', () => ({ FINISH_GUARD_MS: 0 }))

jest.mock('../../lib/analytics', () => ({
  analytics: {
    get capturePeriod() {
      return mockCapturePeriod
    },
    trackWorkoutStarted: (...args: unknown[]) => mockTrackWorkoutStarted(...args),
    trackWorkoutCompleted: (...args: unknown[]) => mockTrackWorkoutCompleted(...args),
    trackWorkoutPaused: (...args: unknown[]) => mockTrackWorkoutPaused(...args),
  },
}))

const mockComplete = jest.fn()
const mockPause = jest.fn()
const mockResume = jest.fn()
const mockUpdate = jest.fn()
const mockMarkStarted = jest.fn()
const mockReplace = jest.fn()

let mockSession: any

jest.mock('convex/react', () => ({
  useConvex: () => ({ query: async () => null }),
  useQuery: (name: string) => (name === 'getById' ? mockSession : null),
  useMutation: (name: string) =>
    ({
      completeSession: mockComplete,
      pauseSession: mockPause,
      resumeSession: mockResume,
      updateProgress: mockUpdate,
      markWorkoutStarted: mockMarkStarted,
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
      markWorkoutStarted: 'markWorkoutStarted',
      completeSession: 'completeSession',
      pauseSession: 'pauseSession',
      resumeSession: 'resumeSession',
    },
  },
}))

jest.mock('expo-router', () => ({
  useRouter: () => ({ back: jest.fn(), push: jest.fn(), replace: mockReplace }),
  useLocalSearchParams: () => ({ id: 'session_telemetry_1' }),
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

import { AUTOSAVE_DELAY_MS } from '../../hooks/useSetLog'
import { useWorkoutExecution } from '../../hooks/useWorkoutExecution'
import WorkoutExecutionScreen from '../(athlete)/workout/execute/[id]'

const AllTheProviders = ({ children }: { children: React.ReactNode }) => (
  <TamaguiProvider config={config}>{children}</TamaguiProvider>
)

const NOW = new Date('2026-11-30T10:00:00Z').getTime()
const open = { completed: false, skipped: false }
const logged = { completed: true, skipped: false, repsCompleted: 8 }
const skippedSet = { completed: false, skipped: true }

function buildSession(overrides: Record<string, unknown> = {}) {
  return {
    _id: 'session_telemetry_1',
    userProgramId: 'program_1',
    // Ten minutes in, two of them paused earlier: eight minutes of workout
    startedAt: NOW - 10 * 60_000,
    pausedSeconds: 120,
    status: 'in_progress',
    targetIntensity: 'High',
    templateId: 'template_1',
    template: {
      _id: 'template_1',
      name: 'Lower Body Foundation',
      phase: 'GPP',
      week: 2,
      day: 3,
      exercises: [
        {
          exerciseId: 'warm_1',
          sets: 1,
          reps: '5',
          restSeconds: 0,
          orderIndex: 0,
          section: 'warmup',
          warmupPhase: 'mobility',
          exercise: { _id: 'warm_1', name: 'World Greatest Stretch', instructions: '' },
        },
        {
          exerciseId: 'squat_1',
          sets: 2,
          reps: '8',
          restSeconds: 0,
          orderIndex: 1,
          section: 'main',
          exercise: { _id: 'squat_1', name: 'Goblet Squat', instructions: '' },
        },
        {
          exerciseId: 'rdl_1',
          sets: 1,
          reps: '8',
          restSeconds: 0,
          orderIndex: 2,
          section: 'main',
          exercise: { _id: 'rdl_1', name: 'Romanian Deadlift', instructions: '' },
        },
      ],
    },
    exercises: [
      { exerciseId: 'warm_1', completed: false, skipped: false, sets: [open] },
      { exerciseId: 'squat_1', completed: false, skipped: false, sets: [open, open] },
      { exerciseId: 'rdl_1', completed: false, skipped: false, sets: [open] },
    ],
    exerciseOrder: [1, 2],
    ...overrides,
  }
}

function renderSession(overrides: Record<string, unknown> = {}) {
  mockSession = buildSession(overrides)
  return render(<WorkoutExecutionScreen />, { wrapper: AllTheProviders })
}

/** Press, then let the mutation promises settle. */
async function press(node: Parameters<typeof fireEvent.press>[0]) {
  await act(async () => {
    fireEvent.press(node)
  })
}

async function flushAutosave() {
  await act(async () => {
    jest.advanceTimersByTime(AUTOSAVE_DELAY_MS)
  })
}

const STARTED_PROPS = { phase: 'GPP', week: 2, day: 3, intensity: 'High', resumed: false }

describe('Workout execution telemetry', () => {
  beforeEach(() => {
    jest.useFakeTimers({ now: NOW, doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'] })
    jest.clearAllMocks()
    __resetSendsForTests()
    mockCapturePeriod = Symbol()
    mockComplete.mockResolvedValue({ success: true })
    mockPause.mockResolvedValue({ success: true })
    mockResume.mockResolvedValue({ success: true })
    mockUpdate.mockResolvedValue({ success: true })
    mockMarkStarted.mockResolvedValue({ marked: true, alreadyStarted: false })
  })
  afterEach(() => {
    jest.useRealTimers()
  })

  describe('workout_started', () => {
    it.each([true, false])(
      'uses the period at the tap, before debounce (opted in: %s)',
      async (optedIn) => {
        const { getByTestId } = renderSession()
        await press(getByTestId('warmup-skip'))
        mockCapturePeriod = optedIn ? Symbol() : null
        mockUpdate.mockResolvedValueOnce({ success: true, claimedStart: true })
        await press(getByTestId('execute-primary'))
        mockCapturePeriod = Symbol()
        await flushAutosave()
        expect(mockUpdate).toHaveBeenCalledTimes(2)
        expect(mockTrackWorkoutStarted).not.toHaveBeenCalled()
      }
    )

    it('drops a delayed start after a change of account or consent period', async () => {
      const { getByTestId } = renderSession()
      await press(getByTestId('warmup-skip'))
      let confirm!: (result: unknown) => void
      mockUpdate.mockImplementationOnce(() => new Promise((resolve) => (confirm = resolve)))
      await press(getByTestId('execute-primary'))
      await flushAutosave()
      mockCapturePeriod = Symbol()
      await act(async () => confirm({ success: true, claimedStart: true }))
      expect(mockTrackWorkoutStarted).not.toHaveBeenCalled()
    })

    it('waits for the save that claimed the first set, even after debounce', async () => {
      const { getByTestId } = renderSession()
      await press(getByTestId('warmup-skip'))
      let confirm!: (result: unknown) => void
      mockUpdate.mockImplementationOnce(() => new Promise((resolve) => (confirm = resolve)))

      await press(getByTestId('execute-primary'))
      expect(mockUpdate).toHaveBeenCalledTimes(1) // warm-up only
      expect(mockMarkStarted).not.toHaveBeenCalled()
      expect(mockTrackWorkoutStarted).not.toHaveBeenCalled()
      await flushAutosave()
      expect(mockUpdate.mock.calls[1][0].exercises[1].sets[0].completed).toBe(true)
      expect(mockTrackWorkoutStarted).not.toHaveBeenCalled()

      await act(async () => confirm({ success: true, claimedStart: true }))
      await press(getByTestId('execute-primary'))
      await flushAutosave()
      expect(mockTrackWorkoutStarted.mock.calls).toEqual([
        [{ ...STARTED_PROPS, trigger: 'first_set_logged' }],
      ])
      expect(mockMarkStarted).not.toHaveBeenCalled()
    })

    it('saves the waiting set when the screen goes away, without marking the start itself', async () => {
      const screen = renderSession()
      await press(screen.getByTestId('warmup-skip'))
      await press(screen.getByTestId('execute-primary'))
      screen.unmount()
      await flushAutosave()
      // The skipped warm-up, then the set: nothing else would send it
      expect(mockUpdate).toHaveBeenCalledTimes(2)
      expect(mockMarkStarted).not.toHaveBeenCalled()
      expect(mockTrackWorkoutStarted).not.toHaveBeenCalled()
    })

    it('uses the new consent period after the only logged set is undone and logged again', async () => {
      mockSession = buildSession()
      const { result } = renderHook(() => useWorkoutExecution(mockSession._id))
      act(() => result.current.warmup.finish({ skipped: true }))
      mockCapturePeriod = null
      act(() => result.current.updateSet(0, logged))
      act(() => result.current.updateSet(0, open))
      mockCapturePeriod = Symbol()
      mockUpdate.mockResolvedValueOnce({ success: true, claimedStart: true })
      act(() => result.current.updateSet(0, logged))
      await flushAutosave()
      expect(mockTrackWorkoutStarted).toHaveBeenCalledTimes(1)
    })

    it('retains the original period of a logged extra after removing an open extra shifts its index', async () => {
      mockSession = buildSession()
      const { result } = renderHook(() => useWorkoutExecution(mockSession._id))
      act(() => result.current.warmup.finish({ skipped: true }))
      for (let i = 0; i < 3; i++) act(() => result.current.addSet(open))
      mockCapturePeriod = null
      act(() => result.current.updateSet(3, logged))
      mockCapturePeriod = Symbol()
      act(() => result.current.updateSet(4, logged))
      act(() => result.current.queue.goTo(1))
      act(() => result.current.queue.goTo(0))
      expect(result.current.currentCompletion?.sets).toHaveLength(4)
      act(() => result.current.updateSet(3, open))
      mockUpdate.mockResolvedValueOnce({ success: true, claimedStart: true })
      await flushAutosave()
      expect(mockUpdate.mock.calls[1][0].exercises[1].sets).toEqual([open, open, logged])
      expect(mockTrackWorkoutStarted).not.toHaveBeenCalled()
    })

    it('never claims a set undone during the debounce window', async () => {
      mockSession = buildSession()
      const { result } = renderHook(() => useWorkoutExecution(mockSession._id))
      act(() => result.current.warmup.finish({ skipped: true }))
      act(() => result.current.updateSet(0, logged))
      act(() => result.current.updateSet(0, open))
      await flushAutosave()
      expect(mockUpdate.mock.calls[1][0].exercises[1].sets[0]).toEqual(open)
      expect(mockMarkStarted).not.toHaveBeenCalled()
      expect(mockTrackWorkoutStarted).not.toHaveBeenCalled()
    })

    it('does not report a saved set when another device won the marker', async () => {
      const screen = renderSession()
      await press(screen.getByTestId('warmup-skip'))
      await press(screen.getByTestId('execute-primary'))
      await flushAutosave()
      expect(mockUpdate).toHaveBeenCalledTimes(2)
      expect(mockMarkStarted).not.toHaveBeenCalled()
      expect(mockTrackWorkoutStarted).not.toHaveBeenCalled()
    })

    it('can still claim the first logged set after a skip, unmount and resume', async () => {
      const first = renderSession()
      await press(first.getByTestId('warmup-skip'))
      const { exercises } = mockUpdate.mock.calls[0][0]
      expect(mockMarkStarted).not.toHaveBeenCalled()
      first.unmount()

      const resumed = renderSession({ exercises })
      expect(resumed.queryByTestId('warmup-skip')).toBeNull()
      expect(mockTrackWorkoutStarted).not.toHaveBeenCalled()
      await press(resumed.getByTestId('execute-primary'))
      await press(resumed.getByTestId('execute-primary'))
      mockUpdate.mockResolvedValueOnce({ success: true, claimedStart: true })
      await press(resumed.getByTestId('execute-next'))
      expect(mockMarkStarted).not.toHaveBeenCalled()
      expect(mockTrackWorkoutStarted.mock.calls).toEqual([
        [{ ...STARTED_PROPS, trigger: 'first_set_logged', resumed: true }],
      ])
    })

    it('fires once on a finished warm-up, and not again when sets are logged', async () => {
      const { getByTestId } = renderSession()

      await press(getByTestId('warmup-complete'))
      expect(mockTrackWorkoutStarted).toHaveBeenCalledTimes(1)
      expect(mockTrackWorkoutStarted).toHaveBeenCalledWith({
        trigger: 'warmup_completed',
        ...STARTED_PROPS,
      })

      await press(getByTestId('execute-primary'))
      await press(getByTestId('execute-primary'))
      expect(mockTrackWorkoutStarted).toHaveBeenCalledTimes(1)
      expect(mockMarkStarted).toHaveBeenCalledTimes(1)
    })

    it("doesn't fire when the marker was already set (another tab or device started it)", async () => {
      mockMarkStarted.mockResolvedValue({ marked: false, alreadyStarted: true })
      const { getByTestId } = renderSession()

      await press(getByTestId('warmup-complete'))
      await press(getByTestId('execute-primary'))
      expect(mockMarkStarted).toHaveBeenCalledWith({ sessionId: 'session_telemetry_1' })
      expect(mockTrackWorkoutStarted).not.toHaveBeenCalled()
    })

    it('can start on a saved set after the warm-up marker failed', async () => {
      mockMarkStarted.mockRejectedValueOnce(new Error('offline'))
      const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {})
      const { getByTestId } = renderSession()
      await press(getByTestId('warmup-complete'))
      expect(mockTrackWorkoutStarted).not.toHaveBeenCalled()
      mockUpdate.mockResolvedValueOnce({ success: true, claimedStart: true })
      await press(getByTestId('execute-primary'))
      await flushAutosave()
      expect(mockTrackWorkoutStarted.mock.calls).toEqual([
        [{ ...STARTED_PROPS, trigger: 'first_set_logged' }],
      ])
      errorSpy.mockRestore()
    })

    it('can retry after a rejected set save without reporting the failed attempt', async () => {
      const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {})
      const { getByTestId } = renderSession()
      await press(getByTestId('warmup-skip'))
      mockUpdate.mockRejectedValueOnce(new Error('offline'))
      await press(getByTestId('execute-primary'))
      await flushAutosave()
      expect(mockMarkStarted).not.toHaveBeenCalled()
      expect(mockTrackWorkoutStarted).not.toHaveBeenCalled()

      mockUpdate.mockResolvedValueOnce({ success: true, claimedStart: true })
      await press(getByTestId('execute-primary'))
      await flushAutosave()
      expect(mockTrackWorkoutStarted).toHaveBeenCalledTimes(1)
      errorSpy.mockRestore()
    })

    it("doesn't fire again for a session an earlier visit started", async () => {
      const { getByTestId } = renderSession({ workoutStartedAt: NOW - 60_000 })

      // The warm-up is behind the athlete; logging a set sends nothing
      await press(getByTestId('execute-primary'))
      expect(mockTrackWorkoutStarted).not.toHaveBeenCalled()
      expect(mockMarkStarted).not.toHaveBeenCalled()
    })

    it("doesn't fire for a session that already has a logged set", async () => {
      const { getByTestId } = renderSession({
        exercises: [
          { exerciseId: 'warm_1', completed: true, skipped: true, sets: [skippedSet] },
          { exerciseId: 'squat_1', completed: false, skipped: false, sets: [logged, open] },
          { exerciseId: 'rdl_1', completed: false, skipped: false, sets: [open] },
        ],
      })

      await press(getByTestId('execute-primary'))
      expect(mockTrackWorkoutStarted).not.toHaveBeenCalled()
    })

    it('marks a session that opens past a skipped lift as resumed', async () => {
      const { getByTestId } = renderSession({
        exercises: [
          { exerciseId: 'warm_1', completed: true, skipped: true, sets: [skippedSet] },
          {
            exerciseId: 'squat_1',
            completed: false,
            skipped: true,
            sets: [skippedSet, skippedSet],
          },
          { exerciseId: 'rdl_1', completed: false, skipped: false, sets: [open] },
        ],
      })

      expect(getByTestId('execute-title')).toHaveTextContent('Romanian Deadlift')
      mockUpdate.mockResolvedValueOnce({ success: true, claimedStart: true })
      await press(getByTestId('execute-primary'))
      await flushAutosave()
      expect(mockTrackWorkoutStarted).toHaveBeenCalledTimes(1)
      expect(mockTrackWorkoutStarted).toHaveBeenCalledWith({
        trigger: 'first_set_logged',
        ...STARTED_PROPS,
        resumed: true,
      })
    })
  })

  describe('workout_paused', () => {
    it('reports a first set saved by Exit before the pause event', async () => {
      const { getByTestId, findByTestId } = renderSession()
      await press(getByTestId('warmup-skip'))
      await press(getByTestId('execute-primary'))
      expect(mockTrackWorkoutStarted).not.toHaveBeenCalled()
      mockPause.mockResolvedValueOnce({ success: true, claimedStart: true })
      fireEvent.press(getByTestId('execute-exit'))
      await press(await findByTestId('execute-pause-primary'))
      expect(mockUpdate).toHaveBeenCalledTimes(1)
      expect(mockTrackWorkoutStarted).toHaveBeenCalledTimes(1)
      expect(mockTrackWorkoutStarted.mock.invocationCallOrder[0]).toBeLessThan(
        mockTrackWorkoutPaused.mock.invocationCallOrder[0]
      )
    })

    it('fires once the pause saves, with the active time and the sets logged', async () => {
      const { getByTestId, findByTestId } = renderSession({ workoutStartedAt: NOW - 60_000 })

      await press(getByTestId('execute-primary'))
      fireEvent.press(getByTestId('execute-exit'))
      await press(await findByTestId('execute-pause-primary'))

      expect(mockPause).toHaveBeenCalledTimes(1)
      expect(mockTrackWorkoutPaused).toHaveBeenCalledTimes(1)
      expect(mockTrackWorkoutPaused).toHaveBeenCalledWith({
        phase: 'GPP',
        week: 2,
        day: 3,
        // Ten minutes since the start, less two minutes paused earlier
        elapsed_seconds: 8 * 60,
        sets_completed: 1,
      })
      expect(mockReplace).toHaveBeenCalledWith('/(athlete)')
    })

    it("doesn't fire when the athlete backs out of the warm-up before starting", async () => {
      const { getByTestId } = renderSession()

      await press(getByTestId('warmup-screen-back'))

      // The session still pauses so its clock stops, but the workout never
      // started for analytics, so there's no pause to report.
      expect(mockPause).toHaveBeenCalledTimes(1)
      expect(mockTrackWorkoutPaused).not.toHaveBeenCalled()
    })

    it('still pauses after Skip before the first set, without sending a pause before a start', async () => {
      const { getByTestId, findByTestId } = renderSession()

      await press(getByTestId('warmup-skip'))
      fireEvent.press(getByTestId('execute-exit'))
      await press(await findByTestId('execute-pause-primary'))
      expect(mockPause).toHaveBeenCalledTimes(1)
      expect(mockTrackWorkoutStarted).not.toHaveBeenCalled()
      expect(mockTrackWorkoutPaused).not.toHaveBeenCalled()
    })

    it("doesn't fire when the pause fails and the athlete stays on the workout", async () => {
      const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {})
      const warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
      mockPause.mockRejectedValueOnce(new Error('offline'))
      const { getByTestId, findByTestId } = renderSession({ workoutStartedAt: NOW - 60_000 })

      fireEvent.press(getByTestId('execute-exit'))
      await press(await findByTestId('execute-pause-primary'))

      expect(alert).toHaveBeenCalled()
      expect(mockTrackWorkoutPaused).not.toHaveBeenCalled()
      expect(mockReplace).not.toHaveBeenCalled()
      alert.mockRestore()
      warn.mockRestore()
    })

    it("doesn't fire when the pause times out, even if it lands later", async () => {
      const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {})
      const warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
      let land: (value: unknown) => void = () => {}
      mockPause.mockImplementationOnce(() => new Promise((resolve) => (land = resolve)))
      const { getByTestId, findByTestId } = renderSession({ workoutStartedAt: NOW - 60_000 })

      fireEvent.press(getByTestId('execute-exit'))
      fireEvent.press(await findByTestId('execute-pause-primary'))
      await act(async () => {
        jest.advanceTimersByTime(8000)
      })
      expect(alert).toHaveBeenCalled()
      await act(async () => {
        land({ success: true })
      })
      expect(mockTrackWorkoutPaused).not.toHaveBeenCalled()
      alert.mockRestore()
      warn.mockRestore()
    })
  })

  describe('workout_completed', () => {
    it('reports a first set saved by completion before the completion event', async () => {
      mockSession = buildSession()
      const { result } = renderHook(() => useWorkoutExecution(mockSession._id))
      act(() => result.current.warmup.finish({ skipped: true }))
      act(() => result.current.updateSet(0, logged))
      expect(mockTrackWorkoutStarted).not.toHaveBeenCalled()
      mockComplete.mockResolvedValueOnce({ success: true, claimedStart: true })
      await act(async () => {
        await result.current.complete()
      })
      expect(mockTrackWorkoutStarted).toHaveBeenCalledTimes(1)
      expect(mockTrackWorkoutStarted.mock.invocationCallOrder[0]).toBeLessThan(
        mockTrackWorkoutCompleted.mock.invocationCallOrder[0]
      )
    })

    it('still reports a saved workout if reporting the start throws', async () => {
      const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {})
      mockTrackWorkoutStarted.mockImplementationOnce(() => {
        throw new Error('analytics unavailable')
      })
      mockSession = buildSession()
      const { result } = renderHook(() => useWorkoutExecution(mockSession._id))
      act(() => result.current.warmup.finish({ skipped: true }))
      act(() => result.current.updateSet(0, logged))
      mockComplete.mockResolvedValueOnce({ success: true, claimedStart: true })
      await act(async () => {
        await result.current.complete()
      })
      expect(mockTrackWorkoutStarted).toHaveBeenCalledTimes(1)
      expect(mockTrackWorkoutCompleted).toHaveBeenCalledTimes(1)
      errorSpy.mockRestore()
    })

    /** Log every set, open the summary (which completes the session), and press Done. */
    async function finishWorkout(getByTestId: (id: string) => any, findByTestId: any) {
      await press(getByTestId('execute-primary')) // squat set 1
      await press(getByTestId('execute-primary')) // squat set 2
      await press(getByTestId('execute-primary')) // Next Exercise
      await press(getByTestId('execute-primary')) // rdl set 1
      await press(getByTestId('execute-primary')) // Finish Workout
      await press(await findByTestId('finish-primary'))
    }

    it('fires once the session is saved complete, with the saved duration and set counts', async () => {
      const { getByTestId, findByTestId } = renderSession({ workoutStartedAt: NOW - 60_000 })

      await finishWorkout(getByTestId, findByTestId)

      expect(mockComplete).toHaveBeenCalledTimes(1)
      expect(mockTrackWorkoutCompleted).toHaveBeenCalledTimes(1)
      expect(mockTrackWorkoutCompleted).toHaveBeenCalledWith({
        phase: 'GPP',
        week: 2,
        day: 3,
        intensity: 'High',
        duration_seconds: 8 * 60,
        sets_completed: 3,
        sets_skipped: 0,
        triggers_reassessment: false,
      })
    })

    it('reports the duration the server saved when it returns one', async () => {
      mockComplete.mockResolvedValue({ success: true, totalDurationSeconds: 455 })
      const { getByTestId, findByTestId } = renderSession({ workoutStartedAt: NOW - 60_000 })

      await finishWorkout(getByTestId, findByTestId)

      expect(mockTrackWorkoutCompleted).toHaveBeenCalledWith(
        expect.objectContaining({ duration_seconds: 455 })
      )
    })

    it('says when finishing ends the block and offers the check-in', async () => {
      mockComplete.mockResolvedValue({
        success: true,
        triggerReassessment: true,
        completedPhase: 'GPP',
      })
      const { getByTestId, findByTestId } = renderSession({ workoutStartedAt: NOW - 60_000 })

      await finishWorkout(getByTestId, findByTestId)

      expect(mockTrackWorkoutCompleted).toHaveBeenCalledTimes(1)
      expect(mockTrackWorkoutCompleted).toHaveBeenCalledWith(
        expect.objectContaining({ triggers_reassessment: true })
      )
    })

    it('requires a confirmed save before counting a completion', async () => {
      mockComplete
        .mockResolvedValueOnce({ success: false })
        .mockResolvedValueOnce({ success: false })
      const { getByTestId, findByTestId } = renderSession({ workoutStartedAt: NOW - 60_000 })
      await finishWorkout(getByTestId, findByTestId)
      expect(mockTrackWorkoutCompleted).not.toHaveBeenCalled()
    })

    it("doesn't fire when the session fails to save complete", async () => {
      const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {})
      // The save as the summary shows, and Done's retry, both fail
      mockComplete
        .mockRejectedValueOnce(new Error('offline'))
        .mockRejectedValueOnce(new Error('offline'))
      const { getByTestId, findByTestId } = renderSession({ workoutStartedAt: NOW - 60_000 })

      await finishWorkout(getByTestId, findByTestId)

      expect(mockComplete).toHaveBeenCalledTimes(2)
      expect(mockTrackWorkoutCompleted).not.toHaveBeenCalled()
      errorSpy.mockRestore()
    })
  })

  describe('the header clock', () => {
    it('shows active workout time beside Exit, without the paused minutes', () => {
      const { getByTestId, getByLabelText } = renderSession({ workoutStartedAt: NOW - 60_000 })
      expect(getByTestId('execute-exit')).toBeTruthy()
      expect(getByTestId('execute-clock')).toHaveTextContent('8:00')
      expect(getByLabelText('Workout time 8 minutes')).toBeTruthy()
      act(() => {
        jest.advanceTimersByTime(5000)
      })
      expect(getByTestId('execute-clock')).toHaveTextContent('8:05')
    })

    it('stands still while the session reads as paused', () => {
      // Opening a paused session asks to resume; until the query says so, the clock holds
      const { getByTestId } = renderSession({
        workoutStartedAt: NOW - 60_000,
        pausedAt: NOW - 3 * 60_000,
      })
      expect(getByTestId('execute-clock')).toHaveTextContent('Paused 5:00')
      act(() => {
        jest.advanceTimersByTime(5000)
      })
      expect(getByTestId('execute-clock')).toHaveTextContent('Paused 5:00')
    })
  })
})
