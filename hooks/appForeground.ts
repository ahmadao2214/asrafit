import { useSyncExternalStore } from 'react'
import { AppState, Platform } from 'react-native'

/**
 * Whether the app is in front of the athlete right now: not in the
 * background or inactive (iOS: locked, app switcher, Control Center) and, on
 * the web, not in a hidden tab. An unknown state counts as in front; the
 * 'active' event that follows it would trigger the same check anyway.
 */
export function isAppInForeground(): boolean {
  const state = AppState.currentState as string | null | undefined
  if (state === 'background' || state === 'inactive') return false
  if (Platform.OS === 'web' && typeof document !== 'undefined' && document.hidden) return false
  return true
}

function subscribe(onChange: () => void) {
  const subscription = AppState.addEventListener('change', onChange)
  return () => subscription.remove()
}

/** `isAppInForeground`, kept current. */
export function useAppInForeground(): boolean {
  return useSyncExternalStore(subscribe, isAppInForeground, () => true)
}
