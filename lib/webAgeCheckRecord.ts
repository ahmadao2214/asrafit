import { AGE_CHECK_RESTRICTION_KEY, LEGACY_AGE_GATE_KEY } from './ageCheckRestriction'

// Keep the latest pause time after expiry. A suspended tab can miss the
// entire wait, so its saved check must still be distinguishable from a new one.
const EXPIRED_KEY = AGE_CHECK_RESTRICTION_KEY + '.expired'

/** Undefined before the first pause, null while blocked, otherwise the last expired pause. */
export function webAgeCheckEpoch(): string | null | undefined {
  try {
    const storage = window.localStorage
    if (storage.getItem(LEGACY_AGE_GATE_KEY) !== null) return null
    const at = storage.getItem(AGE_CHECK_RESTRICTION_KEY)
    if (at === null) return undefined
    return storage.getItem(EXPIRED_KEY) === at ? at : null
  } catch {
    return null
  }
}

export function webRestrictionValue(key: string): string | null {
  const value = window.localStorage.getItem(key)
  if (key === AGE_CHECK_RESTRICTION_KEY && value === window.localStorage.getItem(EXPIRED_KEY)) {
    return null
  }
  return value
}

export function expireWebRestriction(at: number): number | null {
  // A stale expiry cannot remove a newer pause, even without Web Locks.
  if (window.localStorage.getItem(AGE_CHECK_RESTRICTION_KEY) === String(at)) {
    window.localStorage.setItem(EXPIRED_KEY, String(at))
  }
  const current = webRestrictionValue(AGE_CHECK_RESTRICTION_KEY)
  return current === null ? null : Number(current)
}
