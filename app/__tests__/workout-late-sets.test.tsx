import React from 'react'
import { Alert } from 'react-native'
import { act, renderHook } from '@testing-library/react-native'
import { ConvexError } from 'convex/values'
import { useExecuteScreen } from '../../hooks/useExecuteScreen'
import { SEND_KEPT_RETRY_MS, useSendKeptSets } from '../../hooks/useSendKeptSets'
import { AUTOSAVE_DELAY_MS } from '../../hooks/useSetLog'
import { trackSessionEnding } from '../../lib/endingSessions'
import { __resetSendsForTests } from '../../lib/keptSets'
import { keptSets } from '../../lib/keptSetsStorage'
import { WORKOUT_SET_CONFLICT } from '../../lib/sessionSetWrites'

// Sets logged with no connection, while another phone finished the workout or
// the app was closed. The server's half is in convex/__tests__/lateSets.test.ts.

const open = { completed: false, skipped: false }
const done = (weight: number) => ({
  completed: true,
  skipped: false,
  repsCompleted: 8,
  weight,
})
const squat = (sets: object[]) => ({
  exerciseId: 'squat',
  completed: false,
  skipped: false,
  sets,
})
let mockSession: any
let mockPath = '/workout/execute/session_1'
const mockUpdate = jest.fn()
const mockComplete = jest.fn()
const mockHeld = new Map<string, string>()

jest.mock('convex/react', () => {
  const convex = {
    query: (name: string) => Promise.resolve(name === 'getById' ? mockSession : null),
  }
  return {
    useConvex: () => convex,
    useQuery: (name: string) => (name === 'getById' ? mockSession : null),
    useMutation: (name: string) =>
      ({ updateProgress: mockUpdate, completeSession: mockComplete })[name] ?? mockOther,
  }
})
const mockOther = jest.fn().mockResolvedValue({ success: true })
jest.mock('../../convex/_generated/api', () => ({
  api: {
    workoutFinish: {},
    sessionEdits: {},
    gppWorkoutSessions: {
      getById: 'getById',
      updateProgress: 'updateProgress',
      completeSession: 'completeSession',
    },
  },
}))
jest.mock('expo-router', () => ({
  usePathname: () => mockPath,
  useFocusEffect: (effect: () => void) => jest.requireActual('react').useEffect(effect, [effect]),
}))
jest.mock('react-native-reanimated', () => jest.requireActual('../../jest/reanimatedMock'))
jest.mock('../../lib/keptSetsStorage', () => ({
  keptSets: jest.requireActual('../../lib/keptSets').createKeptSets(
    {
      getItem: async (key: string) => mockHeld.get(key) ?? null,
      setItem: async (key: string, value: string) => void mockHeld.set(key, value),
      removeItem: async (key: string) => void mockHeld.delete(key),
    },
    (key: string) => mockHeld.get(key) ?? null
  ),
}))

const navigation = { toToday: jest.fn(), toCheckIn: jest.fn(), toWorkout: jest.fn() }
const settle = (ms = 0) => act(async () => void (await jest.advanceTimersByTimeAsync(ms)))
const never = () => new Promise(() => {})
const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined)

async function openWorkout(id = 'session_1') {
  const view = renderHook(() => useExecuteScreen(id, navigation))
  await settle()
  const log = async (set: number, load: number) => {
    await act(async () => view.result.current.execute!.onEditSet(set))
    await act(async () => view.result.current.execute!.setEdit.onSave({ load, reps: 8, rpe: null }))
    await settle()
  }
  return { ...view, log }
}
const sentSets = (call = 0) =>
  mockUpdate.mock.calls[call][0].exercises[0].sets.map((s: any) => s.weight)

beforeEach(() => {
  jest.useFakeTimers()
  jest.clearAllMocks()
  __resetSendsForTests()
  mockHeld.clear()
  mockPath = '/workout/execute/session_1'
  mockUpdate.mockResolvedValue({ success: true })
  mockSession = {
    _id: 'session_1',
    userId: 'user_1',
    templateId: 'template_1',
    status: 'in_progress',
    startedAt: Date.now(),
    exercises: [squat([open, open])],
    template: {
      _id: 'template_1',
      name: 'Lower',
      phase: 'GPP',
      exercises: [{ exerciseId: 'squat', sets: 2, reps: '8', restSeconds: 0, orderIndex: 0 }],
    },
  }
})
afterEach(() => jest.useRealTimers())

