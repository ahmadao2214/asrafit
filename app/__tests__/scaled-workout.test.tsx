/**
 * The app ships before the backend. Convex refuses a call with an argument it
 * doesn't know, so the workout preview must not send the athlete's day to a
 * backend that has no such argument (regression: Today and Workout detail
 * would fail between the app release and the deploy). The same goes for the
 * slot of the week's copy that was opened.
 */
import { renderHook } from '@testing-library/react-native'
import { useScaledWorkout } from '../../hooks/useScaledWorkout'
import type { Id } from '../../convex/_generated/dataModel'
import type { WorkoutSlot } from '../../lib/workoutSlot'

type Args =
  | { templateId: string; today?: string; timezoneOffsetMinutes?: number; slot?: WorkoutSlot }
  | 'skip'
let mockBackend: (args: Exclude<Args, 'skip'>) => unknown = () => undefined
const mockCalls: Args[] = []

jest.mock('convex/react', () => ({
  useQuery: (_name: string, args: Args) => {
    mockCalls.push(args)
    return args === 'skip' ? undefined : mockBackend(args)
  },
}))
jest.mock('../../convex/_generated/api', () => ({
  api: { programTemplates: { getWorkoutWithScaling: 'getWorkoutWithScaling' } },
}))

const id = 'template_1' as Id<'program_templates'>
const now = new Date(2026, 10, 14, 18, 0, 0)
const slot: WorkoutSlot = { phase: 'GPP', week: 3, day: 1 }
const preview = (opened?: WorkoutSlot) =>
  renderHook(() => useScaledWorkout(id, now, opened)).result.current

describe('useScaledWorkout', () => {
  beforeEach(() => {
    mockCalls.length = 0
  })

  it('never sends the day to a backend that would refuse it', () => {
    mockBackend = (args) => {
      if ('today' in args || 'timezoneOffsetMinutes' in args)
        throw new Error('ArgumentValidationError: Object contains extra field')
      return { name: 'Lower Body A', week: 2 }
    }
    expect(preview().workout).toEqual({ name: 'Lower Body A', week: 2 })
  })

  it("sends the athlete's day to a backend that takes it, and shows that answer", () => {
    mockBackend = (args) => ({ scheduledWeek: args.today ? 3 : 4 })
    expect(preview().workout).toEqual({ scheduledWeek: 3 })
    expect(mockCalls).toContainEqual(expect.objectContaining({ today: '2026-11-14' }))
  })

  it('never sends the slot to a backend that takes only the day', () => {
    mockBackend = (args) => {
      if ('slot' in args) throw new Error('ArgumentValidationError: Object contains extra field')
      return { scheduledWeek: args.today ? 3 : 4 }
    }
    expect(preview(slot)).toEqual({ workout: { scheduledWeek: 3 }, takesSlot: false })
  })

  it('sends the slot to a backend that takes it, also when it names no copy itself', () => {
    mockBackend = (args) => ({ scheduledWeek: args.slot?.week ?? 2, slot: args.slot ?? null })
    expect(preview(slot)).toEqual({ workout: { scheduledWeek: 3, slot }, takesSlot: true })
    // Opened with no slot (History): none is sent
    mockCalls.length = 0
    expect(preview().workout).toEqual({ scheduledWeek: 2, slot: null })
    expect(mockCalls.filter((args) => args !== 'skip' && 'slot' in args)).toEqual([])
  })

  it("doesn't say whether the backend takes a slot until it has answered", () => {
    mockBackend = () => undefined
    expect(preview(slot)).toEqual({ workout: undefined, takesSlot: undefined })
  })

  it('is loading until the dated answer arrives, so no other dose flashes first', () => {
    mockBackend = (args) => (args.today ? undefined : { scheduledWeek: 4 })
    expect(preview().workout).toBeUndefined()
  })

  it('is null for a workout that does not exist, and asks nothing without an id', () => {
    mockBackend = () => null
    expect(preview().workout).toBeNull()
    mockCalls.length = 0
    renderHook(() => useScaledWorkout(undefined, now))
    expect(mockCalls).toEqual(['skip', 'skip'])
  })
})
