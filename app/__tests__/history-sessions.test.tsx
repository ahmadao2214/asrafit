import React from 'react'
import { AppState } from 'react-native'
import { act, fireEvent, render } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../tamagui.config'
import { weekOf, dateToDayNumber } from '../../lib/weeksOnPlan'

type Row = { startedAt: number; completedAt?: number; status: string } & Record<string, unknown>
type Plan = Record<string, unknown>
/** Every session the athlete has. Undefined while they load. */
let mockSessions: Row[] | undefined = []
let mockOutline: 'loading' | 'none' | undefined
/** What the outline says beyond an athlete on three a week with no phases. */
let mockPlan: Plan = {}
/** Answers in place of the block that starts here. */
let mockBlock: ((from: number, to: number) => Error | undefined) | undefined
const mockAsked = new Set<string>()
let mockOutlineAsked = 0
let mockProgram: { sportName?: string | null; position?: string | null } | null | undefined = null
// The session Today offers to resume (`getCurrentSession`)
let mockCurrent: { _id: string } | null | undefined = null
let mockCrossedOff: string[] | 'unknown' = []
let mockFocused = true
let mockParams: { week?: string } = {}
const mockRemember = jest.fn()
const mockNavigate = jest.fn()
const mockPush = jest.fn()
const mockSetParams = jest.fn((next: { week?: string }) => {
  mockParams = next
})
const mockSave = jest.fn()

const mockPlacedAt = (row: Row) => row.completedAt ?? row.startedAt

/** The same object while the answer is the same, as Convex gives it. */
const mockSameAs = (() => {
  const last = new Map<string, { key: string; value: unknown }>()
  return <T,>(name: string, value: T): T => {
    const key = JSON.stringify(value, (_k, v) => (v instanceof Error ? v.message : v))
    const was = last.get(name)
    if (was && was.key === key) return was.value as T
    last.set(name, { key, value })
    return value
  }
})()

/** `getHistoryOutline`, for an athlete on three a week. */
const mockOutlineOf = () => {
  if (mockOutline === 'loading') return undefined
  if (mockOutline === 'none') return null
  const starts = (mockSessions ?? []).map(mockPlacedAt)
  return mockSameAs('outline', {
    userProgramId: 'program_1',
    workoutsPerWeek: 3,
    firstAt: starts.length > 0 ? Math.min(...starts) : null,
    chosenLifts: null,
    phases: [],
    ...mockPlan,
  })
}

jest.mock('convex/react', () => ({
  useQuery: (name: string, args: unknown) => {
    if (args === 'skip') return undefined
    if (name === 'gppWorkoutSessions.getHistoryOutline') {
      mockOutlineAsked++
      return mockOutlineOf()
    }
    if (name === 'userPrograms.getCurrentProgramState') return mockProgram
    if (name === 'gppWorkoutSessions.getCurrentSession') return mockCurrent
    return undefined
  },
  useQueries: (queries: Record<string, { args: { from: number; to: number } }>) =>
    mockSameAs(
      `blocks ${Object.keys(queries).join()}`,
      Object.fromEntries(
        Object.entries(queries).map(([key, { args }]) => {
          mockAsked.add(key)
          const rows = mockSessions?.filter(
            (row) => mockPlacedAt(row) >= args.from && mockPlacedAt(row) < args.to
          )
          return [key, mockBlock?.(args.from, args.to) ?? rows]
        })
      )
    ),
  useMutation: (name: string) =>
    Object.assign(() => {}, {
      withOptimisticUpdate:
        (update: (store: unknown, args: { exerciseIds: string[] }) => void) =>
        (args: { exerciseIds: string[] }) => {
          update(
            {
              getQuery: () => mockOutlineOf(),
              setQuery: (_query: unknown, _args: unknown, value: Plan) => {
                mockPlan = { ...mockPlan, chosenLifts: value.chosenLifts }
              },
            },
            args
          )
          return mockSave(name, args)
        },
    }),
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
    users: { setHistoryLifts: 'users.setHistoryLifts' },
  },
}))

jest.mock('../../lib/crossedOffStorage', () => ({
  crossedOffStore: {
    read: async () => mockCrossedOff,
    write: async (...args: unknown[]) => mockRemember(...args),
  },
}))

const mockRouter = {
  navigate: mockNavigate,
  push: mockPush,
  back: jest.fn(),
  setParams: mockSetParams,
}
jest.mock('expo-router', () => ({
  useRouter: () => mockRouter,
  useIsFocused: () => mockFocused,
  useLocalSearchParams: () => mockParams,
}))

