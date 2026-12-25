import React from 'react'
import { act, render } from '@testing-library/react-native'
import { AppState } from 'react-native'
import { TamaguiProvider } from 'tamagui'
import { FeedbackOpener } from '../../components/feedback/opener'
import { TourContext } from '../../components/tour/targets'
import config from '../../tamagui.config'
import { pictureLayers } from '../../jest/pictureLayers'
import { analytics } from '../../lib/analytics'
import { OfflineLineContext } from '../../hooks/useOffline'
import { SLOW_SAVE_MS } from '../../hooks/useSlow'
import { trackSessionEnding } from '../../lib/endingSessions'
import { trackCheckIn } from '../../lib/pendingCheckIn'
import {
  DISCARD_FAILED,
  STILL_DISCARDING,
  STILL_FINISHING_TODAY,
  STILL_SAVING_CHECK_IN_TODAY,
  STILL_STARTING,
} from '../../lib/saveMessages'

// A two-week phase: the athlete is in week 2, which looks up template week 4
const programState: Record<string, unknown> = {
  phase: 'GPP',
  week: 2,
  day: 1,
  weeksPerPhase: 2,
  sportName: 'Basketball',
  categoryShortName: 'Power',
}
const todayWorkout = {
  _id: 'template_1',
  name: 'Upper Push/Pull',
  phase: 'GPP',
  week: 4,
  day: 1,
  estimatedDurationMinutes: 35,
  exercises: [
    {
      exerciseId: 'warm',
      sets: 1,
      reps: '60s',
      orderIndex: 0,
      section: 'warmup',
      exercise: { slug: 'foam_roll_quads', name: 'Foam Roll' },
    },
    {
      exerciseId: 'bench',
      sets: 4,
      reps: '6',
      orderIndex: 1,
      section: 'main',
      exercise: { name: 'Bench Press' },
    },
    {
      exerciseId: 'row',
      sets: 3,
      reps: '10',
      orderIndex: 2,
      section: 'main',
      exercise: { name: 'Dumbbell Row' },
    },
  ],
}

// Sat Nov 14, 2026: today's workout; Mon Nov 16: the next one.
const mockCalendar = {
  calendarData: {
    '2026-11-14': {
      workouts: [
        {
          templateId: 'template_1',
          name: 'Upper Push/Pull',
          phase: 'GPP',
          week: 2,
          day: 1,
          exerciseCount: 2,
          estimatedDurationMinutes: 35,
          isCompleted: false,
        },
      ],
    },
    '2026-11-16': {
      workouts: [
        {
          templateId: 'template_2',
          name: 'Lower Body Foundation',
          phase: 'GPP',
          week: 2,
          day: 2,
          exerciseCount: 5,
          estimatedDurationMinutes: 45,
          isCompleted: false,
        },
      ],
    },
  },
}
let mockWorkoutLoading = false
// What the server says: the workout is finished, or nothing is due (a rest day)
let mockDone = false
let mockRestDay = false
let mockHome = false
let mockPlannedOrder: number[] | undefined
// The workout as the athlete changed it, as the server saved it
let mockEdited: Record<string, unknown> | undefined
// The copy today's workout is
const MOCK_SLOT = { phase: 'GPP', week: 2, day: 1 }
let mockSlot = MOCK_SLOT
// The answer with that copy's own sets is still on its way
let mockSlotDoseLoading = false
const mockSessionArgs = jest.fn()
let mockReassessment: any = null
// The calendar (with the unlocked phases) and today's session; undefined while loading
let mockCalendarValue: any = mockCalendar
let mockSessionForTemplate: any = null

let mockCurrentSession: any = null
let mockPausedDose: any = null
// The session as getById returns it, when its records differ from getCurrentSession's
let mockPausedRecords: any = null
let mockScheme: 'chalkboard' | 'whiteboard' = 'whiteboard'
const mockAbandon = jest.fn().mockResolvedValue({ success: true })
const mockPauseAbandoned = jest.fn().mockResolvedValue({ paused: true })
const mockStart = jest.fn()
const mockPush = jest.fn()

jest.mock('convex/react', () => ({
  useConvex: () => ({ query: jest.fn() }),
  useQuery: (name: string, args: unknown) => {
    if (name === 'getSessionForTemplate') mockSessionArgs(args)
    return {
      getCurrentProgramState: programState,
      getTodayWorkout:
        mockWorkoutLoading || (mockSlotDoseLoading && (args as { namesSlot?: boolean }).namesSlot)
          ? undefined
          : mockRestDay
            ? null
            : {
                ...todayWorkout,
                done: mockDone,
                ...(mockHome && { equipmentSetup: { mode: 'home', gear: [] } }),
                slot: mockSlot,
                plannedOrder: mockPlannedOrder,
                edited: mockEdited,
              },
      getReassessmentStatus: mockReassessment,
      getFullProgramCalendar: mockCalendarValue,
      getCurrentSession: mockCurrentSession,
      getSessionForTemplate: mockSessionForTemplate,
      // The paused session's own dose, as Execute reads it
      getById: mockCurrentSession
        ? {
            ...mockCurrentSession,
            ...(mockPausedRecords ? { exercises: mockPausedRecords } : null),
            template: mockPausedDose ?? {
              ...todayWorkout,
              _id: mockCurrentSession.templateId,
              name: mockCurrentSession.templateSnapshot?.name,
            },
          }
        : undefined,
    }[name]
  },
  useMutation: (name: string) =>
    name === 'abandonSession'
      ? mockAbandon
      : name === 'startSession'
        ? mockStart
        : name === 'pauseAbandonedSession'
          ? mockPauseAbandoned
          : jest.fn(),
}))

jest.mock('../../convex/_generated/api', () => ({
  api: {
    streak: { setHold: 'setHold', answerAway: 'answerAway' },
    userPrograms: {
      getCurrentProgramState: 'getCurrentProgramState',
      getReassessmentStatus: 'getReassessmentStatus',
    },
    workoutCalendar: { getFullProgramCalendar: 'getFullProgramCalendar' },
    scheduleOverrides: { getTodayWorkout: 'getTodayWorkout', setTodayFocus: 'setTodayFocus' },
    gppWorkoutSessions: {
      getCurrentSession: 'getCurrentSession',
      getById: 'getById',
      getSessionForTemplate: 'getSessionForTemplate',
      startSession: 'startSession',
      abandonSession: 'abandonSession',
      pauseAbandonedSession: 'pauseAbandonedSession',
    },
  },
}))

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
const mockNavigate = jest.fn()
const mockReplace = jest.fn()
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush, navigate: mockNavigate, replace: mockReplace }),
  useIsFocused: () => true,
}))
jest.mock('react-native-reanimated', () => jest.requireActual('../../jest/reanimatedMock'))
jest.mock('../../hooks/useReducedMotion', () => ({ useReducedMotion: () => false }))
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
}))
let mockAccount: 'loading' | 'failed' | 'ready' = 'ready'
let mockGender: string | undefined
jest.mock('../../hooks/useAuth', () => ({
  useAuth: () => ({
    user:
      mockAccount === 'ready' ? { _id: 'user_1', name: 'Test Athlete', gender: mockGender } : null,
    isLoading: mockAccount === 'loading',
  }),
}))
jest.mock('../../components/SignOutButton', () => ({ SignOutButton: () => null }))
jest.mock('../../hooks/useSportScheme', () => ({ useSportScheme: () => mockScheme }))
type MockPromptOptions = { enabled: boolean; isFocused?: boolean; suppressPrompts?: boolean }
let mockRatingSheetOpen = false
const mockSetRatingSheetOpen = jest.fn()
const mockDismissRatingPrompt = jest.fn()
const mockUseFeedbackPrompts = jest.fn((_options: MockPromptOptions) => ({
  ratingSheetOpen: mockRatingSheetOpen,
  setRatingSheetOpen: mockSetRatingSheetOpen,
  handleDismissRatingPrompt: mockDismissRatingPrompt,
}))
jest.mock('../../hooks/useFeedbackPrompts', () => ({
  useFeedbackPrompts: (options: MockPromptOptions) => mockUseFeedbackPrompts(options),
}))
const mockRatingSheet = jest.fn((_props: Record<string, unknown>) => null)
const mockStreakPicture = jest.fn((_props: Record<string, unknown>) => null)
jest.mock('../../components/streak/StreakPicture', () => ({
  StreakPicture: (props: Record<string, unknown>) => mockStreakPicture(props),
}))
jest.mock('../../lib/streakGrownStorage', () => {
  const kept = new Map<string, string>()
  return {
    streakGrownStore: jest.requireActual('../../lib/streakGrown').createStreakGrownStore({
      getItem: (key: string) => kept.get(key) ?? null,
      setItem: (key: string, value: string) => kept.set(key, value),
    }),
  }
})
jest.mock('../../components/feedback', () => ({
  ...jest.requireActual('../../components/feedback'),
  RatingPromptSheet: (props: Record<string, unknown>) => mockRatingSheet(props),
}))

