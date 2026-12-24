import { useSyncExternalStore } from 'react'
import { Platform } from 'react-native'

/** Browser bars and rounding move the visible page a little. No keyboard is this short. */
const LEAST_KEYBOARD = 100

const viewport = () =>
  Platform.OS === 'web' && typeof window !== 'undefined' ? window.visualViewport : null

function subscribe(changed: () => void) {
  const visible = viewport()
  visible?.addEventListener('resize', changed)
  visible?.addEventListener('scroll', changed)
  return () => {
    visible?.removeEventListener('resize', changed)
    visible?.removeEventListener('scroll', changed)
  }
}

function covered(): number {
  const visible = viewport()
  // A pinch also shrinks what is visible.
  if (!visible || visible.scale > 1.01) return 0
  const hidden = Math.round(window.innerHeight - visible.height - visible.offsetTop)
  return hidden >= LEAST_KEYBOARD ? hidden : 0
}

/**
 * How much of the page's bottom a phone browser's keyboard covers. The page
 * keeps its height under the keyboard, and React Native Web's
 * KeyboardAvoidingView does nothing. 0 on native.
 */
export function useWebKeyboardInset(): number {
  return useSyncExternalStore(subscribe, covered, () => 0)
}
