import { useSyncExternalStore } from 'react'
import { whatsNewStore } from '../lib/whatsNewStorage'

/** True until What's new is opened on this device after an update that added to it. */
export function useHasNewChanges(): boolean {
  return useSyncExternalStore(whatsNewStore.subscribe, whatsNewStore.hasNew, whatsNewStore.hasNew)
}
