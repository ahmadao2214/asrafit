import { createCrossedOffStore } from './crossedOff'

const local = () => (typeof window === 'undefined' ? null : window.localStorage)

/** The last workout crossed off in front of each athlete, in this browser. */
export const crossedOffStore = createCrossedOffStore({
  getItem: async (key) => local()?.getItem(key) ?? null,
  setItem: async (key, value) => local()?.setItem(key, value),
})