it('sends a set still waiting when another phone finished the workout, and says nothing', async () => {
  mockUpdate.mockResolvedValue({ success: true, notKept: [] })
  const { log, rerender } = await openWorkout()
  await log(1, 100)
  mockSession = { ...mockSession, status: 'completed' }
  rerender({})
  await settle(AUTOSAVE_DELAY_MS)
  expect(navigation.toToday).toHaveBeenCalled()
  expect(sentSets()[0]).toBe(100)
  expect(alert).not.toHaveBeenCalled()
  expect(mockHeld.size).toBe(0)
})

it('says so once when the set can’t be kept', async () => {
  mockUpdate.mockResolvedValue({ success: true, notKept: ['0.0'] })
  const { log } = await openWorkout()
  await log(1, 100)
  await settle(AUTOSAVE_DELAY_MS)
  await log(2, 105)
  await settle(AUTOSAVE_DELAY_MS)
  expect(alert.mock.calls).toEqual([
    [
      'A set wasn’t saved',
      'It was already logged, or the exercise was taken out or has no room for more sets.',
    ],
  ])
})

it.each([
  ['A change wasn’t saved', ['0.0'], 'This workout ended more than 14 days ago.'],
  [
    '2 changes weren’t saved',
    ['0.0', '0.1'],
    'Some came too late: this workout ended more than 14 days ago. Others were already logged, or the exercise was taken out or has no room for more sets.',
  ],
])('says once that a change came too long after the finish: %s', async (title, notKept, why) => {
  const id = `session_late_${notKept.length}`
  mockSession = { ...mockSession, _id: id }
  mockUpdate.mockResolvedValue({ success: true, notKept, tooLate: ['0.0'] })
  const { log } = await openWorkout(id)
  await log(1, 100)
  await settle(AUTOSAVE_DELAY_MS)
  await log(1, 105)
  await settle(AUTOSAVE_DELAY_MS)
  expect(alert.mock.calls).toEqual([[title, why]])
})

it('keeps a set on the phone from the tap until the server has it', async () => {
  const { log } = await openWorkout()
  await log(1, 100)
  expect(keptSets.has('user_1')).toBe(true)
  await settle(AUTOSAVE_DELAY_MS)
  expect(mockHeld.size).toBe(0)
})

it('keeps a later visit’s set when an earlier visit’s save lands', async () => {
  let land!: (answer: object) => void
  mockUpdate.mockImplementationOnce(() => new Promise((resolve) => (land = resolve)))
  const first = await openWorkout()
  await first.log(1, 100)
  await settle(AUTOSAVE_DELAY_MS)
  first.unmount()
  mockUpdate.mockImplementation(never)
  const second = await openWorkout()
  await second.log(2, 105)
  await act(async () => land({ success: true }))
  await settle()
  const [kept] = await keptSets.read('user_1')
  expect(kept.exercises[0].sets.map((set) => set.weight)).toEqual([100, 105])
})

it('keeps what is on its way beside a correction, also when the correction came first', async () => {
  mockUpdate.mockImplementation(never)
  const { log } = await openWorkout()
  await log(1, 100)
  await settle(AUTOSAVE_DELAY_MS)
  await log(1, 105)
  const [kept] = await keptSets.read('user_1')
  expect(kept.exercises[0].sets[0].weight).toBe(105)
  expect(kept.sent?.map((sent) => sent[0].sets[0].weight)).toEqual([100])
})

it('keeps a correction with the save that went out after it, not only the one before', async () => {
  const land: ((answer: object) => void)[] = []
  mockUpdate.mockImplementation(() => new Promise((resolve) => land.push(resolve)))
  const { log } = await openWorkout()
  await log(1, 100)
  await settle(AUTOSAVE_DELAY_MS)
  await log(2, 50)
  await settle(AUTOSAVE_DELAY_MS)
  await log(2, 55)
  expect(mockUpdate).toHaveBeenCalledTimes(1)
  await act(async () => land[0]({ success: true }))
  expect(sentSets(1)).toEqual([100, 50])
  const [kept] = await keptSets.read('user_1')
  expect(kept.exercises[0].sets[1].weight).toBe(55)
  expect(kept.base?.[0].sets[0].weight).toBe(100)
  expect(kept.sent?.map((sent) => sent[0].sets[1].weight)).toEqual([50])
  // Answered: from here on it is what the next log is changed from
  await act(async () => land[1]({ success: true }))
  await log(2, 60)
  const [next] = await keptSets.read('user_1')
  expect([next.base?.[0].sets[1].weight, next.sent]).toEqual([50, undefined])
})

