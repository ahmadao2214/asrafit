import { createStreakGrownStore } from './streakGrown'

/** The last workout the streak grew for, in this browser. */
export const streakGrownStore = createStreakGrownStore({
  getItem: (key) => window.localStorage.getItem(key),
  setItem: (key, value) => window.localStorage.setItem(key, value),
})
