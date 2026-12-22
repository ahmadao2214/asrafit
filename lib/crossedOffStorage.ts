import * as SecureStore from 'expo-secure-store'
import { createCrossedOffStore } from './crossedOff'

/** The last workout crossed off in front of each athlete, on iOS and Android. */
export const crossedOffStore = createCrossedOffStore({
  getItem: (key) => SecureStore.getItemAsync(key),
  setItem: (key, value) => SecureStore.setItemAsync(key, value),
})
