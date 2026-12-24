import { createStreakGrownStore, STREAK_GROWN_KEY } from '../streakGrown'

function storage(kept = new Map<string, string>()) {
  return {
    kept,
    getItem: jest.fn((key: string) => kept.get(key) ?? null),
    setItem: jest.fn((key: string, value: string) => void kept.set(key, value)),
  }
}

describe('the workout the streak last grew for', () => {
  it('is remembered across restarts, and only the last one', () => {
    const disk = storage()
    const store = createStreakGrownStore(disk)
    expect(store.has('a')).toBe(false)
    store.remember('a')
    expect(store.has('a')).toBe(true)
    const restarted = createStreakGrownStore(storage(disk.kept))
    expect(restarted.has('a')).toBe(true)
    restarted.remember('b')
    expect([restarted.has('a'), restarted.has('b')]).toEqual([false, true])
    expect(disk.kept.get(STREAK_GROWN_KEY)).toBe('b')
  })

  it('reads the device once', () => {
    const disk = storage()
    const store = createStreakGrownStore(disk)
    store.has('a')
    store.has('a')
    expect(disk.getItem).toHaveBeenCalledTimes(1)
  })

  it('still grows once a run when storage fails', () => {
    const fail = () => {
      throw new Error('no storage')
    }
    const store = createStreakGrownStore({ getItem: fail, setItem: fail })
    expect(store.has('a')).toBe(false)
    store.remember('a')
    expect(store.has('a')).toBe(true)
  })
})
