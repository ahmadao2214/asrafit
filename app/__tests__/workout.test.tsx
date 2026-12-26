import React from 'react'
import { Alert } from 'react-native'
import { render, fireEvent, act } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../tamagui.config'
import { pictureLayers } from '../../jest/pictureLayers'
import { mockAndroidBack } from '../../jest/androidBack'
import { analytics } from '../../lib/analytics'
import { trackSessionEnding } from '../../lib/endingSessions'
import {
  STARTED_ELSEWHERE,
  STARTED_ELSEWHERE_TITLE,
  STILL_DISCARDING,
  STILL_FINISHING_TODAY,
} from '../../lib/saveMessages'

// A workout as the route opens it: changed and started, resumed, only read, or
// reviewed once it is done.

const exercise = (id: string, name: string, extra: Record<string, unknown> = {}) => ({
  exerciseId: id,
  sets: 3,
  reps: '10',
  restSeconds: 60,
  orderIndex: 0,
  section: 'main',
  exercise: {
    _id: id,
    slug: id,
    name,
    instructions: 'Brace first. Sit back.',
    equipment: ['dumbbell'],
    tags: ['lower_body'],
  },
  ...extra,
})

const template = {
  _id: 'template_1',
  name: 'Lower Body Foundation',
  phase: 'GPP',
  week: 2,
  // The week the server says it is scheduled in (getWorkoutWithScaling)
  scheduledWeek: 2,
  day: 1,
  estimatedDurationMinutes: 40,
  exercises: [
    { ...exercise('cat_cow', 'Cat-Cow'), section: 'warmup', warmupPhase: 'mobility' },
    exercise('goblet_squat', 'Goblet Squat', {
      scaledSets: 4,
      scaledReps: '8',
      targetWeight: 35,
      percentOf1RM: 75,
    }),
    exercise('romanian_deadlift', 'Romanian Deadlift'),
  ],
}

let mockQueries: Record<string, unknown>
const mockStart = jest.fn().mockResolvedValue({ sessionId: 'session_9', isExisting: false })
const mockSave = jest.fn().mockResolvedValue({ saved: true, version: 1 })
const mockPause = jest.fn().mockResolvedValue({ success: true })
const mockSetWeights = jest.fn().mockResolvedValue(null)
const track = jest.spyOn(analytics, 'track')
const mockSetFocus = jest.fn().mockResolvedValue(undefined)
const mockSetMax = jest.fn().mockResolvedValue(undefined)
const mockPush = jest.fn()
const mockNavigate = jest.fn()
const mockSetParams = jest.fn()
let mockParams: { id: string; from?: string; slot?: string } = { id: 'template_1' }
// Every call a query got, by name
let mockArgs: Record<string, unknown[]> = {}
const mockBack = jest.fn()

jest.mock('convex/react', () => ({
  useQuery: (name: string, args: { place?: { mode: string } } | 'skip') => {
    ;(mockArgs[name] ??= []).push(args)
    if (name === 'forWorkout') {
      if (args === 'skip') return undefined
      return args.place?.mode === 'home' ? mockQueries.home : mockQueries.forWorkout
    }
    return mockQueries[name] ?? null
  },
  useMutation: (name: string) =>
    ({
      startSession: mockStart,
      pauseSession: mockPause,
      setTodayFocus: mockSetFocus,
      setMaxBySlug: mockSetMax,
      saveDraft: mockSave,
      setHomeWeights: mockSetWeights,
    })[name] ?? jest.fn(),
}))

jest.mock('../../convex/_generated/api', () => ({
  api: {
    programTemplates: { getWorkoutWithScaling: 'getWorkoutWithScaling' },
    userMaxes: { setMaxBySlug: 'setMaxBySlug', setMultipleMaxes: 'setMultipleMaxes' },
    gppWorkoutSessions: {
      getSessionForTemplate: 'getSessionForTemplate',
      getLastCompletedSessionForTemplate: 'getLastCompletedSessionForTemplate',
      getCurrentSession: 'getCurrentSession',
      getById: 'getById',
      startSession: 'startSession',
      pauseSession: 'pauseSession',
    },
    userPrograms: {
      getUnlockedPhases: 'getUnlockedPhases',
      getReassessmentStatus: 'getReassessmentStatus',
      setHomeWeights: 'setHomeWeights',
    },
    workoutDrafts: { forWorkout: 'forWorkout', howTo: 'howTo', save: 'saveDraft' },
    scheduleOverrides: { setTodayFocus: 'setTodayFocus', getTodayWorkout: 'getTodayWorkout' },
  },
}))

