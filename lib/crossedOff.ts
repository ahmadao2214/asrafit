/**
 * The finished workouts History has crossed off in front of the athlete today,
 * kept on this device so the moment never plays twice. A few session ids per
 * athlete; nothing else about the workouts is stored.
 */
export interface CrossedOffStorage {
  getItem: (key: string) => Promise<string | null>
  setItem: (key: string, value: string) => Promise<void>
}

export interface CrossedOffStore {
  /** The session ids, or `unknown` when the device can't say. */
  read: (athleteId: string) => Promise<readonly string[] | 'unknown'>
  write: (athleteId: string, sessionIds: readonly string[]) => Promise<void>
}

const KEY_PREFIX = 'history-crossed-off.'

function parse(value: string | null): string[] {
  try {
    const ids: unknown = JSON.parse(value ?? '[]')
    return Array.isArray(ids) ? ids.filter((id) => typeof id === 'string') : []
  } catch {
    return []
  }
}

export function createCrossedOffStore(storage: CrossedOffStorage): CrossedOffStore {
  // Holds until the app closes, for when the device won't save
  const kept = new Map<string, readonly string[]>()
  return {
    read: async (athleteId) => {
      const known = kept.get(athleteId)
      if (known) return known
      try {
        return parse(await storage.getItem(KEY_PREFIX + athleteId))
      } catch {
        return 'unknown'
      }
    },
    write: async (athleteId, sessionIds) => {
      kept.set(athleteId, sessionIds)
      try {
        await storage.setItem(KEY_PREFIX + athleteId, JSON.stringify(sessionIds))
      } catch (error) {
        console.warn('Could not remember the crossed-off workout', error)
      }
    },
  }
}
