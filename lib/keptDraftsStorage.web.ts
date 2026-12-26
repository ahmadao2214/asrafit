import { uuid } from 'expo-modules-core'
import { createKeptDrafts } from './keptDrafts'

const local = () => (typeof window === 'undefined' ? null : window.localStorage)

/** Workout changes the server doesn't have yet, in this browser. */
export const keptDrafts = createKeptDrafts(
  {
    getItem: async (key) => local()?.getItem(key) ?? null,
    setItem: async (key, value) => local()?.setItem(key, value),
    removeItem: async (key) => local()?.removeItem(key),
  },
  () => globalThis.crypto?.randomUUID?.() ?? uuid.v4()
)
