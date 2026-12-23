import React from 'react'
import { AccessibilityInfo } from 'react-native'
import { act, fireEvent, render, type RenderResult } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../tamagui.config'
import { FeedbackOpener } from '../../components/feedback/opener'
import { TourContext } from '../../components/tour/targets'
import { sportTheme } from '../../lib/sportTokens'

// Wed Nov 25, 2026. Week 2 of a three-week Build phase; three sessions a week.
const NOW = new Date(2026, 10, 25, 9, 0, 0)
// The athlete's day, sent with the calendar and every move
const ATHLETE_DAY = { today: '2026-11-25', timezoneOffsetMinutes: NOW.getTimezoneOffset() }
// Every query's arguments, by function, as the route last asked
const mockQueryArgs: Record<string, unknown> = {}
const mockProgramState = {
  phase: 'GPP',
  week: 2,
  day: 2,
  weeksPerPhase: 3,
  seasonStartsAt: null,
  sportName: 'Soccer',
}
function entry(templateId: string, name: string, week: number, day: number, isCompleted = false) {
  return {
    templateId,
    name,
    phase: 'GPP',
    week,
    day,
    exerciseCount: 5,
    estimatedDurationMinutes: 40,
    isCompleted,
  }
}
const BASE_CALENDAR = {
  calendarData: {
    '2026-11-16': { workouts: [entry('t1', 'Lower Body Foundation', 1, 1, true)] },
    '2026-11-18': { workouts: [entry('t2', 'Upper Push/Pull', 1, 2, true)] },
    '2026-11-20': { workouts: [entry('t3', 'Power & Conditioning', 1, 3, true)] },
    '2026-11-23': { workouts: [entry('t4', 'Lower Body Foundation', 2, 1, true)] },
    '2026-11-25': { workouts: [entry('t5', 'Upper Push/Pull', 2, 2)] },
    '2026-11-27': { workouts: [entry('t6', 'Power & Conditioning', 2, 3)] },
    '2026-11-30': { workouts: [entry('t7', 'Lower Body Foundation', 3, 1)] },
  },
  trainingDays: [1, 3, 5],
  weeksPerPhase: 3,
}
// December fills every day of the week of Nov 29 – Dec 5 but Sunday Nov 29,
// so a December workout's free day in its week is in November.
const DECEMBER_CALENDAR = {
  ...BASE_CALENDAR,
  calendarData: {
    ...BASE_CALENDAR.calendarData,
    '2026-12-01': { workouts: [entry('t8', 'Upper Push/Pull', 3, 2)] },
    '2026-12-02': { workouts: [entry('t9', 'Power & Conditioning', 3, 3)] },
    '2026-12-03': { workouts: [entry('t10', 'Lower Body Foundation', 3, 4)] },
    '2026-12-04': { workouts: [entry('t11', 'Upper Push/Pull', 3, 5)] },
    '2026-12-05': { workouts: [entry('t12', 'Power & Conditioning', 3, 6)] },
    '2026-12-09': { workouts: [entry('t13', 'Lower Body Foundation', 4, 1)] },
  },
}
// Sat Nov 28 holds the week's last workout and Fri Nov 27 is cleared, so from
// Saturday on the week has no free day.
const FULL_SATURDAY_CALENDAR = {
  ...BASE_CALENDAR,
  calendarData: {
    ...BASE_CALENDAR.calendarData,
    '2026-11-25': { workouts: [entry('t5', 'Upper Push/Pull', 2, 2, true)] },
    '2026-11-27': { workouts: [] },
    '2026-11-28': { workouts: [entry('t6', 'Power & Conditioning', 2, 3)] },
  },
}
// Tue Nov 24 holds a redo of week 3's copy: its week and day are its template's
const redo = (sessionId?: string) => ({
  ...BASE_CALENDAR,
  calendarData: {
    ...BASE_CALENDAR.calendarData,
    '2026-11-24': {
      workouts: [
        { ...entry('t4', 'Redo', 2, 1, true), loggedOnly: true, ...(sessionId && { sessionId }) },
      ],
    },
  },
})
let mockCalendar: typeof BASE_CALENDAR | null | undefined = BASE_CALENDAR
const mockTodayWorkout = {
  _id: 't5',
  name: 'Upper Push/Pull',
  estimatedDurationMinutes: 40,
  exercises: [],
}

