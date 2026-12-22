import React from 'react'
import { act, fireEvent, render } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../tamagui.config'

type Row = { startedAt: number; completedAt?: number; status: string } & Record<string, unknown>
/** Every session the athlete has. Undefined while the month loads. */
let mockSessions: Row[] | undefined = []
let mockProgress: 'loading' | 'none' | undefined
let mockWeeksOnPlan = 0
let mockProgram: { sportName?: string | null } | null | undefined = null
// The session Today offers to resume (`getCurrentSession`)
let mockCurrent: { _id: string } | null | undefined = null
let mockCrossedOff: string | null | 'unknown' = null
let mockFocused = true
const mockProgressArgs: unknown[] = []
const mockRemember = jest.fn()
const mockNavigate = jest.fn()
const mockPush = jest.fn()

const mockPlacedAt = (row: Row) =>
  row.status === 'completed' ? (row.completedAt ?? row.startedAt) : row.startedAt

/** What `getProgressSummary` counts from the sessions. */
const mockSummary = () => {
  if (mockProgress === 'loading') return undefined
  if (mockProgress === 'none') return null
  const rows = mockSessions ?? []
  return {
    weeksOnPlan: mockWeeksOnPlan,
    history: {
      workoutsPerWeek: 3,
      finishedAt: rows
        .filter((row) => row.status === 'completed')
        .map(mockPlacedAt)
        .sort((a, b) => a - b),
      unfinished: rows
        .filter((row) => row.status !== 'completed')
        .map((row) => ({ id: row._id, startedAt: row.startedAt })),
    },
  }
}

jest.mock('convex/react', () => ({
  useQuery: (name: string, args: unknown) => {
    if (args === 'skip') return undefined
    if (name === 'userPrograms.getProgressSummary') {
      mockProgressArgs.push(args)
      return mockSummary()
    }
    if (name === 'userPrograms.getCurrentProgramState') return mockProgram
    if (name === 'gppWorkoutSessions.getCurrentSession') return mockCurrent
    return undefined
  },
  useQueries: (queries: Record<string, { args: { from: number; to: number } }>) =>
    Object.fromEntries(
      Object.entries(queries).map(([key, { args }]) => [
        key,
        mockSessions?.filter(
          (row) => mockPlacedAt(row) >= args.from && mockPlacedAt(row) < args.to
        ),
      ])
    ),
}))

jest.mock('../../convex/_generated/api', () => ({
  api: {
    gppWorkoutSessions: {
      getHistoryRange: 'gppWorkoutSessions.getHistoryRange',
      getCurrentSession: 'gppWorkoutSessions.getCurrentSession',
    },
    userPrograms: {
      getProgressSummary: 'userPrograms.getProgressSummary',
      getCurrentProgramState: 'userPrograms.getCurrentProgramState',
    },
  },
}))

jest.mock('../../lib/crossedOffStorage', () => ({
  crossedOffStore: {
    read: async () => mockCrossedOff,
    write: async (...args: unknown[]) => mockRemember(...args),
  },
}))

jest.mock('expo-router', () => ({
  useRouter: () => ({ navigate: mockNavigate, push: mockPush, back: jest.fn() }),
  useIsFocused: () => mockFocused,
}))

jest.mock('react-native-reanimated', () => jest.requireActual('../../jest/reanimatedMock'))
let mockReduced = true
jest.mock('../../hooks/useReducedMotion', () => ({ useReducedMotion: () => mockReduced }))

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

/** Wednesday, November 25, 2026, at noon where the test runs. */
const NOW = new Date(2026, 10, 25, 12).getTime()
const at = (month: number, date: number, hour = 9) =>
  new Date(2026, month - 1, date, hour).getTime()

/** A finished session by default, this morning. */
const session = ({ startedAt = at(11, 25), ...overrides }: Record<string, unknown> = {}): Row => ({
  _id: 'session_1',
  templateId: 'template_1',
  startedAt: startedAt as number,
  completedAt: (startedAt as number) + 45 * 60_000,
  status: 'completed',
  name: 'Lower Body Foundation',
  phase: 'GPP',
  ...overrides,
})

