import React from 'react'
import { fireEvent, render } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../tamagui.config'

let mockSessions: unknown[] | undefined = []
let mockProgress: { daysCompleted: number; weeksOnPlan: number } | null | undefined = null
let mockProgram: { sportName?: string | null } | null | undefined = null
// The session Today offers to resume (`getCurrentSession`)
let mockCurrent: { _id: string } | null | undefined = null
// Program's calendar (`getFullProgramCalendar`); null when there is no plan
let mockCalendar: { calendarData: Record<string, unknown> } | null | undefined = null
const mockCalendarArgs: unknown[] = []
const mockProgressArgs: unknown[] = []
const mockQueryNames: string[] = []
const mockNavigate = jest.fn()
const mockPush = jest.fn()

jest.mock('convex/react', () => ({
  useQuery: (name: string, args: unknown) => {
    mockQueryNames.push(name)
    if (name === 'gppWorkoutSessions.getHistory') return mockSessions
    if (name === 'userPrograms.getProgressSummary') {
      mockProgressArgs.push(args)
      return mockProgress
    }
    if (name === 'userPrograms.getCurrentProgramState') return mockProgram
    if (name === 'gppWorkoutSessions.getCurrentSession') return mockCurrent
    if (name === 'workoutCalendar.getFullProgramCalendar') {
      mockCalendarArgs.push(args)
      return args === 'skip' ? undefined : mockCalendar
    }
    return undefined
  },
}))

jest.mock('../../convex/_generated/api', () => ({
  api: {
    gppWorkoutSessions: {
      getHistory: 'gppWorkoutSessions.getHistory',
      getCurrentSession: 'gppWorkoutSessions.getCurrentSession',
    },
    userPrograms: {
      getProgressSummary: 'userPrograms.getProgressSummary',
      getCurrentProgramState: 'userPrograms.getCurrentProgramState',
    },
    workoutSessions: { getHistory: 'workoutSessions.getHistory' },
    workoutCalendar: { getFullProgramCalendar: 'workoutCalendar.getFullProgramCalendar' },
  },
}))

jest.mock('expo-router', () => ({
  useRouter: () => ({ navigate: mockNavigate, push: mockPush, back: jest.fn() }),
}))

jest.mock('react-native-reanimated', () => jest.requireActual('../../jest/reanimatedMock'))
jest.mock('../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }))

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
}))

let mockScheme: 'chalkboard' | 'whiteboard' = 'whiteboard'
jest.mock('../../hooks/useSportScheme', () => ({ useSportScheme: () => mockScheme }))

let mockAuth = { user: { _id: 'user_1', name: 'Test Athlete' } as unknown, isLoading: false }
jest.mock('../../hooks/useAuth', () => ({ useAuth: () => mockAuth }))

import HistoryPage from '../(athlete)/history'
import { SPORT_SCHEMES, paint, paintedColors, sportPaint } from '../../jest/sportPaint'
import { SportOwner } from '../../hooks/useRememberAthleteSport'
import { rememberAthleteSport } from '../../lib/loadingMark'
import { sportTheme } from '../../lib/sportTokens'

const AllTheProviders = ({ children }: { children: React.ReactNode }) => (
  <TamaguiProvider config={config}>{children}</TamaguiProvider>
)

const session = (overrides: Record<string, unknown>) => ({
  _id: 'session_1',
  templateId: 'template_1',
  // A second ago, so the row is in This week except in the first second of a Monday
  startedAt: Date.now() - 1000,
  status: 'completed',
  templateName: 'Lower Body Foundation',
  templateSnapshot: {
    name: 'Lower Body Foundation',
    phase: 'GPP',
    week: 1,
    day: 1,
    workoutDate: 0,
  },
  ...overrides,
})

/** Boards on screen: SportBoard is the only element read aloud as an image. */
function boardsOf(rendered: ReturnType<typeof render>) {
  return rendered.UNSAFE_root.findAll(
    (node) => typeof node.type === 'string' && node.props.accessibilityRole === 'image'
  )
}