let mockParams: Record<string, string | undefined> = {}
// Every focus effect's cleanup, so a test can blur the route
const mockBlurs = new Set<() => void>()
// Every focus effect, so a test can focus the route again
const mockFocusEffects = new Set<() => void | (() => void)>()
/** The route loses focus (another tab, Today), still mounted. */
function blur() {
  act(() => {
    const cleanups = [...mockBlurs]
    mockBlurs.clear()
    for (const cleanup of cleanups) cleanup()
  })
}
/** The mounted route gains focus again (its tab, or Back to it). */
function focus() {
  act(() => {
    for (const effect of mockFocusEffects) {
      const cleanup = effect()
      if (typeof cleanup === 'function') mockBlurs.add(cleanup)
    }
  })
}
const mockSetParams = jest.fn()
const mockPush = jest.fn()
const mockReplace = jest.fn()
const mockNavigate = jest.fn()
const mockMove = jest.fn().mockResolvedValue({ success: true })

jest.mock('convex/react', () => ({
  useQuery: (name: string, args: unknown) =>
    (mockQueryArgs[name] = args) === 'skip'
      ? undefined
      : (
          {
            getCurrentProgramState: mockProgramState,
            getFullProgramCalendar: mockCalendar,
            getTodayWorkout: mockTodayWorkout,
            getSessionForTemplate: null,
          } as Record<string, unknown>
        )[name],
  useMutation: (name: string) => {
    if (name !== 'moveWorkoutToDate') throw new Error('Unexpected mutation ' + name)
    return mockMove
  },
}))
jest.mock('../../convex/_generated/api', () => ({
  api: {
    userPrograms: { getCurrentProgramState: 'getCurrentProgramState' },
    workoutCalendar: {
      getFullProgramCalendar: 'getFullProgramCalendar',
      moveWorkoutToDate: 'moveWorkoutToDate',
    },
    scheduleOverrides: { getTodayWorkout: 'getTodayWorkout' },
    gppWorkoutSessions: { getSessionForTemplate: 'getSessionForTemplate' },
  },
}))
jest.mock('expo-router', () => ({
  useRouter: () => ({
    push: mockPush,
    replace: mockReplace,
    navigate: mockNavigate,
    setParams: mockSetParams,
  }),
  useLocalSearchParams: () => mockParams,
  useFocusEffect: (effect: () => void | (() => void)) => {
    const { useEffect } = jest.requireActual('react')
    useEffect(() => {
      mockFocusEffects.add(effect)
      const cleanup = effect()
      if (typeof cleanup !== 'function') return () => mockFocusEffects.delete(effect)
      mockBlurs.add(cleanup)
      return () => {
        mockFocusEffects.delete(effect)
        if (mockBlurs.delete(cleanup)) cleanup()
      }
    }, [effect])
  },
}))
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
}))
jest.mock('../../hooks/useAuth', () => ({
  useAuth: () => ({ user: { _id: 'user_1' }, isLoading: false }),
}))
jest.mock('../../hooks/useSportScheme', () => ({ useSportScheme: () => 'chalkboard' }))
jest.mock('react-native-reanimated', () => jest.requireActual('../../jest/reanimatedMock'))
jest.mock('../../hooks/useReducedMotion', () => ({ useReducedMotion: () => false }))

// eslint-disable-next-line import/first
import ProgramRoute from '../(athlete)/program'
// eslint-disable-next-line import/first
import { leaveProgramWorkout, resetProgramReturn, returnToProgram } from '../../lib/programReturn'

/** A VoiceOver step on the season slider, on its handler (see TodayProgram.test.tsx). */
function stepSeason(rendered: RenderResult, actionName: 'increment' | 'decrement') {
  const slider = rendered.getByTestId('program-season')
  act(() => slider.props.onAccessibilityAction({ nativeEvent: { actionName } }))
}

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <TamaguiProvider config={config}>{children}</TamaguiProvider>
)

beforeEach(() => {
  jest.useFakeTimers({ now: NOW })
  jest.clearAllMocks()
  mockCalendar = BASE_CALENDAR
  mockParams = {}
  mockBlurs.clear()
  resetProgramReturn()
})
afterEach(() => {
  jest.useRealTimers()
})