import { fireEvent, within } from '@testing-library/react-native'
import AthleteDashboard from '../(athlete)/index'
import { SPORT_SCHEMES, paint, paintedColors, sportPaint } from '../../jest/sportPaint'
import { draftOf } from '../../lib/keptDrafts'
import { keptDrafts } from '../../lib/keptDraftsStorage'
import { athleteDayOf } from '../../lib/trainingScreens'
import { planDraft } from '../../lib/workoutDraft'
import { GYM_SETUP } from '../../lib/trainingEquipment'

const AllTheProviders = ({ children }: { children: React.ReactNode }) => (
  <TamaguiProvider config={config}>{children}</TamaguiProvider>
)

describe('Today route', () => {
  let track: jest.SpiedFunction<typeof analytics.track>
  beforeEach(() => {
    jest.clearAllMocks()
    track = jest.spyOn(analytics, 'track')
    mockHome = false
    mockDone = false
    mockRestDay = false
    mockSlot = MOCK_SLOT
    mockPlannedOrder = undefined
    mockEdited = undefined
    mockStorage.clear()
    mockSlotDoseLoading = false
    mockAccount = 'ready'
    mockCalendarValue = mockCalendar
    mockSessionForTemplate = null
    mockReassessment = null
  })
  afterEach(() => {
    track.mockRestore()
  })

  it('offers reporting only after account loading fails', () => {
    const open = jest.fn()
    const route = () => (
      <FeedbackOpener.Provider value={{ current: 'today', isOpen: false, open }}>
        <AthleteDashboard />
      </FeedbackOpener.Provider>
    )
    mockAccount = 'loading'
    const { getByText, getByTestId, queryByRole, getByRole, rerender } = render(route(), {
      wrapper: AllTheProviders,
    })
    expect(getByTestId('today-loading')).toBeTruthy()
    expect(queryByRole('button', { name: /report/i })).toBeNull()
    mockAccount = 'failed'
    rerender(route())
    expect(getByText('Your account didn’t load.')).toBeTruthy()
    fireEvent.press(getByText('Try again'))
    expect(mockReplace).toHaveBeenCalledWith('/')
    fireEvent.press(getByRole('button', { name: /report/i }))
    expect(open).toHaveBeenCalledWith({ screen: 'today', control: 'screen' })
  })

  it('offers setup from Today when the program has lost its intake', () => {
    programState.hasLinkedIntake = false
    try {
      const { getByText, queryByTestId } = render(<AthleteDashboard />, {
        wrapper: AllTheProviders,
      })
      expect(queryByTestId('today-workout-card')).toBeNull()
      fireEvent.press(getByText('Get Started'))
      expect(mockReplace).toHaveBeenCalledWith('/')
    } finally {
      delete programState.hasLinkedIntake
    }
  })

  it('renders the redesigned Today screen with the workout, its counts, and Up next', () => {
    jest.useFakeTimers({ now: new Date(2026, 10, 14, 9, 0, 0) })
    try {
      const { getByTestId, getByText, queryByText } = render(<AthleteDashboard />, {
        wrapper: AllTheProviders,
      })
      expect(getByTestId('today-heading')).toBeTruthy()
      expect(getByTestId('today-workout-card')).toBeTruthy()
      expect(getByTestId('today-workout-name')).toHaveTextContent('Upper Push/Pull')
      // Program has the plan week; Today has the date alone.
      expect(queryByText(/week 2/i)).toBeNull()
      expect(getByTestId('today-minutes')).toHaveTextContent('35')
      expect(getByTestId('today-exercises')).toHaveTextContent('2')
      // The board lists no lifts; the ticker names the first, the rest are one tap away on the title row
      expect(getByTestId('today-ticker')).toHaveTextContent('Bench Press first')
      expect(getByText('Tip-off')).toBeTruthy()
      expect(queryByText('Dumbbell Row')).toBeNull()
      expect(queryByText('4 × 6')).toBeNull()
      expect(queryByText('Foam Roll')).toBeNull()
      expect(getByTestId('today-up-next')).toBeTruthy()
      expect(getByText('Lower Body Foundation')).toBeTruthy()
      expect(queryByText(/GPP|SPP|SSP/)).toBeNull()
    } finally {
      jest.useRealTimers()
    }
  })

  it('opens the workout detail from the title row and Up next, not from Start Workout', () => {
    jest.useFakeTimers({ now: new Date(2026, 10, 14, 9, 0, 0) })
    try {
      const { getByRole } = render(<AthleteDashboard />, { wrapper: AllTheProviders })
      fireEvent.press(getByRole('button', { name: /^Upper Push\/Pull\. Open workout\.$/ }))
      expect(mockPush).toHaveBeenCalledWith('/(athlete)/workout/template_1?slot=GPP-2-1')
      fireEvent.press(getByRole('button', { name: /Up next: Monday 16/ }))
      expect(mockPush).toHaveBeenCalledWith('/(athlete)/workout/template_2?slot=GPP-2-2')
      expect(mockStart).not.toHaveBeenCalled()
    } finally {
      jest.useRealTimers()
    }
  })

  it('opens the preview before starting a Home workout with potential gaps', () => {
    mockHome = true
    const { getByTestId } = render(<AthleteDashboard />, { wrapper: AllTheProviders })
    fireEvent.press(getByTestId('today-primary'))
    expect(mockPush).toHaveBeenCalledWith('/(athlete)/workout/template_1?slot=GPP-2-1')
    expect(mockStart).not.toHaveBeenCalled()
  })

  it('starts in the planned order, not the one a discarded try left', async () => {
    mockStart.mockResolvedValueOnce({ sessionId: 'session_9', isExisting: false })
    mockPlannedOrder = [2, 1]
    mockSessionForTemplate = { status: 'abandoned', exerciseOrder: [1, 2] }
    const { getByTestId } = render(<AthleteDashboard />, { wrapper: AllTheProviders })
    await act(async () => {
      fireEvent.press(getByTestId('today-primary'))
    })
    expect(mockStart.mock.lastCall![0].exerciseOrder).toEqual([2, 1])
  })

  it('starts the workout as the athlete changed it', async () => {
    mockEdited = { draft: { ...planDraft(GYM_SETUP), order: ['b', 'a'] }, shown: [], planKey: 'p' }
    mockPlannedOrder = [2, 1]
    mockStart.mockResolvedValueOnce({ sessionId: 'session_9', isExisting: false })
    const { getByTestId } = render(<AthleteDashboard />, { wrapper: AllTheProviders })
    await act(async () => {
      fireEvent.press(getByTestId('today-primary'))
    })
    const sent = mockStart.mock.lastCall![0]
    expect(sent.edited).toEqual({ ...mockEdited, device: 'this-phone' })
    // The changed workout has its order in it
    expect(sent.exerciseOrder).toBeUndefined()
  })

  it('opens the workout instead when a change on this phone never reached the server', async () => {
    await keptDrafts.keep(draftOf('user_1', 'template_1', MOCK_SLOT as never), {
      draft: planDraft(GYM_SETUP),
      planKey: 'p',
      version: 0,
    })
    const { getByTestId } = render(<AthleteDashboard />, { wrapper: AllTheProviders })
    await act(async () => {
      fireEvent.press(getByTestId('today-primary'))
    })
    expect(mockStart).not.toHaveBeenCalled()
    expect(mockPush).toHaveBeenCalledWith('/(athlete)/workout/template_1?slot=GPP-2-1')
  })

  it('starts the workout from Start Workout and lands in execution', async () => {
    mockStart.mockResolvedValueOnce({ sessionId: 'session_9', isExisting: false })
    const { getByTestId } = render(<AthleteDashboard />, { wrapper: AllTheProviders })
    await act(async () => {
      fireEvent.press(getByTestId('today-primary'))
    })
    // The template's own order: no exerciseOrder, and Today is already its focus
    expect(mockStart).toHaveBeenCalledWith({
      ...athleteDayOf(new Date()),
      templateId: 'template_1',
      slot: MOCK_SLOT,
      exerciseOrder: undefined,
    })
    expect(mockPush).toHaveBeenCalledTimes(1)
    expect(track.mock.calls).toEqual([
      [
        'workout_opened',
        {
          phase: 'GPP',
          week: 4,
          day: 1,
          intensity: 'Moderate',
          is_redo: false,
          has_custom_order: false,
        },
      ],
    ])
    expect(track.mock.invocationCallOrder[0]).toBeLessThan(mockPush.mock.invocationCallOrder[0])
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/(athlete)/workout/execute/[id]',
      // A direct start: Execute's Back goes to Today, not back() into an empty stack
      params: { id: 'session_9', entry: 'direct' },
    })
  })

  it("names the week's copy when the server does: the session it reads, the detail and Start", async () => {
    mockSlot = { phase: 'GPP', week: 3, day: 1 }
    mockStart.mockResolvedValueOnce({ sessionId: 'session_9', isExisting: false, slot: mockSlot })
    const { getByTestId, getByRole } = render(<AthleteDashboard />, { wrapper: AllTheProviders })
    expect(mockSessionArgs).toHaveBeenLastCalledWith({ templateId: 'template_1', slot: mockSlot })
    fireEvent.press(getByRole('button', { name: /^Upper Push\/Pull\. Open workout\.$/ }))
    expect(mockPush).toHaveBeenCalledWith('/(athlete)/workout/template_1?slot=GPP-3-1')
    await act(async () => {
      fireEvent.press(getByTestId('today-primary'))
    })
    expect(mockStart).toHaveBeenCalledWith(expect.objectContaining({ slot: mockSlot }))
  })

  it("shows no sets and no Start until the week's copy has its own", () => {
    mockSlot = { phase: 'GPP', week: 3, day: 1 }
    mockSlotDoseLoading = true
    const { queryByTestId, rerender } = render(<AthleteDashboard />, { wrapper: AllTheProviders })
    expect(queryByTestId('today-workout-card')).toBeNull()
    expect(queryByTestId('today-primary')).toBeNull()
    mockSlotDoseLoading = false
    rerender(<AthleteDashboard />)
    expect(queryByTestId('today-primary')).toHaveTextContent('Start Workout')
  })

  it('opens Execute without counting a new workout if Convex finds an existing session', async () => {
    mockStart.mockResolvedValueOnce({ sessionId: 'session_9', isExisting: true })
    const { getByTestId } = render(<AthleteDashboard />, { wrapper: AllTheProviders })
    await act(async () => {
      fireEvent.press(getByTestId('today-primary'))
    })
    expect(mockPush).toHaveBeenCalledTimes(1)
    expect(track).not.toHaveBeenCalled()
  })

  describe("while today's session or the calendar is loading", () => {
    it('shows no board before the calendar says whether there is a streak on it', () => {
      mockCalendarValue = undefined
      const { getByTestId, queryByTestId } = render(<AthleteDashboard />, {
        wrapper: AllTheProviders,
      })
      expect(getByTestId('today-loading')).toBeTruthy()
      expect(queryByTestId('today-workout-card')).toBeNull()
    })

    it('holds Start Workout until the session for the template has loaded', async () => {
      mockSessionForTemplate = undefined
      const { getByTestId } = render(<AthleteDashboard />, { wrapper: AllTheProviders })
      const primary = getByTestId('today-primary')
      expect(primary).toHaveTextContent('Start Workout')
      expect(primary.props.accessibilityState).toMatchObject({ disabled: true })
      await act(async () => {
        fireEvent.press(primary)
      })
      expect(mockStart).not.toHaveBeenCalled()
      expect(mockPush).not.toHaveBeenCalled()
    })

    it('never shows Start on a finished workout: not before its session or the calendar is in', async () => {
      mockDone = true
      mockSessionForTemplate = undefined
      mockCalendarValue = undefined
      const { getByTestId, queryByText, queryByTestId, rerender } = render(<AthleteDashboard />, {
        wrapper: AllTheProviders,
      })
      expect(queryByText('Start Workout')).toBeNull()
      expect(getByTestId('today-loading')).toBeTruthy()

      // The calendar has the streak: without it a finished day isn't known yet
      mockSessionForTemplate = { status: 'completed', totalDurationSeconds: 1800 }
      rerender(<AthleteDashboard />)
      expect(getByTestId('today-loading')).toBeTruthy()

      // A server without the streak: the board says what it took
      mockCalendarValue = mockCalendar
      rerender(<AthleteDashboard />)
      expect(queryByText('Start Workout')).toBeNull()
      expect(queryByTestId('today-loading')).toBeNull()
      expect(getByTestId('today-final-time')).toHaveTextContent('30:00')
      const primary = getByTestId('today-primary')
      expect(primary).toHaveTextContent('View Workout')
      await act(async () => {
        fireEvent.press(primary)
      })
      expect(mockStart).not.toHaveBeenCalled()
      expect(mockPush).toHaveBeenCalledWith('/(athlete)/workout/template_1?slot=GPP-2-1')
    })
  })

  describe('on a rest day', () => {
    beforeEach(() => {
      jest.useFakeTimers({ now: new Date(2026, 10, 14, 9, 0, 0) })
      mockRestDay = true
      // Sunday's workout is week 3's copy of one that week 2 has too
      const [workout] = mockCalendar.calendarData['2026-11-16'].workouts
      mockCalendarValue = {
        unlockedPhases: ['GPP'],
        calendarData: {
          '2026-11-15': { workouts: [{ ...workout, week: 3 }] },
          '2026-11-16': { workouts: [{ ...workout, week: 2 }] },
        },
      }
    })
    afterEach(() => jest.useRealTimers())

    it('names the next workout and opens that exact copy, with nothing to start here', () => {
      const { getByTestId, queryByTestId } = render(<AthleteDashboard />, {
        wrapper: AllTheProviders,
      })
      expect(getByTestId('today-workout-name')).toHaveTextContent('Rest day')
      expect(getByTestId('today-next-date')).toHaveTextContent('15')
      expect(queryByTestId('today-primary')).toBeNull()
      fireEvent.press(getByTestId('today-up-next'))
      expect(mockPush).toHaveBeenLastCalledWith('/(athlete)/workout/template_2?slot=GPP-3-2')
      fireEvent.press(getByTestId('today-up-next-2'))
      expect(mockPush).toHaveBeenLastCalledWith('/(athlete)/workout/template_2?slot=GPP-2-2')
      expect(mockSessionArgs).toHaveBeenLastCalledWith('skip')
    })

    it('waits for the calendar, so the board never shows without the next workout', () => {
      const calendar = mockCalendarValue
      mockCalendarValue = undefined
      const { getByTestId, queryByTestId, rerender } = render(<AthleteDashboard />, {
        wrapper: AllTheProviders,
      })
      expect(getByTestId('today-loading')).toBeTruthy()
      expect(queryByTestId('today-rest')).toBeNull()
      mockCalendarValue = calendar
      rerender(<AthleteDashboard />)
      expect(getByTestId('today-rest')).toBeTruthy()
    })

    it('after an early check-in, names the next phase and offers no check-in', () => {
      programState.phase = 'SPP'
      programState.week = 1
      mockReassessment = { reassessmentPending: false, pendingForPhase: null }
      const [workout] = mockCalendar.calendarData['2026-11-16'].workouts
      mockCalendarValue = {
        unlockedPhases: ['GPP', 'SPP'],
        calendarData: {
          '2026-11-12': { workouts: [{ ...workout, isCompleted: true }] },
          '2026-11-23': { workouts: [{ ...workout, name: 'Train One', phase: 'SPP', week: 1 }] },
        },
      }
      try {
        const { getByTestId, getByText, queryByTestId } = render(<AthleteDashboard />, {
          wrapper: AllTheProviders,
        })
        expect(getByTestId('today-rest')).toBeTruthy()
        expect(getByText('Train One')).toBeTruthy()
        // Nine days away: the month, since "Mon" alone would read as this Monday
        expect(getByText('Next · Nov')).toBeTruthy()
        expect(queryByTestId('today-check-in')).toBeNull()
      } finally {
        programState.phase = 'GPP'
        programState.week = 2
      }
    })
  })

  // The workout was finished, then started again from its detail and that redo
  // discarded: its latest session is the abandoned redo, but it is still done.
  it('keeps a done workout done after a discarded redo, and starts no redo', async () => {
    mockSessionForTemplate = { _id: 'session_redo', status: 'abandoned' }
    mockDone = true
    const { getByTestId, queryByText } = render(<AthleteDashboard />, { wrapper: AllTheProviders })
    const primary = getByTestId('today-primary')
    expect(primary).toHaveTextContent('View Workout')
    expect(queryByText('Start Workout')).toBeNull()
    await act(async () => {
      fireEvent.press(primary)
    })
    expect(mockStart).not.toHaveBeenCalled()
    expect(mockPush).toHaveBeenCalledWith('/(athlete)/workout/template_1?slot=GPP-2-1')
  })

  it('still offers Start when an abandoned attempt is all there is and the slot is open', async () => {
    mockSessionForTemplate = { _id: 'session_gone', status: 'abandoned' }
    mockStart.mockResolvedValueOnce({ sessionId: 'session_9', isExisting: false })
    const { getByTestId } = render(<AthleteDashboard />, { wrapper: AllTheProviders })
    expect(getByTestId('today-primary')).toHaveTextContent('Start Workout')
    await act(async () => {
      fireEvent.press(getByTestId('today-primary'))
    })
    expect(mockStart).toHaveBeenCalledWith({
      ...athleteDayOf(new Date()),
      templateId: 'template_1',
      slot: MOCK_SLOT,
      exerciseOrder: undefined,
    })
  })

  describe("when today's workout is in a locked phase", () => {
    const lockToSpp = () => {
      todayWorkout.phase = 'SPP'
      mockCalendarValue = { ...mockCalendar, unlockedPhases: ['GPP'] }
    }
    afterEach(() => {
      todayWorkout.phase = 'GPP'
    })

    it('reads only: the preview notice in place of Start Workout, and the button opens the workout', async () => {
      lockToSpp()
      const { getByTestId, queryByText } = render(<AthleteDashboard />, {
        wrapper: AllTheProviders,
      })
      expect(getByTestId('today-locked-text')).toHaveTextContent(
        /^Preview mode — complete .+ to unlock$/
      )
      expect(queryByText('Start Workout')).toBeNull()
      const primary = getByTestId('today-primary')
      expect(primary).toHaveTextContent('View Workout')
      await act(async () => {
        fireEvent.press(primary)
      })
      expect(mockStart).not.toHaveBeenCalled()
      expect(mockPush).toHaveBeenCalledWith('/(athlete)/workout/template_1?slot=GPP-2-1')
    })

    it('points to the check-in when a reassessment unlocks it', () => {
      lockToSpp()
      mockReassessment = { reassessmentPending: true, pendingForPhase: 'GPP' }
      const { getByTestId } = render(<AthleteDashboard />, { wrapper: AllTheProviders })
      expect(getByTestId('today-locked-text')).toHaveTextContent(
        /^Complete your reassessment to unlock .+ workouts$/
      )
      fireEvent.press(getByTestId('today-locked-action'))
      expect(mockPush).toHaveBeenCalledWith('/(reassessment)/celebration')
      expect(mockStart).not.toHaveBeenCalled()
    })

    it('shows Start Workout for the same workout once its phase is unlocked', () => {
      todayWorkout.phase = 'SPP'
      mockCalendarValue = { ...mockCalendar, unlockedPhases: ['GPP', 'SPP'] }
      const { getByTestId, queryByTestId } = render(<AthleteDashboard />, {
        wrapper: AllTheProviders,
      })
      expect(getByTestId('today-primary')).toHaveTextContent('Start Workout')
      expect(queryByTestId('today-locked')).toBeNull()
    })
  })

  it('says so and stays on Today when the server refuses a locked phase', async () => {
    const alertSpy = jest.fn()
    const originalAlert = global.alert
    global.alert = alertSpy
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {})
    try {
      mockStart.mockRejectedValueOnce(
        new Error(
          '[CONVEX M(gppWorkoutSessions:startSession)] Uncaught Error: This phase is locked.'
        )
      )
      const { getByTestId } = render(<AthleteDashboard />, { wrapper: AllTheProviders })
      await act(async () => {
        fireEvent.press(getByTestId('today-primary'))
      })
      expect(alertSpy).toHaveBeenCalledWith('This phase is locked.')
      expect(mockPush).not.toHaveBeenCalled()
    } finally {
      global.alert = originalAlert
      errorSpy.mockRestore()
    }
  })

  it('shows Start Workout busy while it starts and ignores a second press', async () => {
    let finish: (value: { sessionId: string; isExisting: boolean }) => void = () => {}
    mockStart.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)))
    const { getByTestId } = render(<AthleteDashboard />, { wrapper: AllTheProviders })
    await act(async () => {
      fireEvent.press(getByTestId('today-primary'))
    })
    expect(getByTestId('today-primary').props.accessibilityState).toMatchObject({ busy: true })
    fireEvent.press(getByTestId('today-primary'))
    expect(mockStart).toHaveBeenCalledTimes(1)
    expect(track).not.toHaveBeenCalled()
    await act(async () => finish({ sessionId: 'session_9', isExisting: false }))
    expect(track).toHaveBeenCalledTimes(1)
    expect(mockPush).toHaveBeenCalledTimes(1)
  })

  it('says a slow start is still going, sends it once, and opens the workout when it lands', async () => {
    jest.useFakeTimers({ now: new Date(2026, 10, 14, 9, 0, 0) })
    try {
      let finish: (value: { sessionId: string; isExisting: boolean }) => void = () => {}
      mockStart.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)))
      const { getByTestId, queryByTestId } = render(<AthleteDashboard />, {
        wrapper: AllTheProviders,
      })
      // It looks for a change kept on the phone before it starts
      await act(async () => {
        fireEvent.press(getByTestId('today-primary'))
      })
      await act(async () => {
        jest.advanceTimersByTime(SLOW_SAVE_MS - 1)
      })
      expect(queryByTestId('today-start-slow')).toBeNull()
      await act(async () => {
        jest.advanceTimersByTime(1)
      })
      expect(getByTestId('today-start-slow')).toHaveTextContent(STILL_STARTING)
      fireEvent.press(getByTestId('today-primary'))
      expect(mockStart).toHaveBeenCalledTimes(1)
      await act(async () => finish({ sessionId: 'session_9', isExisting: false }))
      expect(mockPush).toHaveBeenCalledTimes(1)
      expect(queryByTestId('today-start-slow')).toBeNull()
    } finally {
      jest.useRealTimers()
    }
  })

  it('leaves a slow start to the offline line while that shows', async () => {
    jest.useFakeTimers({ now: new Date(2026, 10, 14, 9, 0, 0) })
    try {
      mockStart.mockImplementationOnce(() => new Promise(() => {}))
      const screen = (offline: boolean) => (
        <OfflineLineContext.Provider value={offline}>
          <AthleteDashboard />
        </OfflineLineContext.Provider>
      )
      const { getByTestId, queryByTestId, rerender } = render(screen(true), {
        wrapper: AllTheProviders,
      })
      // It looks for a change kept on the phone before it starts
      await act(async () => {
        fireEvent.press(getByTestId('today-primary'))
      })
      await act(async () => {
        jest.advanceTimersByTime(SLOW_SAVE_MS)
      })
      expect(queryByTestId('today-start-slow')).toBeNull()
      rerender(screen(false))
      expect(getByTestId('today-start-slow')).toHaveTextContent(STILL_STARTING)
    } finally {
      jest.useRealTimers()
    }
  })

  it('warns and stays on Today when the workout fails to start', async () => {
    const alertSpy = jest.fn()
    const originalAlert = global.alert
    global.alert = alertSpy
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {})
    try {
      mockStart.mockRejectedValueOnce(new Error('network'))
      const { getByTestId } = render(<AthleteDashboard />, { wrapper: AllTheProviders })
      await act(async () => {
        fireEvent.press(getByTestId('today-primary'))
      })
      expect(alertSpy).toHaveBeenCalledWith(
        'Couldn’t start your workout. Check your connection and try again.'
      )
      expect(track).not.toHaveBeenCalled()
      expect(mockPush).not.toHaveBeenCalled()
      expect(getByTestId('today-primary').props.accessibilityState).toMatchObject({ busy: false })
    } finally {
      global.alert = originalAlert
      errorSpy.mockRestore()
    }
  })

  it('opens the warm-up sheet over Today from the warm-up row, without navigating', () => {
    jest.useFakeTimers({ now: new Date(2026, 10, 14, 9, 0, 0) })
    mockGender = 'female'
    try {
      const { getByTestId, getByText, queryByText } = render(<AthleteDashboard />, {
        wrapper: AllTheProviders,
      })
      const row = getByTestId('today-warmup')
      expect(row).toHaveTextContent(/Warm-up.*1 exercise/)
      expect(queryByText('Foam Roll')).toBeNull()
      fireEvent.press(row)
      expect(mockPush).not.toHaveBeenCalled()
      expect(getByText('Foam Roll')).toBeTruthy()
      // As the warm-up screen reads it: a one-set timed step is its time
      expect(getByText('60s')).toBeTruthy()
      // On the figure the athlete has everywhere else
      const tile = getByTestId('today-warmup-sheet-step-warm-picture', {
        includeHiddenElements: true,
      })
      expect(pictureLayers(tile)[1].slice(0, 2)).toEqual(['foam-roll-quads.webp', 'female'])
      fireEvent.press(getByTestId('today-warmup-sheet-close'))
      expect(mockPush).not.toHaveBeenCalled()
    } finally {
      mockGender = undefined
      jest.useRealTimers()
    }
  })

  it('switches tabs through the router', () => {
    const { getByTestId } = render(<AthleteDashboard />, { wrapper: AllTheProviders })
    fireEvent.press(getByTestId('tab-history'))
    expect(mockNavigate).toHaveBeenCalledWith('/(athlete)/history')
  })

  it('offers the check-in when a phase is over, as a pressable card', () => {
    mockReassessment = { reassessmentPending: true, pendingForPhase: 'GPP' }
    try {
      const { getByText } = render(<AthleteDashboard />, { wrapper: AllTheProviders })
      expect(getByText('Your Build phase is over')).toBeTruthy()
      fireEvent.press(getByText('Start check-in'))
      expect(mockPush).toHaveBeenCalledWith('/(reassessment)/celebration')
    } finally {
      mockReassessment = null
    }
  })

  it('does not offer the check-in again while the one sent is still saving', async () => {
    mockReassessment = { reassessmentPending: true, pendingForPhase: 'GPP' }
    let fail!: (error: Error) => void
    trackCheckIn('user_1', new Promise((_, reject) => (fail = reject)))
    const { getByTestId, queryByText, queryByTestId } = render(<AthleteDashboard />, {
      wrapper: AllTheProviders,
    })
    expect(queryByText('Start check-in')).toBeNull()
    expect(getByTestId('today-check-in-saving')).toHaveTextContent(STILL_SAVING_CHECK_IN_TODAY)
    await act(async () => fail(new Error('server')))
    expect(queryByTestId('today-check-in-saving')).toBeNull()
    expect(queryByText('Start check-in')).toBeTruthy()
  })

  it("offers the check-in while another athlete's is still saving", async () => {
    mockReassessment = { reassessmentPending: true, pendingForPhase: 'GPP' }
    let land!: () => void
    trackCheckIn('user_2', new Promise<void>((resolve) => (land = resolve)))
    const { getByText, queryByTestId } = render(<AthleteDashboard />, { wrapper: AllTheProviders })
    expect(getByText('Start check-in')).toBeTruthy()
    expect(queryByTestId('today-check-in-saving')).toBeNull()
    await act(async () => land())
  })

  describe('sport theme', () => {
    afterEach(() => {
      mockScheme = 'whiteboard'
      programState.seasonStartsAt = undefined
    })

    it.each(SPORT_SCHEMES)(
      'paints the %s instrument: ground, words and the neutral button',
      (scheme) => {
        mockScheme = scheme
        const colors = sportPaint(scheme)
        const { getByTestId } = render(<AthleteDashboard />, { wrapper: AllTheProviders })
        expect(paint(getByTestId('today')).backgroundColor).toBe(colors.ground)
        expect(paint(getByTestId('today-primary')).backgroundColor).toBe(colors.button)
      }
    )

    it.each(SPORT_SCHEMES)('keeps phase fills and Electric Blue off the %s screen', (scheme) => {
      mockScheme = scheme
      const { getByTestId } = render(<AthleteDashboard />, { wrapper: AllTheProviders })
      const fills = ['#3B82F6', '#1D4ED8', '#1E3A8A', '#BFDBFE', '#60A5FA']
      const painted = paintedColors(getByTestId('today'))
      expect(painted.length).toBeGreaterThan(10)
      expect(painted.filter((c) => [...fills, '#2563EB'].includes(c.toUpperCase()))).toEqual([])
    })

    it('shows the date alone at the top: no week, no scorebug, no phase and no season slot', () => {
      const { getByTestId, queryByTestId, queryByText } = render(<AthleteDashboard />, {
        wrapper: AllTheProviders,
      })
      const heading = getByTestId('today-heading')
      expect(heading.props.accessibilityRole).toBe('header')
      expect(heading.props.accessibilityLabel).toMatch(/^\w+day, \w{3} \d+$/)
      expect(queryByTestId('today-scorebug')).toBeNull()
      // The phase lives on Program's slider
      expect(queryByText(/Build \d|Train \d|Sharpen \d|PHASE/)).toBeNull()
      expect(queryByText('SEASON')).toBeNull()
      expect(queryByText(/GPP|SPP|SSP|SCORE/)).toBeNull()
    })

    it('shows no first-game countdown even when the season is dated', () => {
      jest.useFakeTimers({ now: new Date(2026, 10, 14, 9, 0, 0) })
      try {
        programState.seasonStartsAt = new Date(2026, 11, 26, 9, 0, 0).getTime()
        const { getByTestId } = render(<AthleteDashboard />, { wrapper: AllTheProviders })
        const heading = within(getByTestId('today-heading'))
        expect(heading.queryByText('6 wks')).toBeNull()
        expect(heading.queryByText('1ST GAME')).toBeNull()
      } finally {
        jest.useRealTimers()
      }
    })

    it('opens Program from the tab bar', () => {
      const { getByTestId, queryByRole } = render(<AthleteDashboard />, {
        wrapper: AllTheProviders,
      })
      expect(queryByRole('button', { name: /Open Program/ })).toBeNull()
      fireEvent.press(getByTestId('tab-program'))
      expect(mockNavigate).toHaveBeenCalledWith('/(athlete)/program')
    })
  })

  describe('date heading', () => {
    afterEach(() => {
      jest.useRealTimers()
      jest.restoreAllMocks()
    })

    it('rolls over to the new day at midnight', () => {
      jest.useFakeTimers({ now: new Date(2026, 10, 14, 23, 59, 50) })
      const { getByText } = render(<AthleteDashboard />, { wrapper: AllTheProviders })
      expect(getByText('Saturday, Nov 14')).toBeTruthy()
      act(() => {
        jest.advanceTimersByTime(12_000)
      })
      expect(getByText('Sunday, Nov 15')).toBeTruthy()
    })

    it('re-reads the date when the app comes back to the foreground', () => {
      // Today listens in more than one place (the date, a workout left open)
      const handlers: ((state: string) => void)[] = []
      const onChange = (state: string) => handlers.forEach((handler) => handler(state))
      jest.spyOn(AppState, 'addEventListener').mockImplementation(((
        _type: string,
        handler: (state: string) => void
      ) => {
        handlers.push(handler)
        return { remove: jest.fn() }
      }) as any)
      jest.useFakeTimers({ now: new Date(2026, 10, 14, 9, 0, 0) })
      const { getByText } = render(<AthleteDashboard />, { wrapper: AllTheProviders })
      expect(getByText('Saturday, Nov 14')).toBeTruthy()
      // Backgrounded overnight: the clock jumps without timers firing
      jest.setSystemTime(new Date(2026, 10, 16, 8, 0, 0))
      act(() => onChange('active'))
      expect(getByText('Monday, Nov 16')).toBeTruthy()
    })
  })

  describe('paused workout', () => {
    const paused = (templateId: string, name: string) => ({
      _id: 'session_1',
      templateId,
      status: 'in_progress',
      startedAt: new Date(2026, 10, 14, 8, 0, 0).getTime(),
      pausedAt: new Date(2026, 10, 14, 8, 20, 0).getTime(),
      exercises: [
        { completed: true, skipped: false, sets: [] },
        { completed: true, skipped: false, sets: [] },
        { completed: false, skipped: false, sets: [] },
      ],
      templateSnapshot: { name },
      template: { name },
    })

    beforeEach(() => {
      jest.useFakeTimers({ now: new Date(2026, 10, 14, 9, 0, 0) })
    })
    afterEach(() => {
      mockCurrentSession = null
      mockPausedDose = null
      mockPausedRecords = null
      jest.useRealTimers()
    })

    it("shows the paused session's own dose, not getTodayWorkout's template rows (regression)", () => {
      mockCurrentSession = paused('template_1', 'Upper Push/Pull')
      // getTodayWorkout's rows say 3 × 10 here; the session, as Execute shows it, says 3 × 6
      mockPausedDose = {
        ...todayWorkout,
        exercises: todayWorkout.exercises.map((row) =>
          row.exerciseId === 'row' ? { ...row, scaledSets: 3, scaledReps: '6' } : row
        ),
      }
      const { getByTestId } = render(<AthleteDashboard />, { wrapper: AllTheProviders })
      expect(getByTestId('today-paused-next-load')).toHaveTextContent('3 × 6')
    })

    it('takes the next lift from the records getById lined up with the rows (regression)', () => {
      // An older main-only save: its first record is the second row's. Read
      // by position it would call a finished lift next
      mockCurrentSession = paused('template_1', 'Upper Push/Pull')
      const rows = todayWorkout.exercises
      const mains = rows.filter((row: any) => row.section !== 'warmup')
      mockCurrentSession = {
        ...mockCurrentSession,
        exercises: rows.map(() => ({ completed: true })),
      }
      mockPausedRecords = rows.map((row: any) => ({ completed: row !== mains[mains.length - 1] }))
      const { getByTestId } = render(<AthleteDashboard />, { wrapper: AllTheProviders })
      expect(getByTestId('today-paused-next')).toHaveTextContent(
        new RegExp(mains[mains.length - 1].exercise.name)
      )
    })

    it("offers Resume for today's workout after the athlete exits it", () => {
      mockCurrentSession = paused('template_1', 'Upper Push/Pull')
      const { getByTestId, getByText, queryByText } = render(<AthleteDashboard />, {
        wrapper: AllTheProviders,
      })
      expect(getByTestId('today-paused')).toBeTruthy()
      // Paused by the athlete at 8:20: PAUSED, the clock still at 20:00, on the second of two lifts.
      expect(getByTestId('today-paused-status')).toHaveTextContent('Paused')
      expect(getByTestId('today-paused-clock')).toHaveTextContent('20:00')
      expect(getByTestId('today-paused-exercise')).toHaveTextContent('2/2')
      expect(getByTestId('today-paused-next')).toHaveTextContent(/Dumbbell Row/)
      fireEvent.press(getByText('Resume Workout'))
      expect(mockPush).toHaveBeenCalledWith({
        pathname: '/(athlete)/workout/execute/[id]',
        params: { id: 'session_1' },
      })
      expect(queryByText('Start Workout')).toBeNull()
    })

    it('reads LIVE with a running clock for a session that was never paused (the app was closed mid-workout)', () => {
      mockCurrentSession = { ...paused('template_1', 'Upper Push/Pull'), pausedAt: undefined }
      const { getByTestId } = render(<AthleteDashboard />, { wrapper: AllTheProviders })
      expect(getByTestId('today-paused-status')).toHaveTextContent('Live')
      // Started at 8:00, now 9:00: an hour of active time, still running.
      expect(getByTestId('today-paused-clock')).toHaveTextContent('1:00:00')
      act(() => {
        jest.advanceTimersByTime(2000)
      })
      expect(getByTestId('today-paused-clock')).toHaveTextContent('1:00:02')
    })

    it('pauses a workout left without Exit, and the board stops at its last save', async () => {
      mockCurrentSession = { ...paused('template_1', 'Upper Push/Pull'), pausedAt: undefined }
      const { getByTestId, rerender } = render(<AthleteDashboard />, { wrapper: AllTheProviders })
      await act(async () => {})
      expect(mockPauseAbandoned).toHaveBeenCalledTimes(1)
      expect(mockPauseAbandoned).toHaveBeenCalledWith({ sessionId: 'session_1' })
      // The server paused it at its last save, 8:35: the subscription brings it back paused
      mockCurrentSession = {
        ...paused('template_1', 'Upper Push/Pull'),
        pausedAt: new Date(2026, 10, 14, 8, 35, 0).getTime(),
      }
      rerender(<AthleteDashboard />)
      expect(getByTestId('today-paused-status')).toHaveTextContent('Paused')
      expect(getByTestId('today-paused-clock')).toHaveTextContent('35:00')
      act(() => {
        jest.advanceTimersByTime(5000)
      })
      expect(getByTestId('today-paused-clock')).toHaveTextContent('35:00')
      expect(mockPauseAbandoned).toHaveBeenCalledTimes(1)
    })

    it('brings back a workout paused on an earlier day instead of starting a new one', () => {
      mockCurrentSession = paused('template_0', 'Lower Body Foundation')
      const { getByText, queryByText } = render(<AthleteDashboard />, { wrapper: AllTheProviders })
      expect(getByText('Lower Body Foundation')).toBeTruthy()
      expect(getByText('Resume Workout')).toBeTruthy()
      expect(queryByText('Start Workout')).toBeNull()
    })

    it('discards only after the athlete confirms', async () => {
      mockCurrentSession = paused('template_0', 'Lower Body Foundation')
      mockCurrentSession.templateSnapshot = {
        name: 'Lower Body Foundation',
        phase: 'SPP',
        week: 3,
        day: 2,
      }
      const { getByTestId, findByTestId } = render(<AthleteDashboard />, {
        wrapper: AllTheProviders,
      })
      fireEvent.press(getByTestId('today-paused-discard'))
      expect(mockAbandon).not.toHaveBeenCalled()
      expect(track).not.toHaveBeenCalled()
      const confirm = await findByTestId('today-paused-discard-confirm')
      await act(async () => {
        fireEvent.press(confirm)
      })
      expect(mockAbandon).toHaveBeenCalledWith({ sessionId: 'session_1' })
      expect(track.mock.calls).toEqual([['workout_abandoned', { phase: 'SPP', week: 3, day: 2 }]])
    })

    it("doesn't open the discard dialog of a workout that is gone over the next one", async () => {
      mockCurrentSession = paused('template_0', 'Lower Body Foundation')
      const { getByTestId, queryByTestId, rerender } = render(<AthleteDashboard />, {
        wrapper: AllTheProviders,
      })
      fireEvent.press(getByTestId('today-paused-discard'))
      expect(getByTestId('today-paused-discard-dialog')).toBeTruthy()
      // Finished on another device, and later another workout is paused here
      mockCurrentSession = null
      rerender(<AthleteDashboard />)
      mockCurrentSession = { ...paused('template_1', 'Upper Push/Pull'), _id: 'session_2' }
      rerender(<AthleteDashboard />)
      expect(getByTestId('today-paused-discard')).toBeTruthy()
      expect(queryByTestId('today-paused-discard-dialog')).toBeNull()
    })

    it('counts only the successful retry after a failed discard', async () => {
      mockCurrentSession = paused('template_0', 'Lower Body Foundation')
      mockAbandon.mockRejectedValueOnce(new Error('offline'))
      const error = jest.spyOn(console, 'error').mockImplementation(() => {})
      try {
        const { getByTestId, findByTestId } = render(<AthleteDashboard />, {
          wrapper: AllTheProviders,
        })
        fireEvent.press(getByTestId('today-paused-discard'))
        const confirm = await findByTestId('today-paused-discard-confirm')
        await act(async () => {
          fireEvent.press(confirm)
        })
        expect(getByTestId('today-paused-discard-failed')).toHaveTextContent(DISCARD_FAILED)
        expect(track).not.toHaveBeenCalled()
        await act(async () => {
          fireEvent.press(confirm)
        })
        expect(mockAbandon).toHaveBeenCalledTimes(2)
        expect(track).toHaveBeenCalledTimes(1)
        expect(track).toHaveBeenCalledWith('workout_abandoned', expect.any(Object))
      } finally {
        error.mockRestore()
      }
    })

    it('stops holding the athlete when a discard is slow, and never sends a second', async () => {
      mockCurrentSession = paused('template_0', 'Lower Body Foundation')
      let land!: (value: { success: boolean }) => void
      mockAbandon.mockImplementationOnce(() => new Promise((resolve) => (land = resolve)))
      const { getByTestId, queryByTestId, rerender } = render(<AthleteDashboard />, {
        wrapper: AllTheProviders,
      })
      fireEvent.press(getByTestId('today-paused-discard'))
      fireEvent.press(getByTestId('today-paused-discard-confirm'))
      fireEvent.press(getByTestId('today-paused-discard-confirm'))
      expect(getByTestId('today-paused-discard-dialog')).toBeTruthy()
      await act(async () => {
        jest.advanceTimersByTime(SLOW_SAVE_MS)
      })
      expect(queryByTestId('today-paused-discard-dialog')).toBeNull()
      expect(getByTestId('today-paused-note')).toHaveTextContent(STILL_DISCARDING)
      // Sets logged after a Resume would be refused once the discard lands
      expect(getByTestId('today-paused-primary')).toBeDisabled()
      expect(getByTestId('today-paused-discard')).toBeDisabled()

      await act(async () => land({ success: true }))
      mockCurrentSession = null
      rerender(<AthleteDashboard />)
      expect(getByTestId('today-primary')).toHaveTextContent('Start Workout')
      expect(mockAbandon).toHaveBeenCalledTimes(1)
      expect(track).toHaveBeenCalledTimes(1)
    })

    it('says a slow discard failed, with the workout and both actions back', async () => {
      mockCurrentSession = paused('template_0', 'Lower Body Foundation')
      let fail!: (error: Error) => void
      mockAbandon.mockImplementationOnce(() => new Promise((_, reject) => (fail = reject)))
      const error = jest.spyOn(console, 'error').mockImplementation(() => {})
      try {
        const { getByTestId, queryByTestId } = render(<AthleteDashboard />, {
          wrapper: AllTheProviders,
        })
        fireEvent.press(getByTestId('today-paused-discard'))
        fireEvent.press(getByTestId('today-paused-discard-confirm'))
        await act(async () => {
          jest.advanceTimersByTime(SLOW_SAVE_MS)
        })
        await act(async () => fail(new Error('server')))
        expect(getByTestId('today-paused-note')).toHaveTextContent(DISCARD_FAILED)
        expect(getByTestId('today-paused-primary')).toBeEnabled()
        expect(getByTestId('today-paused-discard')).toBeEnabled()
        // Resuming moves on from it: Today doesn't say it again on the way back
        fireEvent.press(getByTestId('today-paused-primary'))
        expect(queryByTestId('today-paused-note')).toBeNull()
      } finally {
        error.mockRestore()
      }
    })

    it('does not offer Resume while the finished workout is still saving', async () => {
      mockCurrentSession = paused('template_0', 'Lower Body Foundation')
      let land!: () => void
      trackSessionEnding('session_1', 'finishing', new Promise<void>((resolve) => (land = resolve)))
      const { getByTestId, queryByTestId } = render(<AthleteDashboard />, {
        wrapper: AllTheProviders,
      })
      expect(getByTestId('today-paused-note')).toHaveTextContent(STILL_FINISHING_TODAY)
      expect(getByTestId('today-paused-primary')).toBeDisabled()
      await act(async () => land())
      expect(queryByTestId('today-paused-note')).toBeNull()
      expect(getByTestId('today-paused-primary')).toBeEnabled()
    })

    it('keeps the workout when the athlete says Keep it', async () => {
      mockCurrentSession = paused('template_0', 'Lower Body Foundation')
      const { getByTestId, queryByTestId } = render(<AthleteDashboard />, {
        wrapper: AllTheProviders,
      })
      fireEvent.press(getByTestId('today-paused-discard'))
      fireEvent.press(getByTestId('today-paused-keep'))
      expect(queryByTestId('today-paused-discard-dialog')).toBeNull()
      expect(mockAbandon).not.toHaveBeenCalled()
      expect(track).not.toHaveBeenCalled()
    })
  })

  describe('feedback prompts', () => {
    const lastPromptOptions = () =>
      mockUseFeedbackPrompts.mock.calls[mockUseFeedbackPrompts.mock.calls.length - 1][0]

    beforeEach(() => {
      jest.useFakeTimers({ now: new Date(2026, 10, 14, 9, 0, 0) })
      mockRatingSheetOpen = false
      mockCurrentSession = null
      mockReassessment = null
    })
    afterEach(() => {
      jest.useRealTimers()
      mockCurrentSession = null
      mockReassessment = null
      mockRatingSheetOpen = false
    })

    it('asks for prompts on a focused Today with a program and nothing under way', () => {
      render(<AthleteDashboard />, { wrapper: AllTheProviders })
      expect(lastPromptOptions()).toEqual({
        enabled: true,
        isFocused: true,
        suppressPrompts: false,
      })
      expect(mockRatingSheet).not.toHaveBeenCalled()
    })

    it('keeps rating and store prompts out of the tour and the rest of that visit', () => {
      mockRatingSheetOpen = true
      const today = (active: boolean, quietToday = false) => (
        <TourContext.Provider value={{ active, quietToday, canReplay: false }}>
          <AthleteDashboard />
        </TourContext.Provider>
      )
      const { rerender } = render(today(true), { wrapper: AllTheProviders })
      expect(lastPromptOptions().suppressPrompts).toBe(true)
      expect(mockRatingSheet).not.toHaveBeenCalled()
      rerender(today(false, true))
      expect(lastPromptOptions().suppressPrompts).toBe(true)
      expect(mockRatingSheet).not.toHaveBeenCalled()
    })

    it('holds prompts while the current session is still loading', () => {
      mockCurrentSession = undefined
      render(<AthleteDashboard />, { wrapper: AllTheProviders })
      expect(lastPromptOptions().suppressPrompts).toBe(true)
    })

    it('holds prompts while the check-in status is still loading', () => {
      mockReassessment = undefined
      render(<AthleteDashboard />, { wrapper: AllTheProviders })
      expect(lastPromptOptions().suppressPrompts).toBe(true)
    })

    it('holds prompts while a phase check-in is due', () => {
      mockReassessment = { reassessmentPending: true, pendingForPhase: 'GPP' }
      render(<AthleteDashboard />, { wrapper: AllTheProviders })
      expect(lastPromptOptions().suppressPrompts).toBe(true)
    })

    it('shows the streak on a finished day, grows it once, and holds prompts for that visit', () => {
      mockDone = true
      mockSessionForTemplate = { _id: 'session_9', status: 'completed', totalDurationSeconds: 1800 }
      mockCalendarValue = {
        ...mockCalendar,
        streak: { weeks: 3, fire: 'burning', thisWeek: { trained: 2, toKeep: 2 } },
      }
      const first = render(<AthleteDashboard />, { wrapper: AllTheProviders })
      expect(first.getByTestId('today-streak').props.accessibilityLabel).toBe('Streak: 3 weeks')
      expect(mockStreakPicture.mock.lastCall?.[0]).toMatchObject({
        grow: true,
        athlete: 'standard',
      })
      expect(lastPromptOptions().suppressPrompts).toBe(true)

      const { onGrow } = mockStreakPicture.mock.lastCall![0] as { onGrow: () => void }
      act(() => onGrow())
      // Still this visit: the move isn't cut short, and nothing is asked over it
      expect(mockStreakPicture.mock.lastCall?.[0]).toMatchObject({ grow: true })
      expect(lastPromptOptions().suppressPrompts).toBe(true)
      first.unmount()

      render(<AthleteDashboard />, { wrapper: AllTheProviders })
      expect(mockStreakPicture.mock.lastCall?.[0]).toMatchObject({ grow: false })
      expect(lastPromptOptions().suppressPrompts).toBe(false)
    })

    it('leaves the streak still while a check-in comes first', () => {
      mockDone = true
      mockSessionForTemplate = { _id: 'session_10', status: 'completed' }
      mockReassessment = { reassessmentPending: true, pendingForPhase: 'GPP' }
      mockCalendarValue = {
        ...mockCalendar,
        streak: { weeks: 3, fire: 'burning', thisWeek: { trained: 2, toKeep: 2 } },
      }
      const { getByTestId } = render(<AthleteDashboard />, { wrapper: AllTheProviders })
      expect(getByTestId('today-check-in-action')).toBeTruthy()
      expect(mockStreakPicture.mock.lastCall?.[0]).toMatchObject({ grow: false })
    })

    it('holds prompts while a workout is paused', () => {
      mockCurrentSession = {
        _id: 'session_1',
        templateId: 'template_1',
        status: 'in_progress',
        startedAt: new Date(2026, 10, 14, 8, 0, 0).getTime(),
        pausedAt: new Date(2026, 10, 14, 8, 20, 0).getTime(),
        templateSnapshot: { name: 'Upper Push/Pull' },
        template: { name: 'Upper Push/Pull' },
        exercises: [],
      }
      render(<AthleteDashboard />, { wrapper: AllTheProviders })
      expect(lastPromptOptions().suppressPrompts).toBe(true)
    })

    it('uses the program sport for the rating prompt while the workout is loading', () => {
      mockRatingSheetOpen = true
      mockWorkoutLoading = true
      const previousSport = programState.sportName
      programState.sportName = 'Soccer'
      try {
        render(<AthleteDashboard />, { wrapper: AllTheProviders })
        expect(mockRatingSheet).toHaveBeenCalledWith(expect.objectContaining({ sport: 'soccer' }))
      } finally {
        programState.sportName = previousSport
        mockWorkoutLoading = false
      }
    })

    it("asks for a rating in Today's paint, and closes on a dismissal or a send", () => {
      mockRatingSheetOpen = true
      render(<AthleteDashboard />, { wrapper: AllTheProviders })
      const props = mockRatingSheet.mock.lastCall![0] as Record<string, () => void>
      expect(props).toMatchObject({ sport: 'basketball', scheme: mockScheme })
      props.onSent()
      expect(mockSetRatingSheetOpen.mock.calls).toEqual([[false]])
      expect(mockDismissRatingPrompt).not.toHaveBeenCalled()
      props.onDismiss()
      expect(mockSetRatingSheetOpen).toHaveBeenCalledTimes(2)
      expect(mockDismissRatingPrompt).toHaveBeenCalledTimes(1)
    })
  })
})
