import * as SecureStore from 'expo-secure-store'
import { createAppearanceStore } from './appearancePreference'

/** The app's appearance on iOS and Android, kept on the device only. */
export const appearanceStore = createAppearanceStore({
  getItem: (key) => SecureStore.getItem(key),
  setItem: (key, value) => SecureStore.setItem(key, value),
})
