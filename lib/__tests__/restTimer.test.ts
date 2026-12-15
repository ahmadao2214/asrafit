import { restReading, shouldRestAfter } from '../restTimer'

describe('restReading', () => {
  const clock = { startedAt: 1_000_000, totalSeconds: 120 }

  it('counts up in whole seconds', () => {
    expect(restReading(clock, 1_000_000)).toEqual({
      elapsedSeconds: 0,
      totalSeconds: 120,
      fraction: 0,
      done: false,
    })
    expect(restReading(clock, 1_074_900)).toMatchObject({ elapsedSeconds: 74, done: false })
    expect(restReading(clock, 1_074_900).fraction).toBeCloseTo(74 / 120)
  })

  it('stops on the prescribed rest', () => {
    expect(restReading(clock, 1_120_000)).toMatchObject({
      elapsedSeconds: 120,
      fraction: 1,
      done: true,
    })
    expect(restReading(clock, 1_900_000)).toMatchObject({
      elapsedSeconds: 120,
      fraction: 1,
      done: true,
    })
  })

  it('never reads below zero when the clock is ahead', () => {
    expect(restReading(clock, 999_000)).toMatchObject({ elapsedSeconds: 0, done: false })
  })

  it('is done at once for a rest with no length', () => {
    expect(restReading({ startedAt: 0, totalSeconds: 0 }, 0)).toEqual({
      elapsedSeconds: 0,
      totalSeconds: 0,
      fraction: 1,
      done: true,
    })
  })
})

describe('shouldRestAfter', () => {
  const open = { completed: false, skipped: false }
  const logged = { completed: true, skipped: false }
  const skipped = { completed: false, skipped: true }

  it('rests while a set is left', () => {
    expect(shouldRestAfter([logged, open], 60)).toBe(true)
  })

  it('does not rest after the last set, or when every remaining set was skipped', () => {
    expect(shouldRestAfter([logged, logged], 60)).toBe(false)
    expect(shouldRestAfter([logged, skipped], 60)).toBe(false)
  })

  it('does not rest when the exercise prescribes none', () => {
    expect(shouldRestAfter([logged, open], 0)).toBe(false)
    expect(shouldRestAfter([logged, open], undefined)).toBe(false)
  })
})
