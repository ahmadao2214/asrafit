import { webAgeCheckEpoch, webRestrictionValue } from './webAgeCheckRecord'
import { AGE_CHECK_RESTRICTION_KEY } from './ageCheckRestriction'
import {
  createDraftStore,
  DRAFT_KEY,
  invalidateDraftAge,
  parseDraft,
  withoutAge,
} from './firstRunDraft'

const UNCHECKED_KEY = DRAFT_KEY + '.unchecked'

/** During a Google redirect, this tab keeps the plan the athlete chose.
 * Other tabs can keep editing the shared draft while the athlete signs in.
 */
export function createWebDraftStore() {
  // A tab that missed a pause can still get a focus save on the way back
  // to About. Keep its edits in this tab until it verifies a new age.
  let checkedAfter: string | undefined
  return createDraftStore({
    ageCheckEpoch: webAgeCheckEpoch,
    getItem: async (key) => {
      // Only the draft is tab-specific. A legacy Google return may outlive a
      // pause cleared in a different tab. Require a fresh age check on return.
      if (key === DRAFT_KEY) {
        const pending = parseDraft(
          window.sessionStorage.getItem(key) ?? window.sessionStorage.getItem(UNCHECKED_KEY)
        )
        if (pending) {
          checkedAfter = undefined
          if (pending.answers.ageGroup) invalidateDraftAge(pending)
          return JSON.stringify(pending)
        }
      }
      const stored = webRestrictionValue(key)
      if (key === DRAFT_KEY) checkedAfter = parseDraft(stored)?.ageCheckedAfter
      return stored
    },
    setItem: async (key, value) => {
      const pending = window.sessionStorage.getItem(key)
      if (pending !== null) window.sessionStorage.setItem(key, value)
      const epoch = webAgeCheckEpoch()
      // Loading an old draft after expiry does not make it a verified draft.
      // Only a check made after this pause may update the shared plan.
      if (epoch !== undefined) {
        const draft = parseDraft(value)
        if (epoch === null || !draft?.answers.ageGroup || draft.ageCheckedAfter !== epoch) {
          checkedAfter = undefined
          if (draft && pending === null) {
            invalidateDraftAge(draft)
            window.sessionStorage.setItem(UNCHECKED_KEY, JSON.stringify(draft))
          }
          return
        }
      }
      window.sessionStorage.removeItem(UNCHECKED_KEY)
      checkedAfter = epoch
      if (pending === null || window.localStorage.getItem(key) === pending) {
        window.localStorage.setItem(key, value)
      }
    },
    // The shared copy can differ from this tab's, and is what a new tab opens.
    dropStoredAge: async () => {
      const shared = parseDraft(window.localStorage.getItem(DRAFT_KEY))
      if (shared?.answers.ageGroup) {
        window.localStorage.setItem(DRAFT_KEY, JSON.stringify(withoutAge(shared)))
      }
    },
    removeItem: async (key) => {
      const pending = window.sessionStorage.getItem(key)
      if (
        checkedAfter === webAgeCheckEpoch() &&
        (pending === null || window.localStorage.getItem(key) === pending)
      ) {
        window.localStorage.removeItem(key)
      }
      window.sessionStorage.removeItem(key)
      window.sessionStorage.removeItem(UNCHECKED_KEY)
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
