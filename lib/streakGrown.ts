/** Where the device keeps the last workout the streak grew for. */
export interface StreakGrownStorage {
  getItem: (key: string) => string | null
  setItem: (key: string, value: string) => void
}

export const STREAK_GROWN_KEY = 'streak-grown'

/**
 * The last workout Today's fire grew for, kept on the device so it grows once
 * per workout and never again after a restart. Storage that fails costs one
 * more play after a restart, nothing else.
 */
export function createStreakGrownStore(storage: StreakGrownStorage) {
  let last: string | null | undefined
  const read = (): string | null => {
    try {
      return storage.getItem(STREAK_GROWN_KEY)
    } catch {
      return null
    }
  }
  return {
    has(sessionId: string): boolean {
      if (last === undefined) last = read()
      return last === sessionId
    },
    remember(sessionId: string): void {
      last = sessionId
      try {
        storage.setItem(STREAK_GROWN_KEY, sessionId)
      } catch {
        // It may grow once more after a restart
      }
    },
  }
}
