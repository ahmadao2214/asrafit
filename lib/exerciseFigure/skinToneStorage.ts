import * as SecureStore from 'expo-secure-store'
import { createSkinToneStore } from './skinTone'

/** Each athlete's figure skin tone on iOS and Android, kept on the device only. */
export const skinToneStore = createSkinToneStore({
  getItem: (key) => SecureStore.getItemAsync(key),
  setItem: (key, value) => SecureStore.setItemAsync(key, value),
  removeItem: (key) => SecureStore.deleteItemAsync(key),
})
