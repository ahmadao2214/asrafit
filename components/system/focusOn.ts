import { AccessibilityInfo, Platform } from 'react-native'

/** Moves keyboard and screen reader focus to a control. */
export function focusOn(node: unknown) {
  if (!node) return
  if (Platform.OS === 'web') {
    ;(node as { focus?: () => void }).focus?.()
    return
  }
  // The host view itself: no findNodeHandle, which the New Architecture drops.
  AccessibilityInfo.sendAccessibilityEvent(node as never, 'focus')
}
