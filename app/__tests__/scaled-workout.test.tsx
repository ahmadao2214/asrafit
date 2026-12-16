/**
 * The app ships before the backend. Convex refuses a call with an argument it
 * doesn't know, so the workout preview must not send the athlete's day to a
 * backend that has no such argument (regression: Today and Workout detail
 * would fail between the app release and the deploy).
 */
import { renderHook } from '@testing-library/react-native'
import { useScaledWorkout } from '../../hooks/useScaledWorkout'
import type { Id } from '../../convex/_generated/dataModel'

type Args = { templateId: string; today?: string; timezoneOffsetMinutes?: number } | 'skip'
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
const preview = (templateId: Id<'program_templates'> | undefined = id) =>
  renderHook(() => useScaledWorkout(templateId, now)).result.current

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
    expect(preview()).toEqual({ name: 'Lower Body A', week: 2 })
  })

  it("sends the athlete's day to a backend that takes it, and shows that answer", () => {
    mockBackend = (args) => ({ scheduledWeek: args.today ? 3 : 4 })
    expect(preview()).toEqual({ scheduledWeek: 3 })
    expect(mockCalls).toContainEqual(expect.objectContaining({ today: '2026-11-14' }))
  })

  it('is loading until the dated answer arrives, so no other dose flashes first', () => {
    mockBackend = (args) => (args.today ? undefined : { scheduledWeek: 4 })
    expect(preview()).toBeUndefined()
  })

  it('is null for a workout that does not exist, and asks nothing without an id', () => {
    mockBackend = () => null
    expect(preview()).toBeNull()
    mockCalls.length = 0
    renderHook(() => useScaledWorkout(undefined, now))
    expect(mockCalls).toEqual(['skip', 'skip'])
  })
})
