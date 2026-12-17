/**
 * The age check's restriction: after an underage answer the device keeps the
 * time of that answer and closes the First Run age step for a fixed wait, so
 * a different answer can't be tried straight away, across restarts. It holds
 * no age, birth month or year, and it lifts by itself, so no device is locked
 * for good. A genuine mistake goes to support.
 *
 * Platform storage is plugged in by `lib/ageCheckRestrictionStorage.ts`
 * (SecureStore) and `lib/ageCheckRestrictionStorage.web.ts` (localStorage).
 */

/** SecureStore keys allow only letters, digits, ".", "-" and "_". */
export const AGE_CHECK_RESTRICTION_KEY = 'wanderfit.ageCheckRestriction.v2'
/** The flag the first age gate (#165) set. It holds no time; read as "restricted now". */
export const LEGACY_AGE_GATE_KEY = 'wanderfit.ageGateBlocked.v1'

/** How long the age step stays closed after an underage answer. */
export const RESTRICTION_DAYS = 30
const MS_PER_DAY = 24 * 60 * 60 * 1000

export interface RestrictionStorage {
  getItem(key: string): Promise<string | null>
  setItem(key: string, value: string): Promise<void>
  removeItem(key: string): Promise<void>
  /** Expire only this record, returning any newer pause in another web tab. */
  removeExpired?(at: number): number | null
}

export type RestrictionStatus = { restricted: false } | { restricted: true; retryAt: number }

export interface AgeCheckRestriction {
  status(now?: number): Promise<RestrictionStatus>
  restrict(now?: number): Promise<RestrictionStatus>
}

export function retryAtFor(restrictedAt: number): number {
  return restrictedAt + RESTRICTION_DAYS * MS_PER_DAY
}

export function createAgeCheckRestriction(
  storage: RestrictionStorage,
  invalidateDraft?: () => Promise<void>
): AgeCheckRestriction {
  // A timer and foreground refresh can overlap a new answer. Finish any
  // cleanup already in progress before storing the new pause.
  let pending: Promise<unknown> = Promise.resolve()
  function serialize<T>(operation: () => Promise<T>): Promise<T> {
    const result = pending.then(operation, operation)
    pending = result.catch(() => undefined)
    return result
  }

  // Held in memory too, so a storage failure can't reopen the step this session.
  let restrictedAt: number | null = null

  async function write(at: number) {
    try {
      await storage.setItem(AGE_CHECK_RESTRICTION_KEY, String(at))
    } catch {
      console.warn('Age check restriction not saved')
    }
  }

  async function read(now: number): Promise<number | null> {
    try {
      const stored = await storage.getItem(AGE_CHECK_RESTRICTION_KEY)
      const at = stored === null ? NaN : Number(stored)
      if (Number.isFinite(at)) {
        // A clock set back can't stretch the wait past one restriction from now.
        if (at > now) await write(now)
        return Math.min(at, now)
      }
      if (stored !== null || (await storage.getItem(LEGACY_AGE_GATE_KEY)) !== null) {
        // Unreadable or legacy: restrict from now, and keep a readable record.
        await write(now)
        return now
      }
    } catch {
      console.warn('Age check restriction not read')
    }
    return null
  }

  return {
    status: (now = Date.now()) =>
      serialize<RestrictionStatus>(async () => {
        const stored = await read(now)
        const at = Math.max(Math.min(restrictedAt ?? -Infinity, now), stored ?? -Infinity)
        if (!Number.isFinite(at) || now >= retryAtFor(at)) {
          // Another tab may already have finished cleanup and saved a new
          // answer. A cached timestamp alone cannot invalidate that draft.
          if (stored !== null) {
            // The wait is over: clear it, so the athlete can check again.
            restrictedAt = null
            try {
              // A draft read may still be pending on a cold start. The timestamp
              // remains evidence of invalidation until the draft is safe on disk.
              await invalidateDraft?.()
              // Keep the expired timestamp until no legacy flag can restart the wait.
              await storage.removeItem(LEGACY_AGE_GATE_KEY)
              if (storage.removeExpired) {
                const newer = storage.removeExpired(at)
                if (newer !== null && now < retryAtFor(newer)) {
                  restrictedAt = newer
                  return { restricted: true, retryAt: retryAtFor(newer) }
                }
              } else await storage.removeItem(AGE_CHECK_RESTRICTION_KEY)
            } catch {
              console.warn('Age check restriction not cleared')
            }
          }
          return { restricted: false }
        }
        restrictedAt = at
        return { restricted: true, retryAt: retryAtFor(at) }
      }),
    restrict: (now = Date.now()) =>
      serialize<RestrictionStatus>(async () => {
        restrictedAt = now
        await write(now)
        return { restricted: true, retryAt: retryAtFor(now) }
      }),
  }
}
