/**
 * The last finished workout History crossed off in front of the athlete, kept
 * on this device so the moment never plays twice. One session id per athlete;
 * nothing else about the workout is stored.
 */
export interface CrossedOffStorage {
  getItem: (key: string) => Promise<string | null>
  setItem: (key: string, value: string) => Promise<void>
}

export interface CrossedOffStore {
  /** The session id, null when none was, or `unknown` when the device can't say. */
  read: (athleteId: string) => Promise<string | null | 'unknown'>
  write: (athleteId: string, sessionId: string) => Promise<void>
}

const KEY_PREFIX = 'history-crossed-off.'

export function createCrossedOffStore(storage: CrossedOffStorage): CrossedOffStore {
  return {
    read: async (athleteId) => {
      try {
        return await storage.getItem(KEY_PREFIX + athleteId)
      } catch {
        return 'unknown'
      }
    },
    write: async (athleteId, sessionId) => {
      try {
        await storage.setItem(KEY_PREFIX + athleteId, sessionId)
      } catch (error) {
        console.warn('Could not remember the crossed-off workout', error)
      }
    },
  }
}
