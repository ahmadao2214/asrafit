import * as SecureStore from 'expo-secure-store'
import { createKeptSets } from './keptSets'

/** Logged sets the server may not have yet, on iOS and Android. */
export const keptSets = createKeptSets(
  {
    getItem: (key) => SecureStore.getItemAsync(key),
    setItem: (key, value) => SecureStore.setItemAsync(key, value),
    removeItem: (key) => SecureStore.deleteItemAsync(key),
  },
  (key) => SecureStore.getItem(key)
)