it('lets go of the last of three saves in line once all are answered', async () => {
  const answers: ((answer: object) => void)[] = []
  mockSession = { ...mockSession, exercises: [squat([open, open, open])] }
  mockSession.template.exercises[0].sets = 3
  mockUpdate.mockImplementation(() => new Promise((resolve) => answers.push(resolve)))
  const { log } = await openWorkout()
  for (const set of [1, 2, 3]) {
    await log(set, 100 + set)
    await settle(AUTOSAVE_DELAY_MS)
  }
  for (const turn of [0, 1, 2]) {
    expect(await keptSets.read('user_1')).toHaveLength(1)
    await act(async () => answers[turn]({ success: true }))
    await settle()
  }
  expect(sentSets(2)).toEqual([101, 102, 103])
  // Kept, it would bring set 3 back after another phone took it out
  expect(mockHeld.size).toBe(0)
})

it('keeps a correction changed back while the save before it waits', async () => {
  const answers: ((answer: object) => void)[] = []
  mockUpdate.mockImplementation(() => new Promise((resolve) => answers.push(resolve)))
  const { log } = await openWorkout()
  await log(1, 100)
  await settle(AUTOSAVE_DELAY_MS)
  await log(1, 105)
  await settle(AUTOSAVE_DELAY_MS)
  // As the first save sent it, but the second one is still to land after that
  await log(1, 100)
  await act(async () => answers[0]({ success: true }))
  expect(sentSets(1)[0]).toBe(105)
  const [kept] = await keptSets.read('user_1')
  expect(kept.exercises[0].sets[0].weight).toBe(100)
})

it('knows in a later visit what an earlier one has on its way', async () => {
  mockUpdate.mockImplementation(never)
  const first = await openWorkout()
  await first.log(1, 100)
  await settle(AUTOSAVE_DELAY_MS)
  first.unmount()
  const second = await openWorkout()
  await second.log(1, 105)
  const [kept] = await keptSets.read('user_1')
  expect(kept.exercises[0].sets[0].weight).toBe(105)
  expect(kept.sent?.map((sent) => sent[0].sets[0].weight)).toEqual([100])
})

it('sends what an earlier visit left in line before a later visit’s correction', async () => {
  const land: ((answer: object) => void)[] = []
  mockUpdate.mockImplementation(() => new Promise((resolve) => land.push(resolve)))
  const first = await openWorkout()
  await first.log(1, 100)
  await settle(AUTOSAVE_DELAY_MS)
  await first.log(1, 105)
  await settle(AUTOSAVE_DELAY_MS)
  first.unmount()
  const second = await openWorkout()
  await second.log(1, 110)
  await settle(AUTOSAVE_DELAY_MS)
  for (let turn = 0; turn < 3; turn++) await act(async () => land[turn]({ success: true }))
  expect(mockUpdate.mock.calls.map((_, call) => sentSets(call)[0])).toEqual([100, 105, 110])
  expect(mockUpdate.mock.calls[2][0].baseExercises[0].sets[0].weight).toBe(105)
})

it('sends from Today what may have landed before the app was closed', async () => {
  mockUpdate.mockImplementation(never)
  const { log, unmount } = await openWorkout()
  await log(1, 100)
  await settle(AUTOSAVE_DELAY_MS)
  await log(1, 105)
  unmount()
  await settle()
  __resetSendsForTests()
  mockUpdate.mockReset().mockResolvedValue({ success: true, notKept: [] })
  mockPath = '/'
  renderHook(() => useSendKeptSets('user_1'))
  await settle()
  const [args] = mockUpdate.mock.calls[0]
  expect(args).toMatchObject({ late: true })
  expect(args.exercises[0].sets[0].weight).toBe(105)
  expect(args.sentExercises.map((sent: any) => sent[0].sets[0].weight)).toEqual([100])
})

it('lets go of a set the server refused: it isn’t there to correct', async () => {
  const { log } = await openWorkout()
  mockUpdate.mockRejectedValueOnce(new ConvexError({ code: WORKOUT_SET_CONFLICT }))
  await log(1, 100)
  await settle(AUTOSAVE_DELAY_MS)
  await log(1, 105)
  const [kept] = await keptSets.read('user_1')
  expect(kept.exercises[0].sets[0].weight).toBe(105)
  expect(kept.sent).toBeUndefined()
})

