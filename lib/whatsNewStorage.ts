import * as SecureStore from 'expo-secure-store'
import { createWhatsNewStore } from './whatsNew'

/** The newest change opened on this iPhone or Android phone. */
export const whatsNewStore = createWhatsNewStore({
  getItem: (key) => SecureStore.getItem(key),
  setItem: (key, value) => SecureStore.setItem(key, value),
})
