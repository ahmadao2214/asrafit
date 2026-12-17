import * as SecureStore from 'expo-secure-store'
import { firstRunDraft } from './firstRunStorage'
import { createAgeCheckRestriction } from './ageCheckRestriction'

/** The age check restriction on iOS and Android, kept in SecureStore. */
export const ageCheckRestriction = createAgeCheckRestriction(
  {
    getItem: (key) => SecureStore.getItemAsync(key),
    setItem: (key, value) => SecureStore.setItemAsync(key, value),
    removeItem: (key) => SecureStore.deleteItemAsync(key),
  },
  () => firstRunDraft.invalidateAgeCheck()
)
