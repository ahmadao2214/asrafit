import { webRestrictionValue } from './webAgeCheckRecord'
import { AGE_CHECK_RESTRICTION_KEY, LEGACY_AGE_GATE_KEY } from './ageCheckRestriction'
import { createDraftStore, DRAFT_KEY, invalidateDraftAge, parseDraft } from './firstRunDraft'

/** During a Google redirect, this tab keeps the plan the athlete chose.
 * Other tabs can keep editing the shared draft while the athlete signs in.
 */
export const firstRunDraft = createDraftStore({
  getItem: async (key) => {
    // Only the draft is tab-specific. A legacy Google return may outlive a
    // pause cleared in a different tab. Require a fresh age check on return.
    if (key === DRAFT_KEY) {
      const pending = parseDraft(window.sessionStorage.getItem(key))
      if (pending) {
        if (pending.answers.ageGroup) invalidateDraftAge(pending)
        return JSON.stringify(pending)
      }
    }
    return webRestrictionValue(key)
  },
  invalidateStoredAgeChecks() {
    if (
      webRestrictionValue(AGE_CHECK_RESTRICTION_KEY) === null &&
      webRestrictionValue(LEGACY_AGE_GATE_KEY) === null
    )
      return
    for (const storage of [window.sessionStorage, window.localStorage]) {
      const draft = parseDraft(storage.getItem(DRAFT_KEY))
      if (!draft) continue
      invalidateDraftAge(draft)
      storage.setItem(DRAFT_KEY, JSON.stringify(draft))
    }
  },
  setItem: async (key, value) => {
    const pending = window.sessionStorage.getItem(key)
    if (pending !== null) window.sessionStorage.setItem(key, value)
    if (pending === null || window.localStorage.getItem(key) === pending) {
      window.localStorage.setItem(key, value)
    }
  },
  removeItem: async (key) => {
    const pending = window.sessionStorage.getItem(key)
    if (pending === null || window.localStorage.getItem(key) === pending) {
      window.localStorage.removeItem(key)
    }
    window.sessionStorage.removeItem(key)
  },
})

// A pause in another tab must also invalidate this tab's in-memory answers.
if (typeof window !== 'undefined') {
  window.addEventListener?.('storage', (event) => {
    if (
      event.key === AGE_CHECK_RESTRICTION_KEY &&
      event.newValue !== null &&
      webRestrictionValue(event.key) === event.newValue
    ) {
      void firstRunDraft
        .invalidateAgeCheck()
        .catch(() => console.warn('Age check draft not cleared'))
    }
  })
}
