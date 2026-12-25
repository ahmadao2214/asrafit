import React from 'react'
import { act, fireEvent, render } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../tamagui.config'
import { SLOW_SAVE_MS } from '../../hooks/useSlow'
import type { Fire } from '../../lib/streak'
import { STILL_SAVING_HOLD } from '../../lib/saveMessages'

let mockQueries: Record<string, unknown>
const mockSetHold = jest.fn()
const mockAnswerAway = jest.fn()
const mockTell = jest.fn()
const mockPrompts = jest.fn()
let mockRatingOpen = false
jest.mock('../../components/feedback/RatingPromptSheet', () => {
  const { Text } = jest.requireActual<typeof import('react-native')>('react-native')
  return { RatingPromptSheet: () => <Text>Rating sheet</Text> }
})

jest.mock('convex/react', () => ({
  useConvex: () => ({ query: jest.fn() }),
  useQuery: (name: string, args: unknown) => (args === 'skip' ? undefined : mockQueries[name]),
  useMutation: (name: string) =>
    name === 'setHold' ? mockSetHold : name === 'answerAway' ? mockAnswerAway : jest.fn(),
}))
jest.mock('../../convex/_generated/api', () => ({
  api: new Proxy({}, { get: () => new Proxy({}, { get: (_t, name) => name }) }),
}))
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn(), navigate: jest.fn(), replace: jest.fn() }),
  useIsFocused: () => true,
}))
jest.mock('react-native-reanimated', () => jest.requireActual('../../jest/reanimatedMock'))
jest.mock('../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }))
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
}))
let mockUser = { _id: 'user_1', clerkId: 'clerk_1', name: 'Test Athlete' }
jest.mock('../../hooks/useAuth', () => ({ useAuth: () => ({ user: mockUser, isLoading: false }) }))
jest.mock('../../hooks/useSportScheme', () => ({ useSportScheme: () => 'chalkboard' }))
jest.mock('../../hooks/useFeedbackPrompts', () => ({
  useFeedbackPrompts: (args: { suppressPrompts: boolean }) => {
    mockPrompts(args.suppressPrompts)
    return { ratingSheetOpen: mockRatingOpen }
  },
}))
jest.mock('../../components/SignOutButton', () => ({ SignOutButton: () => null }))
jest.mock('../../components/streak/StreakPicture', () => ({ StreakPicture: () => null }))
jest.mock('../../lib/streakGrownStorage', () => ({
  streakGrownStore: { has: () => true, remember: jest.fn() },
}))
jest.mock('../../lib/tellAthlete', () => ({
  tellAthlete: (...args: unknown[]) => mockTell(...args),
}))

import Today from '../(athlete)/index'
import Profile from '../(athlete)/profile'

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <TamaguiProvider config={config}>{children}</TamaguiProvider>
)
const program = (streakHeld?: boolean) => ({
  phase: 'GPP',
  week: 2,
  day: 1,
  weeksPerPhase: 4,
  skillLevel: 'Novice',
  sportName: 'Basketball',
  categoryShortName: 'Power',
  streakHeld,
})
const workout = (done = false) => ({
  _id: 'template_1',
  name: 'Upper Push/Pull',
  phase: 'GPP',
  week: 2,
  day: 1,
  done,
  slot: { phase: 'GPP', week: 2, day: 1 },
  estimatedDurationMinutes: 35,
  exercises: [
    {
      exerciseId: 'bench',
      sets: 4,
      reps: '6',
      orderIndex: 0,
      section: 'main',
      exercise: { name: 'Bench Press' },
    },
  ],
})
const calendar = (weeks: number, fire: Fire, askAway: string | null = null) => ({
  calendarData: {},
  unlockedPhases: ['GPP'],
  streak: { weeks, fire, thisWeek: { trained: 0, toKeep: 2 } },
  askAway,
})
const today = (more: Record<string, unknown>) => {
  mockQueries = {
    getCurrentProgramState: program(false),
    getTodayWorkout: workout(),
    getReassessmentStatus: null,
    getCurrentSession: null,
    getSessionForTemplate: null,
    ...more,
  }
  return render(<Today />, { wrapper })
}
/** A save the test ends when it wants to. */
const waiting = (mutation: jest.Mock) => {
  let settle!: { land: (value: null) => void; fail: (error: Error) => void }
  mutation.mockImplementationOnce(() => new Promise((land, fail) => (settle = { land, fail })))
  return {
    land: () => act(async () => settle.land(null)),
    fail: () => act(async () => settle.fail(new Error('no'))),
  }
}

