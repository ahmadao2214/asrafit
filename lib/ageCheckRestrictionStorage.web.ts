import { firstRunDraft } from './firstRunStorage.web'
import {
  AGE_CHECK_RESTRICTION_KEY,
  createAgeCheckRestriction,
  type AgeCheckRestriction,
} from './ageCheckRestriction'

/** The storage comparison also protects browsers without Web Locks. */
export function createWebAgeCheckRestriction(
  invalidateDraft: () => Promise<void>
): AgeCheckRestriction {
  const gate = createAgeCheckRestriction(
    {
      getItem: async (key) => window.localStorage.getItem(key),
      setItem: async (key, value) => window.localStorage.setItem(key, value),
      removeItem: async (key) => window.localStorage.removeItem(key),
      removeExpired(at) {
        const current = window.localStorage.getItem(AGE_CHECK_RESTRICTION_KEY)
        if (current !== String(at)) return current === null ? null : Number(current)
        window.localStorage.removeItem(AGE_CHECK_RESTRICTION_KEY)
        return null
      },
    },
    invalidateDraft
  )

  function exclusive<T>(operation: () => Promise<T>): Promise<T> {
    const locks = window.navigator?.locks
    return locks ? locks.request(AGE_CHECK_RESTRICTION_KEY, operation) : operation()
  }
  return {
    status: (now) => exclusive(() => gate.status(now)),
    restrict: (now) => exclusive(() => gate.restrict(now)),
  }
}

export const ageCheckRestriction = createWebAgeCheckRestriction(() =>
  firstRunDraft.invalidateAgeCheck()
)
