import { expireWebRestriction, webRestrictionValue } from './webAgeCheckRecord'
import { firstRunDraft } from './firstRunStorage.web'
import {
  AGE_CHECK_RESTRICTION_KEY,
  createAgeCheckRestriction,
  type AgeCheckRestriction,
} from './ageCheckRestriction'

/** Coordinate the entire expiry sequence across tabs when Web Locks are available. */
export function createWebAgeCheckRestriction(
  invalidateDraft: () => Promise<void>
): AgeCheckRestriction {
  const gate = createAgeCheckRestriction(
    {
      getItem: async (key) => webRestrictionValue(key),
      setItem: async (key, value) => window.localStorage.setItem(key, value),
      removeItem: async (key) => window.localStorage.removeItem(key),
      removeExpired: expireWebRestriction,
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
