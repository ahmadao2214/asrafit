import { renderHook, act } from '@testing-library/react-native'
import type { Id } from '../../convex/_generated/dataModel'

// Today, Workout detail and Start send the athlete's own day to the server,
// as Program does: on December 12 at 7:30pm Pacific it is already December 13
// in UTC, and the server's day alone would pick tomorrow's workout.

// 2026-12-13T03:30:00Z, 7:30pm on December 12 in Pacific time (UTC-8)
const NOW_MS = Date.UTC(2026, 11, 13, 3, 30)
const PACIFIC_OFFSET_MINUTES = 480
const PACIFIC_DAY = { today: '2026-12-12', timezoneOffsetMinutes: PACIFIC_OFFSET_MINUTES }

const RealDate = Date
/**
 * A Date whose local getters read the Pacific wall clock, whatever zone the
 * test machine is in (Jest can't change TZ inside a run).
 */
class PacificDate extends RealDate {
  constructor(...args: unknown[]) {
    if (args.length === 0) super(NOW_MS)
    else super(...(args as [number]))
  }
  static now() {
    return NOW_MS
  }
  private wall() {
    return new RealDate(this.getTime() - PACIFIC_OFFSET_MINUTES * 60_000)
  }
  getTimezoneOffset() {
    return PACIFIC_OFFSET_MINUTES
  }
  getFullYear() {
    return this.wall().getUTCFullYear()
  }
  getMonth() {
    return this.wall().getUTCMonth()
  }
  getDate() {
    return this.wall().getUTCDate()
  }
  getDay() {
    return this.wall().getUTCDay()
  }
  getHours() {
    return this.wall().getUTCHours()
  }
}

const mockQueryArgs: Record<string, unknown> = {}
const mockStart = jest.fn().mockResolvedValue({ sessionId: 'session_9', isExisting: false })
const mockSetFocus = jest.fn().mockResolvedValue(undefined)

jest.mock('convex/react', () => ({
  useQuery: (name: string, args: unknown) => {
    // Today's workout is asked for twice, the second time only once the first has answered
    if (args !== 'skip' || !(name in mockQueryArgs)) mockQueryArgs[name] = args
    return undefined
  },
  useMutation: (name: string) =>
    ({ startSession: mockStart, setTodayFocus: mockSetFocus })[name] ?? jest.fn(),
}))

jest.mock('../../convex/_generated/api', () => ({
  api: {
    streak: { setHold: 'setHold', answerAway: 'answerAway' },
    programTemplates: { getWorkoutWithScaling: 'getWorkoutWithScaling' },
    userMaxes: { setMaxBySlug: 'setMaxBySlug', setMultipleMaxes: 'setMultipleMaxes' },
    gppWorkoutSessions: {
      getSessionForTemplate: 'getSessionForTemplate',
      getLastCompletedSessionForTemplate: 'getLastCompletedSessionForTemplate',
      getCurrentSession: 'getCurrentSession',
      abandonSession: 'abandonSession',
      startSession: 'startSession',
    },
    userPrograms: {
      getCurrentProgramState: 'getCurrentProgramState',
      getUnlockedPhases: 'getUnlockedPhases',
      getReassessmentStatus: 'getReassessmentStatus',
    },
    workoutCalendar: { getFullProgramCalendar: 'getFullProgramCalendar' },
    scheduleOverrides: { setTodayFocus: 'setTodayFocus', getTodayWorkout: 'getTodayWorkout' },
  },
}))

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn(), navigate: jest.fn(), replace: jest.fn() }),
}))
jest.mock('../../hooks/useAuth', () => ({
  useAuth: () => ({ user: { _id: 'user_1', name: 'Test Athlete' }, isLoading: false }),
}))
jest.mock('../../hooks/usePauseAbandonedSession', () => ({
  usePauseAbandonedSession: () => {},
}))

import { useTodayScreen } from '../../hooks/useTodayScreen'
import { useWorkoutDetailScreen } from '../../hooks/useWorkoutDetailScreen'
import { useStartWorkout } from '../../hooks/useStartWorkout'

const template = {
  _id: 'template_1' as Id<'program_templates'>,
  phase: 'GPP',
  week: 1,
  day: 1,
} as const

describe("the athlete's day on Today, Workout detail and Start", () => {
  beforeEach(() => {
    jest.clearAllMocks()
    for (const key of Object.keys(mockQueryArgs)) delete mockQueryArgs[key]
    global.Date = PacificDate as unknown as DateConstructor
  })
  afterEach(() => {
    global.Date = RealDate
  })

  it("Today asks for today's workout and the calendar on December 12, not the UTC 13th", () => {
    renderHook(() => useTodayScreen())
    expect(mockQueryArgs.getTodayWorkout).toEqual(PACIFIC_DAY)
    expect(mockQueryArgs.getFullProgramCalendar).toEqual(PACIFIC_DAY)
    // The phase that comes next can depend on how many days are left
    expect(mockQueryArgs.getReassessmentStatus).toEqual(PACIFIC_DAY)
  })

  it("Workout detail reads Today's focus on the athlete's day", () => {
    renderHook(() =>
      useWorkoutDetailScreen('template_1', { toExecute: jest.fn(), toCheckIn: jest.fn() })
    )
    expect(mockQueryArgs.getTodayWorkout).toEqual(PACIFIC_DAY)
  })

  it("Start sends the athlete's day, so a moved workout cascades into their today", async () => {
    const toExecute = jest.fn()
    const { result } = renderHook(() => useStartWorkout(toExecute))
    await act(async () => {
      await result.current.start({ template, exerciseOrder: [2, 1] })
    })
    expect(mockStart).toHaveBeenCalledWith({
      ...PACIFIC_DAY,
      templateId: 'template_1',
      exerciseOrder: [2, 1],
    })
    expect(toExecute).toHaveBeenCalledWith('session_9')
  })

  it("Start names the week's copy it was given, and hands on where it landed", async () => {
    const opened = { phase: 'GPP', week: 3, day: 1 } as const
    const landed = { phase: 'GPP', week: 2, day: 2 } as const
    mockStart.mockResolvedValueOnce({ sessionId: 'session_9', isExisting: false, slot: landed })
    const toExecute = jest.fn()
    const { result } = renderHook(() => useStartWorkout(toExecute))
    await act(async () => {
      await result.current.start({ template, slot: opened, makeTodayFocus: true })
    })
    expect(mockSetFocus).toHaveBeenCalledWith({ templateId: 'template_1', slot: opened })
    expect(mockStart).toHaveBeenCalledWith({
      ...PACIFIC_DAY,
      templateId: 'template_1',
      slot: opened,
      exerciseOrder: undefined,
    })
    expect(toExecute).toHaveBeenCalledWith('session_9', landed)
  })

  it('Start keeps a redo off the Today focus and still sends the day', async () => {
    const { result } = renderHook(() => useStartWorkout(jest.fn()))
    await act(async () => {
      await result.current.start({ template, isRedo: true, makeTodayFocus: false })
    })
    expect(mockSetFocus).not.toHaveBeenCalled()
    expect(mockStart).toHaveBeenCalledWith({
      ...PACIFIC_DAY,
      templateId: 'template_1',
      exerciseOrder: undefined,
    })
  })
})