it('forgets a set of an exercise that was taken out and put back while it was on its way', async () => {
  const [row] = mockSession.template.exercises
  const change = (rowsVersion: number, dropped: boolean) => {
    mockSession = {
      ...mockSession,
      rowsVersion,
      exercises: [squat([open, open]), { ...squat([open]), exerciseId: 'press' }],
      template: {
        ...mockSession.template,
        exercises: [
          { ...row, dropped },
          { ...row, exerciseId: 'press', sets: 1, orderIndex: 1 },
        ],
      },
    }
  }
  let land!: (answer: object) => void
  mockUpdate.mockImplementationOnce(() => new Promise((resolve) => (land = resolve)))
  change(1, false)
  const { log, rerender } = await openWorkout()
  await log(1, 100)
  await settle(AUTOSAVE_DELAY_MS)
  for (const [version, dropped] of [
    [2, true],
    [3, false],
  ] as const) {
    change(version, dropped)
    rerender({})
    await settle()
  }
  await act(async () => land({ success: true }))
  mockUpdate.mockClear()
  await log(1, 105)
  await settle(AUTOSAVE_DELAY_MS)
  const [args] = mockUpdate.mock.calls.at(-1)!
  expect(args.exercises[0].sets[0]).toEqual(open)
  expect(args.baseExercises[0].sets[0]).toEqual(open)
})

it('leaves a workout to its own save, then sends the correction knowing what went before', async () => {
  let land!: (answer: object) => void
  mockUpdate.mockImplementationOnce(() => new Promise((resolve) => (land = resolve)))
  const { log, unmount } = await openWorkout()
  await log(1, 100)
  await settle(AUTOSAVE_DELAY_MS)
  await log(1, 105)
  unmount()
  mockPath = '/'
  renderHook(() => useSendKeptSets('user_1'))
  await settle()
  expect(mockUpdate).toHaveBeenCalledTimes(1)
  await act(async () => land({ success: true, notKept: [] }))
  await settle(SEND_KEPT_RETRY_MS)
  expect(sentSets(1)[0]).toBe(105)
  const { sentExercises, baseExercises } = mockUpdate.mock.calls[1][0]
  expect((sentExercises?.[0] ?? baseExercises)[0].sets[0].weight).toBe(100)
  expect(mockHeld.size).toBe(0)
})

it('doesn’t move a workout that is over onto rows changed on another phone', async () => {
  mockUpdate.mockResolvedValue({ success: true, notKept: ['0.0'] })
  const { log, rerender } = await openWorkout()
  await log(1, 100)
  mockSession = {
    ...mockSession,
    status: 'completed',
    rowsVersion: 1,
    exercises: [{ ...squat([open, open]), exerciseId: 'press' }],
    template: {
      ...mockSession.template,
      exercises: [{ ...mockSession.template.exercises[0], exerciseId: 'press' }],
    },
  }
  rerender({})
  await settle(AUTOSAVE_DELAY_MS)
  // As it was logged, so the server can say what it couldn't take
  expect(sentSets()[0]).toBe(100)
  expect(mockUpdate.mock.calls[0][0].exercises[0].exerciseId).toBe('squat')
})

