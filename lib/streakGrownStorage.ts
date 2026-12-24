import * as SecureStore from 'expo-secure-store'
import { createStreakGrownStore } from './streakGrown'

/** The last workout the streak grew for, on this iPhone or Android phone. */
export const streakGrownStore = createStreakGrownStore({
  getItem: (key) => SecureStore.getItem(key),
  setItem: (key, value) => SecureStore.setItem(key, value),
})
