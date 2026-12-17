import { webAgeCheckEpoch, webRestrictionValue } from './webAgeCheckRecord'
import { AGE_CHECK_RESTRICTION_KEY } from './ageCheckRestriction'
import { createDraftStore, DRAFT_KEY, invalidateDraftAge, parseDraft } from './firstRunDraft'

/** During a Google redirect, this tab keeps the plan the athlete chose.
 * Other tabs can keep editing the shared draft while the athlete signs in.
 */
export function createWebDraftStore() {
  // A tab that missed a pause can still get a focus save on the way back
  // to About. Keep its changes in memory until it verifies a new age.
  let loadedAfter: ReturnType<typeof webAgeCheckEpoch>
  return createDraftStore({
    ageCheckEpoch: webAgeCheckEpoch,
    getItem: async (key) => {
      // Only the draft is tab-specific. A legacy Google return may outlive a
      // pause cleared in a different tab. Require a fresh age check on return.
      if (key === DRAFT_KEY) {
        loadedAfter = webAgeCheckEpoch()
        const pending = parseDraft(window.sessionStorage.getItem(key))
        if (pending) {
          if (pending.answers.ageGroup) invalidateDraftAge(pending)
          return JSON.stringify(pending)
        }
      }
      return webRestrictionValue(key)
    },
    setItem: async (key, value) => {
      const pending = window.sessionStorage.getItem(key)
      if (pending !== null) window.sessionStorage.setItem(key, value)
      const epoch = webAgeCheckEpoch()
      if (epoch === null) return
      if (loadedAfter !== epoch) {
        const draft = parseDraft(value)
        if (!draft?.answers.ageGroup || draft.ageCheckedAfter !== epoch) return
        loadedAfter = epoch
      }
      if (pending === null || window.localStorage.getItem(key) === pending) {
        window.localStorage.setItem(key, value)
      }
    },
    removeItem: async (key) => {
      const pending = window.sessionStorage.getItem(key)
      if (
        loadedAfter === webAgeCheckEpoch() &&
        (pending === null || window.localStorage.getItem(key) === pending)
      ) {
        window.localStorage.removeItem(key)
      }
      window.sessionStorage.removeItem(key)
    },
  })
}

export const firstRunDraft = createWebDraftStore()

// A pause in another tab must also invalidate this tab's in-memory answers.
if (typeof window !== 'undefined') {
  window.addEventListener?.('storage', (event) => {
    if (event.key === AGE_CHECK_RESTRICTION_KEY && event.newValue !== null) {
      void firstRunDraft
        .invalidateAgeCheck()
        .catch(() => console.warn('Age check draft not cleared'))
    }
  })
}