describe('History tab', () => {
  beforeEach(() => {
    mockSessions = []
    mockProgress = null
    mockProgram = null
    mockCurrent = null
    mockCalendar = null
    mockCalendarArgs.length = 0
    mockQueryNames.length = 0
    mockProgressArgs.length = 0
    mockNavigate.mockReset()
    mockPush.mockReset()
    mockAuth = { user: { _id: 'user_1', name: 'Test Athlete' }, isLoading: false }
  })

  it('reads GPP sessions, not the removed trainer-era sessions', () => {
    render(<HistoryPage />, { wrapper: AllTheProviders })
    expect(mockQueryNames).toContain('gppWorkoutSessions.getHistory')
    expect(mockQueryNames).not.toContain('workoutSessions.getHistory')
  })

  it('shows the loading state until sessions and progress arrive', () => {
    mockSessions = undefined
    const { getByTestId, getByText, queryByTestId } = render(<HistoryPage />, {
      wrapper: AllTheProviders,
    })
    expect(getByTestId('history-loading')).toBeTruthy()
    expect(getByText('Loading…', { includeHiddenElements: true })).toBeTruthy() // hidden from screen readers until the 450 ms delay
    expect(queryByTestId('history')).toBeNull()
    expect(queryByTestId('history-empty')).toBeNull()
  })

  it('waits for the sport before drawing an empty History board on a cold start', () => {
    rememberAthleteSport(null)
    mockProgram = undefined
    const view = render(<HistoryPage />, { wrapper: AllTheProviders })
    expect(view.getByTestId('history-loading')).toBeTruthy()
    expect(view.queryByTestId('history-empty')).toBeNull()
    mockProgram = { sportName: 'Soccer' }
    view.rerender(<HistoryPage />)
    expect(view.getByTestId('history-empty')).toBeTruthy()
  })

  it('ignores a previous account’s sport while a new program is pending', () => {
    const page = (owner: string) => (
      <SportOwner.Provider value={owner}>
        <HistoryPage />
      </SportOwner.Provider>
    )
    mockProgram = { sportName: 'Basketball' }
    const view = render(page('first'), { wrapper: AllTheProviders })
    expect(view.getByTestId('history-empty')).toBeTruthy()
    mockProgram = undefined
    view.rerender(page('second'))
    expect(view.getByTestId('history-loading')).toBeTruthy()
    mockProgram = { sportName: 'Soccer' }
    view.rerender(page('second'))
    expect(view.getByTestId('history-empty')).toBeTruthy()
  })

  it('stays loading while signed out (the queries skip)', () => {
    mockAuth = { user: null, isLoading: false }
    mockSessions = undefined
    mockProgress = undefined
    const { getByTestId } = render(<HistoryPage />, { wrapper: AllTheProviders })
    expect(getByTestId('history-loading')).toBeTruthy()
  })

  it("asks for weeks on plan by the athlete's local day", () => {
    render(<HistoryPage />, { wrapper: AllTheProviders })
    expect(mockProgressArgs[0]).toEqual({
      today: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      timezoneOffsetMinutes: new Date().getTimezoneOffset(),
    })
  })

  // Design audit F06: progress and weeks on plan live on History, as one line
  it('says how many workouts are done and how many weeks in a row were on plan', () => {
    mockProgress = { daysCompleted: 5, weeksOnPlan: 3 }
    mockSessions = [session({ totalDurationSeconds: 42 * 60 })]
    const { getByTestId } = render(<HistoryPage />, { wrapper: AllTheProviders })
    expect(getByTestId('history-supporting')).toHaveTextContent('5 workouts done · 3 weeks on plan')
  })

  it('leaves weeks on plan out until there are two, with no zero or lost-streak copy', () => {
    mockProgress = { daysCompleted: 4, weeksOnPlan: 1 }
    mockSessions = [session({ totalDurationSeconds: 42 * 60 })]
    const { getByTestId, queryByText } = render(<HistoryPage />, { wrapper: AllTheProviders })
    expect(getByTestId('history-supporting')).toHaveTextContent('4 workouts done')
    expect(queryByText(/streak|on plan/i)).toBeNull()
  })

  it('lists a finished session as an instrument row: name, date, minutes, phase word, Done', () => {
    mockSessions = [session({ totalDurationSeconds: 42 * 60 })]
    const rendered = render(<HistoryPage />, { wrapper: AllTheProviders })
    const { getByTestId, queryByText } = rendered
    // No screen title: the tab bar already says History
    expect(rendered.queryByTestId('history-title')).toBeNull()
    expect(getByTestId('history-session-session_1-name')).toHaveTextContent('Lower Body Foundation')
    expect(getByTestId('history-session-session_1-meta')).toHaveTextContent(
      /^\w{3}, \w{3} \d{1,2} · 42 min · Build$/
    )
    expect(getByTestId('history-session-session_1-status')).toHaveTextContent('Done')
    expect(getByTestId('history-week-0')).toHaveTextContent(/This week/i)
    expect(queryByText(/GPP/)).toBeNull()
    // History with a session is an instrument screen: no play.
    expect(boardsOf(rendered)).toHaveLength(0)
  })

  it('falls back to the template name when a session has no snapshot', () => {
    mockSessions = [
      session({ templateSnapshot: undefined, templateName: 'Upper Push/Pull', phase: 'SPP' }),
    ]
    const { getByTestId } = render(<HistoryPage />, { wrapper: AllTheProviders })
    expect(getByTestId('history-session-session_1-name')).toHaveTextContent('Upper Push/Pull')
    expect(getByTestId('history-session-session_1-meta')).toHaveTextContent(/· Train$/)
  })

  it('says Not finished in words for an abandoned session', () => {
    mockSessions = [
      session({ _id: 'done', status: 'completed' }),
      session({ _id: 'quit', status: 'abandoned', startedAt: Date.now() - 2 * 60 * 60 * 1000 }),
    ]
    const { getByTestId, queryByText } = render(<HistoryPage />, { wrapper: AllTheProviders })
    expect(getByTestId('history-session-done-status')).toHaveTextContent('Done')
    expect(getByTestId('history-session-quit-status')).toHaveTextContent('Not finished')
    expect(queryByText(/abandoned/i)).toBeNull()
  })

  it('leaves the session Today resumes out of the log, and shows History empty', () => {
    mockSessions = [session({ status: 'in_progress' })]
    mockCurrent = { _id: 'session_1' }
    const { queryByText, getByTestId } = render(<HistoryPage />, { wrapper: AllTheProviders })
    expect(queryByText('Lower Body Foundation')).toBeNull()
    expect(getByTestId('history-empty')).toBeTruthy()
  })

  it('stays loading until it knows which session Today resumes', () => {
    mockSessions = [session({ status: 'in_progress' })]
    mockCurrent = undefined
    const { getByTestId, queryByTestId } = render(<HistoryPage />, { wrapper: AllTheProviders })
    expect(getByTestId('history-loading')).toBeTruthy()
    expect(queryByTestId('history-session-session_1')).toBeNull()
  })

  it('lists every other unfinished session as Not finished, so none is hidden', () => {
    // Two live sessions: Today resumes one, History shows the other
    mockSessions = [
      session({ _id: 'resume', status: 'in_progress' }),
      session({ _id: 'extra', status: 'in_progress', startedAt: Date.now() - 2 * 60 * 60 * 1000 }),
      session({ _id: 'quit', status: 'abandoned', startedAt: Date.now() - 3 * 60 * 60 * 1000 }),
    ]
    mockCurrent = { _id: 'resume' }
    const { getByTestId, queryByTestId } = render(<HistoryPage />, { wrapper: AllTheProviders })
    expect(queryByTestId('history-session-resume-status')).toBeNull()
    expect(getByTestId('history-session-extra-status')).toHaveTextContent('Not finished')
    expect(getByTestId('history-session-quit-status')).toHaveTextContent('Not finished')
  })

  it("opens a finished session's own review by session id, with Back to History", () => {
    mockSessions = [session({ _id: 'done', status: 'completed' })]
    const { getByTestId } = render(<HistoryPage />, { wrapper: AllTheProviders })
    fireEvent.press(getByTestId('history-session-done'))
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/(athlete)/workout/review/[id]',
      params: { id: 'done', from: 'history' },
    })
  })

  it('opens the workout of a session not finished, from History, so Back returns here', () => {
    mockSessions = [session({ _id: 'quit', templateId: 'template_9', status: 'abandoned' })]
    const { getByTestId } = render(<HistoryPage />, { wrapper: AllTheProviders })
    fireEvent.press(getByTestId('history-session-quit'))
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/(athlete)/workout/[id]',
      params: { id: 'template_9', from: 'history' },
    })
  })

  it('makes each row a button that says where it goes, with a chevron', () => {
    mockSessions = [
      session({ _id: 'done', status: 'completed' }),
      session({ _id: 'quit', status: 'abandoned', startedAt: Date.now() - 2 * 60 * 60 * 1000 }),
    ]
    const { getByTestId } = render(<HistoryPage />, { wrapper: AllTheProviders })
    const done = getByTestId('history-session-done')
    const quit = getByTestId('history-session-quit')
    expect([done.props.accessibilityRole, quit.props.accessibilityRole]).toEqual([
      'button',
      'button',
    ])
    expect(done.props.accessibilityLabel).toMatch(
      /^Lower Body Foundation, \w{3}, \w{3} \d{1,2}\. Open review\.$/
    )
    expect(quit.props.accessibilityLabel).toMatch(
      /^Lower Body Foundation, \w{3}, \w{3} \d{1,2}\. Not finished\. Open workout\.$/
    )
    // The chevron is decoration, hidden from VoiceOver
    expect(getByTestId('history-session-done-trail', { includeHiddenElements: true })).toBeTruthy()
    expect(getByTestId('history-session-quit-trail', { includeHiddenElements: true })).toBeTruthy()
  })

  const localISO = (date: Date) =>
    `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
  const planned = (name: string) => ({
    templateId: name,
    name,
    phase: 'GPP',
    week: 1,
    day: 1,
    exerciseCount: 5,
    estimatedDurationMinutes: 40,
    isCompleted: false,
  })
  const plannedToday = (name: string) => {
    const today = localISO(new Date())
    return { calendarData: { [today]: { date: today, workouts: [planned(name)] } } }
  }

  it("shows History empty as this week of the athlete's own plan, with today's workout", () => {
    const today = localISO(new Date())
    mockCalendar = plannedToday('Upper Push/Pull')
    const rendered = render(<HistoryPage />, { wrapper: AllTheProviders })
    expect(rendered.getByText('Your training week')).toBeTruthy()
    expect(rendered.getByText('Your first entry goes here')).toBeTruthy()
    expect(rendered.getByTestId(`history-empty-day-${today}-status`)).toHaveTextContent('Plan')
    expect(rendered.getByTestId('history-empty-focus-title')).toHaveTextContent('Upper Push/Pull')
    expect(rendered.getByTestId('history-empty-focus-body')).toHaveTextContent(
      '40 min · 5 exercises'
    )
    // The journal replaces the drawn play
    expect(boardsOf(rendered)).toHaveLength(0)
    expect(paint(rendered.getByTestId('history-empty')).backgroundColor).toBe(
      sportTheme('basketball', mockScheme).boardSurface.hex
    )
  })

  it("reads the plan with Today's day args, and only while History is empty", () => {
    render(<HistoryPage />, { wrapper: AllTheProviders })
    expect(mockCalendarArgs[mockCalendarArgs.length - 1]).toEqual({
      today: localISO(new Date()),
      timezoneOffsetMinutes: new Date().getTimezoneOffset(),
    })
    mockCalendarArgs.length = 0
    mockSessions = [session({})]
    render(<HistoryPage />, { wrapper: AllTheProviders })
    expect(mockCalendarArgs.every((args) => args === 'skip')).toBe(true)
  })

  it('stays loading until the plan arrives', () => {
    mockCalendar = undefined
    const { getByTestId, queryByTestId } = render(<HistoryPage />, { wrapper: AllTheProviders })
    expect(getByTestId('history-loading')).toBeTruthy()
    expect(queryByTestId('history-empty')).toBeNull()
  })

  it('says there is no plan yet, with no made-up week, when the athlete has none', () => {
    mockCalendar = null
    const { getByTestId, queryByTestId } = render(<HistoryPage />, { wrapper: AllTheProviders })
    expect(getByTestId('history-empty-focus-title')).toHaveTextContent('No plan yet')
    expect(queryByTestId('history-empty-week')).toBeNull()
    fireEvent.press(getByTestId('history-empty-start'))
    expect(mockNavigate).toHaveBeenCalledWith('/(athlete)')
  })

  it('opens the exact planned workout even if an older one was missed', () => {
    const yesterday = new Date()
    yesterday.setDate(yesterday.getDate() - 1)
    const date = localISO(yesterday)
    mockCalendar = {
      calendarData: {
        [date]: { date, workouts: [planned('Earlier workout')] },
        ...plannedToday('Lower Body Foundation').calendarData,
      },
    }
    const { getByTestId } = render(<HistoryPage />, { wrapper: AllTheProviders })
    expect(getByTestId('history-empty-start')).toHaveTextContent('View workout')
    fireEvent.press(getByTestId('history-empty-start'))
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/(athlete)/workout/[id]',
      params: { id: 'Lower Body Foundation', from: 'history' },
    })
  })

  it('opens Program on a rest day', () => {
    mockCalendar = { calendarData: {} }
    const { getByTestId } = render(<HistoryPage />, { wrapper: AllTheProviders })
    expect(getByTestId('history-empty-focus-title')).toHaveTextContent('Take today to recover')
    fireEvent.press(getByTestId('history-empty-start'))
    expect(mockNavigate).toHaveBeenCalledWith('/(athlete)/program')
  })

  it('switches from the journal to the list once the first workout is saved', () => {
    mockCalendar = plannedToday('Lower Body Foundation')
    const view = render(<HistoryPage />, { wrapper: AllTheProviders })
    expect(view.getByTestId('history-empty')).toBeTruthy()
    mockSessions = [session({ totalDurationSeconds: 32 * 60 })]
    view.rerender(<HistoryPage />)
    expect(view.queryByTestId('history-empty')).toBeNull()
    expect(view.getByTestId('history-session-session_1-status')).toHaveTextContent('Done')
  })

  it("paints in the athlete's sport", () => {
    mockProgram = { sportName: 'Soccer' }
    const { getByTestId } = render(<HistoryPage />, { wrapper: AllTheProviders })
    expect(paint(getByTestId('history-empty')).backgroundColor).toBe(
      sportTheme('soccer', mockScheme).boardSurface.hex
    )
  })

  it('leaves the tab bar to the tab layout until slice 3', () => {
    mockSessions = [session({})]
    const { queryByTestId } = render(<HistoryPage />, { wrapper: AllTheProviders })
    expect(queryByTestId('history-tab-bar')).toBeNull()
  })

  it.each(SPORT_SCHEMES)(
    'sits on the %s instrument ground with no phase fill or Electric Blue',
    (scheme) => {
      mockScheme = scheme
      try {
        mockSessions = [session({ totalDurationSeconds: 42 * 60 })]
        const { getByTestId } = render(<HistoryPage />, { wrapper: AllTheProviders })
        const root = getByTestId('history') as unknown as Parameters<typeof paintedColors>[0]
        expect(paint(root).backgroundColor).toBe(sportPaint(scheme).ground)
        const fills = ['#3B82F6', '#1D4ED8', '#1E3A8A', '#BFDBFE', '#60A5FA']
        expect(paintedColors(root).filter((c) => [...fills, '#2563EB'].includes(c))).toEqual([])
      } finally {
        mockScheme = 'whiteboard'
      }
    }
  )
})