let mockOffline = false
jest.mock('../../hooks/useOffline', () => ({
  ...jest.requireActual('../../hooks/useOffline'),
  useOfflineLine: () => mockOffline,
}))
let mockFocused = true
jest.mock('expo-router', () => ({
  useIsFocused: () => mockFocused,
  useRouter: () => ({
    back: mockBack,
    push: mockPush,
    navigate: mockNavigate,
    setParams: mockSetParams,
    replace: jest.fn(),
    canGoBack: () => true,
    canDismiss: () => false,
  }),
  useLocalSearchParams: () => mockParams,
}))
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
}))
let mockGender: string | undefined
jest.mock('../../hooks/useAuth', () => ({
  useAuth: () => ({
    user: { _id: 'user_1', name: 'Test Athlete', gender: mockGender },
    isLoading: false,
  }),
}))
jest.mock('react-native-reanimated', () => jest.requireActual('../../jest/reanimatedMock'))
jest.mock('../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }))
// Records the slug each form demo card asks for; Jest has no WebGPU, so the card draws nothing
const mockDemoSlugs: (string | null | undefined)[] = []
jest.mock('../../components/exercise-figure/figureSwitch', () => ({
  ...jest.requireActual('../../components/exercise-figure/figureSwitch'),
  useLiveDemo: (slug: string | null | undefined) => {
    mockDemoSlugs.push(slug)
    return false
  },
}))

// The fixture doses with the server's own code, which names the verification targets
jest.mock('../../scripts/verify/targets.mjs', () => ({}))
const mockStorage = new Map<string, string>()
jest.mock('../../lib/keptDraftsStorage', () => ({
  keptDrafts: jest.requireActual('../../lib/keptDrafts').createKeptDrafts(
    {
      getItem: async (key: string) => mockStorage.get(key) ?? null,
      setItem: async (key: string, value: string) => void mockStorage.set(key, value),
      removeItem: async (key: string) => void mockStorage.delete(key),
    },
    () => 'this-phone'
  ),
}))

import WorkoutRoute from '../(athlete)/workout/[id]'
import { GYM, HOME, serverWorkout } from '../../jest/workoutFixture'
import { bestPicks, openChoices } from '../../lib/exercisePicks'
import { mainRows, planDraft, rowsOf } from '../../lib/workoutDraft'
import { openEditing, startOf } from '../../lib/workoutEditing'
import { keptDrafts } from '../../lib/keptDraftsStorage'
import {
  consumeProgramReturn,
  openWorkoutFromProgram,
  resetProgramReturn,
} from '../../lib/programReturn'
import { SLOT_MOVED_MESSAGE } from '../../convex/blockCompletion'
import { ABOVE_LEVEL_MESSAGE } from '../../convex/programShape'
import { PAUSED_SESSION_MESSAGE } from '../../lib/sessionTiming'
import { athleteDayOf } from '../../lib/trainingScreens'

const AllTheProviders = ({ children }: { children: React.ReactNode }) => (
  <TamaguiProvider config={config}>{children}</TamaguiProvider>
)

// The workout to change opens once the phone's own storage has answered
const renderRoute = async () => {
  const view = render(<WorkoutRoute />, { wrapper: AllTheProviders })
  await act(async () => {})
  return view
}
type View = Awaited<ReturnType<typeof renderRoute>>
// Phones hide the steppers' buttons, and the rows under an open sheet, from screen readers
const HIDDEN = { includeHiddenElements: true }
const press = (view: View, testID: string) =>
  act(async () => {
    fireEvent.press(view.getByTestId(testID, HIDDEN))
  })
const start = (view: View) => press(view, 'workout-detail-primary')

const slot = { phase: 'GPP', week: 2, day: 1 }
const server = { ...serverWorkout('lower'), slot }
const opened = openEditing(server, 'this-phone', null)
const lifts = mainRows(rowsOf(opened.workout, opened.screen.draft))
const [first, second] = lifts
const row = (at: { slug: string }, part = '') => `workout-lift-${at.slug}${part}`
const order = (view: View) =>
  view.getAllByTestId(/^workout-row-.*-grip$/, HIDDEN).map((grip) => grip.props.accessibilityLabel)
const moveDown = (view: View, id: string) =>
  act(async () => {
    fireEvent(view.getByTestId(`workout-row-${id}-grip`), 'accessibilityAction', {
      nativeEvent: { actionName: 'increment' },
    })
  })
const plain = { ...startOf(opened), device: 'this-phone' }

describe('A workout', () => {
  beforeEach(() => {
    mockFocused = true
    mockOffline = false
    jest.clearAllMocks()
    mockStorage.clear()
    resetProgramReturn()
    mockParams = { id: 'template_1' }
    mockArgs = {}
    mockQueries = {
      getWorkoutWithScaling: template,
      getUnlockedPhases: { phases: ['GPP'] },
      forWorkout: server,
    }
  })

  describe('before Start', () => {
    it('opens on its rows, its time and one Start Workout', async () => {
      const view = await renderRoute()
      expect(view.getByTestId('workout-detail-title')).toHaveTextContent('Lower Body Foundation')
      expect(order(view)).toEqual(lifts.map(({ name }) => `Move ${name}`))
      expect(view.getByTestId('workout-detail-warmup')).toBeTruthy()
      expect(view.getAllByRole('button', { name: 'Start Workout' })).toHaveLength(1)
      expect(view.queryByTestId('workout-undo')).toBeNull()
    })

    it('starts the workout on screen and opens Execute on the new session', async () => {
      const view = await renderRoute()
      await start(view)
      expect(mockStart).toHaveBeenCalledTimes(1)
      expect(mockStart).toHaveBeenCalledWith({
        ...athleteDayOf(new Date()),
        templateId: 'template_1',
        exerciseOrder: undefined,
        edited: plain,
      })
      expect(mockPush).toHaveBeenCalledWith({
        pathname: '/(athlete)/workout/execute/[id]',
        params: { id: 'session_9', from: 'today' },
      })
      expect(track.mock.calls).toEqual([
        [
          'workout_opened',
          {
            phase: 'GPP',
            week: 2,
            day: 1,
            intensity: 'Moderate',
            is_redo: false,
            has_custom_order: false,
          },
        ],
      ])
    })

    it('starts with what was changed, order included, even before it is saved', async () => {
      const view = await renderRoute()
      await press(view, row(first, '-press'))
      await press(view, row(first, '-sets-less'))
      await moveDown(view, first.id)
      expect(order(view).slice(0, 2)).toEqual([`Move ${second.name}`, `Move ${first.name}`])
      await start(view)
      const { edited } = mockStart.mock.lastCall![0]
      expect(edited.shown.find((shown: { slug: string }) => shown.slug === first.slug).sets).toBe(
        first.sets - 1
      )
      expect(edited.draft.order.slice(0, 2)).toEqual([second.id, first.id])
      expect(track.mock.lastCall![1]).toMatchObject({ has_custom_order: true })
    })

    it('saves a change a moment later, and keeps it on the phone until then', async () => {
      jest.useFakeTimers()
      try {
        const view = await renderRoute()
        await press(view, row(first, '-press'))
        await press(view, row(first, '-remove'))
        expect(mockSave).not.toHaveBeenCalled()
        expect(await keptDrafts.read('user_1:template_1:')).toMatchObject({ planKey: 'plan' })
        await act(async () => jest.advanceTimersByTimeAsync(700))
        expect(mockSave).toHaveBeenCalledTimes(1)
        expect(mockSave.mock.lastCall![0]).toMatchObject({
          templateId: 'template_1',
          slot,
          baseVersion: 0,
          device: 'this-phone',
        })
        expect(await keptDrafts.read('user_1:template_1:')).toBeNull()
      } finally {
        jest.useRealTimers()
      }
    })

    it('says a save failed, and tries again when asked', async () => {
      jest.useFakeTimers()
      try {
        mockSave.mockRejectedValueOnce(new Error('offline'))
        const view = await renderRoute()
        await press(view, row(first, '-press'))
        await press(view, row(first, '-remove'))
        await act(async () => jest.advanceTimersByTimeAsync(700))
        expect(view.getByTestId('workout-note')).toHaveTextContent('Couldn’t save your change.')
        await press(view, 'workout-retry')
        expect(mockSave).toHaveBeenCalledTimes(2)
        expect(view.queryByTestId('workout-retry')).toBeNull()
      } finally {
        jest.useRealTimers()
      }
    })

    it('gives a save its full time once the connection is back', async () => {
      jest.useFakeTimers()
      try {
        mockSave.mockReturnValueOnce(new Promise(() => {}))
        const view = await renderRoute()
        await press(view, row(first, '-press'))
        await press(view, row(first, '-remove'))
        mockOffline = true
        await act(async () => jest.advanceTimersByTimeAsync(700))
        await act(async () => jest.advanceTimersByTimeAsync(20_000))
        mockOffline = false
        await act(async () => view.rerender(<WorkoutRoute />))
        await act(async () => jest.advanceTimersByTimeAsync(9_000))
        expect(view.queryByTestId('workout-retry')).toBeNull()
        await act(async () => jest.advanceTimersByTimeAsync(2_000))
        expect(view.getByTestId('workout-retry')).toBeTruthy()
      } finally {
        jest.useRealTimers()
      }
    })

    it('saves a change made just before leaving, also while the plan loads again', async () => {
      const view = await renderRoute()
      mockQueries.forWorkout = undefined
      await press(view, row(first, '-press'))
      await press(view, row(first, '-remove'))
      expect(mockSave).not.toHaveBeenCalled()
      await act(async () => view.unmount())
      expect(mockSave).toHaveBeenCalledTimes(1)
      expect(mockSave.mock.lastCall![0]).toMatchObject({ slot })
    })

    it('sends a change made during a save after it, also once the athlete left (regression)', async () => {
      jest.useFakeTimers()
      try {
        let answer = (_: { saved: boolean; version: number }) => {}
        mockSave.mockImplementationOnce(
          () =>
            new Promise((resolve) => {
              answer = resolve
            })
        )
        const view = await renderRoute()
        await press(view, row(first, '-press'))
        await press(view, row(first, '-remove'))
        await act(async () => jest.advanceTimersByTimeAsync(700))
        await press(view, 'workout-undo')
        await act(async () => view.unmount())
        expect(mockSave).toHaveBeenCalledTimes(1)
        await act(async () => answer({ saved: true, version: 7 }))
        expect(mockSave).toHaveBeenCalledTimes(2)
        const [[before], [after]] = mockSave.mock.calls
        expect(after.baseVersion).toBe(7)
        expect(after.draft).not.toEqual(before.draft)
        // Nothing is left for Today to ask about
        expect(await keptDrafts.read('user_1:template_1:')).toBeNull()
      } finally {
        jest.useRealTimers()
      }
    })

    it('never sends that change over a newer one from the next visit (regression)', async () => {
      jest.useFakeTimers()
      try {
        let answer = (_: { saved: boolean; version: number }) => {}
        mockSave.mockImplementationOnce(
          () =>
            new Promise((resolve) => {
              answer = resolve
            })
        )
        const view = await renderRoute()
        await press(view, row(first, '-press'))
        await press(view, row(first, '-remove'))
        await act(async () => jest.advanceTimersByTimeAsync(700))
        await press(view, 'workout-undo')
        await act(async () => view.unmount())

        const again = await renderRoute()
        await press(again, row(first, '-press'))
        await press(again, row(first, '-sets-more'))
        await act(async () => jest.advanceTimersByTimeAsync(700))
        expect(mockSave).toHaveBeenCalledTimes(2)
        const newest = mockSave.mock.lastCall![0].draft
        await act(async () => answer({ saved: true, version: 7 }))
        expect(mockSave.mock.lastCall![0].draft).toEqual(newest)
      } finally {
        jest.useRealTimers()
      }
    })

    describe('left while a change is on its way', () => {
      const ended = {
        status: 'completed',
        startedAt: 1,
        completedAt: 2,
        totalDurationSeconds: 60,
        exercises: [],
      }
      const kept = () => keptDrafts.read('user_1:template_1:GPP-2-1')
      const openOn = (week: number) => {
        const copy = { phase: 'GPP' as const, week, day: 1 }
        mockParams = { id: 'template_1', slot: `GPP-${week}-1` }
        mockQueries.getWorkoutWithScaling = { ...template, slot: copy }
        mockQueries.forWorkout = { ...server, slot: copy }
      }
      const changed = async () => {
        openOn(2)
        const view = await renderRoute()
        await press(view, row(first, '-press'))
        await press(view, row(first, '-remove'))
        return view
      }
      const onItsWay = async () => {
        let answer = (_: { saved: boolean; version: number }) => {}
        mockSave.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)))
        const view = await changed()
        await act(async () => jest.advanceTimersByTimeAsync(700))
        return { view, arrive: () => act(async () => answer({ saved: true, version: 7 })) }
      }
      beforeEach(() => void jest.useFakeTimers())
      afterEach(() => void jest.useRealTimers())

      it('leaves nothing on the phone once it is saved (regression)', async () => {
        const { view, arrive } = await onItsWay()
        await act(async () => view.unmount())
        expect(await kept()).not.toBeNull()
        await arrive()
        expect(await kept()).toBeNull()
        expect(mockSave).toHaveBeenCalledTimes(1)
      })

      it('sends the next one too when the phone can’t write it down (regression)', async () => {
        const full = jest.spyOn(mockStorage, 'set').mockImplementation(() => {
          throw new Error('full')
        })
        const { view, arrive } = await onItsWay()
        await press(view, 'workout-undo')
        await act(async () => view.unmount())
        await arrive()
        full.mockRestore()
        expect(mockSave).toHaveBeenCalledTimes(2)
        expect(mockSave.mock.lastCall![0].baseVersion).toBe(7)
      })

      it.each([true, false])(
        'never sends one the phone couldn’t write down over a later one, storage back: %s (regression)',
        async (isBack) => {
          const { view, arrive } = await onItsWay()
          const full = jest.spyOn(mockStorage, 'set').mockImplementation(() => {
            throw new Error('full')
          })
          await press(view, 'workout-undo')
          await act(async () => view.unmount())
          if (isBack) full.mockRestore()
          const again = await renderRoute()
          await press(again, row(second, '-press'))
          await press(again, row(second, '-remove'))
          await act(async () => jest.advanceTimersByTimeAsync(700))
          const sends = mockSave.mock.calls.length
          await arrive()
          full.mockRestore()
          expect(mockSave).toHaveBeenCalledTimes(sends)
        }
      )

      it('sends nothing Start took along when a redo closes before it loads (regression)', async () => {
        const view = await changed()
        await start(view)
        const done = { ...ended, _id: 'session_9' }
        mockQueries.getSessionForTemplate = done
        mockQueries.getLastCompletedSessionForTemplate = done
        await act(async () => view.rerender(<WorkoutRoute />))
        mockQueries.forWorkout = undefined
        await press(view, 'workout-review-again')
        await act(async () => view.unmount())
        expect(mockSave).not.toHaveBeenCalled()
      })

      it('sends a waiting one for its own copy when another opens here (regression)', async () => {
        const view = await changed()
        openOn(3)
        await act(async () => view.rerender(<WorkoutRoute />))
        await act(async () => jest.advanceTimersByTimeAsync(700))
        expect(mockSave).toHaveBeenCalledTimes(1)
        expect(mockSave.mock.lastCall![0]).toMatchObject({ slot, baseVersion: 0 })
        // The copy that opened has nothing to send as it closes
        await act(async () => view.unmount())
        expect(mockSave).toHaveBeenCalledTimes(1)
      })

      it('sends the next one for its own copy when another opens here (regression)', async () => {
        const { view, arrive } = await onItsWay()
        await press(view, 'workout-undo')
        openOn(3)
        await act(async () => view.rerender(<WorkoutRoute />))
        await arrive()
        expect(mockSave).toHaveBeenCalledTimes(2)
        expect(mockSave.mock.lastCall![0]).toMatchObject({ slot, baseVersion: 7 })
        expect(await kept()).toBeNull()
      })
    })

    it('keeps a late answer about one workout away from the next one opened here', async () => {
      jest.useFakeTimers()
      try {
        let answer: (saved: { saved: true; version: number }) => void = () => {}
        mockSave.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)))
        // A slot in the link counts only with a backend that knows them
        mockParams = { id: 'template_1', slot: 'GPP-2-1' }
        mockQueries.getWorkoutWithScaling = { ...template, slot }
        const view = await renderRoute()
        await press(view, row(first, '-press'))
        await press(view, row(first, '-remove'))
        await act(async () => jest.advanceTimersByTimeAsync(700))
        expect(mockSave).toHaveBeenCalledTimes(1)

        const later = { phase: 'GPP' as const, week: 3, day: 1 }
        mockParams = { id: 'template_1', slot: 'GPP-3-1' }
        mockQueries.getWorkoutWithScaling = { ...template, slot: later }
        mockQueries.forWorkout = { ...server, slot: later }
        await act(async () => view.rerender(<WorkoutRoute />))
        await act(async () => answer({ saved: true, version: 7 }))
        await press(view, row(second, '-press'))
        await press(view, row(second, '-remove'))
        await act(async () => jest.advanceTimersByTimeAsync(700))
        expect(mockSave).toHaveBeenCalledTimes(2)
        expect(mockSave.mock.lastCall![0]).toMatchObject({ slot: later, baseVersion: 0 })
      } finally {
        jest.useRealTimers()
      }
    })

    it.each([
      ['says so when another phone started it without the change (regression)', true, false, 1],
      ['says nothing when it runs as it was sent', true, true, 0],
      ['says nothing when nothing was changed here', false, false, 0],
    ])('%s', async (_, isChanged, isAsSent, times) => {
      const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined)
      mockStart.mockResolvedValueOnce({ sessionId: 'session_7', isExisting: true, isAsSent })
      const view = await renderRoute()
      if (isChanged) {
        await press(view, row(first, '-press'))
        await press(view, row(first, '-remove'))
      }
      await start(view)
      expect(mockPush).toHaveBeenCalledTimes(1)
      expect(alert).toHaveBeenCalledTimes(times)
      if (times) expect(alert).toHaveBeenCalledWith(STARTED_ELSEWHERE_TITLE, STARTED_ELSEWHERE)
      alert.mockRestore()
    })

    it('is done with a change that Start took along: doing it again opens the plan', async () => {
      const view = await renderRoute()
      await press(view, row(first, '-press'))
      await press(view, row(first, '-remove'))
      await start(view)
      expect(await keptDrafts.read('user_1:template_1:')).toBeNull()
      // Finished in Execute, then done again
      mockQueries.getSessionForTemplate = { _id: 'session_9', status: 'completed' }
      mockQueries.getLastCompletedSessionForTemplate = {
        _id: 'session_9',
        status: 'completed',
        startedAt: 1,
        completedAt: 2,
        totalDurationSeconds: 60,
        exercises: [],
      }
      await act(async () => view.rerender(<WorkoutRoute />))
      await press(view, 'workout-review-again')
      expect(order(view)).toEqual(lifts.map(({ name }) => `Move ${name}`))
      expect(mockSave).not.toHaveBeenCalled()
    })

    it('keeps changes under the copy it is, however it was opened (regression)', async () => {
      // From History the link names no copy. Today looks for the one it shows
      const today = { phase: 'GPP', week: 1, day: 3 }
      mockQueries.getWorkoutWithScaling = { ...template, slot: today, heldSlot: slot }
      const view = await renderRoute()
      await press(view, row(first, '-press'))
      await press(view, row(first, '-remove'))
      expect(await keptDrafts.read('user_1:template_1:GPP-2-1')).toMatchObject({ planKey: 'plan' })
      expect(await keptDrafts.read('user_1:template_1:')).toBeNull()
    })

    it('keeps with a change what was sent before it', async () => {
      jest.useFakeTimers()
      try {
        mockSave.mockReturnValueOnce(new Promise(() => {}))
        const view = await renderRoute()
        await press(view, row(first, '-press'))
        await press(view, row(first, '-remove'))
        await act(async () => jest.advanceTimersByTimeAsync(700))
        const sent = mockSave.mock.lastCall![0].draft
        await press(view, row(second, '-press'))
        await press(view, row(second, '-remove'))
        const kept = await keptDrafts.read('user_1:template_1:')
        expect(kept?.sent).toEqual([JSON.parse(JSON.stringify(sent))])
        expect(kept?.draft).not.toEqual(kept?.sent?.[0])
      } finally {
        jest.useRealTimers()
      }
    })

    it('opens with a change made after one that arrived late, and remembers that one', async () => {
      const without = (...ids: string[]) => {
        const draft = planDraft(GYM)
        const rows = Object.fromEntries(ids.map((id) => [id, { removed: true as const }]))
        return { ...draft, hand: { ...draft.hand, rows } }
      }
      const early = without(first.id)
      const kept = { draft: without(first.id, second.id), planKey: 'plan', version: 0 }
      await keptDrafts.keep('user_1:template_1:', { ...kept, sent: [early] })
      mockQueries.forWorkout = {
        ...server,
        saved: { draft: early, version: 1, savedBy: 'this-phone', planChanged: false },
      }
      const view = await renderRoute()
      expect(view.queryByTestId(row(second))).toBeNull()
      expect((await keptDrafts.read('user_1:template_1:'))?.sent).toContainEqual(early)
    })

    it('opens with a change the server never got', async () => {
      const draft = {
        ...planDraft(GYM),
        order: [second.id, first.id, ...lifts.slice(2).map((r) => r.id)],
      }
      await keptDrafts.keep('user_1:template_1:', { draft, planKey: 'plan', version: 0 })
      const view = await renderRoute()
      expect(order(view).slice(0, 2)).toEqual([`Move ${second.name}`, `Move ${first.name}`])
    })

    it('takes back a removed exercise with Undo', async () => {
      const view = await renderRoute()
      await press(view, row(first, '-press'))
      await press(view, row(first, '-remove'))
      expect(view.queryByTestId(row(first))).toBeNull()
      await press(view, 'workout-undo')
      expect(view.getByTestId(row(first))).toBeTruthy()
    })

    it('swaps an exercise in its place for the first pick', async () => {
      const view = await renderRoute()
      const draft = opened.screen.draft
      const [pick] = bestPicks(opened.workout, draft, first)
      await press(view, row(first, '-press'))
      await press(view, row(first, '-swap'))
      await press(view, `workout-pick-${pick.slug}`)
      expect(order(view)).toEqual([pick, ...lifts.slice(1)].map(({ name }) => `Move ${name}`))
      await start(view)
      expect(mockStart.mock.lastCall![0].edited.shown.map(({ slug }: any) => slug)).toContain(
        pick.slug
      )
    })

    it('adds an exercise found by its name, with an outline like any change by hand', async () => {
      const view = await renderRoute()
      const choice = openChoices(opened.workout, opened.screen.draft).at(-1)!
      await press(view, 'workout-add')
      await act(async () => {
        fireEvent.changeText(view.getByTestId('workout-picker-search'), choice.name)
      })
      await press(view, `workout-pick-${choice.slug}`)
      expect(order(view)).toContain(`Move ${choice.name}`)
      expect(
        view.getByTestId(row(choice, '-press')).props.accessibilityLabel.endsWith('Set by you')
      ).toBe(true)
    })

    it('says nothing matches a search', async () => {
      const view = await renderRoute()
      await press(view, 'workout-add')
      await act(async () => {
        fireEvent.changeText(view.getByTestId('workout-picker-search'), 'zzz')
      })
      expect(view.getByTestId('workout-picker-none')).toBeTruthy()
    })

    it('changes the time from the full clock, and a tap in the list closes it', async () => {
      const view = await renderRoute()
      const title = () => view.getByTestId('workout-detail-title', HIDDEN)
      await press(view, 'workout-clock-open')
      expect(view.getByTestId('workout-clock-full')).toBeTruthy()
      await press(view, 'workout-clock-more')
      expect(view.getByTestId('workout-undo')).toBeTruthy()
      const touch = (pageY: number) => ({ nativeEvent: { pageX: 0, pageY } })
      // A scroll leaves it open
      await act(async () => {
        fireEvent(title(), 'touchStart', touch(0))
        fireEvent(title(), 'touchEnd', touch(60))
      })
      expect(view.queryByTestId('workout-clock-full')).toBeTruthy()
      await act(async () => {
        fireEvent(title(), 'touchStart', touch(0))
        fireEvent(title(), 'touchEnd', touch(2))
      })
      expect(view.queryByTestId('workout-clock-full')).toBeNull()
    })

    it('keeps one exercise open at a time', async () => {
      const view = await renderRoute()
      await press(view, row(first, '-press'))
      await press(view, row(second, '-press'))
      expect(view.queryByTestId(row(first, '-remove'))).toBeNull()
      expect(view.getByTestId(row(second, '-remove'))).toBeTruthy()
      await press(view, row(second, '-press'))
      expect(view.queryByTestId(row(second, '-remove'))).toBeNull()
    })

    it('leaves a time being typed alone when another place arrives', async () => {
      const view = await renderRoute()
      await press(view, 'workout-place-open')
      await press(view, 'workout-equipment-home')
      await press(view, 'workout-place-close')
      await press(view, 'workout-clock-open')
      await press(view, 'workout-clock-type')
      const field = () => view.getByTestId('workout-clock-field')
      await act(async () => void fireEvent.changeText(field(), '4'))
      const home = serverWorkout('lower', {}, [HOME])
      const bare = { mode: 'home' as const, gear: [] }
      mockQueries.home = { ...home, slot, places: [{ ...home.places[0], place: bare }] }
      await act(async () => view.rerender(<WorkoutRoute />))
      expect(field().props.value).toBe('4')
      await act(async () => void fireEvent.changeText(field(), '45'))
      await act(async () => void fireEvent(field(), 'submitEditing'))
      expect(view.getByTestId('workout-clock-wheel', HIDDEN).props.accessibilityValue.now).toBe(45)
      expect(view.getByLabelText('Training: Bodyweight. Change')).toBeTruthy()
    })

    it('holds the clock still while a start is on its way', async () => {
      let fail: (error: Error) => void = () => {}
      mockStart.mockReturnValueOnce(new Promise((_, reject) => (fail = reject)))
      const view = await renderRoute()
      const wheel = () => view.getByTestId('workout-clock-wheel', HIDDEN)
      const { now } = wheel().props.accessibilityValue
      await start(view)
      expect(wheel().props.onStartShouldSetResponder({ nativeEvent: { touches: [] } })).toBe(false)
      await act(
        async () =>
          void fireEvent(wheel(), 'accessibilityAction', {
            nativeEvent: { actionName: 'increment' },
          })
      )
      await act(async () => fail(new Error('refused')))
      expect(wheel().props.accessibilityValue.now).toBe(now)
    })

    it('loads the plan of another place before its rows change', async () => {
      mockQueries.getWorkoutWithScaling = { ...template, equipmentGear: ['dumbbell', 'band'] }
      const view = await renderRoute()
      await press(view, 'workout-place-open')
      await press(view, 'workout-equipment-home')
      // The server hasn't answered: the rows are still the gym's
      expect(order(view)).toEqual(lifts.map(({ name }) => `Move ${name}`))
      // and Start waits for the ones that were picked
      await start(view)
      expect(mockStart).not.toHaveBeenCalled()
      const home = serverWorkout('lower', {}, [HOME])
      const atHome = openEditing(home, 'this-phone', null)
      // As the server answers for home with nothing ticked yet
      const bare = { mode: 'home' as const, gear: [] }
      mockQueries.home = { ...home, slot, places: [{ ...home.places[0], place: bare }] }
      view.rerender(<WorkoutRoute />)
      await act(async () => {})
      expect(order(view)).toEqual(
        mainRows(rowsOf(atHome.workout, atHome.screen.draft)).map(({ name }) => `Move ${name}`)
      )
    })

    describe('Home picked again', () => {
      const gym = { mode: 'gym' as const, gear: [] }
      const askedFor = () =>
        (mockArgs.forWorkout.filter((args) => args !== 'skip').at(-1) as { place?: unknown }).place
      const home = { ...serverWorkout('lower', {}, [HOME, GYM]), slot }
      const pick = async (view: View, place: 'gym' | 'home' | 'bodyweight') => {
        await press(view, 'workout-place-open')
        await press(view, `workout-equipment-${place}`)
        await press(view, 'workout-place-close')
      }
      const isAt = (view: View, place: string) =>
        expect(view.getByLabelText(`Training: ${place}. Change`)).toBeTruthy()
      beforeEach(() => {
        // The usual place is home, so both plans are here once the gym is picked
        mockQueries.forWorkout = home
        mockQueries.home = home
      })

      it('brings the gear back after the sheet closed, and Gym after Home (regression)', async () => {
        const view = await renderRoute()
        isAt(view, 'At home')
        await pick(view, 'gym')
        isAt(view, 'At the gym')
        await pick(view, 'home')
        isAt(view, 'At home')
        expect(askedFor()).toEqual(HOME)
        await pick(view, 'gym')
        isAt(view, 'At the gym')
        expect(askedFor()).toEqual(gym)
      })

      it('brings it back after leaving the workout, before the change was saved (regression)', async () => {
        mockSave.mockRejectedValueOnce(new Error('no signal'))
        const view = await renderRoute()
        await pick(view, 'gym')
        await act(async () => view.unmount())
        const again = await renderRoute()
        isAt(again, 'At the gym')
        await pick(again, 'home')
        isAt(again, 'At home')
        expect(askedFor()).toEqual(HOME)
      })

      it('brings it back on another phone, over the gear in Profile (regression)', async () => {
        const view = await renderRoute()
        await pick(view, 'gym')
        await act(async () => view.unmount())
        const { draft } = mockSave.mock.lastCall![0]
        expect(draft).toMatchObject({ place: gym, homeGear: HOME.gear })

        mockStorage.clear()
        const saved = { draft, version: 5, savedBy: 'other-phone', planChanged: false }
        mockQueries.forWorkout = { ...home, saved, homeGear: ['box'] }
        mockQueries.home = mockQueries.forWorkout
        const other = await renderRoute()
        isAt(other, 'At the gym')
        await pick(other, 'home')
        isAt(other, 'At home')
        expect(askedFor()).toEqual(HOME)
      })

      it('starts from the gear in Profile when this workout remembers none (regression)', async () => {
        mockQueries.forWorkout = { ...server, homeGear: HOME.gear }
        const view = await renderRoute()
        isAt(view, 'At the gym')
        await pick(view, 'home')
        isAt(view, 'At home')
        expect(askedFor()).toEqual(HOME)
      })

      it('brings nothing back once every box was unticked, whatever Profile has (regression)', async () => {
        const [atHome, atGym] = home.places
        const places = [HOME.gear, ['band'], []].map((gear) => ({
          ...atHome,
          place: { mode: 'home' as const, gear },
        }))
        mockQueries.forWorkout = { ...home, places: [...places, atGym], homeGear: HOME.gear }
        mockQueries.home = mockQueries.forWorkout
        const view = await renderRoute()
        await press(view, 'workout-place-open')
        await press(view, 'workout-equipment-gear-dumbbell')
        await press(view, 'workout-equipment-gear-band')
        await press(view, 'workout-place-close')
        const bodyweight = { mode: 'home', gear: [] }
        expect(askedFor()).toEqual(bodyweight)
        await pick(view, 'home')
        expect(askedFor()).toEqual(bodyweight)
        await pick(view, 'gym')
        expect(askedFor()).toEqual(gym)
        await pick(view, 'home')
        expect(askedFor()).toEqual(bodyweight)
      })

      it('still brings back what Profile gets later when no gear was ever ticked here (regression)', async () => {
        const [atHome, atGym] = home.places
        const bodyweight = { ...atHome, place: { mode: 'home' as const, gear: [] } }
        const here = { ...server, places: [atGym, bodyweight, atHome], homeGear: [] as string[] }
        mockQueries.forWorkout = here
        mockQueries.home = here
        const view = await renderRoute()
        await pick(view, 'bodyweight')
        await pick(view, 'gym')
        // Saved in Profile since
        mockQueries.forWorkout = { ...here, homeGear: [...HOME.gear] }
        mockQueries.home = mockQueries.forWorkout
        await act(async () => view.rerender(<WorkoutRoute />))
        await pick(view, 'home')
        expect(askedFor()).toEqual(HOME)
      })
    })

    describe('at home with their own weights', () => {
      const pairs = (...weights: number[]) => ({
        dumbbell: { fixed: weights.map((lb) => ({ lb, count: 2 as const })) },
      })
      const base = { ...serverWorkout('lower', { homeWeights: pairs(10, 25) }, [HOME]), slot }
      const [{ place, plan, details }] = base.places
      const index = plan.rows.findIndex((planned) => planned.slug === 'goblet_squat')
      const goblet = plan.rows[index]
      const lunge = plan.choices.find((choice) => choice.slug === 'walking_lunge')!
      // As the server answers for 25s where the goblet squat wants 60
      const at = <T,>(list: readonly T[], next: T) =>
        list.map((one, i) => (i === index ? next : one))
      const light = (suggested: number) => ({
        targetWeight: 25,
        ownedFit: { gear: 'dumbbell' as const, suggested },
        weightKind: 'dumbbell' as const,
        repsTo: 20,
      })
      const fitted = {
        ...base,
        places: [
          {
            place,
            plan: {
              ...plan,
              rows: at(plan.rows, {
                ...goblet,
                slug: lunge.slug,
                name: lunge.name,
                was: { ...goblet.own, slug: goblet.slug, name: goblet.name },
              }),
            },
            details: {
              ...details,
              rows: at(details.rows, { ...light(40), eachHand: true }),
              was: at(details.rows, light(60)),
            },
          },
        ],
      }
      const squat = 'workout-lift-walking_lunge'
      const words = (view: View) => view.getByTestId(`${squat}-press`).props.accessibilityLabel
      beforeEach(() => {
        mockQueries.forWorkout = fitted
        mockQueries.home = fitted
      })

      it('says the weight and the range, and opens on their shelf', async () => {
        const view = await renderRoute()
        expect(view.getByTestId(`${squat}-weight`, HIDDEN)).toHaveTextContent('25 lb × 2')
        expect(view.getByTestId(`${squat}-dose`)).toHaveTextContent(/–20$/)
        expect(words(view)).toContain('25 pounds, two of them, the plan wants 40')
        await press(view, `${squat}-press`)
        expect(view.getByTestId(`${squat}-shelf`, HIDDEN)).toHaveTextContent(
          /25 lb × 2.*Plan 40 lb × 2/
        )
      })

      it('has what it replaced first in Swap, and starts with it', async () => {
        const view = await renderRoute()
        await press(view, `${squat}-press`)
        await press(view, `${squat}-swap`)
        const [pick] = view.getAllByTestId(/^workout-pick-[a-z_]+$/, HIDDEN)
        expect(pick.props.testID).toBe('workout-pick-goblet_squat')
        expect(view.getByTestId('workout-pick-goblet_squat-weight', HIDDEN)).toHaveTextContent(
          '25 lb'
        )
        expect(view.queryByTestId('workout-pick-back_squat', HIDDEN)).toBeNull()
        await press(view, 'workout-pick-goblet_squat')
        expect(
          view.getByTestId('workout-lift-goblet_squat-press').props.accessibilityLabel
        ).toContain('25 pounds, the plan wants 60')
        await start(view)
        const shown = mockStart.mock.lastCall![0].edited.shown.map((one: any) => one.slug)
        expect(shown).toContain('goblet_squat')
        expect(shown).not.toContain('walking_lunge')
      })

      const thirty = {
        expectedUserId: 'user_1',
        homeWeights: pairs(10, 25, 30),
        from: pairs(10, 25),
      }
      const addThirty = async (view: View) => {
        await press(view, 'workout-place-open')
        await press(view, 'workout-weights-dumbbell')
        await press(view, 'workout-weights-rack-30')
        expect(mockSetWeights).not.toHaveBeenCalled()
        await press(view, 'workout-weights-done')
      }

      it('saves their weights when the rack closes, and Start waits for the new rows', async () => {
        let stored = (_: unknown) => {}
        mockSetWeights.mockReturnValueOnce(new Promise((resolve) => (stored = resolve)))
        const view = await renderRoute()
        await addThirty(view)
        expect(mockSetWeights.mock.calls).toEqual([[thirty]])
        await press(view, 'workout-place-close')
        await start(view)
        expect(mockStart).not.toHaveBeenCalled()
        await act(async () => stored(null))
        await start(view)
        expect(mockStart).toHaveBeenCalledTimes(1)
      })

      it('saves them when the screen is left with the rack open (regression)', async () => {
        const openRack = async () => {
          const view = await renderRoute()
          await press(view, 'workout-place-open')
          await press(view, 'workout-weights-dumbbell')
          await press(view, 'workout-weights-rack-30')
          return view
        }
        const sent = [[thirty]]
        const view = await openRack()
        let stored = (_: unknown) => {}
        mockSetWeights.mockReturnValueOnce(new Promise((resolve) => (stored = resolve)))
        mockFocused = false
        await act(async () => view.rerender(<WorkoutRoute />))
        expect(mockSetWeights.mock.calls).toEqual(sent)
        mockFocused = true
        await act(async () => view.rerender(<WorkoutRoute />))
        await start(view)
        expect(mockStart).not.toHaveBeenCalled()
        await act(async () => stored(null))
        // Opened again, it starts on its own page
        await press(view, 'workout-place-open')
        expect(view.getByTestId('workout-weights-dumbbell', HIDDEN)).toBeTruthy()
        await act(async () => view.unmount())

        mockSetWeights.mockClear()
        const closed = await openRack()
        await act(async () => closed.unmount())
        expect(mockSetWeights.mock.calls).toEqual(sent)
      })

      it('saves a weight still being typed as the screen is left, and Start comes back (regression)', async () => {
        for (const [first, all] of [
          ['30', [30, 45]],
          // Off and on again: nothing to send until the typed weight is in
          ['', [45]],
        ] as const) {
          mockFocused = true
          mockSetWeights.mockClear()
          mockStart.mockClear()
          const view = await renderRoute()
          await press(view, 'workout-place-open')
          await press(view, 'workout-weights-dumbbell')
          if (first) await press(view, `workout-weights-rack-${first}`)
          else {
            await press(view, 'workout-weights-rack-30')
            await press(view, 'workout-weights-rack-30')
          }
          await press(view, 'workout-weights-rack-other')
          fireEvent.changeText(view.getByTestId('workout-weights-rack-other-field', HIDDEN), '45')
          mockFocused = false
          await act(async () => view.rerender(<WorkoutRoute />))
          expect(mockSetWeights.mock.lastCall![0].homeWeights).toEqual(pairs(10, 25, ...all))
          mockFocused = true
          await act(async () => view.rerender(<WorkoutRoute />))
          await start(view)
          expect(mockStart).toHaveBeenCalledTimes(1)
          await act(async () => view.unmount())
        }
      })

      it('sends only its own change when another phone saves with the rack open (regression)', async () => {
        const view = await renderRoute()
        await press(view, 'workout-place-open')
        await press(view, 'workout-weights-dumbbell')
        await press(view, 'workout-weights-rack-30')
        const homeWeights = { ...pairs(10, 25, 40), kettlebell: { fixed: [{ lb: 35, count: 1 }] } }
        mockQueries.forWorkout = { ...fitted, homeWeights }
        mockQueries.home = mockQueries.forWorkout
        await act(async () => view.rerender(<WorkoutRoute />))
        await press(view, 'workout-weights-done')
        expect(mockSetWeights.mock.calls).toEqual([[thirty]])
      })

      describe('the next weight up', () => {
        const [at30] = fitted.places
        const due = {
          ...fitted,
          places: [
            {
              ...at30,
              details: {
                ...at30.details,
                rows: at(at30.details.rows, { ...light(35), nextWeight: 30, eachHand: true }),
              },
            },
          ],
        }
        const next = `${squat}-shelf-next`
        const own = (...weights: number[]) => ({ ...due, homeWeights: pairs(...weights) })
        const answer = async (view: View, server: typeof due) => {
          mockQueries.forWorkout = mockQueries.home = server
          await act(async () => view.rerender(<WorkoutRoute />))
        }
        beforeEach(() => {
          mockQueries.forWorkout = mockQueries.home = due
        })

        it('takes the plan’s place on the shelf, and a tap adds it to their weights', async () => {
          const view = await renderRoute()
          expect(view.queryByTestId(next, HIDDEN)).toBeNull()
          await press(view, `${squat}-press`)
          expect(view.getByTestId(`${squat}-shelf`, HIDDEN)).toHaveTextContent(
            /25 lb × 2.*Next 30 lb$/
          )
          expect(view.getByRole('button', { name: /^Next, 30 pounds/ })).toBeTruthy()
          await press(view, next)
          expect(mockSetWeights.mock.calls).toEqual([[thirty]])
        })

        it('is taken back by Undo, after the changes made since', async () => {
          const view = await renderRoute()
          await press(view, `${squat}-press`)
          await press(view, next)
          await answer(view, own(10, 25, 30))
          await press(view, `${squat}-sets-less`)
          await press(view, 'workout-undo')
          expect(mockSetWeights).toHaveBeenCalledTimes(1)
          await press(view, 'workout-undo')
          expect(mockSetWeights.mock.lastCall![0]).toEqual({
            expectedUserId: 'user_1',
            homeWeights: pairs(10, 25),
            from: pairs(10, 25, 30),
          })
          await answer(view, own(10, 25))
          expect(view.queryByTestId('workout-undo', HIDDEN)).toBeNull()
        })

        it('comes between two taps on the same button (regression)', async () => {
          const view = await renderRoute()
          const sets = () => words(view)
          await press(view, `${squat}-press`)
          await press(view, `${squat}-sets-less`)
          const one = sets()
          await press(view, next)
          await answer(view, own(10, 25, 30))
          await press(view, `${squat}-sets-more`)
          expect(sets()).not.toEqual(one)
          await press(view, 'workout-undo')
          expect(sets()).toEqual(one)
          expect(mockSetWeights).toHaveBeenCalledTimes(1)
          await press(view, 'workout-undo')
          expect(sets()).toEqual(one)
          expect(mockSetWeights).toHaveBeenCalledTimes(2)
        })

        it('waits for a later change, also where the plan was new in between (regression)', async () => {
          const view = await renderRoute()
          await press(view, `${squat}-press`)
          await press(view, `${squat}-sets-less`)
          await press(view, next)
          // A new plan: what was changed before it can't be taken back any more
          await answer(view, { ...own(10, 25, 30), planKey: 'new' } as typeof due)
          await press(view, `${squat}-sets-less`)
          await press(view, 'workout-undo')
          expect(mockSetWeights).toHaveBeenCalledTimes(1)
          await press(view, 'workout-undo')
          expect(mockSetWeights).toHaveBeenCalledTimes(2)
        })

        it('brings back what they had gone back to, only with the same weights (regression)', async () => {
          const keep = ['goblet_squat']
          const kept = { ...due, homeWeights: { ...pairs(10, 25), keep } }
          for (const [meanwhile, sent] of [
            [own(10, 25, 30), keep],
            [own(10, 25, 30, 50), undefined],
          ] as const) {
            mockQueries.forWorkout = mockQueries.home = kept
            const view = await renderRoute()
            await press(view, `${squat}-press`)
            await press(view, next)
            expect(mockSetWeights.mock.lastCall![0]).toEqual(thirty)
            await answer(view, meanwhile as typeof due)
            await press(view, 'workout-undo')
            const { homeWeights, from, keep: sentKeep } = mockSetWeights.mock.lastCall![0]
            expect(sentKeep).toEqual(sent)
            // With all their weights, so the server can tell whether they are still the same
            const none = { fixed: [] }
            if (sent) expect(homeWeights).toEqual({ ...pairs(10, 25), kettlebell: none })
            if (sent) expect(from).toEqual({ ...pairs(10, 25, 30), kettlebell: none })
            await act(async () => view.unmount())
          }
        })

        it('is really gone when Undo comes before the first save lands', async () => {
          let stored = (_: unknown) => {}
          mockSetWeights.mockReturnValueOnce(new Promise((resolve) => (stored = resolve)))
          const view = await renderRoute()
          await press(view, `${squat}-press`)
          await press(view, next)
          await press(view, next)
          expect(mockSetWeights).toHaveBeenCalledTimes(1)
          await press(view, 'workout-undo')
          // `from` has the 30s, so they go if they arrived, and nothing else does
          expect(mockSetWeights.mock.lastCall![0]).toEqual({
            expectedUserId: 'user_1',
            homeWeights: pairs(10, 25),
            from: pairs(10, 25, 30),
          })
          await act(async () => stored(null))
          await start(view)
          expect(mockStart).toHaveBeenCalledTimes(1)
        })
      })

      it('keeps them when the save fails, and tries again when asked', async () => {
        mockSetWeights.mockRejectedValueOnce(new Error('offline'))
        const view = await renderRoute()
        await addThirty(view)
        expect(view.getByTestId('workout-weights-error', HIDDEN)).toBeTruthy()
        expect(view.getByTestId('workout-weights-dumbbell', HIDDEN)).toHaveTextContent(/30 lb/)
        await press(view, 'workout-weights-retry')
        expect(mockSetWeights).toHaveBeenCalledTimes(2)
        expect(mockSetWeights.mock.lastCall![0]).toEqual(thirty)
        expect(view.queryByTestId('workout-weights-error', HIDDEN)).toBeNull()
      })
    })

    it('says why a start failed, in the line above the clock, until the next change', async () => {
      mockStart.mockRejectedValueOnce(new Error('nope'))
      const view = await renderRoute()
      await start(view)
      expect(mockPush).not.toHaveBeenCalled()
      expect(view.getByTestId('workout-note')).toHaveTextContent(/./)
      await press(view, row(first, '-press'))
      await press(view, row(first, '-sets-less'))
      await start(view)
      expect(mockPush).toHaveBeenCalledTimes(1)
    })

    it("makes the workout Today's focus when another one was", async () => {
      mockQueries.getTodayWorkout = { _id: 'template_2' }
      await start(await renderRoute())
      expect(mockSetFocus).toHaveBeenCalledWith({ templateId: 'template_1' })
    })

    it('opens an exercise’s page over the workout, and never starts from it', async () => {
      const view = await renderRoute()
      await press(view, row(first, '-press'))
      mockQueries.howTo = undefined
      await press(view, row(first, '-how-to'))
      const title = () => view.getByTestId('workout-detail-lift-sheet-sheet-title')
      expect(title()).toHaveTextContent(first.name)
      expect(mockStart).not.toHaveBeenCalled()
      await press(view, 'workout-detail-lift-sheet-close')
      expect(view.queryByTestId('workout-detail-lift-sheet-sheet-title')).toBeNull()
      expect(mockBack).not.toHaveBeenCalled()
    })
  })

  describe("one week's copy of a repeated workout", () => {
    const week3 = { phase: 'GPP', week: 3, day: 1 }
    const copy = { ...template, scheduledWeek: 3, slot: week3 }
    const slotsSent = () =>
      Object.values(mockArgs)
        .flat()
        .filter((args) => args !== 'skip' && (args as { slot?: unknown })?.slot)

    beforeEach(() => {
      mockParams = { id: 'template_1', from: 'program', slot: 'GPP-3-1' }
      mockQueries.getWorkoutWithScaling = copy
      mockQueries.forWorkout = { ...server, slot: week3 }
    })

    it("names the copy in every call, Today's focus and Start included", async () => {
      mockQueries.getTodayWorkout = { _id: 'template_2' }
      mockStart.mockResolvedValueOnce({ sessionId: 'session_9', isExisting: false, slot: week3 })
      const view = await renderRoute()
      const last = (name: string) => mockArgs[name].filter((args) => args !== 'skip').at(-1)
      expect(last('getWorkoutWithScaling')).toMatchObject({ slot: week3 })
      expect(last('forWorkout')).toMatchObject({ slot: week3 })
      expect(last('getSessionForTemplate')).toEqual({ templateId: 'template_1', slot: week3 })
      expect(last('getLastCompletedSessionForTemplate')).toEqual({
        templateId: 'template_1',
        slot: week3,
      })
      await start(view)
      expect(mockSetFocus).toHaveBeenCalledWith({ templateId: 'template_1', slot: week3 })
      expect(mockStart).toHaveBeenCalledWith(expect.objectContaining({ slot: week3 }))
      expect(mockSetParams).not.toHaveBeenCalled()
    })

    it('starts the copy a rest day opened, and picks nothing for today', async () => {
      // Today has no workout; this copy is next week's
      mockQueries.getTodayWorkout = null
      mockStart.mockResolvedValueOnce({ sessionId: 'session_9', isExisting: false, slot: week3 })
      await start(await renderRoute())
      expect(mockStart).toHaveBeenCalledTimes(1)
      expect(mockSetFocus).not.toHaveBeenCalled()
    })

    it('names no copy when none was opened (History)', async () => {
      mockParams = { id: 'template_1' }
      await start(await renderRoute())
      expect(slotsSent()).toEqual([])
      expect(mockStart.mock.calls[0][0]).not.toHaveProperty('slot')
    })

    it('follows a workout that Start moved to today', async () => {
      const today = { phase: 'GPP', week: 2, day: 2 }
      mockStart.mockResolvedValueOnce({ sessionId: 'session_9', isExisting: false, slot: today })
      await start(await renderRoute())
      expect(mockSetParams).toHaveBeenCalledWith({ slot: 'GPP-2-2' })
      expect(mockSetParams.mock.invocationCallOrder[0]).toBeLessThan(
        mockPush.mock.invocationCallOrder[0]
      )
    })

    it('says the workout moved when its slot no longer holds it, and offers no start', async () => {
      // Another week's copy is open: this link must not resume it
      mockQueries.getWorkoutWithScaling = { ...copy, slot: null }
      mockQueries.forWorkout = null
      mockQueries.getSessionForTemplate = null
      mockQueries.getCurrentSession = { _id: 'session_7', templateId: 'template_1' }
      const view = await renderRoute()
      expect(view.getByText(SLOT_MOVED_MESSAGE)).toBeTruthy()
      expect(view.queryByTestId('workout-detail-primary')).toBeNull()
    })

    it("names the link's own slot on Resume, never the open session's", async () => {
      // An answer that lags the swap still says another slot
      mockQueries.getWorkoutWithScaling = { ...copy, slot: { phase: 'GPP', week: 2, day: 1 } }
      mockQueries.getSessionForTemplate = { _id: 'session_9', status: 'in_progress' }
      mockQueries.getById = { template: copy }
      await start(await renderRoute())
      expect(mockStart).toHaveBeenCalledWith(expect.objectContaining({ slot: week3 }))
    })

    it("doesn't say so while its own Start is moving it to today", async () => {
      let started: (result: unknown) => void = () => {}
      mockStart.mockReturnValueOnce(new Promise((resolve) => (started = resolve)))
      const view = await renderRoute()
      await start(view)
      // The schedule changes before the route has the new slot
      mockQueries.getWorkoutWithScaling = { ...copy, slot: null }
      mockQueries.forWorkout = null
      view.rerender(<WorkoutRoute />)
      expect(view.queryByText(SLOT_MOVED_MESSAGE)).toBeNull()
      expect(view.getByTestId(row(first))).toBeTruthy()
      const today = { phase: 'GPP', week: 2, day: 2 }
      await act(async () => started({ sessionId: 'session_9', isExisting: false, slot: today }))
      expect(mockSetParams).toHaveBeenCalledWith({ slot: 'GPP-2-2' })
    })

    it("offers no Resume for another week's paused copy, and starts nothing over it", async () => {
      mockQueries.getCurrentSession = {
        _id: 'session_7',
        templateId: 'template_1',
        status: 'in_progress',
        templateSnapshot: { name: 'Lower Body Foundation' },
      }
      mockQueries.getSessionForTemplate = null
      const view = await renderRoute()
      expect(view.queryByRole('button', { name: 'Resume Workout' })).toBeNull()
      await start(view)
      expect(view.getByTestId('workout-note')).toHaveTextContent(PAUSED_SESSION_MESSAGE)
      expect(mockStart).not.toHaveBeenCalled()
    })
  })

  describe('where it was opened from', () => {
    it('tells Execute, and Program opens on this week next time', async () => {
      mockParams = { id: 'template_1', from: 'program' }
      openWorkoutFromProgram()
      await start(await renderRoute())
      expect(mockPush).toHaveBeenCalledWith({
        pathname: '/(athlete)/workout/execute/[id]',
        params: { id: 'session_9', from: 'program' },
      })
      expect(consumeProgramReturn()).toBe(false)
    })

    // Founder, iPhone 17: Program → Upper Body A → Back → Program, then a second Back landed on Today
    it('goes back to Program by name, which keeps the week it was on', async () => {
      mockParams = { id: 'template_1', from: 'program' }
      openWorkoutFromProgram()
      await press(await renderRoute(), 'workout-detail-back')
      expect(mockNavigate).toHaveBeenCalledWith('/(athlete)/program')
      expect(mockBack).not.toHaveBeenCalled()
      expect(consumeProgramReturn()).toBe(true)
    })

    it('goes back to Today when the workout says no tab', async () => {
      await press(await renderRoute(), 'workout-detail-back')
      expect(mockNavigate).toHaveBeenCalledWith('/(athlete)')
      expect(mockBack).not.toHaveBeenCalled()
    })
  })

  describe('started, and waiting to be resumed', () => {
    const paused = { _id: 'session_7', status: 'in_progress', exerciseOrder: [2, 1] }
    beforeEach(() => {
      mockQueries.getSessionForTemplate = paused
    })
    const read = (view: View) =>
      view
        .getAllByTestId(/^workout-detail-lift-(goblet_squat|romanian_deadlift)$/)
        .map((node) => node.props.testID.replace('workout-detail-lift-', ''))

    it('is only read, in the order it was started in, and resumes', async () => {
      mockStart.mockResolvedValueOnce({ sessionId: 'session_7', isExisting: true })
      const view = await renderRoute()
      expect(read(view)).toEqual(['romanian_deadlift', 'goblet_squat'])
      expect(view.queryByTestId('workout-add')).toBeNull()
      expect(view.queryByTestId('workout-clock-wheel')).toBeNull()
      expect(view.getAllByRole('button', { name: 'Resume Workout' })).toHaveLength(1)
      await start(view)
      expect(mockStart.mock.lastCall![0]).not.toHaveProperty('edited')
      expect(track).not.toHaveBeenCalled()
    })

    it('has its warm-up ahead when only a row was taken out before Start (regression)', async () => {
      const [drill, squat, deadlift] = template.exercises
      const set = { completed: false, skipped: false }
      const open = { completed: false, skipped: false, sets: [set] }
      const session = {
        startedAt: 1,
        template: {
          ...template,
          exercises: [{ ...drill, sets: 12 }, { ...squat, dropped: true }, deadlift],
        },
        exercises: [
          { exerciseId: drill.exerciseId, ...open },
          {
            exerciseId: squat.exerciseId,
            completed: true,
            skipped: true,
            sets: [{ completed: true, skipped: true }],
          },
          { exerciseId: deadlift.exerciseId, ...open },
        ],
      }
      mockQueries.getById = session
      const view = await renderRoute()
      const warmup = () => view.getByTestId('workout-detail-warmup').props.accessibilityLabel
      const minutes = () => parseInt(view.getByTestId('workout-detail-line').props.children, 10)
      const ahead = minutes()
      expect(warmup()).not.toMatch(/Done/)

      // Its last drill is ticked off in Execute
      mockQueries.getById = { ...session, workoutStartedAt: 2 }
      await act(async () => view.rerender(<WorkoutRoute />))
      expect(warmup()).toMatch(/Done/)
      expect(minutes()).toBeLessThan(ahead)
    })

    it("shows its own session's dose, not today's plan (regression)", async () => {
      // The session started at 2 × 30s each side; a start today would get 4 × 8
      mockQueries.getById = {
        template: {
          ...template,
          exercises: template.exercises.map((at) =>
            at.section === 'main'
              ? { ...at, scaledSets: 2, scaledReps: '30s each side', targetWeight: undefined }
              : at
          ),
        },
      }
      const view = await renderRoute()
      expect(view.getAllByText('2 × 30s/side')).toHaveLength(2)
      expect(view.getByTestId('workout-detail-line')).toHaveTextContent(/^\d+ min left$/)
    })

    it('opens an exercise and the warm-up to read, on the exercise’s own demo', async () => {
      mockDemoSlugs.length = 0
      const view = await renderRoute()
      await press(view, 'workout-detail-lift-goblet_squat-press')
      expect(view.getByTestId('workout-detail-lift-sheet-prescription-value')).toHaveTextContent(
        '4 sets of 8 reps at 35 lb'
      )
      expect(view.getByText('Brace first.')).toBeTruthy()
      expect(mockDemoSlugs).toContain('goblet_squat')
      await press(view, 'workout-detail-lift-sheet-close')
      await press(view, 'workout-detail-warmup')
      expect(view.getByTestId('workout-detail-warmup-sheet-step-cat_cow')).toHaveTextContent(
        'Cat-Cow3 × 10'
      )
    })

    it('draws each picture on the figure the athlete has everywhere else', async () => {
      mockGender = 'female'
      try {
        const view = await renderRoute()
        const tile = view.getByTestId('workout-detail-lift-goblet_squat-picture', {
          includeHiddenElements: true,
        })
        expect(pictureLayers(tile)[1].slice(0, 2)).toEqual(['goblet-squat.webp', 'female'])
      } finally {
        mockGender = undefined
      }
    })

    it.each([
      ['finishing', STILL_FINISHING_TODAY],
      ['discarding', STILL_DISCARDING],
    ] as const)('holds Resume while the workout is still %s', async (ending, why) => {
      let land!: () => void
      trackSessionEnding('session_7', ending, new Promise<void>((resolve) => (land = resolve)))
      const view = await renderRoute()
      expect(view.getByTestId('workout-detail-primary')).toBeDisabled()
      expect(view.getByTestId('workout-detail-status')).toHaveTextContent(why)
      await start(view)
      expect(mockStart).not.toHaveBeenCalled()
      await act(async () => land())
      expect(view.queryByTestId('workout-detail-status')).toBeNull()
      expect(view.getByTestId('workout-detail-primary')).toBeEnabled()
    })

    it('still resumes above the level, as the server allows', async () => {
      mockQueries.getWorkoutWithScaling = { ...template, aboveLevel: true }
      const view = await renderRoute()
      expect(view.queryByText(ABOVE_LEVEL_MESSAGE)).toBeNull()
      await start(view)
      expect(mockStart).toHaveBeenCalledTimes(1)
    })
  })

  describe('that can’t be started', () => {
    it('offers no Start above the level, and says why (regression)', async () => {
      // Dropped, then opened from History after a move to an easier level
      mockQueries.getSessionForTemplate = { status: 'abandoned' }
      mockQueries.getWorkoutWithScaling = { ...template, aboveLevel: true }
      mockQueries.forWorkout = null
      const view = await renderRoute()
      expect(view.getByTestId('workout-detail-line')).toHaveTextContent(ABOVE_LEVEL_MESSAGE)
      expect(view.queryByTestId('workout-detail-primary')).toBeNull()
      expect(view.queryByTestId('workout-place-open')).toBeNull()
    })

    it('offers the check-in when it gates the phase, and no Start', async () => {
      mockQueries.getUnlockedPhases = { phases: [] }
      mockQueries.getReassessmentStatus = { reassessmentPending: true }
      const view = await renderRoute()
      expect(view.getByTestId('workout-detail-line')).toHaveTextContent(
        /Your check-in unlocks this workout$/
      )
      expect(view.getByTestId('workout-detail-primary')).toHaveTextContent('Start check-in')
      await start(view)
      expect(mockPush).toHaveBeenCalledWith('/(reassessment)/celebration')
      expect(mockStart).not.toHaveBeenCalled()
    })

    it('names the phase before a locked one as a word', async () => {
      mockQueries.getWorkoutWithScaling = { ...template, phase: 'SSP' }
      const view = await renderRoute()
      expect(view.getByTestId('workout-detail-line')).toHaveTextContent(/your Train phase$/)
      expect(view.queryByText(/GPP|SPP|SSP/)).toBeNull()
      expect(view.queryByTestId('workout-detail-primary')).toBeNull()
    })

    it('says so when the workout does not exist', async () => {
      // useQuery returns null for a missing template; undefined would be loading
      mockQueries.getWorkoutWithScaling = null
      expect((await renderRoute()).getByText('Workout not found')).toBeTruthy()
    })
  })

  describe('done', () => {
    const done = {
      _id: 'session_1',
      completedAt: new Date(2026, 10, 25, 18).getTime(),
      totalDurationSeconds: 41 * 60,
      exercises: [],
    }
    beforeEach(() => {
      mockQueries.getSessionForTemplate = { status: 'completed' }
      mockQueries.getLastCompletedSessionForTemplate = done
    })

    it('opens the workout first when it is done again, for everyone', async () => {
      const view = await renderRoute()
      await press(view, 'workout-review-again')
      expect(mockStart).not.toHaveBeenCalled()
      expect(order(view)).toEqual(lifts.map(({ name }) => `Move ${name}`))
      await start(view)
      expect(mockStart.mock.lastCall![0]).toMatchObject({ edited: plain })
      // A redo doesn't touch Today's focus
      expect(mockSetFocus).not.toHaveBeenCalled()
      expect(track.mock.lastCall![1]).toMatchObject({ is_redo: true })
    })

    it('neither saves nor keeps what a repeat changes, and starts with it (regression)', async () => {
      const kept = () => keptDrafts.read('user_1:template_1:')
      mockQueries.forWorkout = { ...server, isRepeat: true }
      jest.useFakeTimers()
      try {
        // Left there before the workout was finished
        const draft = { ...opened.screen.draft, order: [second.id, first.id] }
        await keptDrafts.keep('user_1:template_1:', { draft, planKey: 'plan', version: 0 })
        const view = await renderRoute()
        await press(view, 'workout-review-again')
        expect(order(view)).toEqual(lifts.map(({ name }) => `Move ${name}`))
        await press(view, row(first, '-press'))
        await press(view, row(first, '-remove'))
        await act(async () => jest.advanceTimersByTimeAsync(20_000))
        expect(view.queryByTestId('workout-retry')).toBeNull()
        expect(await kept()).toBeNull()
        await start(view)
        expect(mockStart.mock.lastCall![0].edited.draft.hand.rows[first.id].removed).toBe(true)
        await act(async () => view.unmount())
        expect(mockSave).not.toHaveBeenCalled()
        expect(await kept()).toBeNull()
      } finally {
        jest.useRealTimers()
      }
    })

    it('opens as its review again after leaving that', async () => {
      const view = await renderRoute()
      await press(view, 'workout-review-again')
      expect(view.queryByTestId('workout-review-again')).toBeNull()
      for (const focused of [false, true]) {
        mockFocused = focused
        view.rerender(<WorkoutRoute />)
        await act(async () => {})
      }
      expect(view.getByTestId('workout-review-again')).toBeTruthy()
    })

    it('can be read but not done again above the level the athlete is on now', async () => {
      mockQueries.getWorkoutWithScaling = { ...template, aboveLevel: true }
      const view = await renderRoute()
      expect(view.getByTestId('workout-review-context')).toHaveTextContent('Wed, Nov 25 · Done')
      expect(view.queryByTestId('workout-review-again')).toBeNull()
    })
  })

  it('reviews a completed workout from the lifts the server lists', async () => {
    const set = { completed: true, skipped: false, repsCompleted: 8, weight: 35, rpe: 7 }
    mockQueries.getSessionForTemplate = { status: 'completed' }
    // The server leaves warm-up records out (see historyReview.test.ts)
    mockQueries.getLastCompletedSessionForTemplate = {
      _id: 'session_1',
      completedAt: new Date(2026, 10, 25, 18).getTime(),
      totalDurationSeconds: 41 * 60,
      exercises: [
        {
          exerciseId: 'goblet_squat',
          exerciseName: 'Goblet Squat',
          prescribedSets: 3,
          prescribedReps: '10',
          completed: true,
          skipped: false,
          sets: [set, set, set, set],
        },
        {
          exerciseId: 'romanian_deadlift',
          exerciseName: 'Romanian Deadlift',
          prescribedSets: 3,
          prescribedReps: '10',
          completed: false,
          skipped: false,
          sets: [{ completed: false, skipped: false }],
        },
      ],
    }
    const { getByTestId, getByText, queryByText } = await renderRoute()

    expect(getByTestId('workout-review-context')).toHaveTextContent('Wed, Nov 25 · Done')
    expect(getByText('41 min · 4 sets logged')).toBeTruthy()
    expect(getByText('35 lb × 8, 8, 8, 8 · RPE 7')).toBeTruthy()
    expect(queryByText('4/4 sets')).toBeNull()
    expect(getByText('Skipped')).toBeTruthy()
    expect(queryByText('Cat-Cow')).toBeNull()
  })

  it("lists every lift the server classified, not the template's positions now (regression)", async () => {
    const set = { completed: true, skipped: false, repsCompleted: 10, weight: 35 }
    const skipped = { completed: false, skipped: true }
    mockQueries.getSessionForTemplate = { status: 'completed' }
    // As many rows as the template has exercises, the first a warm-up slot now:
    // filtering by template position would drop the Goblet Squat
    mockQueries.getLastCompletedSessionForTemplate = {
      _id: 'session_1',
      completedAt: new Date(2026, 10, 25, 18).getTime(),
      totalDurationSeconds: 30 * 60,
      exercises: [
        {
          exerciseId: 'goblet_squat',
          exerciseName: 'Goblet Squat',
          prescribedSets: 1,
          prescribedReps: '10',
          completed: true,
          skipped: false,
          sets: [set],
        },
        {
          exerciseId: 'romanian_deadlift',
          exerciseName: 'Romanian Deadlift',
          prescribedSets: 2,
          prescribedReps: '10',
          completed: true,
          skipped: false,
          sets: [set, set],
        },
        {
          exerciseId: 'hip_90_90',
          exerciseName: '90/90 Hip Stretch',
          prescribedSets: 2,
          prescribedReps: '10',
          completed: true,
          skipped: false,
          sets: [skipped, skipped],
        },
      ],
    }
    const { getByText, getAllByLabelText, queryByText } = await renderRoute()
    expect(getByText('Goblet Squat')).toBeTruthy()
    expect(getByText('Romanian Deadlift')).toBeTruthy()
    expect(getByText('90/90 Hip Stretch')).toBeTruthy()
    // Each lift's own allocated sets are all logged: Done, nothing fell short
    expect(getAllByLabelText(/, Done, Plan /)).toHaveLength(2)
    expect(queryByText(/ of \d+ sets/)).toBeNull()
    expect(getByText('Skipped')).toBeTruthy()
    expect(queryByText('Cat-Cow')).toBeNull()
  })

  it('opens the workout, as its note says, for an athlete who left and came back', async () => {
    let started!: (result: { sessionId: string; isExisting: boolean }) => void
    mockStart.mockReturnValueOnce(new Promise((resolve) => (started = resolve)))
    const { getByTestId, rerender } = await renderRoute()
    await act(async () => {
      fireEvent.press(getByTestId('workout-detail-primary'))
    })
    for (const focused of [false, true]) {
      mockFocused = focused
      rerender(<WorkoutRoute />)
    }
    await act(async () => started({ sessionId: 'session_9', isExisting: false }))
    expect(mockPush).toHaveBeenCalledTimes(1)
    expect(mockPause).not.toHaveBeenCalled()
  })

  // Tabs keep no history, so an unhandled Back closes the app (#446)
  describe('Android Back', () => {
    let back: ReturnType<typeof mockAndroidBack>
    beforeEach(() => {
      back = mockAndroidBack()
    })
    afterEach(() => back.restore())

    it.each([
      [undefined, '/(athlete)'],
      ['program', '/(athlete)/program'],
    ])('returns to the screen the workout was opened from (%s)', async (from, route) => {
      mockParams = { id: 'template_1', from }
      await renderRoute()
      expect(back.press()).toBe(true)
      expect(mockNavigate).toHaveBeenCalledTimes(1)
      expect(mockNavigate).toHaveBeenCalledWith(route)
    })

    it.each(['workout-add', 'workout-place-open', 'workout-detail-warmup'])(
      'closes what is open over the workout first, then leaves (%s)',
      async (testID) => {
        const view = await renderRoute()
        await press(view, testID)
        expect(back.press()).toBe(true)
        expect(mockNavigate).not.toHaveBeenCalled()
        expect(back.press()).toBe(true)
        expect(mockNavigate).toHaveBeenCalledWith('/(athlete)')
      }
    )

    it("doesn't open the workout when the athlete left before it started, and pauses it", async () => {
      let started!: (result: { sessionId: string; isExisting: boolean }) => void
      mockStart.mockReturnValueOnce(new Promise((resolve) => (started = resolve)))
      mockParams = { id: 'template_1', from: 'program' }
      const { getByTestId, rerender } = await renderRoute()
      await act(async () => {
        fireEvent.press(getByTestId('workout-detail-primary'))
      })
      expect(back.press()).toBe(true)
      expect(mockNavigate).toHaveBeenCalledWith('/(athlete)/program')
      mockFocused = false
      rerender(<WorkoutRoute />)

      await act(async () => started({ sessionId: 'session_9', isExisting: false }))
      expect(mockPush).not.toHaveBeenCalled()
      expect(mockPause.mock.calls).toEqual([[{ sessionId: 'session_9' }]])

      // Back on the workout, it starts as usual
      mockFocused = true
      rerender(<WorkoutRoute />)
      await act(async () => {
        fireEvent.press(getByTestId('workout-detail-primary'))
      })
      expect(mockPush).toHaveBeenCalledTimes(1)
      expect(mockPause).toHaveBeenCalledTimes(1)
    })

    it("doesn't open the workout when the screen closed before it started", async () => {
      let started!: (result: { sessionId: string; isExisting: boolean }) => void
      mockStart.mockReturnValueOnce(new Promise((resolve) => (started = resolve)))
      const { getByTestId, unmount } = await renderRoute()
      await act(async () => {
        fireEvent.press(getByTestId('workout-detail-primary'))
      })
      unmount()
      await act(async () => started({ sessionId: 'session_9', isExisting: false }))
      expect(mockPush).not.toHaveBeenCalled()
      expect(mockPause.mock.calls).toEqual([[{ sessionId: 'session_9' }]])
    })

    it('leaves Back to the next screen once this one loses focus', async () => {
      const { rerender } = await renderRoute()
      mockFocused = false
      rerender(<WorkoutRoute />)
      expect(back.press()).toBe(false)
      expect(mockNavigate).not.toHaveBeenCalled()
    })
  })
})
