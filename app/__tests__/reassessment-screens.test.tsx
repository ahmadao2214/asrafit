import React from 'react'
import { Alert, StyleSheet, type StyleProp, type TextStyle, type ViewStyle } from 'react-native'
import { act, fireEvent, render, waitFor } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../tamagui.config'
import {
  LOADING_MARK_DELAY_MS,
  rememberAthleteSport,
  resetLoadingMarkHandover,
} from '../../lib/loadingMark'
import { SLOW_SAVE_MS } from '../../hooks/useSlow'
import {
  STILL_SAVING_CHECK_IN,
  STILL_SAVING_CHECK_IN_OFFLINE,
  STILL_SAVING_MAXES,
  TRY_FROM_PROFILE,
  notSavedTitle,
} from '../../lib/saveMessages'
import { OfflineLineContext } from '../../hooks/useOffline'
import { LanesMark } from '../../components/loading/LanesMark'
import { sportTheme } from '../../lib/sportTokens'
import { localDayArgs } from '../../lib/weeksOnPlan'

// The end-of-block check-in routes on the redesign screens:
// celebration → CheckInScreen, maxes → ReassessmentMaxesScreen,
// results → ReassessmentScreen, each fed by hooks/useReassessment.

// ─────────────────────────────────────────────────────────────────────────────
// MOCKS
// ─────────────────────────────────────────────────────────────────────────────

const mockQueries: Record<string, unknown> = {}
const mockSetMultipleMaxes = jest.fn()
const mockCompleteReassessment = jest.fn()
const mockPush = jest.fn()
const mockReplace = jest.fn()
const mockBack = jest.fn()
let mockCanGoBack = true
let mockFocused = true
let mockParams: Record<string, string> = {}
let mockScheme: 'chalkboard' | 'whiteboard' = 'whiteboard'

jest.mock('convex/react', () => ({
  useQuery: (name: string, args: unknown) => {
    const answer = args === 'skip' ? undefined : mockQueries[name]
    return typeof answer === 'function' ? answer(args) : answer
  },
  useMutation: (name: string) =>
    name === 'mocked-setMultipleMaxes' ? mockSetMultipleMaxes : mockCompleteReassessment,
}))

jest.mock('../../convex/_generated/api', () => ({
  api: {
    userPrograms: {
      getReassessmentStatus: 'mocked-getReassessmentStatus',
      getCurrentProgramState: 'mocked-getCurrentProgramState',
      completeReassessment: 'mocked-completeReassessment',
    },
    userMaxes: {
      getCoreLiftExercises: 'mocked-getCoreLiftExercises',
      setMultipleMaxes: 'mocked-setMultipleMaxes',
    },
  },
}))

jest.mock('expo-router', () => ({
  useRouter: () => ({
    push: mockPush,
    replace: mockReplace,
    back: mockBack,
    canGoBack: () => mockCanGoBack,
  }),
  useLocalSearchParams: () => mockParams,
  useIsFocused: () => mockFocused,
}))

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
}))

jest.mock('../../hooks/useAuth', () => ({
  useAuth: () => ({ user: { id: 'test-user', name: 'Test User' }, isLoading: false }),
}))

