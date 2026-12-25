import React from 'react'
import { render, fireEvent, act } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../tamagui.config'
import { pictureLayers } from '../../jest/pictureLayers'
import { mockAndroidBack } from '../../jest/androidBack'
import { analytics } from '../../lib/analytics'
import { trackSessionEnding } from '../../lib/endingSessions'
import { STILL_DISCARDING, STILL_FINISHING_TODAY } from '../../lib/saveMessages'

// Workout detail on the new screens: start, resume, a lift or the warm-up
// opened in a sheet, and the review of a completed workout.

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
const mockPause = jest.fn().mockResolvedValue({ success: true })
const track = jest.spyOn(analytics, 'track')
const mockSetFocus = jest.fn().mockResolvedValue(undefined)
const mockSetMax = jest.fn().mockResolvedValue(undefined)
const mockPush = jest.fn()
const mockNavigate = jest.fn()
const mockSetParams = jest.fn()
let mockParams: { id: string; from?: string; sheet?: string; slot?: string } = { id: 'template_1' }
// Every call a query got, by name
let mockArgs: Record<string, unknown[]> = {}
const mockBack = jest.fn()

jest.mock('convex/react', () => ({
  useQuery: (
    name: string,
    args: { equipmentSetup?: { mode: string }; restoreIndices?: number[] }
  ) => {
    ;(mockArgs[name] ??= []).push(args)
    if (name === 'getWorkoutWithScaling' && args?.equipmentSetup?.mode === 'home') {
      return args.restoreIndices?.includes(1) ? mockQueries.original : mockQueries.home
    }
    return mockQueries[name] ?? null
  },
  useMutation: (name: string) =>
    ({
      startSession: mockStart,
      pauseSession: mockPause,
      setTodayFocus: mockSetFocus,
      setMaxBySlug: mockSetMax,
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
    },
    scheduleOverrides: { setTodayFocus: 'setTodayFocus', getTodayWorkout: 'getTodayWorkout' },
  },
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
jest.mock('../../hooks/useReducedMotion', () => ({ useReducedMotion: () => false }))
// Records the slug each form demo card asks for; Jest has no WebGPU, so the card draws nothing
const mockDemoSlugs: (string | null | undefined)[] = []
jest.mock('../../components/exercise-figure/figureSwitch', () => ({
  ...jest.requireActual('../../components/exercise-figure/figureSwitch'),
  useLiveDemo: (slug: string | null | undefined) => {
    mockDemoSlugs.push(slug)
    return false
  },
}))

import WorkoutDetailRoute from '../(athlete)/workout/[id]'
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

const renderRoute = () => render(<WorkoutDetailRoute />, { wrapper: AllTheProviders })

describe('Workout detail', () => {
  beforeEach(() => {
    mockFocused = true
    jest.clearAllMocks()
    resetProgramReturn()
    mockParams = { id: 'template_1' }
    mockArgs = {}
    mockQueries = {
      getWorkoutWithScaling: template,
      getUnlockedPhases: { phases: ['GPP'] },
    }
  })

  it('previews Home, restores a lift and skips a gap for just this session', async () => {
    const gym = { mode: 'gym', gear: [] }
    const home = { mode: 'home', gear: [] }
    const change = {
      sourceSlug: 'goblet_squat',
      sourceName: 'Goblet Squat',
      missing: ['Dumbbell'],
      replacementName: 'Bodyweight Squat',
      restored: false,
    }
    const gap = {
      ...template.exercises[2],
      equipmentNeeds: ['barbell'],
      equipmentChange: {
        sourceSlug: 'romanian_deadlift',
        sourceName: 'Romanian Deadlift',
        missing: ['Barbell'],
        restored: false,
      },
    }
    mockQueries.getWorkoutWithScaling = { ...template, equipmentSetup: gym }
    mockQueries.home = {
      ...template,
      equipmentSetup: home,
      exercises: [
        template.exercises[0],
        exercise('bodyweight_squat', 'Bodyweight Squat', { equipmentChange: change }),
        gap,
      ],
    }
    mockQueries.original = {
      ...template,
      equipmentSetup: home,
      exercises: [
        template.exercises[0],
        { ...template.exercises[1], equipmentChange: { ...change, restored: true } },
        gap,
      ],
    }
    const view = renderRoute()
    // Home with no gear saved yet: the lifts preview as bodyweight while the list opens
    fireEvent.press(view.getByTestId('workout-equipment-home'))
    expect(view.getByTestId('workout-equipment-home').props.accessibilityState.selected).toBe(true)
    expect(view.getByText('Bodyweight Squat')).toBeTruthy()
    // One control per swap, no caption: the Home setting already says why
    expect(view.queryByTestId('equipment-swap-goblet_squat')).toBeNull()
    expect(view.getByTestId('equipment-restore-goblet_squat')).toHaveTextContent('Use Goblet Squat')
    fireEvent.press(view.getByTestId('equipment-restore-goblet_squat'))
    expect(view.getByText('Goblet Squat')).toBeTruthy()
    expect(view.getByTestId('equipment-restore-goblet_squat')).toHaveTextContent(
      'Use Bodyweight Squat'
    )
    expect(view.queryByText(/Requires/)).toBeNull()
    // The row names the gear; the note under it is only the Skip
    expect(view.getByTestId('workout-detail-lift-romanian_deadlift-supporting')).toHaveTextContent(
      'Needs barbell'
    )
    expect(view.queryByTestId('equipment-gap-romanian_deadlift')).toBeNull()
    fireEvent.press(view.getByTestId('equipment-skip-romanian_deadlift'))
    expect(view.getByTestId('equipment-skip-romanian_deadlift')).toHaveTextContent('Undo skip')
    // The row itself says so before Start saves the skip
    expect(view.getByRole('button', { name: /^Romanian Deadlift, .*Skipped$/ })).toBeTruthy()
    await act(async () => {
      fireEvent.press(view.getByTestId('workout-detail-primary'))
    })
    expect(mockStart).toHaveBeenCalledWith(
      expect.objectContaining({
        equipmentSetup: home,
        restoreIndices: [1],
        skipEquipmentIndices: [2],
        previewExerciseIds: ['cat_cow', 'goblet_squat', 'romanian_deadlift'],
      })
    )
  })

  describe('Add your max (docs/RELATED_LIFT_WEIGHTS.md)', () => {
    const pressNeedsMax = exercise('db_bench_press', 'Dumbbell Bench Press', {
      rpeTarget: { min: 7, max: 8 },
      maxNeeded: { slug: 'bench_press', name: 'Bench Press' },
    })
    const openMax = () => {
      mockQueries.getWorkoutWithScaling = {
        ...template,
        exercises: [template.exercises[0], pressNeedsMax],
      }
      const view = renderRoute()
      fireEvent.press(view.getByRole('button', { name: /^Dumbbell Bench Press, / }))
      fireEvent.press(view.getByTestId('workout-detail-lift-sheet-add-max'))
      return view
    }

    it("opens the max sheet in the lift's place, saves the max and closes", async () => {
      const view = openMax()
      expect(view.queryByTestId('workout-detail-lift-sheet')).toBeNull()
      expect(view.getByText('Bench press 1RM')).toBeTruthy()
      fireEvent.changeText(view.getByTestId('max-sheet-weight'), '180')
      fireEvent.changeText(view.getByTestId('max-sheet-reps'), '1')
      await act(async () => {
        fireEvent.press(view.getByTestId('max-sheet-save'))
      })
      expect(mockSetMax).toHaveBeenCalledTimes(1)
      expect(mockSetMax).toHaveBeenCalledWith({
        exerciseSlug: 'bench_press',
        oneRepMax: 180,
        source: 'user_input',
      })
      expect(view.queryByTestId('max-sheet-save')).toBeNull()
      expect(mockStart).not.toHaveBeenCalled()
    })

    it('keeps the sheet and what was typed when the save fails, ready to try again', async () => {
      mockSetMax.mockRejectedValueOnce(new Error('offline'))
      const view = openMax()
      fireEvent.changeText(view.getByTestId('max-sheet-weight'), '180')
      fireEvent.changeText(view.getByTestId('max-sheet-reps'), '1')
      await act(async () => {
        fireEvent.press(view.getByTestId('max-sheet-save'))
      })
      expect(view.getByTestId('max-sheet-error')).toBeTruthy()
      expect(view.getByTestId('max-sheet-weight').props.value).toBe('180')
      await act(async () => {
        fireEvent.press(view.getByTestId('max-sheet-save'))
      })
      expect(mockSetMax).toHaveBeenCalledTimes(2)
      expect(view.queryByTestId('max-sheet-save')).toBeNull()
    })
  })

  describe('keeps Restores and Skips per setup within one visit (#376)', () => {
    const gym = { mode: 'gym', gear: [] }
    const bodyweight = { mode: 'home', gear: [] }
    const change = {
      sourceSlug: 'goblet_squat',
      sourceName: 'Goblet Squat',
      missing: ['Dumbbell'],
      replacementName: 'Bodyweight Squat',
      restored: false,
    }
    const gap = {
      ...template.exercises[2],
      equipmentNeeds: ['barbell'],
      equipmentChange: {
        sourceSlug: 'romanian_deadlift',
        sourceName: 'Romanian Deadlift',
        missing: ['Barbell'],
        restored: false,
      },
    }
    beforeEach(() => {
      mockQueries.getWorkoutWithScaling = { ...template, equipmentSetup: gym }
      mockQueries.home = {
        ...template,
        equipmentSetup: bodyweight,
        exercises: [
          template.exercises[0],
          exercise('bodyweight_squat', 'Bodyweight Squat', { equipmentChange: change }),
          gap,
        ],
      }
      mockQueries.original = {
        ...template,
        equipmentSetup: bodyweight,
        exercises: [
          template.exercises[0],
          { ...template.exercises[1], equipmentChange: { ...change, restored: true } },
          gap,
        ],
      }
    })
    const skip = (view: ReturnType<typeof renderRoute>) =>
      view.getByTestId('equipment-skip-romanian_deadlift')
    const restore = (view: ReturnType<typeof renderRoute>) =>
      view.getByTestId('equipment-restore-goblet_squat')

    it('brings them back after Gym and back, and Gym starts with its own (none)', async () => {
      const view = renderRoute()
      // Home with nothing ticked is Bodyweight
      fireEvent.press(view.getByTestId('workout-equipment-home'))
      fireEvent.press(restore(view))
      fireEvent.press(skip(view))
      expect(skip(view)).toHaveTextContent('Undo skip')

      fireEvent.press(view.getByTestId('workout-equipment-gym'))
      expect(view.queryByTestId('equipment-skip-romanian_deadlift')).toBeNull()
      expect(view.queryByTestId('equipment-restore-goblet_squat')).toBeNull()

      fireEvent.press(view.getByTestId('workout-equipment-bodyweight'))
      expect(restore(view)).toHaveTextContent('Use Bodyweight Squat')
      expect(skip(view)).toHaveTextContent('Undo skip')
      await act(async () => {
        fireEvent.press(view.getByTestId('workout-detail-primary'))
      })
      expect(mockStart).toHaveBeenLastCalledWith(
        expect.objectContaining({
          equipmentSetup: bodyweight,
          restoreIndices: [1],
          skipEquipmentIndices: [2],
        })
      )
    })

    it('sends nothing from Bodyweight when the athlete starts at the Gym after the round trip', async () => {
      const view = renderRoute()
      fireEvent.press(view.getByTestId('workout-equipment-bodyweight'))
      fireEvent.press(restore(view))
      fireEvent.press(skip(view))
      fireEvent.press(view.getByTestId('workout-equipment-gym'))
      await act(async () => {
        fireEvent.press(view.getByTestId('workout-detail-primary'))
      })
      expect(mockStart).toHaveBeenLastCalledWith(
        expect.objectContaining({
          equipmentSetup: gym,
          restoreIndices: [],
          skipEquipmentIndices: [],
        })
      )
    })

    it('keeps each Home gear set apart, whatever order the gear was ticked in', async () => {
      const view = renderRoute()
      fireEvent.press(view.getByTestId('workout-equipment-home'))
      fireEvent.press(view.getByTestId('workout-equipment-gear-dumbbell'))
      fireEvent.press(view.getByTestId('workout-equipment-gear-band'))
      // Dumbbells and bands: skip here only
      fireEvent.press(skip(view))
      expect(skip(view)).toHaveTextContent('Undo skip')

      // Bands alone is another setup, with no Skip
      fireEvent.press(view.getByTestId('workout-equipment-gear-dumbbell'))
      expect(skip(view)).not.toHaveTextContent('Undo skip')
      // Bodyweight (Home with nothing ticked) is another again
      fireEvent.press(view.getByTestId('workout-equipment-bodyweight'))
      expect(skip(view)).not.toHaveTextContent('Undo skip')

      // Bands then dumbbells is the same setup as dumbbells then bands
      fireEvent.press(view.getByTestId('workout-equipment-home'))
      fireEvent.press(view.getByTestId('workout-equipment-gear-dumbbell'))
      expect(skip(view)).toHaveTextContent('Undo skip')
      await act(async () => {
        fireEvent.press(view.getByTestId('workout-detail-primary'))
      })
      expect(mockStart).toHaveBeenLastCalledWith(
        expect.objectContaining({
          equipmentSetup: { mode: 'home', gear: ['band', 'dumbbell'] },
          restoreIndices: [],
          skipEquipmentIndices: [2],
        })
      )
    })

    it('forgets them when the athlete opens another workout', () => {
      const view = renderRoute()
      fireEvent.press(view.getByTestId('workout-equipment-bodyweight'))
      fireEvent.press(skip(view))
      mockParams = { id: 'template_2' }
      view.rerender(<WorkoutDetailRoute />)
      mockParams = { id: 'template_1' }
      view.rerender(<WorkoutDetailRoute />)
      fireEvent.press(view.getByTestId('workout-equipment-bodyweight'))
      expect(skip(view)).not.toHaveTextContent('Undo skip')
    })

    it('forgets them when Back leaves the detail mounted in another tab', () => {
      const view = renderRoute()
      fireEvent.press(view.getByTestId('workout-equipment-bodyweight'))
      fireEvent.press(skip(view))
      expect(skip(view)).toHaveTextContent('Undo skip')
      mockFocused = false
      view.rerender(<WorkoutDetailRoute />)
      mockFocused = true
      view.rerender(<WorkoutDetailRoute />)
      fireEvent.press(view.getByTestId('workout-equipment-bodyweight'))
      expect(skip(view)).not.toHaveTextContent('Undo skip')
    })

    it('returns to the saved Bodyweight picker and starts without the previous Home gear', async () => {
      mockQueries.getWorkoutWithScaling = mockQueries.home
      const view = renderRoute()
      fireEvent.press(view.getByTestId('workout-equipment-home'))
      fireEvent.press(view.getByTestId('workout-equipment-gear-dumbbell'))
      mockFocused = false
      view.rerender(<WorkoutDetailRoute />)
      mockFocused = true
      view.rerender(<WorkoutDetailRoute />)
      expect(
        view.getByTestId('workout-equipment-bodyweight').props.accessibilityState.selected
      ).toBe(true)
      expect(view.queryByTestId('workout-equipment-gear-dumbbell')).toBeNull()
      await act(async () => {
        fireEvent.press(view.getByTestId('workout-detail-primary'))
      })
      expect(mockStart).toHaveBeenCalledWith(
        expect.objectContaining({
          equipmentSetup: bodyweight,
          restoreIndices: [],
          skipEquipmentIndices: [],
        })
      )
    })

    it('forgets them on a new visit', () => {
      const first = renderRoute()
      fireEvent.press(first.getByTestId('workout-equipment-bodyweight'))
      fireEvent.press(skip(first))
      first.unmount()
      const view = renderRoute()
      fireEvent.press(view.getByTestId('workout-equipment-bodyweight'))
      expect(skip(view)).not.toHaveTextContent('Undo skip')
    })
  })

  it('names the week the workout is scheduled in, not its template week (#275)', () => {
    // A week-4 workout moved into week 5
    mockQueries.getWorkoutWithScaling = { ...template, week: 4, scheduledWeek: 5 }
    const { getByTestId } = renderRoute()
    expect(getByTestId('workout-detail-context')).toHaveTextContent('Build · Week 5')
  })

  describe("one week's copy of a repeated workout", () => {
    const week3 = { phase: 'GPP', week: 3, day: 1 }
    const copy = { ...template, scheduledWeek: 3, slot: week3 }
    const slotsSent = () =>
      Object.fromEntries(
        Object.entries(mockArgs).map(([name, calls]) => [
          name,
          calls.filter((args) => args !== 'skip' && (args as { slot?: unknown }).slot),
        ])
      )
    const press = async (view: ReturnType<typeof renderRoute>, testID: string) => {
      await act(async () => {
        fireEvent.press(view.getByTestId(testID))
      })
    }

    beforeEach(() => {
      mockParams = { id: 'template_1', from: 'program', slot: 'GPP-3-1' }
      mockQueries.getWorkoutWithScaling = copy
    })

    it("shows that week and names the copy in every call, Today's focus and Start included", async () => {
      mockQueries.getTodayWorkout = { _id: 'template_2' }
      mockStart.mockResolvedValueOnce({ sessionId: 'session_9', isExisting: false, slot: week3 })
      const view = renderRoute()
      expect(view.getByTestId('workout-detail-context')).toHaveTextContent('Build · Week 3')
      const last = (name: string) => mockArgs[name].filter((args) => args !== 'skip').at(-1)
      expect(last('getWorkoutWithScaling')).toMatchObject({ slot: week3 })
      expect(last('getSessionForTemplate')).toEqual({ templateId: 'template_1', slot: week3 })
      expect(last('getLastCompletedSessionForTemplate')).toEqual({
        templateId: 'template_1',
        slot: week3,
      })
      await press(view, 'workout-detail-primary')
      expect(mockSetFocus).toHaveBeenCalledWith({ templateId: 'template_1', slot: week3 })
      expect(mockStart).toHaveBeenCalledWith(expect.objectContaining({ slot: week3 }))
      expect(mockSetParams).not.toHaveBeenCalled()
    })

    it('starts the copy a rest day opened, and picks nothing for today', async () => {
      // Today has no workout; this copy is next week's
      mockQueries.getTodayWorkout = null
      mockParams = { id: 'template_1', slot: 'GPP-3-1' }
      mockStart.mockResolvedValueOnce({ sessionId: 'session_9', isExisting: false, slot: week3 })
      const view = renderRoute()
      expect(view.getByTestId('workout-detail-primary')).toHaveTextContent('Start Workout')
      await press(view, 'workout-detail-primary')
      expect(mockStart).toHaveBeenCalledTimes(1)
      expect(mockStart).toHaveBeenCalledWith({
        ...athleteDayOf(new Date()),
        templateId: 'template_1',
        slot: week3,
        exerciseOrder: undefined,
      })
      expect(mockSetFocus).not.toHaveBeenCalled()
    })

    it('sends no slot to an older backend, and still starts the workout', async () => {
      mockQueries.getTodayWorkout = { _id: 'template_2' }
      mockQueries.getWorkoutWithScaling = template
      const view = renderRoute()
      await press(view, 'workout-detail-primary')
      expect(Object.values(slotsSent()).flat()).toEqual([])
      expect(mockSetFocus).toHaveBeenCalledWith({ templateId: 'template_1' })
      expect(mockStart).toHaveBeenCalledWith({
        ...athleteDayOf(new Date()),
        templateId: 'template_1',
        exerciseOrder: undefined,
      })
      expect(mockPush).toHaveBeenCalledTimes(1)
      expect(mockSetParams).not.toHaveBeenCalled()
    })

    it('names no copy when none was opened (History)', async () => {
      mockParams = { id: 'template_1' }
      const view = renderRoute()
      await press(view, 'workout-detail-primary')
      expect(Object.values(slotsSent()).flat()).toEqual([])
      expect(mockStart.mock.calls[0][0]).not.toHaveProperty('slot')
    })

    it('follows a workout that Start moved to today', async () => {
      const today = { phase: 'GPP', week: 2, day: 2 }
      mockStart.mockResolvedValueOnce({ sessionId: 'session_9', isExisting: false, slot: today })
      const view = renderRoute()
      await press(view, 'workout-detail-primary')
      expect(mockSetParams).toHaveBeenCalledWith({ slot: 'GPP-2-2' })
      expect(mockSetParams.mock.invocationCallOrder[0]).toBeLessThan(
        mockPush.mock.invocationCallOrder[0]
      )
    })

    it('says the workout moved when its slot no longer holds it, and offers no start', () => {
      // Another week's copy is open: this link must not resume it
      mockQueries.getWorkoutWithScaling = { ...copy, slot: null }
      mockQueries.getSessionForTemplate = null
      mockQueries.getCurrentSession = { _id: 'session_7', templateId: 'template_1' }
      const view = renderRoute()
      expect(view.getByText(SLOT_MOVED_MESSAGE)).toBeTruthy()
      expect(view.queryByTestId('workout-detail-primary')).toBeNull()
    })

    it("names the link's own slot on Resume, never the open session's", async () => {
      // An answer that lags the swap still says another slot
      mockQueries.getWorkoutWithScaling = { ...copy, slot: { phase: 'GPP', week: 2, day: 1 } }
      mockQueries.getSessionForTemplate = { _id: 'session_9', status: 'in_progress' }
      mockQueries.getById = { template: copy }
      const view = renderRoute()
      await press(view, 'workout-detail-primary')
      expect(mockStart).toHaveBeenCalledWith(expect.objectContaining({ slot: week3 }))
    })

    it("doesn't say so while its own Start is moving it to today", async () => {
      let started: (result: unknown) => void = () => {}
      mockStart.mockReturnValueOnce(new Promise((resolve) => (started = resolve)))
      const view = renderRoute()
      await press(view, 'workout-detail-primary')
      // The schedule changes before the route has the new slot
      mockQueries.getWorkoutWithScaling = { ...copy, slot: null }
      view.rerender(<WorkoutDetailRoute />)
      expect(view.queryByText(SLOT_MOVED_MESSAGE)).toBeNull()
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
      const view = renderRoute()
      expect(view.queryByRole('button', { name: 'Resume Workout' })).toBeNull()
      const alertSpy = jest.fn()
      const originalAlert = global.alert
      global.alert = alertSpy
      try {
        await press(view, 'workout-detail-primary')
      } finally {
        global.alert = originalAlert
      }
      expect(alertSpy).toHaveBeenCalledWith(PAUSED_SESSION_MESSAGE)
      expect(mockStart).not.toHaveBeenCalled()
    })
  })

  it('lists the lifts with their scaled prescription and load, and the warm-up as one row', () => {
    const { getByTestId, getByText, queryByText } = renderRoute()
    expect(getByTestId('workout-detail-context')).toHaveTextContent('Build · Week 2')
    expect(getByTestId('workout-detail-lift-goblet_squat-value')).toHaveTextContent('4 × 8')
    expect(getByText('35 lb')).toBeTruthy()
    expect(getByTestId('workout-detail-lift-romanian_deadlift-value')).toHaveTextContent('3 × 10')
    expect(queryByText('Pick a load')).toBeNull()
    expect(getByTestId('workout-detail-warmup')).toBeTruthy()
    expect(getByText('Dumbbell')).toBeTruthy()
    // The warm-up step is not a lift
    expect(queryByText('Cat-Cow')).toBeNull()
  })

  it('draws each lift’s picture on the figure the athlete has everywhere else', () => {
    mockGender = 'female'
    try {
      const { getByTestId } = renderRoute()
      const tile = getByTestId('workout-detail-lift-goblet_squat-picture', {
        includeHiddenElements: true,
      })
      expect(pictureLayers(tile)[1].slice(0, 2)).toEqual(['goblet-squat.webp', 'female'])
    } finally {
      mockGender = undefined
    }
  })

  it('starts the workout and opens Execute on the new session', async () => {
    const { getByTestId } = renderRoute()
    await act(async () => {
      fireEvent.press(getByTestId('workout-detail-primary'))
    })
    expect(mockStart).toHaveBeenCalledWith({
      ...athleteDayOf(new Date()),
      templateId: 'template_1',
      exerciseOrder: undefined,
    })
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/(athlete)/workout/execute/[id]',
      params: { id: 'session_9', from: 'today' },
    })
  })

  it('tells Execute which tab the workout was opened from', async () => {
    mockParams = { id: 'template_1', from: 'program' }
    openWorkoutFromProgram()
    const { getByTestId } = renderRoute()
    await act(async () => {
      fireEvent.press(getByTestId('workout-detail-primary'))
    })
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/(athlete)/workout/execute/[id]',
      params: { id: 'session_9', from: 'program' },
    })
    // Started: Program's next visit opens on the athlete's own week
    expect(consumeProgramReturn()).toBe(false)
  })

  // Founder, iPhone 17: Program → Upper Body A → Back → Program, then a second Back landed on Today
  it('goes back to Program by name when the workout was opened from Program', () => {
    mockParams = { id: 'template_1', from: 'program' }
    const { getByTestId } = renderRoute()
    fireEvent.press(getByTestId('workout-detail-back'))
    expect(mockNavigate).toHaveBeenCalledWith('/(athlete)/program')
    expect(mockBack).not.toHaveBeenCalled()
  })

  it('tells Program a Back from the workout it opened is the return that keeps its week', () => {
    mockParams = { id: 'template_1', from: 'program' }
    openWorkoutFromProgram()
    const { getByTestId } = renderRoute()
    fireEvent.press(getByTestId('workout-detail-back'))
    expect(consumeProgramReturn()).toBe(true)
  })

  it('goes back to Today when the workout says no tab', () => {
    const { getByTestId } = renderRoute()
    fireEvent.press(getByTestId('workout-detail-back'))
    expect(mockNavigate).toHaveBeenCalledWith('/(athlete)')
    expect(mockBack).not.toHaveBeenCalled()
  })

  it("makes the workout Today's focus when another one was", async () => {
    mockQueries.getTodayWorkout = { _id: 'template_2' }
    const { getByTestId } = renderRoute()
    await act(async () => {
      fireEvent.press(getByTestId('workout-detail-primary'))
    })
    expect(mockSetFocus).toHaveBeenCalledWith({ templateId: 'template_1' })
  })

  it('offers Resume for a paused workout and keeps its saved order', async () => {
    mockStart.mockResolvedValueOnce({ sessionId: 'session_9', isExisting: true })
    mockQueries.getSessionForTemplate = { status: 'in_progress', exerciseOrder: [2, 1] }
    const { getByTestId, getAllByRole } = renderRoute()
    expect(getAllByRole('button', { name: 'Resume Workout' })).toHaveLength(1)
    await act(async () => {
      fireEvent.press(getByTestId('workout-detail-primary'))
    })
    expect(mockStart).toHaveBeenCalledWith({
      ...athleteDayOf(new Date()),
      templateId: 'template_1',
      exerciseOrder: [2, 1],
    })
    expect(track).not.toHaveBeenCalled()
  })

  it.each([
    ['finishing', STILL_FINISHING_TODAY],
    ['discarding', STILL_DISCARDING],
  ] as const)('holds Resume while the workout is still %s', async (ending, why) => {
    mockQueries.getSessionForTemplate = { _id: 'session_1', status: 'in_progress' }
    let land!: () => void
    trackSessionEnding('session_1', ending, new Promise<void>((resolve) => (land = resolve)))
    const { getByTestId, queryByTestId } = renderRoute()
    expect(getByTestId('workout-detail-primary')).toBeDisabled()
    expect(getByTestId('workout-detail-ending')).toHaveTextContent(why)
    await act(async () => {
      fireEvent.press(getByTestId('workout-detail-primary'))
    })
    expect(mockStart).not.toHaveBeenCalled()
    await act(async () => land())
    expect(queryByTestId('workout-detail-ending')).toBeNull()
    expect(getByTestId('workout-detail-primary')).toBeEnabled()
  })

  it('opens the workout, as its note says, for an athlete who left and came back', async () => {
    let started!: (result: { sessionId: string; isExisting: boolean }) => void
    mockStart.mockReturnValueOnce(new Promise((resolve) => (started = resolve)))
    const { getByTestId, rerender } = renderRoute()
    await act(async () => {
      fireEvent.press(getByTestId('workout-detail-primary'))
    })
    for (const focused of [false, true]) {
      mockFocused = focused
      rerender(<WorkoutDetailRoute />)
    }
    await act(async () => started({ sessionId: 'session_9', isExisting: false }))
    expect(mockPush).toHaveBeenCalledTimes(1)
    expect(mockPause).not.toHaveBeenCalled()
  })

  it('starts in the order planned for it, not the one a discarded try left, unless dragged back', async () => {
    mockQueries.getWorkoutWithScaling = { ...template, plannedOrder: [2, 1] }
    mockQueries.getSessionForTemplate = { status: 'abandoned', exerciseOrder: [1, 2] }
    const { getByTestId, getAllByTestId } = renderRoute()
    const start = async () => {
      await act(async () => {
        fireEvent.press(getByTestId('workout-detail-primary'))
      })
      return mockStart.mock.lastCall![0].exerciseOrder
    }
    expect(await start()).toEqual([2, 1])
    fireEvent.press(getByTestId('workout-detail-reorder'))
    fireEvent(getAllByTestId(/workout-detail-lift-.*-grip$/)[0], 'accessibilityAction', {
      nativeEvent: { actionName: 'increment' },
    })
    // The template's own order
    expect(await start()).toBeUndefined()
  })

  it('shows the order a workout was done in, not one dragged here before it started', () => {
    const { getByTestId, getAllByTestId, rerender } = renderRoute()
    const lifts = () =>
      getAllByTestId(/^workout-detail-lift-(goblet_squat|romanian_deadlift)$/).map(
        (row) => row.props.testID
      )
    const planned = lifts()
    fireEvent.press(getByTestId('workout-detail-reorder'))
    fireEvent(getAllByTestId(/workout-detail-lift-.*-grip$/)[0], 'accessibilityAction', {
      nativeEvent: { actionName: 'increment' },
    })
    fireEvent.press(getByTestId('workout-detail-reorder'))
    expect(lifts()).toEqual([...planned].reverse())
    // Started elsewhere, or put back in order during the workout
    mockQueries.getSessionForTemplate = { status: 'in_progress', exerciseOrder: [1, 2] }
    rerender(<WorkoutDetailRoute />)
    expect(lifts()).toEqual(planned)
    // Nor does it come back when that workout is over
    mockQueries.getSessionForTemplate = { status: 'abandoned', exerciseOrder: [1, 2] }
    rerender(<WorkoutDetailRoute />)
    expect(lifts()).toEqual(planned)
  })

  it('reports a new session with a custom order without exposing the order or template', async () => {
    mockQueries.getSessionForTemplate = { status: 'abandoned', exerciseOrder: [2, 1] }
    const { getByTestId } = renderRoute()
    expect(track).not.toHaveBeenCalled()
    await act(async () => {
      fireEvent.press(getByTestId('workout-detail-primary'))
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
          has_custom_order: true,
        },
      ],
    ])
  })

  it("shows a paused workout at its own session's dose, not today's preview (regression)", () => {
    mockQueries.getSessionForTemplate = { _id: 'session_7', status: 'in_progress' }
    // The session started at 2 × 30s each side; a start today would get 4 × 8
    mockQueries.getById = {
      template: {
        ...template,
        estimatedDurationMinutes: 25,
        exercises: template.exercises.map((row) =>
          row.section === 'main'
            ? { ...row, scaledSets: 2, scaledReps: '30s each side', targetWeight: undefined }
            : row
        ),
      },
    }
    const { getByTestId } = renderRoute()
    expect(getByTestId('workout-detail-lift-goblet_squat-value')).toHaveTextContent(
      '2 × 30s each side'
    )
    expect(getByTestId('workout-detail-meta')).toHaveTextContent(/^25 min/)
  })

  it('opens a lift in a sheet over the detail and closes it', () => {
    const { getByTestId, getByText, queryByTestId, queryByText } = renderRoute()
    fireEvent.press(getByText('Goblet Squat'))
    expect(getByTestId('workout-detail-lift-sheet-sheet-title')).toHaveTextContent('Goblet Squat')
    expect(getByTestId('workout-detail-lift-sheet-prescription-value')).toHaveTextContent(
      '4 sets of 8 reps at 35 lb'
    )
    expect(getByText('Rest 1:00')).toBeTruthy()
    expect(queryByText(/of 1RM/)).toBeNull()
    expect(getByText('Brace first.')).toBeTruthy()
    // No demo card and no start control in the sheet
    expect(queryByTestId('workout-detail-lift-sheet-demo')).toBeNull()
    expect(queryByTestId('exercise-detail-primary')).toBeNull()

    fireEvent.press(getByTestId('workout-detail-lift-sheet-close'))
    expect(queryByTestId('workout-detail-lift-sheet-prescription-value')).toBeNull()
    expect(getByTestId('workout-detail-title')).toHaveTextContent('Lower Body Foundation')
    expect(mockBack).not.toHaveBeenCalled()
  })

  it('reads each lift row\'s sets and reps in words, never "4 times 8" (#343)', () => {
    const { getByRole } = renderRoute()
    expect(getByRole('button', { name: 'Goblet Squat, 4 sets of 8 reps, 35 lb' })).toBeTruthy()
  })

  it("passes the real exercise's slug to the lift sheet's form demo (#343)", () => {
    mockQueries.getWorkoutWithScaling = {
      ...template,
      exercises: template.exercises.map((row) =>
        row.exerciseId === 'goblet_squat'
          ? { ...row, exercise: { ...row.exercise, slug: 'goblet_squat' } }
          : row
      ),
    }
    mockDemoSlugs.length = 0
    const { getByText, getByTestId } = renderRoute()
    fireEvent.press(getByText('Goblet Squat'))
    // Jest has no WebGPU, so the card stays out; the slug reaches the sheet's demo card
    const sheet = getByTestId('workout-detail-lift-sheet-sheet-title')
    expect(sheet).toHaveTextContent('Goblet Squat')
    expect(mockDemoSlugs).toContain('goblet_squat')
  })

  it('never starts from a lift row; Start Workout is the one control that starts', async () => {
    const { getByTestId, getByText, getAllByText } = renderRoute()
    await act(async () => {
      fireEvent.press(getByText('Romanian Deadlift'))
    })
    expect(mockStart).not.toHaveBeenCalled()
    expect(mockPush).not.toHaveBeenCalled()
    // The sheet reads the lift; the only start control is Start Workout beneath it
    expect(
      getAllByText(/^Start/, { includeHiddenElements: true }).map((node) => node.props.children)
    ).toEqual(['Start Workout'])
    fireEvent.press(getByTestId('workout-detail-lift-sheet-close'))
    await act(async () => {
      fireEvent.press(getByTestId('workout-detail-primary'))
    })
    expect(mockStart).toHaveBeenCalledWith({
      ...athleteDayOf(new Date()),
      templateId: 'template_1',
      exerciseOrder: undefined,
    })
  })

  it('opens the warm-up in a sheet from its row', () => {
    const { getByTestId, queryByText } = renderRoute()
    expect(queryByText('Cat-Cow')).toBeNull()
    fireEvent.press(getByTestId('workout-detail-warmup'))
    expect(getByTestId('workout-detail-warmup-sheet-step-cat_cow')).toHaveTextContent(
      'Cat-Cow3 × 10'
    )
    fireEvent.press(getByTestId('workout-detail-warmup-sheet-close'))
    expect(queryByText('Cat-Cow')).toBeNull()
  })

  it('opens with the warm-up sheet up when Today sent the athlete to the warm-up', () => {
    mockParams = { id: 'template_1', sheet: 'warmup' }
    const { getByTestId } = renderRoute()
    expect(getByTestId('workout-detail-warmup-sheet-step-cat_cow')).toHaveTextContent(
      'Cat-Cow3 × 10'
    )
  })

  it('reviews a completed workout from the lifts the server lists, and can be done again', async () => {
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
    // What the backend sends every athlete who trains at a gym: redo still starts in one tap
    mockQueries.getWorkoutWithScaling = { ...template, equipmentSetup: { mode: 'gym', gear: [] } }
    const { getByTestId, getByText, queryByText } = renderRoute()

    expect(getByTestId('workout-review-context')).toHaveTextContent('Wed, Nov 25 · Done')
    expect(getByText('41 min · 4 sets logged')).toBeTruthy()
    expect(getByText('35 lb × 8, 8, 8, 8 · RPE 7')).toBeTruthy()
    expect(queryByText('4/4 sets')).toBeNull()
    expect(getByText('Skipped')).toBeTruthy()
    expect(queryByText('Cat-Cow')).toBeNull()

    await act(async () => {
      fireEvent.press(getByTestId('workout-review-again'))
    })
    expect(mockStart).toHaveBeenCalledTimes(1)
    // A redo doesn't touch Today's focus
    expect(mockSetFocus).not.toHaveBeenCalled()
    expect(track.mock.calls).toEqual([
      [
        'workout_opened',
        {
          phase: 'GPP',
          week: 2,
          day: 1,
          intensity: 'Moderate',
          is_redo: true,
          has_custom_order: false,
        },
      ],
    ])
  })

  it('opens a done workout as its review again after leaving the redo preview', async () => {
    mockQueries.getSessionForTemplate = { status: 'completed' }
    mockQueries.getLastCompletedSessionForTemplate = {
      _id: 'session_1',
      completedAt: new Date(2026, 10, 25, 18).getTime(),
      totalDurationSeconds: 41 * 60,
      exercises: [],
    }
    mockQueries.getWorkoutWithScaling = { ...template, equipmentSetup: { mode: 'home', gear: [] } }
    const view = renderRoute()
    await act(async () => {
      fireEvent.press(view.getByTestId('workout-review-again'))
    })
    expect(view.queryByTestId('workout-review-again')).toBeNull()
    expect(view.getByTestId('workout-detail-primary')).toBeTruthy()
    fireEvent.press(view.getByTestId('workout-detail-reorder'))
    fireEvent(view.getAllByTestId(/workout-detail-lift-.*-grip$/)[0], 'accessibilityAction', {
      nativeEvent: { actionName: 'increment' },
    })
    for (const focused of [false, true]) {
      mockFocused = focused
      view.rerender(<WorkoutDetailRoute />)
    }
    expect(view.getByTestId('workout-review-again')).toBeTruthy()
    // Do again opens a new preview, without the order dragged in the last one
    const again = () =>
      act(async () => {
        fireEvent.press(view.getByTestId('workout-review-again'))
      })
    const start = () =>
      act(async () => {
        fireEvent.press(view.getByTestId('workout-detail-primary'))
      })
    await again()
    await start()
    expect(mockStart.mock.lastCall![0].exerciseOrder).toBeUndefined()
    // One dragged in this preview counts
    fireEvent.press(view.getByTestId('workout-detail-reorder'))
    fireEvent(view.getAllByTestId(/workout-detail-lift-.*-grip$/)[0], 'accessibilityAction', {
      nativeEvent: { actionName: 'increment' },
    })
    await start()
    expect(mockStart.mock.lastCall![0].exerciseOrder).toEqual([2, 1])
    for (const focused of [false, true]) {
      mockFocused = focused
      view.rerender(<WorkoutDetailRoute />)
    }
    // At a gym Do again starts at once: not in an order left behind in the preview
    mockQueries.getWorkoutWithScaling = { ...template, equipmentSetup: { mode: 'gym', gear: [] } }
    view.rerender(<WorkoutDetailRoute />)
    await again()
    expect(mockStart.mock.lastCall![0].exerciseOrder).toBeUndefined()
  })

  it('can be read but not done again when it is above the level the athlete is on now', () => {
    mockQueries.getSessionForTemplate = { status: 'completed' }
    mockQueries.getLastCompletedSessionForTemplate = {
      _id: 'session_1',
      completedAt: new Date(2026, 10, 25, 18).getTime(),
      totalDurationSeconds: 41 * 60,
      exercises: [],
    }
    mockQueries.getWorkoutWithScaling = { ...template, aboveLevel: true }
    const { getByTestId, queryByTestId } = renderRoute()
    expect(getByTestId('workout-review-context')).toHaveTextContent('Wed, Nov 25 · Done')
    expect(queryByTestId('workout-review-again')).toBeNull()
  })

  it('offers no Start for an unfinished workout above the level, and says why (regression)', () => {
    // Dropped, then opened from History after a move to an easier level
    mockQueries.getSessionForTemplate = { status: 'abandoned' }
    mockQueries.getWorkoutWithScaling = {
      ...template,
      aboveLevel: true,
      equipmentSetup: { mode: 'gym', gear: [] },
    }
    const { getByTestId, queryByTestId } = renderRoute()
    expect(queryByTestId('workout-detail-primary')).toBeNull()
    expect(queryByTestId('workout-detail-reorder')).toBeNull()
    expect(queryByTestId('workout-equipment-home')).toBeNull()
    expect(getByTestId('workout-detail-notice')).toHaveTextContent(ABOVE_LEVEL_MESSAGE)
  })

  it('still resumes a paused workout above the level, as the server allows', async () => {
    mockQueries.getSessionForTemplate = { _id: 'session_1', status: 'in_progress' }
    mockQueries.getWorkoutWithScaling = { ...template, aboveLevel: true }
    const { getByTestId, queryByTestId } = renderRoute()
    expect(queryByTestId('workout-detail-notice')).toBeNull()
    expect(getByTestId('workout-detail-primary')).toHaveTextContent('Resume Workout')
    await act(async () => {
      fireEvent.press(getByTestId('workout-detail-primary'))
    })
    expect(mockStart).toHaveBeenCalledTimes(1)
  })

  it("lists every lift the server classified, not the template's positions now (regression)", () => {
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
    const { getByText, getAllByLabelText, queryByText } = renderRoute()
    expect(getByText('Goblet Squat')).toBeTruthy()
    expect(getByText('Romanian Deadlift')).toBeTruthy()
    expect(getByText('90/90 Hip Stretch')).toBeTruthy()
    // Each lift's own allocated sets are all logged: Done, nothing fell short
    expect(getAllByLabelText(/, Done, Plan /)).toHaveLength(2)
    expect(queryByText(/ of \d+ sets/)).toBeNull()
    expect(getByText('Skipped')).toBeTruthy()
    expect(queryByText('Cat-Cow')).toBeNull()
  })

  it('offers the check-in when it gates the phase, and no Start', () => {
    mockQueries.getUnlockedPhases = { phases: [] }
    mockQueries.getReassessmentStatus = { reassessmentPending: true }
    const { getByTestId, getByText, queryByTestId } = renderRoute()
    expect(getByText('Complete your reassessment to unlock Build workouts')).toBeTruthy()
    expect(queryByTestId('workout-detail-primary')).toBeNull()
    fireEvent.press(getByTestId('workout-detail-notice-action'))
    expect(mockPush).toHaveBeenCalledWith('/(reassessment)/celebration')
  })

  it('says so when the workout does not exist', () => {
    mockQueries.getWorkoutWithScaling = null
    // useQuery returns null for a missing template; undefined would be loading
    const { getByText } = renderRoute()
    expect(getByText('Workout not found')).toBeTruthy()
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
    ])('returns to the screen the workout was opened from (%s)', (from, route) => {
      mockParams = { id: 'template_1', from }
      renderRoute()
      expect(back.press()).toBe(true)
      expect(mockNavigate).toHaveBeenCalledTimes(1)
      expect(mockNavigate).toHaveBeenCalledWith(route)
    })

    it('closes an open lift first, then leaves', () => {
      const { getByTestId, queryByTestId } = renderRoute()
      fireEvent.press(getByTestId('workout-detail-lift-goblet_squat'))
      expect(back.press()).toBe(true)
      expect(queryByTestId('workout-detail-lift-sheet-prescription-value')).toBeNull()
      expect(mockNavigate).not.toHaveBeenCalled()

      expect(back.press()).toBe(true)
      expect(mockNavigate).toHaveBeenCalledWith('/(athlete)')
    })

    it('closes the warm-up it arrived with first, then leaves', () => {
      mockParams = { id: 'template_1', sheet: 'warmup' }
      const { queryByTestId } = renderRoute()
      expect(back.press()).toBe(true)
      expect(queryByTestId('workout-detail-warmup-sheet-step-cat_cow')).toBeNull()
      expect(mockNavigate).not.toHaveBeenCalled()

      expect(back.press()).toBe(true)
      expect(mockNavigate).toHaveBeenCalledWith('/(athlete)')
    })

    it("doesn't open the workout when the athlete left before it started, and pauses it", async () => {
      let started!: (result: { sessionId: string; isExisting: boolean }) => void
      mockStart.mockReturnValueOnce(new Promise((resolve) => (started = resolve)))
      mockParams = { id: 'template_1', from: 'program' }
      const { getByTestId, rerender } = renderRoute()
      await act(async () => {
        fireEvent.press(getByTestId('workout-detail-primary'))
      })
      expect(back.press()).toBe(true)
      expect(mockNavigate).toHaveBeenCalledWith('/(athlete)/program')
      mockFocused = false
      rerender(<WorkoutDetailRoute />)

      await act(async () => started({ sessionId: 'session_9', isExisting: false }))
      expect(mockPush).not.toHaveBeenCalled()
      expect(mockPause.mock.calls).toEqual([[{ sessionId: 'session_9' }]])

      // Back on the workout, it starts as usual
      mockFocused = true
      rerender(<WorkoutDetailRoute />)
      await act(async () => {
        fireEvent.press(getByTestId('workout-detail-primary'))
      })
      expect(mockPush).toHaveBeenCalledTimes(1)
      expect(mockPause).toHaveBeenCalledTimes(1)
    })

    it("doesn't open the workout when the screen closed before it started", async () => {
      let started!: (result: { sessionId: string; isExisting: boolean }) => void
      mockStart.mockReturnValueOnce(new Promise((resolve) => (started = resolve)))
      const { getByTestId, unmount } = renderRoute()
      await act(async () => {
        fireEvent.press(getByTestId('workout-detail-primary'))
      })
      unmount()
      await act(async () => started({ sessionId: 'session_9', isExisting: false }))
      expect(mockPush).not.toHaveBeenCalled()
      expect(mockPause.mock.calls).toEqual([[{ sessionId: 'session_9' }]])
    })

    it('leaves Back to the next screen once this one loses focus', () => {
      const { rerender } = renderRoute()
      mockFocused = false
      rerender(<WorkoutDetailRoute />)
      expect(back.press()).toBe(false)
      expect(mockNavigate).not.toHaveBeenCalled()
    })
  })
})
