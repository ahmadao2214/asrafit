import { createWhatsNewStore } from './whatsNew'

/** The newest change opened in this browser. */
export const whatsNewStore = createWhatsNewStore({
  getItem: (key) => window.localStorage.getItem(key),
  setItem: (key, value) => window.localStorage.setItem(key, value),
})