let mockReduced = true
jest.mock('../../hooks/useReducedMotion', () => ({ useReducedMotion: () => mockReduced }))

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
}))

let mockScheme: 'chalkboard' | 'whiteboard' = 'whiteboard'
jest.mock('../../hooks/useSportScheme', () => ({ useSportScheme: () => mockScheme }))

const mockSignedIn = { _id: 'user_1', clerkId: 'clerk_1', name: 'Test Athlete' }
let mockAuth = { user: mockSignedIn as unknown, isLoading: false }
jest.mock('../../hooks/useAuth', () => ({ useAuth: () => mockAuth }))

jest.mock('../../lib/calendarInk', () => {
  const actual = jest.requireActual('../../lib/calendarInk')
  return { ...actual, crossInk: jest.fn(actual.crossInk), lineInk: jest.fn(actual.lineInk) }
})

import HistoryPage from '../(athlete)/history'
import { crossInk, lineInk } from '../../lib/calendarInk'
import { SPORT_SCHEMES, paint, paintedColors, sportPaint } from '../../jest/sportPaint'
import { SportOwner } from '../../hooks/useRememberAthleteSport'
import { rememberAthleteSport } from '../../lib/loadingMark'
import { TOY_WORDS } from '../../lib/historyToys/words'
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
  lifts: [],
  ...overrides,
})
const lift = (exerciseId: string, weight: number, reps = 5) => ({
  exerciseId,
  slug: exerciseId,
  name: exerciseId[0].toUpperCase() + exerciseId.slice(1),
  weight,
  reps,
})