describe('after the app was closed before it reconnected', () => {
  beforeEach(async () => {
    mockUpdate.mockImplementation(never)
    const { log, unmount } = await openWorkout()
    await log(1, 100)
    unmount()
    await settle()
    __resetSendsForTests()
    mockUpdate.mockReset().mockResolvedValue({ success: true, notKept: [] })
  })

  it('opens the workout with the set, beside one from another phone, and saves it', async () => {
    mockSession = { ...mockSession, exercises: [squat([open, done(90)])] }
    await openWorkout()
    await settle(AUTOSAVE_DELAY_MS)
    expect(sentSets()).toEqual([100, 90])
    expect(mockHeld.size).toBe(0)
  })

  it('sends the set from Today, not while a workout is open', async () => {
    const { rerender } = renderHook(() => useSendKeptSets('user_1'))
    await settle()
    expect(mockUpdate).not.toHaveBeenCalled()
    mockPath = '/'
    rerender({})
    await settle()
    expect(mockUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ sessionId: 'session_1', late: true })
    )
    expect(sentSets()[0]).toBe(100)
    expect(mockHeld.size).toBe(0)
  })

  it.each(['finishing', 'discarding'] as const)(
    'sends nothing from Today while %s',
    async (step) => {
      let end!: () => void
      const ending = new Promise<void>((resolve) => (end = resolve))
      void trackSessionEnding('session_1' as never, step, ending)
      mockPath = '/'
      renderHook(() => useSendKeptSets('user_1'))
      await settle()
      expect(mockUpdate).not.toHaveBeenCalled()
      await act(async () => end())
      await settle()
    }
  )

  it('tries again when the server fails, and lets go once it says the workout is gone', async () => {
    mockUpdate.mockRejectedValueOnce(new Error('Server Error'))
    mockPath = '/'
    renderHook(() => useSendKeptSets('user_1'))
    await settle()
    expect(keptSets.has('user_1')).toBe(true)
    mockUpdate.mockResolvedValue({ success: false })
    await settle(SEND_KEPT_RETRY_MS)
    expect(mockUpdate).toHaveBeenCalledTimes(2)
    expect(mockHeld.size).toBe(0)
  })

  it('keeps them beside the next workout’s', async () => {
    mockUpdate.mockImplementation(never)
    mockSession = { ...mockSession, _id: 'session_2' }
    const { result } = renderHook(() => useExecuteScreen('session_2', navigation))
    await settle()
    await act(async () => result.current.execute!.onPrimary())
    await settle()
    const kept = await keptSets.read('user_1')
    expect(kept.map(({ sessionId }) => sessionId)).toEqual(['session_1', 'session_2'])
  })

  it('opens after the ones on their way from Today have landed', async () => {
    let land!: (answer: object) => void
    mockUpdate.mockImplementationOnce(() => new Promise((resolve) => (land = resolve)))
    mockPath = '/'
    renderHook(() => useSendKeptSets('user_1'))
    await settle()
    const { result, rerender } = await openWorkout()
    expect(result.current.execute!.data.sets).toHaveLength(0)
    mockSession = { ...mockSession, exercises: [squat([done(100), open])] }
    rerender({})
    await act(async () => land({ success: true, notKept: [] }))
    await settle()
    expect(JSON.stringify(result.current.execute!.data.sets[0])).toMatch(/100/)
    await settle(AUTOSAVE_DELAY_MS)
    expect(mockUpdate.mock.calls[1][0].baseExercises[0].sets[0].weight).toBe(100)
  })

  it('corrects a set that lands from Today after the workout opened, as its own', async () => {
    let land!: (answer: object) => void
    mockUpdate.mockImplementationOnce(() => new Promise((resolve) => (land = resolve)))
    mockPath = '/'
    const today = renderHook(() => useSendKeptSets('user_1'))
    await settle()
    today.unmount()
    // The workout opens without waiting for it any longer
    const { log } = await openWorkout()
    await settle(3000)
    await log(1, 105)
    await settle(AUTOSAVE_DELAY_MS)
    expect(mockUpdate).toHaveBeenCalledTimes(1)
    await act(async () => land({ success: true, notKept: [] }))
    await settle()
    const [args] = mockUpdate.mock.calls[1]
    expect(args.exercises[0].sets[0].weight).toBe(105)
    expect(args.baseExercises[0].sets[0].weight).toBe(100)
    expect(args.late).toBeUndefined()
    expect(mockHeld.size).toBe(0)
  })

  it('keeps a correction of a set that landed as one, in case the app is closed again', async () => {
    let land!: (answer: object) => void
    mockUpdate.mockImplementationOnce(() => new Promise((resolve) => (land = resolve)))
    mockPath = '/'
    renderHook(() => useSendKeptSets('user_1')).unmount()
    await settle()
    const { log, unmount } = await openWorkout()
    await settle(3000)
    await act(async () => land({ success: true, notKept: [] }))
    mockUpdate.mockImplementation(never)
    await log(1, 105)
    const [kept] = await keptSets.read('user_1')
    expect(kept.base?.[0].sets[0].weight).toBe(100)
    expect(kept.exercises[0].sets[0].weight).toBe(105)
    unmount()
  })

  it('doesn’t keep a log again that Today sent, when the workout changes on the server', async () => {
    const { log, rerender } = await openWorkout()
    await settle(AUTOSAVE_DELAY_MS)
    mockUpdate.mockRejectedValueOnce(new ConvexError({ code: WORKOUT_SET_CONFLICT }))
    await log(2, 105)
    await settle(AUTOSAVE_DELAY_MS)
    expect(keptSets.has('user_1')).toBe(true)
    mockPath = '/'
    renderHook(() => useSendKeptSets('user_1'))
    await settle()
    expect(keptSets.has('user_1')).toBe(false)
    mockSession = {
      ...mockSession,
      template: { ...mockSession.template },
      exercises: [squat([done(100), done(105)])],
    }
    mockSession.template.exercises = [...mockSession.template.exercises]
    rerender({})
    await settle()
    expect(keptSets.has('user_1')).toBe(false)
  })

  it('is another athlete’s business on a shared phone', async () => {
    mockPath = '/'
    renderHook(() => useSendKeptSets('user_2'))
    await settle()
    expect(mockUpdate).not.toHaveBeenCalled()
    expect(mockHeld.size).toBeGreaterThan(0)
  })
})
