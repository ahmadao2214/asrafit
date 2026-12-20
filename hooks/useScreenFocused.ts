import { useIsFocused } from 'expo-router'

/**
 * True while the enclosing screen is focused; true outside a route tree.
 * Expo Router ships its own copy of React Navigation, so this must be its
 * `useIsFocused`: the context of `@react-navigation/native` is never set.
 */
export function useScreenFocused(): boolean {
  try {
    return useIsFocused()
  } catch {
    return true
  }
}