/** Build until November 21, then Train, then Sharpen, not open yet. */
const PHASES = [
  { phase: 'GPP', from: '2026-10-25', to: '2026-11-21', locked: false },
  { phase: 'SPP', from: '2026-11-22', to: '2026-12-19', locked: false },
  { phase: 'SSP', from: '2026-12-20', to: '2027-01-16', locked: true },
]
/** The testID of the column with this day of 2026 in it. */
const column = (month: number, date: number) =>
  `history-week-${weekOf(dateToDayNumber(`2026-${String(month).padStart(2, '0')}-${String(date).padStart(2, '0')}`))}`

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
    mockPlan = {}
    mockBlock = undefined
    mockAsked.clear()
    mockOutlineAsked = 0
    mockProgram = null
    mockCurrent = null
    mockCrossedOff = []
    mockFocused = true
    mockReduced = true
    mockParams = {}
    mockRemember.mockReset()
    mockNavigate.mockReset()
    mockPush.mockReset()
    mockSetParams.mockClear()
    mockSave.mockReset().mockResolvedValue(null)
    mockAuth = { user: mockSignedIn, isLoading: false }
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

    it('shows History empty as the board screen, with no court', async () => {
      const view = await renderPage()
      expect(view.getByText('No workouts yet')).toBeTruthy()
      expect(view.queryByLabelText(/^Basketball /, { includeHiddenElements: true })).toBeNull()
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

    it("shows the scene for the athlete's own sport", async () => {
      mockProgram = { sportName: 'Soccer' }
      const view = await renderPage()
      expect(view.getByText(TOY_WORDS.soccer.opening)).toBeTruthy()
    })

    it('shows the scene for the athlete’s style, and the new one when they change it', async () => {
      mockProgram = { sportName: 'Martial Arts', position: 'striking' }
      const view = await renderPage()
      expect(view.getByText(TOY_WORDS['martial-arts/striking'].opening)).toBeTruthy()
      mockProgram = { sportName: 'Martial Arts', position: 'grappling' }
      view.rerender(<HistoryPage />)
      expect(view.getByText(TOY_WORDS['martial-arts/grappling'].opening)).toBeTruthy()
      // “Not sure yet”
      mockProgram = { sportName: 'Martial Arts', position: null }
      view.rerender(<HistoryPage />)
      expect(view.getByText(TOY_WORDS['martial-arts'].opening)).toBeTruthy()
      // An id this version of the app doesn't know
      mockProgram = { sportName: 'Martial Arts', position: 'fencing' }
      view.rerender(<HistoryPage />)
      expect(view.getByText(TOY_WORDS['martial-arts'].opening)).toBeTruthy()
    })

    it('waits for the position, though it remembers the sport', async () => {
      rememberAthleteSport('Martial Arts')
      mockProgram = undefined
      const view = await renderPage()
      expect(view.getByTestId('history-loading')).toBeTruthy()
      expect(view.queryByText(TOY_WORDS['martial-arts'].opening)).toBeNull()
      mockProgram = { sportName: 'Martial Arts', position: 'mixed' }
      view.rerender(<HistoryPage />)
      expect(view.getByText(TOY_WORDS['martial-arts/mixed'].opening)).toBeTruthy()
    })
  })

  describe('the screen', () => {
    const season = () => [
      session({ totalDurationSeconds: 42 * 60, phase: 'SPP' }),
      session({ _id: 'tue', startedAt: at(11, 17), name: 'Upper Push/Pull' }),
      session({ _id: 'thu', startedAt: at(11, 19) }),
      session({ _id: 'oct', startedAt: at(10, 27), name: 'Power & Conditioning' }),
    ]
    beforeEach(() => {
      mockSessions = season()
      mockPlan = { phases: PHASES }
    })

    it('says one line on top, and opens on this week', async () => {
      const view = await renderPage()
      expect(view.getByTestId('history-heading')).toHaveTextContent('1 of 3 this week')
      expect(view.getByTestId('history-list-title')).toHaveTextContent('This week')
      expect(view.getByTestId('history-session-session_1-name')).toHaveTextContent(
        'Lower Body Foundation'
      )
      expect(view.getByTestId('history-session-session_1-meta')).toHaveTextContent(
        'Wed, Nov 25 · 42 min'
      )
      expect(view.queryByTestId('history-session-thu')).toBeNull()
      expect(view.queryByText(/GPP|streak|on plan|a week over/i)).toBeNull()
      // The tab bar already says History, and the tab layout draws it
      expect(view.queryByTestId('history-title')).toBeNull()
      expect(view.queryByTestId('history-tab-bar')).toBeNull()
      expect(boardsOf(view)).toHaveLength(0)
    })

    it("lists a tapped week's workouts, newest first", async () => {
      const view = await renderPage()
      const week = view.getByRole('button', { name: 'Nov 15 to 21, 2 of 3 workouts, Build' })
      fireEvent.press(week)
      expect(view.getByTestId('history-list-title')).toHaveTextContent('Nov 15–21')
      expect(
        view
          .getAllByTestId(/^history-session-[a-z]+$/)
          .map((row) => row.props.testID.replace('history-session-', ''))
      ).toEqual(['thu', 'tue'])
      expect(view.getByTestId('history-heading')).toHaveTextContent('1 of 3 this week')
      expect(view.getByTestId(column(11, 17)).props.accessibilityState).toMatchObject({
        selected: true,
      })
    })

    it('a phase counts its own workouts and moves to its latest week, until it is let go', async () => {
      const view = await renderPage()
      fireEvent.press(view.getByRole('button', { name: 'Build, Oct 25 to Nov 21' }))
      expect(view.getByTestId('history-heading')).toHaveTextContent('3 of 12 in Build')
      expect(view.getByTestId('history-list-title')).toHaveTextContent('Nov 15–21')
      fireEvent.press(view.getByTestId('history-show-all'))
      expect(view.getByTestId('history-heading')).toHaveTextContent('1 of 3 this week')
      expect(view.getByTestId('history-list-title')).toHaveTextContent('This week')
      expect(view.queryByTestId('history-show-all')).toBeNull()
    })

    it('a second tap on the phase lets go of it, and so does a week outside it', async () => {
      const view = await renderPage()
      const build = () => view.getByRole('button', { name: 'Build, Oct 25 to Nov 21' })
      fireEvent.press(build())
      fireEvent.press(build())
      expect(view.getByTestId('history-heading')).toHaveTextContent('1 of 3 this week')
      fireEvent.press(build())
      fireEvent.press(view.getByTestId(column(10, 27)))
      expect(view.getByTestId('history-heading')).toHaveTextContent('3 of 12 in Build')
      expect(view.getByTestId('history-list-title')).toHaveTextContent('Oct 25–31')
      fireEvent.press(view.getByTestId(column(11, 25)))
      expect(view.getByTestId('history-heading')).toHaveTextContent('1 of 3 this week')
      expect(view.getByTestId('history-list-title')).toHaveTextContent('This week')
    })

    it('a phase that is locked says so and does nothing', async () => {
      const view = await renderPage()
      const locked = view.getByLabelText('Sharpen, Dec 20 to Jan 16, locked')
      expect(locked.props.accessibilityState).toMatchObject({ disabled: true })
      fireEvent.press(locked)
      expect(view.getByTestId('history-heading')).toHaveTextContent('1 of 3 this week')
    })

    it('a phase with no workouts yet lists none', async () => {
      mockSessions = season().slice(1)
      const view = await renderPage()
      fireEvent.press(view.getByRole('button', { name: /^Train/ }))
      expect(view.getByTestId('history-heading')).toHaveTextContent('0 of 12 in Train')
      expect(view.queryByTestId('history-list')).toBeNull()
    })

    it('has no button for a week with nothing in it', async () => {
      const view = await renderPage()
      expect(view.queryByTestId(column(11, 3))).toBeNull()
      expect(view.queryByTestId(column(12, 2))).toBeNull()
    })

    it('lists every unfinished session but the one Today resumes, so none is hidden', async () => {
      mockSessions = [
        session({ _id: 'resume', status: 'in_progress' }),
        session({ _id: 'extra', status: 'in_progress', startedAt: at(11, 24) }),
        session({ _id: 'quit', status: 'abandoned', startedAt: at(11, 23) }),
        session({ _id: 'thu', startedAt: at(11, 19) }),
      ]
      mockCurrent = { _id: 'resume' }
      const view = await renderPage()
      expect(view.getByTestId('history-heading')).toHaveTextContent('3 to go this week')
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
      mockSessions = [
        session({ _id: 'quit', templateId: 'template_9', status: 'abandoned' }),
        session({ _id: 'thu', startedAt: at(11, 19) }),
      ]
      fireEvent.press((await renderPage()).getByTestId('history-session-quit'))
      expect(mockPush).toHaveBeenCalledWith({
        pathname: '/(athlete)/workout/[id]',
        params: { id: 'template_9', from: 'history' },
      })
    })

    it('puts a workout that ran past midnight on the day it finished', async () => {
      mockSessions = [
        session({ _id: 'late', startedAt: at(11, 21, 23), completedAt: at(11, 22, 1) }),
      ]
      const view = await renderPage()
      expect(view.getByTestId('history-heading')).toHaveTextContent('1 of 3 this week')
      expect(view.getByTestId('history-session-late-meta')).toHaveTextContent(/^Sun, Nov 22/)
    })

    it('turns to the new week when midnight ends this one', async () => {
      jest.setSystemTime(new Date(2026, 10, 28, 23, 59))
      const view = await renderPage()
      expect(view.getByTestId('history-heading')).toHaveTextContent('1 of 3 this week')
      await act(async () => jest.advanceTimersByTime(2 * 60_000))
      expect(view.getByTestId('history-heading')).toHaveTextContent('3 to go this week')
      expect(view.getByTestId('history-list-title')).toHaveTextContent('Nov 22–28')
    })
  })

  describe('a week asked for by another screen', () => {
    beforeEach(() => {
      mockSessions = [
        session(),
        session({ _id: 'tue', startedAt: at(11, 17) }),
        session({ _id: 'oct', startedAt: at(10, 27) }),
      ]
      mockPlan = { phases: PHASES }
    })

    it('is the one chosen, whichever of its days was named', async () => {
      mockParams = { week: '2026-10-31' }
      const view = await renderPage()
      expect(view.getByTestId('history-list-title')).toHaveTextContent('Oct 25–31')
      expect(mockSetParams).toHaveBeenCalledWith({ week: undefined })
    })

    it('works again for the same week on a second visit, over what was left open', async () => {
      mockParams = { week: '2026-10-25' }
      const view = await renderPage()
      fireEvent.press(view.getByTestId(column(11, 25)))
      fireEvent.press(view.getByRole('button', { name: /^Train/ }))
      mockFocused = false
      view.rerender(<HistoryPage />)
      mockFocused = true
      mockParams = { week: '2026-10-25' }
      view.rerender(<HistoryPage />)
      expect(view.getByTestId('history-list-title')).toHaveTextContent('Oct 25–31')
      expect(view.getByTestId('history-heading')).toHaveTextContent('1 of 3 this week')
      expect(mockSetParams).toHaveBeenCalledTimes(2)
    })

    it('waits for a workout finished since the last visit', async () => {
      const [now, ...before] = mockSessions!
      mockSessions = before
      const view = await renderPage()
      expect(view.getByTestId('history-list-title')).toHaveTextContent('Nov 15–21')
      mockFocused = false
      view.rerender(<HistoryPage />)
      mockFocused = true
      mockOutline = 'loading'
      mockParams = { week: '2026-11-25' }
      view.rerender(<HistoryPage />)
      expect(mockSetParams).not.toHaveBeenCalled()
      mockOutline = undefined
      mockSessions = [now, ...before]
      view.rerender(<HistoryPage />)
      expect(view.getByTestId('history-list-title')).toHaveTextContent('This week')
      expect(mockSetParams).toHaveBeenCalledTimes(1)
    })

    it('turns to this week for one with nothing to show, over what was left open', async () => {
      const view = await renderPage()
      fireEvent.press(view.getByTestId(column(10, 27)))
      mockParams = { week: '2020-01-01' }
      view.rerender(<HistoryPage />)
      expect(view.getByTestId('history-list-title')).toHaveTextContent('This week')
      expect(mockSetParams).toHaveBeenCalledWith({ week: undefined })
    })

    it.each(['2020-01-01', '2026-11-04', 'soon', ''])(
      'ignores one there is nothing to show for (%s)',
      async (week) => {
        mockParams = { week }
        const view = await renderPage()
        expect(view.getByTestId('history-list-title')).toHaveTextContent('This week')
        expect(mockSetParams).toHaveBeenCalledWith({ week: undefined })
      }
    )
  })

  describe('the lifts', () => {
    const names = (view: ReturnType<typeof render>) =>
      view
        .getAllByTestId(/^history-lifts-(bench|squat|row|press)$/)
        .map((row) => row.props.accessibilityLabel)
    beforeEach(() => {
      mockSessions = [
        session({ lifts: [lift('bench', 140), lift('squat', 205, 3)] }),
        session({
          _id: 'tue',
          startedAt: at(11, 17),
          lifts: [lift('bench', 135), lift('row', 60)],
        }),
        session({
          _id: 'thu',
          startedAt: at(11, 10),
          lifts: [lift('bench', 120), lift('row', 55)],
        }),
        session({
          _id: 'oct',
          startedAt: at(10, 27),
          lifts: [lift('bench', 115), lift('press', 95)],
        }),
      ]
      mockPlan = { phases: PHASES }
    })

    it('starts with the three logged most, each with its latest weight and gain', async () => {
      const view = await renderPage()
      expect(names(view)).toEqual([
        'Bench, 140 pounds, up 25. Open.',
        'Row, 60 pounds, up 5. Open.',
        'Squat, 205 pounds. Open.',
      ])
    })

    it('counts the gain inside the picked phase, and says when it has none', async () => {
      const view = await renderPage()
      fireEvent.press(view.getByRole('button', { name: /^Build/ }))
      expect(names(view)).toEqual([
        'Bench, 135 pounds, up 20. Open.',
        'Row, 60 pounds, up 5. Open.',
        'Squat, none in this phase. Open.',
      ])
    })

    it('shows more reps where the weight stayed', async () => {
      mockSessions = [
        session({ lifts: [lift('bench', 25, 18)] }),
        session({ _id: 'thu', startedAt: at(11, 10), lifts: [lift('bench', 25, 15)] }),
      ]
      const view = await renderPage()
      expect(names(view)).toEqual(['Bench, 25 pounds, 15 to 18 reps. Open.'])
      expect(view.getByText('15 → 18')).toBeTruthy()
    })

    it("keeps the athlete's own choice and order", async () => {
      mockPlan = { ...mockPlan, chosenLifts: ['press', 'bench'] }
      expect(names(await renderPage())).toEqual([
        'Press, 95 pounds. Open.',
        'Bench, 140 pounds, up 25. Open.',
      ])
    })

    it('saves each tick at once, starting from the ones already shown', async () => {
      const view = await renderPage()
      fireEvent.press(view.getByTestId('history-lifts-choose'))
      expect(view.getByText('Starts with the three you log most.')).toBeTruthy()
      const press = () => view.getByRole('checkbox', { name: 'Press. Logged in 1 week' })
      expect(press().props.accessibilityState).toMatchObject({ checked: false })
      await act(async () => fireEvent.press(press()))
      expect(mockSave).toHaveBeenLastCalledWith('users.setHistoryLifts', {
        exerciseIds: ['bench', 'row', 'squat', 'press'],
        expectedClerkId: 'clerk_1',
      })
      view.rerender(<HistoryPage />)
      expect(press().props.accessibilityState).toMatchObject({ checked: true })
      await act(async () =>
        fireEvent.press(view.getByRole('checkbox', { name: 'Bench. Logged in 4 weeks' }))
      )
      expect(mockSave.mock.lastCall?.[1].exerciseIds).toEqual(['row', 'squat', 'press'])
      // Once they have chosen, the ticks are theirs
      fireEvent.press(view.getByTestId('choose-lifts-done'))
      fireEvent.press(view.getByTestId('history-lifts-choose'))
      expect(view.queryByText('Starts with the three you log most.')).toBeNull()
    })

    it('draws only the lift that was added, and only the picked part for a phase', async () => {
      const view = await renderPage()
      const drawn = () => [crossInk, lineInk].map((ink) => jest.mocked(ink).mock.calls.length)
      const since = async (tap: () => void) => {
        const before = drawn()
        await act(async () => tap())
        view.rerender(<HistoryPage />)
        return drawn().map((count, i) => count - before[i])
      }
      fireEvent.press(view.getByTestId('history-lifts-choose'))
      expect(await since(() => fireEvent.press(view.getByTestId('choose-lifts-press')))).toEqual([
        0, 1,
      ])
      fireEvent.press(view.getByTestId('choose-lifts-done'))
      // The mark on the listed workout's row, and one part of a line for each of the four
      expect(
        await since(() => fireEvent.press(view.getByRole('button', { name: /^Build/ })))
      ).toEqual([1, 4])
    })

    it('says when a tick did not save', async () => {
      mockSave.mockRejectedValue(new Error('down'))
      const view = await renderPage()
      fireEvent.press(view.getByTestId('history-lifts-choose'))
      await act(async () => fireEvent.press(view.getByTestId('choose-lifts-press')))
      expect(view.getByTestId('choose-lifts-note')).toHaveTextContent(
        'That didn’t save. Try again.'
      )
    })

    it('opens one large over History, and comes back to the same place', async () => {
      const view = await renderPage()
      fireEvent.press(view.getByTestId(column(11, 17)))
      fireEvent.press(view.getByTestId('history-lifts-bench'))
      expect(view.getByTestId('history-lift-weight')).toHaveTextContent('140 lb')
      // What it covers is out of reach
      expect(view.queryByTestId('history-lifts-choose')).toBeNull()
      fireEvent.press(view.getByTestId('history-lift-session'))
      expect(mockPush).toHaveBeenCalledWith({
        pathname: '/(athlete)/workout/review/[id]',
        params: { id: 'session_1', from: 'history' },
      })
      fireEvent.press(view.getByTestId('history-lift-back'))
      expect(view.queryByTestId('history-lift')).toBeNull()
      expect(view.getByTestId('history-list-title')).toHaveTextContent('Nov 15–21')
    })

    it('says how to start when no weight was ever logged', async () => {
      mockSessions = [session()]
      const view = await renderPage()
      expect(view.getByText('Log the weight on a set and your lifts show here.')).toBeTruthy()
      expect(view.queryByTestId('history-lifts-choose')).toBeNull()
    })
  })

  describe('while another tab is in front', () => {
    it('asks for nothing, and keeps what it showed for the way back', async () => {
      mockSessions = [session()]
      const view = await renderPage()
      mockFocused = false
      const before = mockOutlineAsked
      view.rerender(<HistoryPage />)
      view.rerender(<HistoryPage />)
      expect(mockOutlineAsked).toBe(before)
      expect(view.getByTestId('history-heading')).toHaveTextContent('1 of 3 this week')
      mockFocused = true
      mockOutline = 'loading'
      view.rerender(<HistoryPage />)
      expect(view.queryByTestId('history-loading')).toBeNull()
      expect(view.getByTestId('history-heading')).toHaveTextContent('1 of 3 this week')
    })

    it("never shows one account's workouts to the next", async () => {
      mockSessions = [session()]
      const view = await renderPage()
      mockAuth = { user: { ...mockSignedIn, _id: 'user_2' }, isLoading: false }
      mockOutline = 'loading'
      view.rerender(<HistoryPage />)
      expect(view.getByTestId('history-loading')).toBeTruthy()
    })
  })

  describe('when a block does not load', () => {
    const longAgo = () => [
      session({ lifts: [lift('bench', 140)] }),
      session({ _id: 'aug', startedAt: at(8, 27), lifts: [lift('bench', 135)] }),
      session({ _id: 'jan', startedAt: at(1, 6), lifts: [lift('bench', 100)] }),
    ]
    const NOTE = 'Some older workouts didn’t load.'

    it('keeps the rest of History, claims nothing it cannot count, and asks again', async () => {
      mockSessions = longAgo()
      mockBlock = (from) => (from < at(2, 1) ? new Error('down') : undefined)
      const view = await renderPage()
      expect(view.getByTestId('history-heading')).toHaveTextContent('1 of 3 this week')
      expect(view.getByText(NOTE)).toBeTruthy()
      expect(view.queryByTestId(column(1, 6))).toBeNull()
      expect(view.getByTestId('history-lifts-bench').props.accessibilityLabel).toBe(
        'Bench, 140 pounds. Open.'
      )
      mockBlock = undefined
      await act(async () => fireEvent.press(view.getByTestId('history-retry')))
      expect(view.queryByText(NOTE)).toBeNull()
      expect(view.getByTestId(column(1, 6))).toBeTruthy()
      expect(view.getByTestId('history-lifts-bench').props.accessibilityLabel).toBe(
        'Bench, 140 pounds, up 40. Open.'
      )
    })

    it('leaves it to the error screen when this week is the one missing', async () => {
      mockSessions = longAgo()
      mockBlock = (from) => (from > at(9, 15) ? new Error('down') : undefined)
      const error = jest.spyOn(console, 'error').mockImplementation(() => {})
      try {
        await expect(renderPage()).rejects.toThrow('down')
      } finally {
        error.mockRestore()
      }
    })
  })

  describe("today's cross", () => {
    beforeEach(() => {
      mockReduced = false
    })
    const drawing = (view: ReturnType<typeof render>) =>
      view.queryAllByTestId('cross-drawing', { includeHiddenElements: true }).length
    const wait = (ms: number) => act(async () => jest.advanceTimersByTime(ms))
    /** What the device was asked to remember, each time. */
    const remembered = () => mockRemember.mock.calls.map(([, ids]) => ids)

    it('waits for the weeks themselves, not just the screen', async () => {
      mockSessions = [session()]
      mockCurrent = undefined
      const view = await renderPage()
      await wait(3000)
      expect(mockRemember).not.toHaveBeenCalled()
      mockCurrent = null
      view.rerender(<HistoryPage />)
      await wait(450)
      expect(drawing(view)).toBe(1)
    })

    it('waits while a lift is open over the weeks', async () => {
      mockSessions = [session({ lifts: [lift('bench', 140)] })]
      const view = await renderPage()
      await wait(100)
      fireEvent.press(view.getByTestId('history-lifts-bench'))
      await wait(2000)
      expect([drawing(view), remembered()]).toEqual([0, []])
      fireEvent.press(view.getByTestId('history-lift-back'))
      await wait(450)
      expect([drawing(view), remembered()]).toEqual([1, [['session_1']]])
    })

    /**
     * Gives the week a place on the screen: its column is 300 to 380 down the
     * content, in a 600-point frame under a 44-point notch.
     */
    const lay = (view: ReturnType<typeof render>) => {
      const spot = { left: 200, down: 0 }
      const place = (testID: string, box: () => object) =>
        view.UNSAFE_root.findAll(
          (node) => node.props.testID === testID && node.instance?.measureInWindow
        ).forEach(({ instance }) => (instance.getBoundingClientRect = box))
      place('history-scroll', () => ({ left: 0, right: 390, top: 0, bottom: 600 }))
      place(column(11, 25), () => ({
        left: spot.left,
        right: spot.left + 28,
        top: 300 - spot.down,
        bottom: 380 - spot.down,
      }))
      return spot
    }

    it.each([
      ['scrolled under the notch', { down: 280 }],
      ['below the screen', { down: -280 }],
      ['scrolled off the left of the weeks', { left: -40 }],
      ['still ahead on the right', { left: 380 }],
    ])('waits while this week is %s', async (_where, away) => {
      mockSessions = [session()]
      const view = await renderPage()
      const spot = lay(view)
      await wait(180)
      Object.assign(spot, away)
      await wait(2000)
      expect([drawing(view), remembered()]).toEqual([0, []])
      Object.assign(spot, { left: 200, down: 200 })
      await wait(390)
      expect(remembered()).toEqual([])
      await wait(410)
      expect([drawing(view), remembered()]).toEqual([1, [['session_1']]])
    })

    it('waits while a finger drags the weeks, and plays once they lie still', async () => {
      mockSessions = [session()]
      const view = await renderPage()
      const spot = lay(view)
      for (const left of [180, 160, 140, 160, 180]) {
        await wait(200)
        spot.left = left
        await wait(200)
      }
      expect([drawing(view), remembered()]).toEqual([0, []])
      await wait(800)
      expect(remembered()).toEqual([['session_1']])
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
      expect([drawing(view), remembered()]).toEqual([1, [['b', 'a']]])
      await wait(400)
      expect([drawing(view), remembered().slice(1)]).toEqual([1, [['c', 'b', 'a']]])
      await wait(1000)
      expect([drawing(view), remembered().length]).toEqual([0, 2])
    })

    it('draws itself the first time, once, and is remembered for this athlete', async () => {
      mockSessions = [session()]
      const view = await renderPage()
      await wait(450)
      expect(drawing(view)).toBe(1)
      expect(mockRemember.mock.calls).toEqual([['user_1', ['session_1']]])
      act(() => jest.advanceTimersByTime(2000))
      expect(drawing(view)).toBe(0)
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
      expect(view.getByTestId('history-tape')).toBeTruthy()
      expect(drawing(view)).toBe(0)
    })

    const leaveAndFinish = (view: ReturnType<typeof render>) => {
      mockFocused = false
      view.rerender(<HistoryPage />)
      mockFocused = true
      mockSessions = [session(), ...mockSessions!]
    }

    it('waits for the athlete to come back to History, and turns to this week', async () => {
      mockSessions = [
        session({ _id: 'thu', startedAt: at(11, 19) }),
        session({ _id: 'oct', startedAt: at(10, 27) }),
      ]
      mockPlan = { phases: PHASES }
      const view = await renderPage()
      fireEvent.press(view.getByTestId(column(10, 27)))
      fireEvent.press(view.getByRole('button', { name: /^Build/ }))
      leaveAndFinish(view)
      expect(mockRemember).not.toHaveBeenCalled()
      view.rerender(<HistoryPage />)
      expect(view.getByTestId('history-heading')).toHaveTextContent('1 of 3 this week')
      expect(view.getByTestId('history-list-title')).toHaveTextContent('This week')
      await wait(450)
      expect(drawing(view)).toBe(1)
    })

    describe('when the answer comes after the athlete does', () => {
      const old = () => [
        session({ _id: 'thu', startedAt: at(11, 19), lifts: [lift('bench', 140)] }),
        session({ _id: 'oct', startedAt: at(10, 27), lifts: [lift('bench', 120)] }),
      ]
      /** Back on History after a workout, with what it showed before. */
      const comeBack = async () => {
        mockSessions = old()
        mockPlan = { phases: PHASES }
        const view = await renderPage()
        fireEvent.press(view.getByTestId(column(10, 27)))
        mockFocused = false
        view.rerender(<HistoryPage />)
        mockFocused = true
        return view
      }
      const answer = (view: ReturnType<typeof render>) => {
        mockSessions = [session(), ...old()]
        view.rerender(<HistoryPage />)
      }
      const title = (view: ReturnType<typeof render>) => view.getByTestId('history-list-title')

      it('turns to this week when nothing was tapped, and only once', async () => {
        const view = await comeBack()
        view.rerender(<HistoryPage />)
        expect(title(view)).toHaveTextContent('Oct 25–31')
        answer(view)
        expect(title(view)).toHaveTextContent('This week')
        fireEvent.press(view.getByTestId(column(10, 27)))
        mockSessions = [session({ _id: 'second', startedAt: at(11, 25, 10) }), ...mockSessions!]
        view.rerender(<HistoryPage />)
        expect(title(view)).toHaveTextContent('Oct 25–31')
      })

      it('stays on the week another screen asked for', async () => {
        const view = await comeBack()
        mockParams = { week: '2026-11-19' }
        view.rerender(<HistoryPage />)
        view.rerender(<HistoryPage />)
        answer(view)
        expect(title(view)).toHaveTextContent('Nov 15–21')
      })

      it.each([
        ['a week', () => column(11, 19), 'history-list-title'],
        ['a lift', () => 'history-lifts-bench', 'history-lift'],
        ['Choose', () => 'history-lifts-choose', 'choose-lifts-done'],
      ])('leaves %s open that was tapped meanwhile', async (_what, target, open) => {
        const view = await comeBack()
        view.rerender(<HistoryPage />)
        fireEvent.press(view.getByTestId(target()))
        answer(view)
        expect(view.getByTestId(open)).toBeTruthy()
        expect(view.queryByText('This week')).toBeNull()
      })
    })

    it('stays on the week the athlete came for', async () => {
      mockSessions = [session({ _id: 'oct', startedAt: at(10, 27) })]
      const view = await renderPage()
      leaveAndFinish(view)
      mockParams = { week: '2026-10-27' }
      view.rerender(<HistoryPage />)
      view.rerender(<HistoryPage />)
      expect(view.getByTestId('history-list-title')).toHaveTextContent('Oct 25–31')
    })
  })

  it.each(SPORT_SCHEMES)(
    'sits on the %s instrument ground with no phase fill or Electric Blue',
    async (scheme) => {
      mockScheme = scheme
      try {
        mockSessions = [session({ totalDurationSeconds: 42 * 60, lifts: [lift('bench', 140)] })]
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
