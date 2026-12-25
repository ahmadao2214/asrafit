import { createKeptSets } from './keptSets'

const local = () => (typeof window === 'undefined' ? null : window.localStorage)

/** Logged sets the server may not have yet, in this browser. */
export const keptSets = createKeptSets(
  {
    getItem: async (key) => local()?.getItem(key) ?? null,
    setItem: async (key, value) => local()?.setItem(key, value),
    removeItem: async (key) => local()?.removeItem(key),
  },
  (key) => local()?.getItem(key) ?? null
)
