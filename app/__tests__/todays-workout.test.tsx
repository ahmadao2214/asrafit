/**
 * Today asks for the sets of the week's copy it will name at Start, but only
 * from a backend that takes that argument: the app ships before the backend.
 */
import { renderHook } from '@testing-library/react-native'
import { useTodaysWorkout } from '../../hooks/useTodaysWorkout'

type Args = { today?: string; timezoneOffsetMinutes?: number; namesSlot?: boolean }
let mockBackend: (args: Args) => unknown = () => undefined

jest.mock('convex/react', () => ({
  useQuery: (_name: string, args: Args | 'skip') =>
    args === 'skip' ? undefined : mockBackend(args),
}))
jest.mock('../../convex/_generated/api', () => ({
  api: { scheduleOverrides: { getTodayWorkout: 'getTodayWorkout' } },
}))

const day = { today: '2026-11-14', timezoneOffsetMinutes: 480 }
const slot = { phase: 'GPP', week: 4, day: 1 }
const shown = () => renderHook(() => useTodaysWorkout(day)).result.current

describe('useTodaysWorkout', () => {
  it('never sends the new argument to a backend that would refuse it', () => {
    mockBackend = (args) => {
      if ('namesSlot' in args)
        throw new Error('ArgumentValidationError: Object contains extra field')
      return { name: 'Lower Body A' }
    }
    expect(shown()).toEqual({ name: 'Lower Body A' })
  })

  it("shows the named copy's sets from a backend that takes it", () => {
    mockBackend = (args) => ({ ...args, slot, sets: args.namesSlot ? 6 : 5 })
    expect(shown()).toEqual({ ...day, namesSlot: true, slot, sets: 6 })
  })

  it('shows the first answer until the second arrives, and nothing when there is no workout', () => {
    mockBackend = (args) => (args.namesSlot ? undefined : { slot, sets: 5 })
    expect(shown()).toEqual({ slot, sets: 5 })
    mockBackend = () => null
    expect(shown()).toBeNull()
    mockBackend = () => undefined
    expect(shown()).toBeUndefined()
  })
})
