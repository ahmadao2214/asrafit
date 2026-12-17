import { AGE_CHECK_RESTRICTION_KEY } from './ageCheckRestriction'

// localStorage has no atomic compare-and-delete. Without Web Locks, mark
// exactly the expired timestamp instead of removing a newer tab's pause.
const EXPIRED_KEY = AGE_CHECK_RESTRICTION_KEY + '.expired'

export function webRestrictionValue(key: string): string | null {
  const value = window.localStorage.getItem(key)
  if (key === AGE_CHECK_RESTRICTION_KEY && value === window.localStorage.getItem(EXPIRED_KEY)) {
    return null
  }
  return value
}

export function expireWebRestriction(at: number): number | null {
  if (window.navigator?.locks) {
    // The caller holds the same origin-wide lock used to write the pause.
    if (webRestrictionValue(AGE_CHECK_RESTRICTION_KEY) === String(at)) {
      window.localStorage.removeItem(AGE_CHECK_RESTRICTION_KEY)
    }
  } else {
    window.localStorage.setItem(EXPIRED_KEY, String(at))
  }
  const current = webRestrictionValue(AGE_CHECK_RESTRICTION_KEY)
  return current === null ? null : Number(current)
}