describe('Program route', () => {
  it('sends feedback about Program from the flag beside the week', () => {
    const open = jest.fn()
    const { getByRole } = render(
      <FeedbackOpener.Provider value={{ current: 'program', isOpen: false, open }}>
        <ProgramRoute />
      </FeedbackOpener.Provider>,
      { wrapper }
    )
    fireEvent.press(getByRole('button', { name: 'Send feedback' }))
    expect(open).toHaveBeenCalledWith({ screen: 'program', control: 'screen' })
  })

  it('keeps loading and the pre-intake empty state free of the feedback flag', () => {
    const open = jest.fn()
    const route = () => (
      <FeedbackOpener.Provider value={{ current: 'program', isOpen: false, open }}>
        <ProgramRoute />
      </FeedbackOpener.Provider>
    )
    mockCalendar = undefined
    const { getByText, getByTestId, queryByRole, rerender } = render(route(), { wrapper })
    expect(getByTestId('program-loading')).toBeTruthy()
    expect(queryByRole('button', { name: /report|feedback/i })).toBeNull()
    mockCalendar = null
    rerender(route())
    expect(getByText('No program yet')).toBeTruthy()
    expect(queryByRole('button', { name: /report|feedback/i })).toBeNull()
    fireEvent.press(getByText('Get Started'))
    expect(mockReplace).toHaveBeenCalledWith('/')
  })

  it("draws the athlete's scorebug, season slider and this week from the calendar", () => {
    const { getByTestId, getByText, getByLabelText, queryByText, queryByTestId } = render(
      <ProgramRoute />,
      { wrapper }
    )
    const theme = sportTheme('soccer', 'chalkboard')
    expect(getByTestId('program').props.style).toEqual(
      expect.objectContaining({ backgroundColor: theme.boardSurface.hex })
    )
    // No court; the scorebug reads the week alone (the phase is on the slider)
    expect(queryByTestId('program-board')).toBeNull()
    expect(queryByTestId('program-scorebug-phase')).toBeNull()
    expect(getByTestId('program-scorebug').props.accessibilityLabel).toBe('Week 2.')
    // Three-week phases, Build open, Train and Sharpen not unlocked yet
    expect(getByTestId('program-season').props.accessibilityValue).toMatchObject({
      min: 1,
      max: 9,
      now: 2,
      text: 'Week 2, Build, this week',
    })
    expect(getByText('This week · Nov 23 – Nov 29')).toBeTruthy()
    expect(getByText('40 min · 5 exercises · Done')).toBeTruthy()
    expect(
      getByLabelText('Wed, Nov 25, Upper Push/Pull, 40 min · 5 exercises, Today. Open workout.')
    ).toBeTruthy()
    expect(
      getByLabelText('Fri, Nov 27, Power & Conditioning, 40 min · 5 exercises. Open workout.')
    ).toBeTruthy()
    // No fixed season length anywhere.
    expect(queryByText(/\b1[23]\s*weeks\b/i)).toBeNull()
  })

  it('replays on the board even when the month is still mounted, without moving a workout', () => {
    const program = (active: boolean) => (
      <TourContext.Provider
        value={{ active, canReplay: true, tab: active ? 'program' : undefined }}
      >
        <ProgramRoute />
      </TourContext.Provider>
    )
    const { getByTestId, rerender } = render(program(false), { wrapper })
    fireEvent.press(getByTestId('program-view-week'))
    fireEvent.press(getByTestId('program-week-view-month'))
    expect(getByTestId('program-month-date-25')).toBeTruthy()
    rerender(program(true))
    expect(getByTestId('program-season')).toBeTruthy()
    expect(mockMove).not.toHaveBeenCalled()
    expect(mockPush).not.toHaveBeenCalled()
  })

  it('shows the welcome line on the first visit, then clears the params when it ends', () => {
    mockParams = { welcome: '1', next: 'Today' }
    const { getByTestId } = render(<ProgramRoute />, { wrapper })
    expect(mockQueryArgs.getTodayWorkout).toEqual(ATHLETE_DAY)
    expect(getByTestId('program-notice')).toHaveTextContent('Up next · Today · Upper Push/Pull')
    expect(mockSetParams).not.toHaveBeenCalled()
    blur()
    expect(mockSetParams).toHaveBeenCalledWith({
      welcome: undefined,
      kept: undefined,
      next: undefined,
    })
  })

  it('leaves the params alone and shows no line on an ordinary visit', () => {
    const { queryByTestId } = render(<ProgramRoute />, { wrapper })
    expect(queryByTestId('program-notice')).toBeNull()
    blur()
    expect(mockSetParams).not.toHaveBeenCalled()
  })

  it('opens the week schedule, moves today to a free day, and goes back to the board', async () => {
    const { getByTestId, getByText } = render(<ProgramRoute />, { wrapper })
    fireEvent.press(getByTestId('program-view-week'))
    expect(getByText('Nov 22 – 28, 2026')).toBeTruthy()
    expect(getByText('Week 2 of 3')).toBeTruthy()
    expect(getByTestId('program-week-day-23-done')).toHaveTextContent('Done')

    fireEvent.press(getByTestId('program-week-day-25-move'))
    expect(getByText('Drag it, or tap a day to move or swap.')).toBeTruthy()
    expect(getByTestId('program-week-day-26-target-label')).toHaveTextContent('Move to Thu, Nov 26')
    await act(async () => {
      fireEvent.press(getByTestId('program-week-day-26-target'))
    })
    expect(mockMove).toHaveBeenCalledWith({
      ...ATHLETE_DAY,
      sourcePhase: 'GPP',
      sourceWeek: 2,
      sourceDay: 2,
      targetDateISO: '2026-11-26',
    })

    fireEvent.press(getByTestId('program-week-next'))
    expect(getByText('Nov 29 – Dec 5, 2026')).toBeTruthy()
    fireEvent.press(getByTestId('program-week-back'))
    expect(getByTestId('program-season')).toBeTruthy()
  })

  it("asks for the calendar on the athlete's day, not the server's", () => {
    render(<ProgramRoute />, { wrapper })
    expect(mockQueryArgs.getFullProgramCalendar).toEqual(ATHLETE_DAY)
  })

  it('lands a move at once, before the server answers, then draws what the server has', async () => {
    let answer: (value: unknown) => void = () => {}
    mockMove.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)))
    const { getByTestId, queryByTestId } = render(<ProgramRoute />, { wrapper })
    fireEvent.press(getByTestId('program-view-week'))
    fireEvent.press(getByTestId('program-week-day-25-move'))
    fireEvent.press(getByTestId('program-week-day-26-target'))
    // Thursday has the workout, Wednesday is rest, while it saves
    expect(getByTestId('program-week-day-26')).toHaveTextContent(/Upper Push\/Pull/)
    expect(getByTestId('program-week-day-25')).toHaveTextContent(/Rest/)
    expect(queryByTestId('program-week-cancel-move')).toBeNull()
    expect(AccessibilityInfo.announceForAccessibility).not.toHaveBeenCalled()
    await act(async () => {
      answer({ success: true })
    })
    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledWith(
      'Moved Upper Push/Pull to Thu, Nov 26.'
    )
    // The server calendar still says Wednesday. A stale optimistic move would show Thursday.
    expect(getByTestId('program-week-day-25')).toHaveTextContent(/Upper Push\/Pull/)
    expect(getByTestId('program-week-day-26')).toHaveTextContent(/Rest/)
  })

  it('makes a second move wait while the first saves, then takes it', async () => {
    let answer: (value: unknown) => void = () => {}
    mockMove.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)))
    const { getByTestId, queryByTestId } = render(<ProgramRoute />, { wrapper })
    fireEvent.press(getByTestId('program-view-week'))
    fireEvent.press(getByTestId('program-week-day-25-move'))
    fireEvent.press(getByTestId('program-week-day-26-target'))
    // Still saving: Friday's workout can't be picked up and sent yet
    fireEvent.press(getByTestId('program-week-day-27-move'))
    fireEvent.press(getByTestId('program-week-day-28-target'))
    expect(mockMove).toHaveBeenCalledTimes(1)
    expect(getByTestId('program-week-notice')).toHaveTextContent('Saving the last move…')
    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledWith('Saving the last move…')
    await act(async () => {
      answer({ success: true })
    })
    // Saved: the wait is over; Friday's is still picked up, and a tap now sends it
    expect(queryByTestId('program-week-notice')).toBeNull()
    expect(getByTestId('program-week-cancel-move')).toBeTruthy()
    await act(async () => {
      fireEvent.press(getByTestId('program-week-day-28-target'))
    })
    expect(mockMove).toHaveBeenCalledTimes(2)
    expect(mockMove).toHaveBeenLastCalledWith({
      ...ATHLETE_DAY,
      sourcePhase: 'GPP',
      sourceWeek: 2,
      sourceDay: 3,
      targetDateISO: '2026-11-28',
    })
  })

  it('swaps two workouts with a tap, through the same move', async () => {
    const { getByTestId } = render(<ProgramRoute />, { wrapper })
    fireEvent.press(getByTestId('program-view-week'))
    fireEvent.press(getByTestId('program-week-day-25-move'))
    expect(getByTestId('program-week-day-27-target-label')).toHaveTextContent(
      'Swap with Power & Conditioning'
    )
    await act(async () => {
      fireEvent.press(getByTestId('program-week-day-27-target'))
    })
    expect(mockMove).toHaveBeenCalledWith({
      ...ATHLETE_DAY,
      sourcePhase: 'GPP',
      sourceWeek: 2,
      sourceDay: 2,
      targetDateISO: '2026-11-27',
    })
    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledWith(
      'Swapped Upper Push/Pull with Power & Conditioning.'
    )
  })

  it('puts it back and says why when the server refuses the move', async () => {
    mockMove.mockRejectedValueOnce(
      new Error(
        '[CONVEX M(workoutCalendar:moveWorkoutToDate)] Uncaught Error: Swaps must be within the same phase'
      )
    )
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
    const { getByTestId } = render(<ProgramRoute />, { wrapper })
    fireEvent.press(getByTestId('program-view-week'))
    fireEvent.press(getByTestId('program-week-day-25-move'))
    await act(async () => {
      fireEvent.press(getByTestId('program-week-day-27-target'))
    })
    expect(getByTestId('program-week-notice')).toHaveTextContent(
      "Workouts swap only within a phase. It's back where it was."
    )
    expect(getByTestId('program-week-day-25')).toHaveTextContent(/Upper Push\/Pull/)
    expect(getByTestId('program-week-day-27')).toHaveTextContent(/Power & Conditioning/)
    expect(warn).not.toHaveBeenCalled()
    warn.mockRestore()
    // The next pick-up clears it
    fireEvent.press(getByTestId('program-week-day-25-move'))
    expect(() => getByTestId('program-week-notice')).toThrow()
  })

  it('says why a done workout stays put', () => {
    const { getByTestId } = render(<ProgramRoute />, { wrapper })
    fireEvent.press(getByTestId('program-view-week'))
    expect(() => getByTestId('program-week-day-23-move')).toThrow()
    fireEvent(getByTestId('program-week-day-23-open'), 'longPress')
    expect(getByTestId('program-week-notice')).toHaveTextContent(
      'Lower Body Foundation is done, so it stays on its day.'
    )
  })

  it('shows the month with today selected and opens its workout', () => {
    const { getByTestId, getByText } = render(<ProgramRoute />, { wrapper })
    fireEvent.press(getByTestId('program-view-week'))
    fireEvent.press(getByTestId('program-week-view-month'))
    expect(getByText('November 2026')).toBeTruthy()
    expect(getByTestId('program-month-date-25').props.accessibilityLabel).toBe('Wed, Nov 25, Today')
    expect(getByTestId('program-month-date-16').props.accessibilityLabel).toBe('Mon, Nov 16, Done')
    fireEvent.press(getByText('Upper Push/Pull'))
    expect(mockPush).toHaveBeenCalledWith('/(athlete)/workout/t5?from=program&slot=GPP-2-2')
  })

  it.each([
    // The redo's own session, not the review of the week its template names
    ['its own review', 'session_9', '/(athlete)/workout/review/session_9?from=program'],
    // An older backend sends no id: no slot either, since the row stands for none
    ['the workout, with no slot', undefined, '/(athlete)/workout/t4?from=program'],
  ])('opens a redo from Week and Month as %s', (_name, sessionId, route) => {
    mockCalendar = redo(sessionId)
    const { getByTestId, getByText } = render(<ProgramRoute />, { wrapper })
    fireEvent.press(getByTestId('program-view-week'))
    fireEvent.press(getByText('Redo'))
    fireEvent.press(getByTestId('program-week-view-month'))
    fireEvent.press(getByTestId('program-month-date-24'))
    fireEvent.press(getByText('Redo'))
    expect(mockPush.mock.calls).toEqual([[route], [route]])
  })

  it("opens a scrubbed week's schedule on the calendar week it falls in, and comes back to it", () => {
    const rendered = render(<ProgramRoute />, { wrapper })
    const { getByTestId, getByText } = rendered
    stepSeason(rendered, 'increment')
    // Week 3 starts Mon Nov 30
    expect(getByText('Nov 30 – Dec 6')).toBeTruthy()
    expect(getByText('Back to this week')).toBeTruthy()
    fireEvent.press(getByTestId('program-view-week'))
    expect(getByText('Nov 29 – Dec 5, 2026')).toBeTruthy()
    // Back keeps the week it was opened from
    fireEvent.press(getByTestId('program-week-back'))
    expect(getByTestId('program-season').props.accessibilityValue.now).toBe(3)
    stepSeason(rendered, 'decrement')
    stepSeason(rendered, 'decrement')
    expect(getByText('Nov 16 – Nov 22')).toBeTruthy()
    fireEvent.press(getByTestId('program-view-week'))
    expect(getByText('Nov 15 – 21, 2026')).toBeTruthy()
  })

  it('labels a week opened from its card by that week, and by its first workout once stepped', () => {
    const rendered = render(<ProgramRoute />, { wrapper })
    const { getByTestId, getByText } = rendered
    stepSeason(rendered, 'increment')
    fireEvent.press(getByTestId('program-view-week'))
    expect(getByText('Week 3 of 3')).toBeTruthy()
    fireEvent.press(getByTestId('program-week-previous'))
    expect(getByText('Nov 22 – 28, 2026')).toBeTruthy()
    expect(getByText('Week 2 of 3')).toBeTruthy()
  })

  it('brings the slider home when the athlete leaves Program, so the next visit opens on their week', () => {
    const rendered = render(<ProgramRoute />, { wrapper })
    const { getByTestId, getByText } = rendered
    stepSeason(rendered, 'increment')
    expect(getByText('Nov 30 – Dec 6')).toBeTruthy()
    // Another tab, or Today: the tab stays mounted
    blur()
    expect(getByTestId('program-season').props.accessibilityValue.now).toBe(2)
    expect(getByText('This week · Nov 23 – Nov 29')).toBeTruthy()
  })

  it('keeps the scrubbed week through the Week schedule and a workout opened from it', () => {
    const rendered = render(<ProgramRoute />, { wrapper })
    const { getByTestId, getByLabelText } = rendered
    stepSeason(rendered, 'increment')
    // The Week schedule is inside Program: no blur
    fireEvent.press(getByTestId('program-view-week'))
    fireEvent.press(getByTestId('program-week-back'))
    expect(getByTestId('program-season').props.accessibilityValue.now).toBe(3)
    // A session opened from the card: Back from it finds the same week
    fireEvent.press(getByLabelText(/^Mon, Nov 30, Lower Body Foundation/))
    expect(mockPush).toHaveBeenCalledWith('/(athlete)/workout/t7?from=program&slot=GPP-3-1')
    blur()
    expect(getByTestId('program-season').props.accessibilityValue.now).toBe(3)
    // Back from the workout's detail
    returnToProgram()
    focus()
    expect(getByTestId('program-season').props.accessibilityValue.now).toBe(3)
    // Only that once: leaving and coming back by the tab opens on the athlete's week
    blur()
    focus()
    expect(getByTestId('program-season').props.accessibilityValue.now).toBe(2)
  })

  it('brings the slider home once a workout opened from Program is started', () => {
    const rendered = render(<ProgramRoute />, { wrapper })
    const { getByTestId, getByLabelText } = rendered
    stepSeason(rendered, 'increment')
    fireEvent.press(getByLabelText(/^Mon, Nov 30, Lower Body Foundation/))
    blur()
    expect(getByTestId('program-season').props.accessibilityValue.now).toBe(3)
    // Start: the slider comes home while Program is out of sight
    act(() => leaveProgramWorkout())
    expect(getByTestId('program-season').props.accessibilityValue.now).toBe(2)
    // Finish or Exit to Today, then the Program tab
    focus()
    expect(getByTestId('program-season').props.accessibilityValue.now).toBe(2)
  })

  it('brings the slider home when Program is reached another way while its workout is open', () => {
    const rendered = render(<ProgramRoute />, { wrapper })
    const { getByTestId, getByLabelText } = rendered
    stepSeason(rendered, 'increment')
    fireEvent.press(getByLabelText(/^Mon, Nov 30, Lower Body Foundation/))
    blur()
    // Another tab, then Program, with no Back from the workout
    focus()
    expect(getByTestId('program-season').props.accessibilityValue.now).toBe(2)
  })

  it("brings the slider home when the athlete's own week moves on", () => {
    const rendered = render(<ProgramRoute />, { wrapper })
    const { getByTestId } = rendered
    stepSeason(rendered, 'increment')
    stepSeason(rendered, 'increment')
    expect(getByTestId('program-season').props.accessibilityValue.now).toBe(4)
    try {
      mockProgramState.week = 3
      rendered.rerender(<ProgramRoute />)
      expect(getByTestId('program-season').props.accessibilityValue.now).toBe(3)
    } finally {
      mockProgramState.week = 2
    }
  })

  it("locks a week the athlete hasn't unlocked, and the Program tab brings the slider home", () => {
    const rendered = render(<ProgramRoute />, { wrapper })
    const { getByTestId, getByText } = rendered
    stepSeason(rendered, 'increment')
    stepSeason(rendered, 'increment')
    // Week 4 is Train's first; the calendar has nothing for it, so its dates follow week 3's
    expect(getByTestId('program-season').props.accessibilityValue.text).toBe(
      'Week 4, Train, locked'
    )
    expect(getByText('Dec 7 – Dec 13')).toBeTruthy()
    expect(getByTestId('program-week-locked')).toHaveTextContent(
      'Unlocks after your Build check-in.'
    )
    expect(getByTestId('program-week-empty')).toBeTruthy()
    fireEvent.press(getByTestId('tab-program'))
    expect(getByTestId('program-season').props.accessibilityValue.now).toBe(2)
    expect(getByText('This week · Nov 23 – Nov 29')).toBeTruthy()
    expect(mockNavigate).not.toHaveBeenCalled()
  })

  it('reschedules from the month: picks the workout up and moves it to the tapped free date', async () => {
    const { getByTestId, queryByTestId } = render(<ProgramRoute />, { wrapper })
    fireEvent.press(getByTestId('program-view-week'))
    fireEvent.press(getByTestId('program-week-view-month'))
    fireEvent.press(getByTestId('program-month-reschedule'))
    // Past dates and dates with a session take no drop
    expect(queryByTestId('program-month-drop-24')).toBeNull()
    expect(queryByTestId('program-month-drop-27')).toBeNull()
    await act(async () => {
      fireEvent.press(getByTestId('program-month-drop-28'))
    })
    expect(mockMove).toHaveBeenCalledWith({
      ...ATHLETE_DAY,
      sourcePhase: 'GPP',
      sourceWeek: 2,
      sourceDay: 2,
      targetDateISO: '2026-11-28',
    })
    expect(queryByTestId('program-month-drop-29')).toBeNull()
  })

  it('cancels a month move without moving anything', () => {
    const { getByTestId, queryByTestId } = render(<ProgramRoute />, { wrapper })
    fireEvent.press(getByTestId('program-view-week'))
    fireEvent.press(getByTestId('program-week-view-month'))
    fireEvent.press(getByTestId('program-month-reschedule'))
    fireEvent.press(getByTestId('program-month-cancel-move'))
    expect(queryByTestId('program-month-drop-28')).toBeNull()
    expect(mockMove).not.toHaveBeenCalled()
  })

  it("opens the Week view on the week of the month's selected workout, not the last week open", () => {
    mockCalendar = DECEMBER_CALENDAR
    const { getByTestId, getByText, queryByTestId } = render(<ProgramRoute />, { wrapper })
    fireEvent.press(getByTestId('program-view-week'))
    expect(getByText('Nov 22 – 28, 2026')).toBeTruthy()
    fireEvent.press(getByTestId('program-week-view-month'))
    fireEvent.press(getByTestId('program-month-next'))
    expect(getByText('December 2026')).toBeTruthy()
    fireEvent.press(getByTestId('program-month-date-9'))
    fireEvent.press(getByTestId('program-month-view-week'))
    expect(getByText('Dec 6 – 12, 2026')).toBeTruthy()
    // Nothing was picked up, so nothing moves
    expect(getByTestId('program-week-helper')).toHaveTextContent(
      'Drag a workout to another day, or tap Move.'
    )
    expect(queryByTestId('program-week-cancel-move')).toBeNull()
  })

  it("follows the month's Week view hint to the week with the free day, still moving the workout", async () => {
    mockCalendar = DECEMBER_CALENDAR
    const { getByTestId, getByText, queryByTestId } = render(<ProgramRoute />, { wrapper })
    fireEvent.press(getByTestId('program-view-week'))
    fireEvent.press(getByTestId('program-week-view-month'))
    fireEvent.press(getByTestId('program-month-next'))
    fireEvent.press(getByTestId('program-month-date-2'))
    fireEvent.press(getByTestId('program-month-reschedule'))
    expect(getByTestId('program-month-move-hint')).toHaveTextContent(
      'No free day this week in December.'
    )
    fireEvent.press(getByTestId('program-month-move-in-week'))

    expect(getByText('Nov 29 – Dec 5, 2026')).toBeTruthy()
    expect(getByTestId('program-week-helper')).toHaveTextContent(
      'Drag it, or tap a day to move or swap.'
    )
    // Sunday Nov 29 is the week's one free day; the other workouts would swap
    expect(getByTestId('program-week-day-29-target-label')).toHaveTextContent('Move to Sun, Nov 29')
    expect(getByTestId('program-week-day-1-target-label')).toHaveTextContent(
      'Swap with Upper Push/Pull'
    )
    await act(async () => {
      fireEvent.press(getByTestId('program-week-day-29-target'))
    })
    expect(mockMove).toHaveBeenCalledWith({
      ...ATHLETE_DAY,
      sourcePhase: 'GPP',
      sourceWeek: 3,
      sourceDay: 3,
      targetDateISO: '2026-11-29',
    })
    expect(queryByTestId('program-week-cancel-move')).toBeNull()
  })

  // Review round 2, D: on a Saturday, the month says the workout's week has no
  // free day left. Switching to Week with the move carried over said "Tap a
  // free day…" with nothing to tap; it says nothing can take it (no free day,
  // no workout to swap with), with Cancel.
  it('says there is no free day in the Week view when a carried-over move has nowhere to go', () => {
    jest.setSystemTime(new Date(2026, 10, 28, 9, 0, 0))
    mockCalendar = FULL_SATURDAY_CALENDAR
    const { getByTestId, queryByTestId, queryAllByTestId } = render(<ProgramRoute />, { wrapper })
    fireEvent.press(getByTestId('program-view-week'))
    fireEvent.press(getByTestId('program-week-view-month'))
    fireEvent.press(getByTestId('program-month-reschedule'))
    expect(getByTestId('program-month-move-hint')).toHaveTextContent('No free day left this week.')

    fireEvent.press(getByTestId('program-month-view-week'))
    expect(getByTestId('program-week-title')).toHaveTextContent('Nov 22 – 28, 2026')
    expect(getByTestId('program-week-helper')).toHaveTextContent(
      'No free day or workout to swap with this week.'
    )
    expect(queryAllByTestId(/^program-week-day-\d+-target$/)).toHaveLength(0)

    fireEvent.press(getByTestId('program-week-cancel-move'))
    expect(getByTestId('program-week-helper')).toHaveTextContent(
      'Drag a workout to another day, or tap Move.'
    )
    expect(queryByTestId('program-week-cancel-move')).toBeNull()
    expect(mockMove).not.toHaveBeenCalled()
  })

  it("says there is no free day when today's workout is picked up in the Week view on a full week", () => {
    jest.setSystemTime(new Date(2026, 10, 28, 9, 0, 0))
    mockCalendar = FULL_SATURDAY_CALENDAR
    const { getByTestId } = render(<ProgramRoute />, { wrapper })
    fireEvent.press(getByTestId('program-view-week'))
    fireEvent.press(getByTestId('program-week-day-28-move'))
    expect(getByTestId('program-week-helper')).toHaveTextContent(
      'No free day or workout to swap with this week.'
    )
    expect(getByTestId('program-week-cancel-move')).toBeTruthy()
  })

  it('switches to another tab through the router', () => {
    const { getByTestId } = render(<ProgramRoute />, { wrapper })
    fireEvent.press(getByTestId('tab-today'))
    expect(mockNavigate).toHaveBeenCalledWith('/(athlete)')
  })
})