beforeEach(() => {
  jest.useFakeTimers({ now: new Date(2026, 11, 24, 9) })
  jest.clearAllMocks()
  mockUser = { _id: 'user_1', clerkId: 'clerk_1', name: 'Test Athlete' }
  mockRatingOpen = false
  mockSetHold.mockResolvedValue(null)
  mockAnswerAway.mockResolvedValue(null)
})
afterEach(() => jest.useRealTimers())

const DAY = { today: '2026-12-24', expectedClerkId: 'clerk_1' }

describe('Today on hold', () => {
  const held = (more: Record<string, unknown> = {}) =>
    today({
      getCurrentProgramState: program(true),
      getFullProgramCalendar: calendar(6, 'held'),
      ...more,
    })

  it.each([
    ['a workout to do', {}],
    ['a finished one', { getTodayWorkout: workout(true) }],
    ['a rest day', { getTodayWorkout: null }],
    [
      'a check-in due',
      { getReassessmentStatus: { reassessmentPending: true, pendingForPhase: 'GPP' } },
    ],
  ])('is the campfire and I’m back alone, with %s', (_day, more) => {
    const view = held(more)
    expect(view.getByTestId('today-streak').props.accessibilityLabel).toBe(
      'Streak: 6 weeks. On hold'
    )
    expect(view.getByText('On hold')).toBeTruthy()
    expect(view.getByTestId('today-back')).toHaveTextContent('I’m back')
    for (const id of ['workout-card', 'primary', 'rest', 'check-in', 'up-next', 'away']) {
      expect([id, view.queryByTestId(`today-${id}`)]).toEqual([id, null])
    }
  })

  it('keeps the rating sheet away, one already open too', () => {
    mockRatingOpen = true
    const view = held()
    expect(mockPrompts).toHaveBeenLastCalledWith(true)
    expect(view.queryByText('Rating sheet')).toBeNull()
    view.unmount()
    const burning = today({ getFullProgramCalendar: calendar(6, 'burning') })
    expect(mockPrompts).toHaveBeenLastCalledWith(false)
    expect(burning.getByText('Rating sheet')).toBeTruthy()
  })

  it('closes a warm-up left open, and it stays closed when they’re back', () => {
    const [main] = workout().exercises
    const warm = { ...main, exerciseId: 'warm', orderIndex: 1, section: 'warmup' }
    const burning = {
      getTodayWorkout: { ...workout(), exercises: [main, warm] },
      getFullProgramCalendar: calendar(6, 'burning'),
    }
    const view = today(burning)
    const turn = (more: Record<string, unknown>) => {
      mockQueries = { ...mockQueries, ...more }
      view.rerender(<Today />)
    }
    fireEvent.press(view.getByTestId('today-warmup'))
    expect(view.getByTestId('today-warmup-sheet-close')).toBeTruthy()
    turn({
      getCurrentProgramState: program(true),
      getFullProgramCalendar: calendar(6, 'held'),
    })
    expect(view.getByTestId('today-back')).toBeTruthy()
    expect(view.queryByTestId('today-warmup-sheet-close')).toBeNull()
    turn({ getCurrentProgramState: program(false), ...burning })
    expect(view.getByTestId('today-warmup')).toBeTruthy()
    expect(view.queryByTestId('today-warmup-sheet-close')).toBeNull()
  })

  it('doesn’t show the workout first while the streak loads', () => {
    const view = held({ getFullProgramCalendar: undefined })
    expect(view.getByTestId('today-loading')).toBeTruthy()
  })

  it('I’m back saves once, however often it is pressed', async () => {
    const save = waiting(mockSetHold)
    const view = held()
    fireEvent.press(view.getByTestId('today-back'))
    fireEvent.press(view.getByTestId('today-back'))
    expect(mockSetHold).toHaveBeenCalledTimes(1)
    expect(mockSetHold).toHaveBeenCalledWith(expect.objectContaining({ held: false, ...DAY }))
    expect(view.queryByTestId('today-back-slow')).toBeNull()
    act(() => jest.advanceTimersByTime(SLOW_SAVE_MS))
    expect(view.getByTestId('today-back-slow')).toHaveTextContent(STILL_SAVING_HOLD)
    await save.land()
    expect(view.queryByTestId('today-back-slow')).toBeNull()
    expect(mockTell).not.toHaveBeenCalled()
  })

  it('says so when it didn’t save, and can be pressed again', async () => {
    const save = waiting(mockSetHold)
    const view = held()
    fireEvent.press(view.getByTestId('today-back'))
    await save.fail()
    expect(mockTell).toHaveBeenCalledTimes(1)
    await act(async () => fireEvent.press(view.getByTestId('today-back')))
    expect(mockSetHold).toHaveBeenCalledTimes(2)
  })

  it('doesn’t tell the next athlete that the last one’s didn’t save', async () => {
    const save = waiting(mockSetHold)
    const view = held()
    fireEvent.press(view.getByTestId('today-back'))
    mockUser = { _id: 'user_2', clerkId: 'clerk_2', name: 'Next Athlete' }
    view.rerender(<Today />)
    await save.fail()
    expect(mockTell).not.toHaveBeenCalled()
  })
})

