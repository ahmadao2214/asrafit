import React from 'react'
import { AppState } from 'react-native'
import { act, fireEvent, render } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../tamagui.config'

type Row = { startedAt: number; completedAt?: number; status: string } & Record<string, unknown>
/** Every session the athlete has. Undefined while they load. */
let mockSessions: Row[] | undefined = []
let mockOutline: 'loading' | 'none' | undefined
/** Answers in place of the block that starts here. */
let mockBlock: ((from: number, to: number) => Error | undefined) | undefined
const mockAsked = new Set<string>()
let mockProgram: { sportName?: string | null } | null | undefined = null
// The session Today offers to resume (`getCurrentSession`)
let mockCurrent: { _id: string } | null | undefined = null
let mockCrossedOff: string[] | 'unknown' = []
let mockFocused = true
const mockRemember = jest.fn()
const mockNavigate = jest.fn()
const mockPush = jest.fn()

const mockPlacedAt = (row: Row) => row.completedAt ?? row.startedAt

/** `getHistoryOutline`, for an athlete on three a week. */
const mockOutlineOf = () => {
  if (mockOutline === 'loading') return undefined
  if (mockOutline === 'none') return null
  const starts = (mockSessions ?? []).map(mockPlacedAt)
  return {
    userProgramId: 'program_1',
    workoutsPerWeek: 3,
    firstAt: starts.length > 0 ? Math.min(...starts) : null,
  }
}

jest.mock('convex/react', () => ({
  useQuery: (name: string, args: unknown) => {
    if (args === 'skip') return undefined
    if (name === 'gppWorkoutSessions.getHistoryOutline') return mockOutlineOf()
    if (name === 'userPrograms.getCurrentProgramState') return mockProgram
    if (name === 'gppWorkoutSessions.getCurrentSession') return mockCurrent
    return undefined
  },
  useQueries: (queries: Record<string, { args: { from: number; to: number } }>) =>
    Object.fromEntries(
      Object.entries(queries).map(([key, { args }]) => {
        mockAsked.add(key)
        const rows = mockSessions?.filter(
          (row) => mockPlacedAt(row) >= args.from && mockPlacedAt(row) < args.to
        )
        return [key, mockBlock?.(args.from, args.to) ?? rows]
      })
    ),
}))

