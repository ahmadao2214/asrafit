import { createAppearanceStore } from './appearancePreference'

/** The app's appearance in this browser, kept on the device only. */
export const appearanceStore = createAppearanceStore({
  getItem: (key) => window.localStorage.getItem(key),
  setItem: (key, value) => window.localStorage.setItem(key, value),
})
