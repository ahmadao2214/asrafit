/**
 * True while the enclosing screen is focused; true outside a route tree.
 * Expo Router ships its own copy of React Navigation, so this must be its
 * `useIsFocused`: the context of `@react-navigation/native` is never set.
 *
 * It loads the router when first used, not on import. Every button reaches this
 * through its loading mark, and most test files never show one: loading the
 * router in all of them took the Jest shards past their time budget.
 */
export function useScreenFocused(): boolean {
  try {
    const { useIsFocused } = require('expo-router') as typeof import('expo-router')
    return useIsFocused()
  } catch {
    return true
  }
}