jest.mock('../../convex/_generated/api', () => ({
  api: {
    gppWorkoutSessions: {
      getHistoryOutline: 'gppWorkoutSessions.getHistoryOutline',
      getHistoryRange: 'gppWorkoutSessions.getHistoryRange',
      getCurrentSession: 'gppWorkoutSessions.getCurrentSession',
    },
    userPrograms: {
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
  userProgramId: 'program_1',
  templateId: 'template_1',
  startedAt: startedAt as number,
  completedAt:
    overrides.status && overrides.status !== 'completed'
      ? undefined
      : (startedAt as number) + 45 * 60_000,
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
    mockOutline = undefined
    mockBlock = undefined
    mockAsked.clear()
    mockProgram = null
    mockCurrent = null
    mockCrossedOff = []
    mockFocused = true
    mockReduced = true
    mockRemember.mockReset()
    mockNavigate.mockReset()
    mockPush.mockReset()
    mockAuth = { user: { _id: 'user_1', name: 'Test Athlete' }, isLoading: false }
  })
  afterEach(() => jest.useRealTimers())

  describe('loading and empty', () => {
    it('shows the loading state until the outline and the workouts arrive', async () => {
      mockOutline = 'loading'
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
    it('lead with this week, then the streak, then every workout', async () => {
      const days = [25, 23, 20, 18, 16, 13, 11, 9, 6, 4, 2]
      mockSessions = days.map((date) => session({ _id: `s${date}`, startedAt: at(11, date) }))
      const view = await renderPage()
      expect(view.getByTestId('history-heading')).toHaveTextContent('2 of 3 this week')
      expect(view.getByTestId('history-streak')).toHaveTextContent('3 weeks on plan')
      expect(view.getByTestId('history-supporting')).toHaveTextContent(
        '11 workouts, 3 a week over the last 2 full weeks'
      )
    })

    it('leave the streak out until there are two weeks, with no zero or lost-streak copy', async () => {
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

  describe('when a block does not load', () => {
    const longAgo = () => [session(), session({ _id: 'jan', startedAt: at(1, 6) })]

    it('keeps the rest of History, and claims nothing it cannot count', async () => {
      mockSessions = longAgo()
      mockBlock = (from) => (from < at(2, 1) ? new Error('down') : undefined)
      const view = await renderPage()
      expect(view.getByTestId('history-heading')).toHaveTextContent('1 of 3 this week')
      expect(view.queryByTestId('history-supporting')).toBeNull()
      fireEvent.press(view.getByTestId('history-calendar-choose-month'))
      fireEvent.press(view.getByRole('button', { name: 'January 2026, not loaded' }))
      expect(view.getByTestId('history-list-title')).toHaveTextContent('January')
      expect(view.getByText("These workouts didn't load.")).toBeTruthy()
      expect(view.queryByText(/No workouts/)).toBeNull()
    })

    // The block before the one with July 1 at 00:00 UTC in it ends in June or
    // on July 1 where the test runs, and July's first row shows June 28 to 30
    const july = (date: number) => {
      const edge = new Date(2027, 6, 1).getTime()
      mockSessions = [
        session({ startedAt: new Date(2027, 6, date, 9).getTime() }),
        session({ _id: 'may', startedAt: new Date(2027, 4, 5).getTime() }),
      ]
      jest.setSystemTime(new Date(2027, 6, date, 12))
      mockBlock = (from, to) =>
        from < edge && to <= edge + 24 * 60 * 60 * 1000 ? new Error('down') : undefined
    }

    it('shows this month when only the days beside it are missing, and says so on them', async () => {
      july(14)
      const view = await renderPage()
      expect(view.getByTestId('history-heading')).toHaveTextContent('1 of 3 this week')
      expect(
        view.getByRole('button', { name: /^Wednesday, July 14, today\. 1 workout/ })
      ).toBeTruthy()
      const june = "Tuesday, June 29. These workouts didn't load."
      fireEvent.press(view.getByRole('button', { name: june }))
      expect(view.getByTestId('history-list-title')).toHaveTextContent('Tuesday, June 29')
      expect(view.getByText("These workouts didn't load.")).toBeTruthy()
    })

    it("keeps today's workouts when only days still to come are missing", async () => {
      // The day before the block of January 14, 2027 (UTC) starts, wherever the test runs
      const next = Date.UTC(2027, 0, 14)
      const now = next - 23.5 * 60 * 60_000
      jest.setSystemTime(now)
      mockReduced = false
      mockSessions = [session({ startedAt: now - 60_000, completedAt: now })]
      mockBlock = (from) => (from === next ? new Error('down') : undefined)
      const view = await renderPage()
      expect(mockAsked.has(String(next / (84 * 24 * 60 * 60_000)))).toBe(true)
      expect(view.getByTestId('history-heading')).toHaveTextContent('1 of 3 this week')
      expect(view.getByTestId('history-session-session_1')).toBeTruthy()
      expect(view.queryByText("These workouts didn't load.")).toBeNull()
      await act(async () => jest.advanceTimersByTime(450))
      expect(
        view.getByTestId('calendar-cross-drawing', { includeHiddenElements: true })
      ).toBeTruthy()
    })

    it('leaves it to the error screen when this month is the one missing', async () => {
      mockSessions = longAgo()
      mockBlock = (from) => (from > at(6, 1) ? new Error('down') : undefined)
      const error = jest.spyOn(console, 'error').mockImplementation(() => {})
      try {
        await expect(renderPage()).rejects.toThrow('down')
      } finally {
        error.mockRestore()
      }
    })
  })

  it('asks for nothing more however many months are opened', async () => {
    mockSessions = [session(), session({ _id: 'jan', startedAt: at(1, 6) })]
    const view = await renderPage()
    const before = mockAsked.size
    for (let i = 0; i < 10; i++) fireEvent.press(view.getByTestId('history-calendar-previous'))
    expect(view.getByTestId('history-calendar-title')).toHaveTextContent('January 2026')
    expect(mockAsked.size).toBe(before)
  })

  it('lets go of a picked day when midnight turns the month under it', async () => {
    jest.setSystemTime(new Date(2026, 10, 30, 23, 59))
    mockSessions = [session({ startedAt: at(11, 1) })]
    const view = await renderPage()
    fireEvent.press(view.getByRole('button', { name: 'Sunday, November 1. 1 workout done.' }))
    expect(view.getByTestId('history-list-title')).toHaveTextContent('Sunday, November 1')
    await act(async () => jest.advanceTimersByTime(2 * 60_000))
    expect(view.getByTestId('history-calendar-title')).toHaveTextContent('December 2026')
    expect(view.getByTestId('history-list-title')).toHaveTextContent('This week')
    // And it doesn't come back with its month
    fireEvent.press(view.getByTestId('history-calendar-previous'))
    expect(view.getByTestId('history-list-title')).toHaveTextContent('1 workout in November')
  })

  describe("today's cross", () => {
    beforeEach(() => {
      mockReduced = false
    })
    const drawing = (view: ReturnType<typeof render>) =>
      view.queryAllByTestId('calendar-cross-drawing', { includeHiddenElements: true }).length
    const wait = (ms: number) => act(async () => jest.advanceTimersByTime(ms))
    /** What the device was asked to remember, each time. */
    const remembered = () => mockRemember.mock.calls.map(([, ids]) => ids)

    it('waits for the calendar itself, not just the screen', async () => {
      mockSessions = [session()]
      mockCurrent = undefined
      const view = await renderPage()
      await act(async () => jest.advanceTimersByTime(3000))
      expect(mockRemember).not.toHaveBeenCalled()
      mockCurrent = null
      view.rerender(<HistoryPage />)
      await wait(450)
      expect(drawing(view)).toBe(1)
    })

    it('closes a list of months left open, so it is seen', async () => {
      mockSessions = [session({ _id: 'oct', startedAt: at(10, 6) })]
      const view = await renderPage()
      fireEvent.press(view.getByTestId('history-calendar-choose-month'))
      mockFocused = false
      mockSessions = [session(), ...mockSessions]
      view.rerender(<HistoryPage />)
      mockFocused = true
      view.rerender(<HistoryPage />)
      expect(view.queryByTestId('history-calendar-months')).toBeNull()
      await wait(450)
      expect(drawing(view)).toBe(1)
    })

    it('is still to come when the list of months covers it before it starts', async () => {
      mockSessions = [session(), session({ _id: 'oct', startedAt: at(10, 6) })]
      const view = await renderPage()
      await wait(100)
      fireEvent.press(view.getByTestId('history-calendar-choose-month'))
      await wait(2000)
      expect([drawing(view), remembered()]).toEqual([0, []])
      fireEvent.press(view.getByTestId('history-calendar-choose-month'))
      await wait(450)
      expect([drawing(view), remembered()]).toEqual([1, [['session_1']]])
    })

    describe('while the pages move', () => {
      const open = async () => {
        mockSessions = [session(), session({ _id: 'oct', startedAt: at(10, 6) })]
        const view = await renderPage()
        const pager = view.getByTestId('history-calendar-pager')
        const page = view.getByTestId('history-calendar-page').props.style.width as number
        // November is the second page
        return {
          view,
          scrollTo: (at: number) =>
            fireEvent.scroll(pager, { nativeEvent: { contentOffset: { x: at * page, y: 0 } } }),
        }
      }

      it('is still to come when the athlete swipes to another month', async () => {
        const { view, scrollTo } = await open()
        await wait(180)
        scrollTo(0.8)
        await wait(100)
        scrollTo(0.4)
        await wait(80)
        scrollTo(0)
        await wait(100)
        await wait(2000)
        expect(view.getByTestId('history-calendar-title')).toHaveTextContent('October 2026')
        expect([drawing(view), remembered()]).toEqual([0, []])
        // Back by the arrow: the turn has to arrive before it plays
        fireEvent.press(view.getByTestId('history-calendar-next'))
        scrollTo(0.5)
        await wait(80)
        scrollTo(1)
        await wait(380)
        expect(remembered()).toEqual([])
        await wait(40)
        expect([drawing(view), remembered()]).toEqual([1, [['session_1']]])
      })

      it('waits while a finger holds the page halfway, and plays once it is back', async () => {
        const { view, scrollTo } = await open()
        await wait(180)
        scrollTo(0.7)
        await wait(2000)
        expect([drawing(view), remembered()]).toEqual([0, []])
        scrollTo(1)
        await wait(1000)
        expect(remembered()).toEqual([['session_1']])
      })
    })

    describe('while the screen is scrolled', () => {
      /** Today's square is 300 to 356 down the content, in a 600-point frame under a 44-point notch. */
      const open = async ({ recorded }: { recorded: (y: number) => number }) => {
        mockSessions = [session()]
        const view = await renderPage()
        let y = 0
        const scroll = view.getByTestId('history-scroll')
        const place = (testID: string, box: () => object, rest = {}) =>
          view.UNSAFE_root.findAll(
            (node) => node.props.testID === testID && node.instance?.measureInWindow
          ).forEach(({ instance }) => {
            instance.getBoundingClientRect = box
            Object.defineProperties(instance, rest)
          })
        place('history-scroll', () => ({ top: 0, height: 600 }), {
          scrollTop: { get: () => recorded(y) },
        })
        const today = view
          .getByTestId('history-calendar-page')
          .findAll((node) =>
            node.props.accessibilityLabel?.startsWith?.('Wednesday, November 25')
          )[0].props.testID
        place(today, () => ({ top: 300 - recorded(y), height: 56 }))
        return {
          view,
          scrollTo: (to: number) => {
            y = to
            fireEvent.scroll(scroll, { nativeEvent: { contentOffset: { x: 0, y } } })
          },
        }
      }

      it.each([
        ['as it moves', (y: number) => y],
        // iOS, while a finger holds it
        ['only once it stops', () => 0],
      ])('waits until today is back on it, with boxes recorded %s', async (_when, recorded) => {
        const { view, scrollTo } = await open({ recorded })
        await wait(180)
        // Today is under the notch
        scrollTo(280)
        await wait(2000)
        expect([drawing(view), remembered()]).toEqual([0, []])
        scrollTo(200)
        await wait(390)
        expect(remembered()).toEqual([])
        await wait(410)
        expect([drawing(view), remembered()]).toEqual([1, [['session_1']]])
      })
    })

    it('waits for the app to come back to the front', async () => {
      const { currentState, addEventListener } = AppState
      const listeners = new Set<(state: string) => void>()
      AppState.addEventListener = ((_event: string, listener: (state: string) => void) => {
        listeners.add(listener)
        return { remove: () => listeners.delete(listener) }
      }) as never
      const move = (state: string) =>
        act(async () => {
          Object.assign(AppState, { currentState: state })
          listeners.forEach((listener) => listener(state))
        })
      try {
        const view = await renderPage()
        await move('background')
        // Finished on another device, and synced while the app was away
        mockSessions = [session()]
        view.rerender(<HistoryPage />)
        await wait(2000)
        expect(remembered()).toEqual([])
        await move('active')
        await wait(450)
        expect([drawing(view), remembered()]).toEqual([1, [['session_1']]])
      } finally {
        Object.assign(AppState, { currentState, addEventListener })
      }
    })

    it('keeps the ones before it, so travel cannot bring one back', async () => {
      mockCrossedOff = ['yesterday']
      mockSessions = [session()]
      await renderPage()
      await wait(450)
      expect(remembered()).toEqual([['session_1', 'yesterday']])
    })

    it('draws every workout finished since the last visit, one by one, and only those', async () => {
      const today = ['a', 'b', 'c'].map((_id, i) => session({ _id, startedAt: at(11, 25, 6 + i) }))
      mockCrossedOff = ['a']
      mockSessions = today
      const view = await renderPage()
      await wait(450)
      expect([drawing(view), remembered()]).toEqual([1, [['c', 'a']]])
      await wait(400)
      expect([drawing(view), remembered().slice(1)]).toEqual([1, [['b', 'c', 'a']]])
      await wait(1000)
      expect([drawing(view), remembered().length]).toEqual([0, 2])
    })

    it('counts only the workouts there is room to cross off', async () => {
      mockSessions = ['a', 'b', 'c', 'd'].map((_id, i) =>
        session({ _id, startedAt: at(11, 25, 6 + i) })
      )
      const view = await renderPage()
      let crosses = 0
      for (let i = 0; i < 5; i++) {
        await wait(400)
        crosses += drawing(view)
      }
      expect([crosses, remembered().at(-1)]).toEqual([3, ['b', 'c', 'd']])
    })

    it('draws itself the first time, once, and is remembered for this athlete', async () => {
      mockSessions = [session()]
      const view = await renderPage()
      await wait(450)
      expect(drawing(view)).toBe(1)
      expect(mockRemember.mock.calls).toEqual([['user_1', ['session_1']]])
      act(() => jest.advanceTimersByTime(2000))
      expect(
        view.queryByTestId('calendar-cross-drawing', { includeHiddenElements: true })
      ).toBeNull()
      expect(mockRemember).toHaveBeenCalledTimes(1)
    })

    it.each([
      ['it was already crossed off', () => (mockCrossedOff = ['session_1'])],
      ['the device cannot say', () => (mockCrossedOff = 'unknown')],
      ['Reduce Motion is on', () => (mockReduced = true)],
      ['the workout was yesterday', () => (mockSessions = [session({ startedAt: at(11, 24) })])],
    ])('stays still when %s', async (_why, arrange) => {
      mockSessions = [session()]
      arrange()
      const view = await renderPage()
      await wait(450)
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
      // The page turns first
      const page = view.getByTestId('history-calendar-page').props.style.width as number
      await wait(300)
      expect(remembered()).toEqual([])
      fireEvent.scroll(view.getByTestId('history-calendar-pager'), {
        nativeEvent: { contentOffset: { x: page, y: 0 } },
      })
      await wait(450)
      expect(drawing(view)).toBe(1)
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
