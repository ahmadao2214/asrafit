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

  it("waits for the named copy's sets, and shows nothing when there is no workout", () => {
    mockBackend = (args) => (args.namesSlot ? undefined : { slot, sets: 5 })
    expect(shown()).toBeUndefined()
    mockBackend = () => null
    expect(shown()).toBeNull()
    mockBackend = () => undefined
    expect(shown()).toBeUndefined()
  })

  it('asks for both at once from then on, so a finished workout or a new day costs no extra wait', () => {
    const asked = jest.fn()
    mockBackend = (args) => {
      asked(args)
      return { slot: null, sets: 5 }
    }
    const { result, rerender } = renderHook(
      (today: string) => useTodaysWorkout({ ...day, today }),
      {
        initialProps: day.today,
      }
    )
    expect(result.current).toEqual({ slot: null, sets: 5 })
    // Asked before a slot is there to need it: the next workout may have one
    expect(asked).toHaveBeenCalledWith({ ...day, namesSlot: true })

    // Midnight: neither answer for the new day is in yet, and both are asked for
    asked.mockClear()
    mockBackend = (args) => void asked(args)
    rerender('2026-11-15')
    expect(result.current).toBeUndefined()
    expect(asked).toHaveBeenCalledWith({ ...day, today: '2026-11-15' })
    expect(asked).toHaveBeenCalledWith({ ...day, today: '2026-11-15', namesSlot: true })
  })
})
