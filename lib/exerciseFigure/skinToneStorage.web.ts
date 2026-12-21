import { createSkinToneStore } from './skinTone'

const local = () => (typeof window === 'undefined' ? null : window.localStorage)

/** Each athlete's figure skin tone in this browser, kept on the device only. */
export const skinToneStore = createSkinToneStore({
  getItem: async (key) => local()?.getItem(key) ?? null,
  setItem: async (key, value) => local()?.setItem(key, value),
  removeItem: async (key) => local()?.removeItem(key),
})
