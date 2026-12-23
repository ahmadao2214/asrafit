import { useSyncExternalStore } from 'react'
import { useColorScheme } from 'react-native'
import { resolveColorScheme, type Appearance } from '../lib/appearancePreference'
import { appearanceStore } from '../lib/appearanceStorage'

/** The choice in App settings: follow the device, or stay on one board. */
export function useAppearancePreference(): Appearance {
  return useSyncExternalStore(appearanceStore.subscribe, appearanceStore.get, appearanceStore.get)
}

/** True while the choice is on screen but couldn't be kept on the device. */
export function useAppearanceSaveFailed(): boolean {
  return useSyncExternalStore(
    appearanceStore.subscribe,
    appearanceStore.saveFailed,
    appearanceStore.saveFailed
  )
}

/**
 * The app's light or dark. Use this, never React Native's `useColorScheme`, which knows
 * only the device's setting and not the athlete's choice.
 */
export function useAppColorScheme(): 'light' | 'dark' {
  return resolveColorScheme(useAppearancePreference(), useColorScheme())
}
