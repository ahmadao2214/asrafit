import { uuid } from 'expo-modules-core'
import * as SecureStore from 'expo-secure-store'
import { createKeptDrafts } from './keptDrafts'

/** Workout changes the server doesn't have yet, on iOS and Android. */
export const keptDrafts = createKeptDrafts(
  {
    getItem: (key) => SecureStore.getItemAsync(key),
    setItem: (key, value) => SecureStore.setItemAsync(key, value),
    removeItem: (key) => SecureStore.deleteItemAsync(key),
  },
  () => uuid.v4()
)