jest.mock('react-native-reanimated', () => jest.requireActual('../../jest/reanimatedMock'))
jest.mock('../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }))
jest.mock('../../hooks/useSportScheme', () => ({ useSportScheme: () => mockScheme }))

// ─────────────────────────────────────────────────────────────────────────────

const AllTheProviders = ({ children }: { children: React.ReactNode }) => (
  <TamaguiProvider config={config}>{children}</TamaguiProvider>
)

function flatStyle(node: { props: { style?: unknown } }): ViewStyle & TextStyle {
  return (StyleSheet.flatten(node.props.style as StyleProp<ViewStyle>) ?? {}) as ViewStyle &
    TextStyle
}

const PENDING = {
  reassessmentPending: true,
  pendingForPhase: 'GPP',
  completionStats: {
    expected: 16,
    completed: 14,
    completionRate: 0.875,
    weeksPerPhase: 4,
    blockStartedAt: new Date(2026, 9, 19).getTime(),
  },
  nextPhase: 'SPP',
  isFullCycleComplete: false,
  currentSkillLevel: 'Novice',
  canUpgradeSkillLevel: true,
  nextSkillLevel: 'Moderate',
}

const NOT_PENDING = {
  ...PENDING,
  reassessmentPending: false,
  pendingForPhase: null,
  completionStats: null,
  nextPhase: null,
}

const CORE_LIFTS = [
  { slug: 'back_squat', name: 'Back Squat', currentMax: 135 },
  { slug: 'bench_press', name: 'Bench Press', currentMax: 145 },
  { slug: 'trap_bar_deadlift', name: 'Trap Bar Deadlift', currentMax: null },
]

const ANSWERS = { difficulty: 'just_right', energy: 'moderate', notes: '' }

/** The query answers. `loading` leaves every query unanswered. */
function setData({
  status = PENDING as unknown,
  sportName = 'Soccer' as string | null,
  lifts = CORE_LIFTS as unknown,
  loading = false,
} = {}) {
  mockQueries['mocked-getReassessmentStatus'] = loading ? undefined : status
  mockQueries['mocked-getCurrentProgramState'] = loading ? undefined : { sportName }
  mockQueries['mocked-getCoreLiftExercises'] = loading ? undefined : lifts
}

beforeEach(() => {
  for (const key of Object.keys(mockQueries)) delete mockQueries[key]
  mockPush.mockReset()
  mockReplace.mockReset()
  mockBack.mockReset()
  mockSetMultipleMaxes.mockReset().mockResolvedValue([])
  mockCompleteReassessment.mockReset().mockResolvedValue({})
  mockCanGoBack = true
  mockParams = {}
  mockScheme = 'whiteboard'
  resetLoadingMarkHandover()
})

import CheckInRoute from '../(reassessment)/celebration'
import MaxesRoute from '../(reassessment)/maxes'
import DecisionRoute from '../(reassessment)/results'

// ─────────────────────────────────────────────────────────────────────────────
// Step 1: Check-in (the path Today links to)
// ─────────────────────────────────────────────────────────────────────────────

describe('celebration route → CheckInScreen', () => {
  it('shows loading while the queries load', () => {
    setData({ loading: true })
    const { getByText, getByTestId } = render(<CheckInRoute />, { wrapper: AllTheProviders })
    expect(getByTestId('reassessment-loading')).toBeTruthy()
    expect(getByText('Loading…', { includeHiddenElements: true })).toBeTruthy() // hidden from screen readers until the 450 ms delay
  })

  // A cold open: Today has not run, so nothing has remembered the sport yet.
  it.each([
    ['Soccer', 'soccer'],
    ['Quidditch', null],
  ] as const)(
    'draws the %s mark, never the default sport, when the program arrives before the status',
    (sportName, drawn) => {
      jest.useFakeTimers()
      rememberAthleteSport(null)
      try {
        setData({ loading: true })
        const view = render(<CheckInRoute />, { wrapper: AllTheProviders })
        act(() => jest.advanceTimersByTime(LOADING_MARK_DELAY_MS))
        mockQueries['mocked-getCurrentProgramState'] = { sportName }
        view.rerender(<CheckInRoute />)
        expect(view.getByTestId('reassessment-loading')).toBeTruthy()
        // a sport the app does not know keeps AsraFit's AF
        expect(view.UNSAFE_getByType(LanesMark).props.sport).toBe(drawn)
      } finally {
        rememberAthleteSport(null)
        jest.useRealTimers()
      }
    }
  )

  it('does not redirect to Today while unfocused in the stack behind Step 3', () => {
    mockFocused = false
    try {
      setData({ status: NOT_PENDING })
      render(<CheckInRoute />, { wrapper: AllTheProviders })
      expect(mockReplace).not.toHaveBeenCalled()
    } finally {
      mockFocused = true
    }
  })

  it('redirects to Today when no check-in is pending', () => {
    setData({ status: NOT_PENDING })
    render(<CheckInRoute />, { wrapper: AllTheProviders })
    expect(mockReplace).toHaveBeenCalledWith('/(athlete)')
  })

  it.each(['chalkboard', 'whiteboard'] as const)(
    'names the phase that ended on the athlete’s sport, %s',
    (scheme) => {
      mockScheme = scheme
      setData()
      const { getByText, getByTestId, queryByText } = render(<CheckInRoute />, {
        wrapper: AllTheProviders,
      })
      expect(getByText('How did Build feel?')).toBeTruthy()
      expect(getByText('Week 4 of 4 is done. Tell us how the phase went.')).toBeTruthy()
      expect(getByText('Build · Step 1 of 3')).toBeTruthy()
      const theme = sportTheme('soccer', scheme)
      expect(flatStyle(getByTestId('check-in')).backgroundColor).toBe(
        theme.instrumentBackground.hex
      )
      expect(flatStyle(getByTestId('check-in-effort-just-right')).borderColor).not.toBe(
        theme.marker.hex
      )
      fireEvent.press(getByTestId('check-in-effort-just-right'))
      expect(flatStyle(getByTestId('check-in-effort-just-right')).borderColor).toBe(
        theme.marker.hex
      )
      expect(queryByText(/GPP|SPP|SSP/)).toBeNull()
    }
  )

  it('waits for both answers, then carries them to the maxes step', () => {
    setData()
    const { getByTestId } = render(<CheckInRoute />, { wrapper: AllTheProviders })
    fireEvent.press(getByTestId('check-in-continue'))
    expect(mockPush).not.toHaveBeenCalled()

    fireEvent.press(getByTestId('check-in-effort-too-easy'))
    fireEvent.press(getByTestId('check-in-energy-high'))
    fireEvent.changeText(getByTestId('check-in-notes'), '  Left knee sore  ')
    fireEvent.press(getByTestId('check-in-continue'))
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/(reassessment)/maxes',
      params: { difficulty: 'too_easy', energy: 'high', notes: 'Left knee sore' },
    })
  })

  it('goes back to where it came from, or to Today', () => {
    setData()
    const first = render(<CheckInRoute />, { wrapper: AllTheProviders })
    fireEvent.press(first.getByTestId('check-in-back'))
    expect(mockBack).toHaveBeenCalledTimes(1)
    first.unmount()

    mockCanGoBack = false
    const second = render(<CheckInRoute />, { wrapper: AllTheProviders })
    fireEvent.press(second.getByTestId('check-in-back'))
    expect(mockReplace).toHaveBeenCalledWith('/(athlete)')
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// Step 2: Maxes
// ─────────────────────────────────────────────────────────────────────────────

describe('maxes route → ReassessmentMaxesScreen', () => {
  it('starts the check-in over when its answers are missing', () => {
    setData()
    mockParams = {}
    const { getByTestId } = render(<MaxesRoute />, { wrapper: AllTheProviders })
    expect(getByTestId('reassessment-loading')).toBeTruthy()
    expect(mockReplace).toHaveBeenCalledWith('/(reassessment)/celebration')
  })

  it('lists the core lifts with the athlete’s current maxes, and a lift with none empty', () => {
    setData()
    mockParams = ANSWERS
    const { getByTestId, getByText } = render(<MaxesRoute />, { wrapper: AllTheProviders })
    expect(getByText('Back squat')).toBeTruthy()
    expect(getByTestId('reassessment-maxes-back_squat-input').props.value).toBe('135')
    expect(getByText('Current 145 lb · 1RM')).toBeTruthy()
    expect(getByTestId('reassessment-maxes-trap_bar_deadlift-input').props.value).toBe('')
    expect(getByText('No max yet · 1RM')).toBeTruthy()
    expect(getByText('Build · Step 2 of 3')).toBeTruthy()
  })

  it('saves only the lifts that changed, then goes on with maxes updated', async () => {
    setData()
    mockParams = ANSWERS
    const { getByTestId } = render(<MaxesRoute />, { wrapper: AllTheProviders })
    fireEvent.changeText(getByTestId('reassessment-maxes-bench_press-input'), '150')
    fireEvent.changeText(getByTestId('reassessment-maxes-trap_bar_deadlift-input'), '225')
    await act(async () => {
      fireEvent.press(getByTestId('reassessment-maxes-continue'))
    })
    expect(mockSetMultipleMaxes).toHaveBeenCalledWith({
      maxes: [
        { exerciseSlug: 'bench_press', oneRepMax: 150 },
        { exerciseSlug: 'trap_bar_deadlift', oneRepMax: 225 },
      ],
    })
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/(reassessment)/results',
      params: { ...ANSWERS, maxesUpdated: 'true' },
    })
  })

  it('still says maxes updated after Back from the last step, with nothing left to change', async () => {
    setData()
    mockParams = ANSWERS
    const { getByTestId, rerender } = render(<MaxesRoute />, { wrapper: AllTheProviders })
    fireEvent.changeText(getByTestId('reassessment-maxes-bench_press-input'), '150')
    const goOn = () =>
      act(async () => {
        fireEvent.press(getByTestId('reassessment-maxes-continue'))
      })
    await goOn()
    // The saved max is the current one now
    setData({
      lifts: CORE_LIFTS.map((l) => (l.slug === 'bench_press' ? { ...l, currentMax: 150 } : l)),
    })
    rerender(<MaxesRoute />)
    mockSetMultipleMaxes.mockClear()
    await goOn()
    expect(mockSetMultipleMaxes).not.toHaveBeenCalled()
    expect(mockPush.mock.calls.map(([to]) => to.params.maxesUpdated)).toEqual(['true', 'true'])
  })

  it('saves nothing when nothing changed', async () => {
    setData()
    mockParams = ANSWERS
    const { getByTestId } = render(<MaxesRoute />, { wrapper: AllTheProviders })
    await act(async () => {
      fireEvent.press(getByTestId('reassessment-maxes-continue'))
    })
    expect(mockSetMultipleMaxes).not.toHaveBeenCalled()
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/(reassessment)/results',
      params: { ...ANSWERS, maxesUpdated: 'false' },
    })
  })

  it('skips without saving', () => {
    setData()
    mockParams = ANSWERS
    const { getByTestId } = render(<MaxesRoute />, { wrapper: AllTheProviders })
    fireEvent.changeText(getByTestId('reassessment-maxes-bench_press-input'), '150')
    fireEvent.press(getByTestId('reassessment-maxes-skip'))
    expect(mockSetMultipleMaxes).not.toHaveBeenCalled()
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/(reassessment)/results',
      params: { ...ANSWERS, maxesUpdated: 'false' },
    })
  })

  it('stays and says so when the save fails', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {})
    mockSetMultipleMaxes.mockRejectedValue(new Error('offline'))
    setData()
    mockParams = ANSWERS
    const { getByTestId, findByText } = render(<MaxesRoute />, { wrapper: AllTheProviders })
    fireEvent.changeText(getByTestId('reassessment-maxes-back_squat-input'), '140')
    fireEvent.press(getByTestId('reassessment-maxes-continue'))
    expect(await findByText("That didn't save. Check your connection and try again.")).toBeTruthy()
    expect(mockPush).not.toHaveBeenCalled()
  })

  it('goes on from a slow save without sending it again, and says if it then fails', async () => {
    jest.useFakeTimers()
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {})
    jest.spyOn(console, 'error').mockImplementation(() => {})
    try {
      let fail!: (error: Error) => void
      mockSetMultipleMaxes.mockReturnValueOnce(new Promise((_, reject) => (fail = reject)))
      setData()
      mockParams = ANSWERS
      const { getByTestId } = render(<MaxesRoute />, { wrapper: AllTheProviders })
      fireEvent.changeText(getByTestId('reassessment-maxes-back_squat-input'), '140')
      fireEvent.press(getByTestId('reassessment-maxes-continue'))
      fireEvent.press(getByTestId('reassessment-maxes-continue'))
      expect(mockPush).not.toHaveBeenCalled()
      act(() => jest.advanceTimersByTime(SLOW_SAVE_MS))
      expect(getByTestId('reassessment-maxes-error')).toHaveTextContent(STILL_SAVING_MAXES)
      // Changing a max back couldn't stop the one already sent
      expect(getByTestId('reassessment-maxes-back_squat-input').props.editable).toBe(false)
      fireEvent.press(getByTestId('reassessment-maxes-continue'))
      expect(mockSetMultipleMaxes).toHaveBeenCalledTimes(1)
      expect(mockPush).toHaveBeenCalledTimes(1)
      expect(mockPush.mock.calls[0][0].params.maxesUpdated).toBe('true')
      await act(async () => fail(new Error('server')))
      expect(mockPush).toHaveBeenCalledTimes(1)
      expect(alert.mock.calls[0][0]).toBe(notSavedTitle('Your maxes'))
      expect(getByTestId('reassessment-maxes-back_squat-input').props.editable).toBe(true)
    } finally {
      alert.mockRestore()
      jest.useRealTimers()
    }
  })

  it.each(['lands', 'fails'])('Back leaves a save that then %s', async (how) => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {})
    jest.spyOn(console, 'error').mockImplementation(() => {})
    try {
      let land!: (value: unknown) => void
      let fail!: (error: Error) => void
      mockSetMultipleMaxes.mockReturnValueOnce(
        new Promise((resolve, reject) => {
          land = resolve
          fail = reject
        })
      )
      setData()
      mockParams = ANSWERS
      const view = render(<MaxesRoute />, { wrapper: AllTheProviders })
      fireEvent.changeText(view.getByTestId('reassessment-maxes-back_squat-input'), '140')
      fireEvent.press(view.getByTestId('reassessment-maxes-continue'))
      fireEvent.press(view.getByTestId('reassessment-maxes-back'))
      expect(mockBack).toHaveBeenCalledTimes(1)
      // The stack takes the step off the screen
      view.unmount()
      await act(async () => (how === 'lands' ? land([]) : fail(new Error('server'))))
      expect(mockPush).not.toHaveBeenCalled()
      expect(alert.mock.calls).toEqual(
        how === 'lands' ? [] : [[notSavedTitle('Your maxes'), TRY_FROM_PROFILE]]
      )
    } finally {
      alert.mockRestore()
    }
  })

  it('does not go on twice when a slow save lands after the athlete did', async () => {
    jest.useFakeTimers()
    try {
      let land!: (value: unknown) => void
      mockSetMultipleMaxes.mockReturnValueOnce(new Promise((resolve) => (land = resolve)))
      setData()
      mockParams = ANSWERS
      const { getByTestId } = render(<MaxesRoute />, { wrapper: AllTheProviders })
      fireEvent.changeText(getByTestId('reassessment-maxes-back_squat-input'), '140')
      fireEvent.press(getByTestId('reassessment-maxes-continue'))
      act(() => jest.advanceTimersByTime(SLOW_SAVE_MS))
      fireEvent.press(getByTestId('reassessment-maxes-continue'))
      await act(async () => land([]))
      expect(mockPush).toHaveBeenCalledTimes(1)
    } finally {
      jest.useRealTimers()
    }
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// Step 3: the result and the choice
// ─────────────────────────────────────────────────────────────────────────────

describe('results route → ReassessmentScreen', () => {
  const ON_MAXES = { ...ANSWERS, maxesUpdated: 'false' }

  it('starts the check-in over when its answers are missing', () => {
    setData()
    mockParams = { maxesUpdated: 'false' }
    render(<DecisionRoute />, { wrapper: AllTheProviders })
    expect(mockReplace).toHaveBeenCalledWith('/(reassessment)/celebration')
  })

  it('does not redirect to Today while unfocused in the stack behind Step 3', () => {
    mockFocused = false
    try {
      setData({ status: NOT_PENDING })
      render(<CheckInRoute />, { wrapper: AllTheProviders })
      expect(mockReplace).not.toHaveBeenCalled()
    } finally {
      mockFocused = true
    }
  })

  it('redirects to Today when no check-in is pending', () => {
    setData({ status: NOT_PENDING })
    mockParams = ON_MAXES
    render(<DecisionRoute />, { wrapper: AllTheProviders })
    expect(mockReplace).toHaveBeenCalledWith('/(athlete)')
  })

  it('states a phase with sessions missed as over, with the answers and the real count', () => {
    setData()
    mockParams = ON_MAXES
    const { getByText, queryByText } = render(<DecisionRoute />, { wrapper: AllTheProviders })
    expect(getByText('Your Build phase is over')).toBeTruthy()
    expect(queryByText('You finished Build')).toBeNull()
    expect(getByText('14 of 16')).toBeTruthy()
    expect(getByText('You trained 14 of 16 planned sessions in this phase.')).toBeTruthy()
    expect(getByText('Just right · Moderate energy')).toBeTruthy()
    expect(getByText('Move on to Train')).toBeTruthy()
    expect(queryByText(/GPP|SPP|SSP/)).toBeNull()
  })

  it('says a full block is complete', () => {
    setData({
      status: { ...PENDING, completionStats: { ...PENDING.completionStats, completed: 16 } },
    })
    mockParams = ON_MAXES
    const { getByText } = render(<DecisionRoute />, { wrapper: AllTheProviders })
    expect(getByText('Build complete')).toBeTruthy()
    expect(getByText('You finished Build')).toBeTruthy()
  })

  it('says the full plan waits for the date after an early finish', () => {
    setData({
      status: {
        ...PENDING,
        pendingForPhase: 'SSP',
        nextPhase: 'GPP',
        isFullCycleComplete: true,
        startsAfterDate: true,
      },
    })
    mockParams = { ...ON_MAXES, difficulty: 'too_hard' }
    const { getByText, queryByText } = render(<DecisionRoute />, { wrapper: AllTheProviders })
    expect(getByText('Your full plan starts after your date.')).toBeTruthy()
    expect(queryByText(/draws onto your board today/)).toBeNull()
  })

  it('states the skill raise only for an answer that earns it', () => {
    setData()
    mockParams = ON_MAXES
    const earned = render(<DecisionRoute />, { wrapper: AllTheProviders })
    expect(earned.getByText(/Your skill level goes up to Moderate\./)).toBeTruthy()
    earned.unmount()

    mockParams = { ...ON_MAXES, difficulty: 'too_hard' }
    const notEarned = render(<DecisionRoute />, { wrapper: AllTheProviders })
    expect(notEarned.queryByText(/skill level goes up/)).toBeNull()
  })

  it('names and starts the phase of the new day when it is left open past midnight', async () => {
    jest.useFakeTimers({ now: new Date(2026, 11, 21, 23, 59, 59) })
    try {
      // A plan with a date: one day less, and there is only room for Sharpen
      const answers: Record<string, unknown> = { '2026-12-21': PENDING }
      setData({ status: ({ today }: { today: string }) => answers[today] })
      mockParams = ON_MAXES
      const view = render(<DecisionRoute />, { wrapper: AllTheProviders })
      expect(view.getByText('Confirm & start Train')).toBeTruthy()

      act(() => jest.advanceTimersByTime(3000))
      // Still asking: the screen stays
      expect(view.getByText('Confirm & start Train')).toBeTruthy()
      answers['2026-12-22'] = { ...PENDING, nextPhase: 'SSP' }
      view.rerender(<DecisionRoute />)
      expect(view.getByText('Confirm & start Sharpen')).toBeTruthy()

      await act(async () => {
        fireEvent.press(view.getByTestId('reassessment-confirm'))
      })
      expect(mockCompleteReassessment).toHaveBeenCalledWith(
        expect.objectContaining({ today: '2026-12-22' })
      )
    } finally {
      jest.useRealTimers()
    }
  })

  it('Move on saves the check-in, draws Train on this screen, and stays until Go to Today', async () => {
    setData()
    mockParams = { ...ANSWERS, notes: 'Left knee sore', maxesUpdated: 'true' }
    const view = render(<DecisionRoute />, { wrapper: AllTheProviders })
    expect(view.getByText('Confirm & start Train')).toBeTruthy()
    await act(async () => {
      fireEvent.press(view.getByTestId('reassessment-confirm'))
    })
    expect(mockCompleteReassessment).toHaveBeenCalledWith({
      phaseDifficulty: 'just_right',
      energyLevel: 'moderate',
      notes: 'Left knee sore',
      maxesUpdated: true,
      decision: 'move_on',
      // The athlete's own day: a plan with a date starts the next phase on it
      ...localDayArgs(),
    })
    expect(view.getByTestId('reassessment-board').props.accessibilityLabel).toMatch(
      /moved to Train/
    )

    // The save lands: the query no longer reports a check-in. The screen keeps its words and stays.
    setData({ status: NOT_PENDING })
    view.rerender(<DecisionRoute />)
    expect(view.getByText('Your Build phase is over')).toBeTruthy()
    expect(mockReplace).not.toHaveBeenCalled()

    fireEvent.press(view.getByTestId('reassessment-done'))
    expect(mockReplace).toHaveBeenCalledWith('/(athlete)')
  })

  it('offers no Repeat: confirming always moves on and draws Train', async () => {
    setData()
    mockParams = ON_MAXES
    const { getByTestId, queryByText } = render(<DecisionRoute />, { wrapper: AllTheProviders })
    expect(queryByText(/Repeat/)).toBeNull()
    await act(async () => {
      fireEvent.press(getByTestId('reassessment-confirm'))
    })
    expect(mockCompleteReassessment).toHaveBeenCalledWith(
      expect.objectContaining({ decision: 'move_on', notes: undefined, maxesUpdated: false })
    )
    expect(getByTestId('reassessment-board').props.accessibilityLabel).toMatch(/moved to Train/)
  })

  it('keeps the screen, the play still, and says so when saving fails', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {})
    mockCompleteReassessment.mockRejectedValue(new Error('offline'))
    setData()
    mockParams = ON_MAXES
    const { getByTestId, findByText } = render(<DecisionRoute />, { wrapper: AllTheProviders })
    fireEvent.press(getByTestId('reassessment-confirm'))
    expect(await findByText("That didn't save. Check your connection and try again.")).toBeTruthy()
    await waitFor(() => expect(getByTestId('reassessment-confirm')).toBeTruthy())
    expect(getByTestId('reassessment-board').props.accessibilityLabel).not.toMatch(/moved to/)
    expect(mockReplace).not.toHaveBeenCalled()
  })

  it('offers Today when saving is slow, in place of sending the check-in again', async () => {
    jest.useFakeTimers()
    try {
      let land!: (value: unknown) => void
      mockCompleteReassessment.mockReturnValueOnce(new Promise((resolve) => (land = resolve)))
      setData()
      mockParams = ON_MAXES
      const { getByTestId, queryByTestId } = render(<DecisionRoute />, {
        wrapper: AllTheProviders,
      })
      fireEvent.press(getByTestId('reassessment-confirm'))
      act(() => jest.advanceTimersByTime(SLOW_SAVE_MS))
      expect(getByTestId('reassessment-error')).toHaveTextContent(STILL_SAVING_CHECK_IN)
      expect(queryByTestId('reassessment-confirm')).toBeNull()
      fireEvent.press(getByTestId('reassessment-done'))
      expect(mockReplace.mock.calls).toEqual([['/(athlete)']])
      await act(async () => land({}))
      expect(mockCompleteReassessment).toHaveBeenCalledTimes(1)
    } finally {
      jest.useRealTimers()
    }
  })

  it('sends a check-in opened again to Today while the first is still saving', async () => {
    let land!: (value: unknown) => void
    mockCompleteReassessment.mockReturnValueOnce(new Promise((resolve) => (land = resolve)))
    setData()
    mockParams = ON_MAXES
    const first = render(<DecisionRoute />, { wrapper: AllTheProviders })
    fireEvent.press(first.getByTestId('reassessment-confirm'))
    first.unmount()
    // The queries still say it is due
    render(<CheckInRoute />, { wrapper: AllTheProviders })
    expect(mockReplace.mock.calls).toEqual([['/(athlete)']])
    await act(async () => land({}))
    expect(mockCompleteReassessment).toHaveBeenCalledTimes(1)
  })

  it('leaves "keep the app open" to the offline line while that shows', async () => {
    jest.useFakeTimers()
    try {
      let land!: (value: unknown) => void
      mockCompleteReassessment.mockReturnValueOnce(new Promise((resolve) => (land = resolve)))
      setData()
      mockParams = ON_MAXES
      const { getByTestId } = render(
        <OfflineLineContext.Provider value={true}>
          <DecisionRoute />
        </OfflineLineContext.Provider>,
        { wrapper: AllTheProviders }
      )
      fireEvent.press(getByTestId('reassessment-confirm'))
      act(() => jest.advanceTimersByTime(SLOW_SAVE_MS))
      expect(getByTestId('reassessment-error')).toHaveTextContent(STILL_SAVING_CHECK_IN_OFFLINE)
      expect(STILL_SAVING_CHECK_IN_OFFLINE).not.toMatch(/app open/)
      await act(async () => land({}))
    } finally {
      jest.useRealTimers()
    }
  })
})