describe('“Were you hurt or away?”', () => {
  it('is asked over the board once the fire is out', async () => {
    const view = today({ getFullProgramCalendar: calendar(0, 'out', '2026-12-06') })
    expect(view.getByText('Were you hurt or away?')).toBeTruthy()
    expect(view.getByTestId('today-primary')).toHaveTextContent('Start Workout')
    await act(async () => fireEvent.press(view.getByTestId('today-away-yes')))
    expect(mockAnswerAway).toHaveBeenCalledWith(
      expect.objectContaining({ away: true, about: '2026-12-06', ...DAY })
    )
  })

  it('takes one answer', async () => {
    const save = waiting(mockAnswerAway)
    const view = today({
      getTodayWorkout: null,
      getFullProgramCalendar: calendar(0, 'out', '2026-12-06'),
    })
    fireEvent.press(view.getByTestId('today-away-no'))
    fireEvent.press(view.getByTestId('today-away-yes'))
    expect(mockAnswerAway).toHaveBeenCalledTimes(1)
    expect(mockAnswerAway).toHaveBeenCalledWith(expect.objectContaining({ away: false }))
    await save.land()
  })

  it('waits for a check-in, and isn’t asked when the server doesn’t', () => {
    const due = { reassessmentPending: true, pendingForPhase: 'GPP' }
    const checkIn = today({
      getFullProgramCalendar: calendar(0, 'out', '2026-12-06'),
      getReassessmentStatus: due,
    })
    expect(checkIn.queryByTestId('today-away')).toBeNull()
    checkIn.unmount()
    const loading = today({
      getFullProgramCalendar: calendar(0, 'out', '2026-12-06'),
      getReassessmentStatus: undefined,
    })
    expect(loading.queryByTestId('today-away')).toBeNull()
    loading.unmount()
    const answered = today({ getFullProgramCalendar: calendar(0, 'out') })
    expect(answered.queryByTestId('today-away')).toBeNull()
  })
})

describe('the Hurt or away switch on Profile', () => {
  const profile = (streakHeld?: boolean) => {
    mockQueries = {
      getCurrentProgramState: program(streakHeld),
      getIntakeHistory: [{ preferredTrainingDaysPerWeek: 3, yearsOfExperience: 1, completedAt: 1 }],
      getCoreLiftExercises: [],
      getTrainingDays: null,
    }
    return render(<Profile />, { wrapper })
  }

  it.each([
    [false, 'on', true],
    [true, 'off', false],
  ])('held %s: turns %s, and shows it while it saves', async (was, state, held) => {
    const save = waiting(mockSetHold)
    const view = profile(was)
    expect(view.getByTestId('profile-hold').props.accessibilityState).toMatchObject({
      checked: was,
    })
    fireEvent.press(view.getByTestId('profile-hold'))
    fireEvent.press(view.getByTestId('profile-hold'))
    expect(mockSetHold).toHaveBeenCalledTimes(1)
    expect(mockSetHold).toHaveBeenCalledWith(expect.objectContaining({ held, ...DAY }))
    expect(view.getByTestId(`profile-hold-${state}`)).toBeTruthy()
    act(() => jest.advanceTimersByTime(SLOW_SAVE_MS))
    expect(view.getByText(STILL_SAVING_HOLD)).toBeTruthy()
    // It didn't save: back to what the server has
    await save.fail()
    expect(view.getByTestId('profile-hold').props.accessibilityState).toMatchObject({
      checked: was,
    })
    expect(mockTell).toHaveBeenCalledTimes(1)
  })

  it('isn’t there on a server from before it', () => {
    expect(profile(undefined).queryByTestId('profile-hold')).toBeNull()
  })
})