const renderPage = async () => {
  const view = render(<HistoryPage />, { wrapper: AllTheProviders })
  // The device answers which workout it last crossed off
  await act(async () => {})
  return view
}

/** Boards on screen: SportBoard is the only element read aloud as an image. */
function boardsOf(rendered: ReturnType<typeof render>) {
  return rendered.UNSAFE_root.findAll(
    (node) => typeof node.type === 'string' && node.props.accessibilityRole === 'image'
  )
}

describe('History tab', () => {
  beforeEach(() => {
    jest.useFakeTimers({ now: NOW })
    mockSessions = []
    mockProgress = undefined
    mockWeeksOnPlan = 0
    mockProgram = null
    mockCurrent = null
    mockCrossedOff = null
    mockFocused = true
    mockReduced = true
    mockProgressArgs.length = 0
    mockRemember.mockReset()
    mockNavigate.mockReset()
    mockPush.mockReset()
    mockAuth = { user: { _id: 'user_1', name: 'Test Athlete' }, isLoading: false }
  })
  afterEach(() => jest.useRealTimers())

  describe('loading and empty', () => {
    it('shows the loading state until the counts and the month arrive', async () => {
      mockProgress = 'loading'
      const view = await renderPage()
      expect(view.getByTestId('history-loading')).toBeTruthy()
      expect(view.queryByTestId('history')).toBeNull()
      expect(view.queryByTestId('history-empty')).toBeNull()
    })

    it('stays loading until it knows which session Today resumes', async () => {
      mockSessions = [session({ status: 'in_progress' })]
      mockCurrent = undefined
      const view = await renderPage()
      expect(view.getByTestId('history-loading')).toBeTruthy()
      expect(view.queryByTestId('history-session-session_1')).toBeNull()
    })

    it('waits for the sport before drawing an empty History board on a cold start', async () => {
      rememberAthleteSport(null)
      mockProgram = undefined
      const view = await renderPage()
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

    it('stays loading while signed out (the queries skip)', async () => {
      mockAuth = { user: null, isLoading: false }
      expect((await renderPage()).getByTestId('history-loading')).toBeTruthy()
    })

    it('shows History empty as the board screen, with the play already drawn', async () => {
      const view = await renderPage()
      expect(view.getByText('No workouts logged yet')).toBeTruthy()
      expect(boardsOf(view)).toHaveLength(1)
      expect(paint(view.getByTestId('history-empty')).backgroundColor).toBe(
        sportTheme('basketball', mockScheme).boardSurface.hex
      )
      fireEvent.press(view.getByTestId('history-empty-start'))
      expect(mockNavigate).toHaveBeenCalledWith('/(athlete)')
    })

    it('leaves the session Today resumes out of the log, and shows History empty', async () => {
      mockSessions = [session({ status: 'in_progress' })]
      mockCurrent = { _id: 'session_1' }
      const view = await renderPage()
      expect(view.queryByText('Lower Body Foundation')).toBeNull()
      expect(view.getByTestId('history-empty')).toBeTruthy()
    })

    it("paints in the athlete's sport", async () => {
      mockProgram = { sportName: 'Soccer' }
      expect(paint((await renderPage()).getByTestId('history-empty')).backgroundColor).toBe(
        sportTheme('soccer', mockScheme).boardSurface.hex
      )
    })
  })

  describe('the words above the calendar', () => {
    it("asks for them by the athlete's local day", async () => {
      await renderPage()
      expect(mockProgressArgs[0]).toEqual({
        today: '2026-11-25',
        timezoneOffsetMinutes: new Date().getTimezoneOffset(),
      })
    })

    it('lead with this week, then the streak, then every workout', async () => {
      mockWeeksOnPlan = 3
      mockSessions = [
        session(),
        session({ _id: 's2', startedAt: at(11, 23) }),
        session({ _id: 's3', startedAt: at(11, 11) }),
        session({ _id: 's4', startedAt: at(11, 3) }),
      ]
      const view = await renderPage()
      expect(view.getByTestId('history-heading')).toHaveTextContent('2 of 3 this week')
      expect(view.getByTestId('history-streak')).toHaveTextContent('3 weeks on plan')
      expect(view.getByTestId('history-supporting')).toHaveTextContent(/^4 workouts, /)
    })

    it('leave the streak out until there are two weeks, with no zero or lost-streak copy', async () => {
      mockWeeksOnPlan = 1
      mockSessions = [session()]
      const view = await renderPage()
      expect(view.queryByTestId('history-streak')).toBeNull()
      expect(view.queryByText(/streak|on plan/i)).toBeNull()
    })
  })

  describe('the list', () => {
    it('shows this week as instrument rows: name, date, minutes and phase word', async () => {
      mockSessions = [
        session({ totalDurationSeconds: 42 * 60 }),
        session({ _id: 'older', startedAt: at(11, 18) }),
      ]
      const view = await renderPage()
      expect(view.getByTestId('history-list-title')).toHaveTextContent('This week')
      expect(view.getByTestId('history-session-session_1-name')).toHaveTextContent(
        'Lower Body Foundation'
      )
      expect(view.getByTestId('history-session-session_1-meta')).toHaveTextContent(
        'Wed, Nov 25 · 42 min · Build'
      )
      expect(view.queryByTestId('history-session-older')).toBeNull()
      expect(view.queryByText(/GPP/)).toBeNull()
      // The tab bar already says History, and the tab layout draws it
      expect(view.queryByTestId('history-title')).toBeNull()
      expect(view.queryByTestId('history-tab-bar')).toBeNull()
      expect(boardsOf(view)).toHaveLength(0)
    })

    it('lists every unfinished session but the one Today resumes, so none is hidden', async () => {
      mockSessions = [
        session({ _id: 'resume', status: 'in_progress' }),
        session({ _id: 'extra', status: 'in_progress', startedAt: at(11, 24) }),
        session({ _id: 'quit', status: 'abandoned', startedAt: at(11, 23) }),
      ]
      mockCurrent = { _id: 'resume' }
      const view = await renderPage()
      expect(view.queryByTestId('history-session-resume')).toBeNull()
      expect(view.getByTestId('history-session-extra-meta')).toHaveTextContent(/^Not finished · /)
      expect(view.getByTestId('history-session-quit-meta')).toHaveTextContent(/^Not finished · /)
      expect(view.queryByText(/abandoned/i)).toBeNull()
    })

    it("opens a finished session's own review by session id, with Back to History", async () => {
      mockSessions = [session({ _id: 'done' })]
      fireEvent.press((await renderPage()).getByTestId('history-session-done'))
      expect(mockPush).toHaveBeenCalledWith({
        pathname: '/(athlete)/workout/review/[id]',
        params: { id: 'done', from: 'history' },
      })
    })

    it('opens the workout of a session not finished, from History, so Back returns here', async () => {
      mockSessions = [session({ _id: 'quit', templateId: 'template_9', status: 'abandoned' })]
      fireEvent.press((await renderPage()).getByTestId('history-session-quit'))
      expect(mockPush).toHaveBeenCalledWith({
        pathname: '/(athlete)/workout/[id]',
        params: { id: 'template_9', from: 'history' },
      })
    })
  })

  describe('the calendar', () => {
    const seasons = () => [
      session(),
      session({ _id: 'tue', startedAt: at(11, 10), name: 'Upper Push/Pull' }),
      session({ _id: 'oct', startedAt: at(10, 6), name: 'Power & Conditioning' }),
      session({ _id: 'sep', startedAt: at(9, 8) }),
    ]
    const dayButton = (view: ReturnType<typeof render>, name: string) =>
      view.getByRole('button', { name })

    it("a day shows only its own workouts, and tapping it again goes back to the week's", async () => {
      mockSessions = seasons()
      const view = await renderPage()
      const day = 'Tuesday, November 10. 1 workout done.'
      fireEvent.press(dayButton(view, day))
      expect(view.getByTestId('history-list-title')).toHaveTextContent('Tuesday, November 10')
      expect(view.getByTestId('history-session-tue-meta')).toHaveTextContent(/^Build$/)
      expect(view.queryByTestId('history-session-session_1')).toBeNull()
      fireEvent.press(dayButton(view, day))
      expect(view.getByTestId('history-list-title')).toHaveTextContent('This week')
    })

    it('an earlier month lists the whole month, and This week comes back', async () => {
      mockSessions = seasons()
      const view = await renderPage()
      expect(view.queryByTestId('history-calendar-return')).toBeNull()
      fireEvent.press(view.getByTestId('history-calendar-previous'))
      expect(view.getByTestId('history-calendar-title')).toHaveTextContent('October 2026')
      expect(view.getByTestId('history-list-title')).toHaveTextContent('1 workout in October')
      fireEvent.press(view.getByTestId('history-session-oct'))
      expect(mockPush).toHaveBeenCalledTimes(1)
      fireEvent.press(view.getByTestId('history-calendar-return'))
      expect(view.getByTestId('history-calendar-title')).toHaveTextContent('November 2026')
      expect(view.getByTestId('history-list-title')).toHaveTextContent('This week')
    })

    it('reaches the first month through the list of months, and stops there', async () => {
      mockSessions = seasons()
      const view = await renderPage()
      fireEvent.press(view.getByTestId('history-calendar-choose-month'))
      fireEvent.press(view.getByRole('button', { name: 'September 2026, 1 workout done' }))
      expect(view.getByTestId('history-calendar-title')).toHaveTextContent('September 2026')
      expect(view.getByTestId('history-calendar-previous').props.accessibilityState).toMatchObject({
        disabled: true,
      })
      expect(view.getByTestId('history-session-sep')).toBeTruthy()
    })

    it('puts a workout that ran past midnight on the day it finished', async () => {
      mockSessions = [
        session({ _id: 'late', startedAt: at(11, 23, 23), completedAt: at(11, 24, 1) }),
      ]
      const view = await renderPage()
      expect(dayButton(view, 'Tuesday, November 24. 1 workout done.')).toBeTruthy()
      expect(view.getByTestId('history-session-late-meta')).toHaveTextContent(/^Tue, Nov 24/)
    })
  })

  describe("today's cross", () => {
    beforeEach(() => {
      mockReduced = false
    })

    it('draws itself the first time, once, and is remembered for this athlete', async () => {
      mockSessions = [session()]
      const view = await renderPage()
      expect(
        view.getByTestId('calendar-cross-drawing', { includeHiddenElements: true })
      ).toBeTruthy()
      expect(mockRemember.mock.calls).toEqual([['user_1', 'session_1']])
      act(() => jest.advanceTimersByTime(2000))
      expect(
        view.queryByTestId('calendar-cross-drawing', { includeHiddenElements: true })
      ).toBeNull()
      expect(mockRemember).toHaveBeenCalledTimes(1)
    })

    it.each([
      ['it was already crossed off', () => (mockCrossedOff = 'session_1')],
      ['the device cannot say', () => (mockCrossedOff = 'unknown')],
      ['Reduce Motion is on', () => (mockReduced = true)],
      ['the workout was yesterday', () => (mockSessions = [session({ startedAt: at(11, 24) })])],
    ])('stays still when %s', async (_why, arrange) => {
      mockSessions = [session()]
      arrange()
      const view = await renderPage()
      expect(view.getByTestId('history-calendar')).toBeTruthy()
      expect(
        view.queryByTestId('calendar-cross-drawing', { includeHiddenElements: true })
      ).toBeNull()
    })

    it('waits for the athlete to come back to History, and turns to this month', async () => {
      mockSessions = [session({ _id: 'oct', startedAt: at(10, 6) })]
      const view = await renderPage()
      fireEvent.press(view.getByTestId('history-calendar-previous'))
      // They leave, finish a workout, and come back
      mockFocused = false
      mockSessions = [session(), ...mockSessions]
      view.rerender(<HistoryPage />)
      expect(mockRemember).not.toHaveBeenCalled()
      mockFocused = true
      view.rerender(<HistoryPage />)
      expect(view.getByTestId('history-calendar-title')).toHaveTextContent('November 2026')
      expect(
        view.getByTestId('calendar-cross-drawing', { includeHiddenElements: true })
      ).toBeTruthy()
    })
  })

  it.each(SPORT_SCHEMES)(
    'sits on the %s instrument ground with no phase fill or Electric Blue',
    async (scheme) => {
      mockScheme = scheme
      try {
        mockSessions = [session({ totalDurationSeconds: 42 * 60 })]
        const { getByTestId } = await renderPage()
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
