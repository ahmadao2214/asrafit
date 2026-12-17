import { firstRunDraft } from './firstRunStorage'
import { createAgeCheckRestriction } from './ageCheckRestriction'

/** The age check restriction on web, kept in localStorage. */
export const ageCheckRestriction = createAgeCheckRestriction(
  {
    getItem: async (key) => window.localStorage.getItem(key),
    setItem: async (key, value) => window.localStorage.setItem(key, value),
    removeItem: async (key) => window.localStorage.removeItem(key),
  },
  () => firstRunDraft.invalidateAgeCheck()
)
