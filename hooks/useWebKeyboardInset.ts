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

/** A pinch also shrinks what is visible, so a pinched page counts as no keyboard. */
function hiddenHeight(pan: number): number {
  const visible = viewport()
  if (!visible || visible.scale > 1.01) return 0
  const hidden = Math.round(window.innerHeight - visible.height - pan)
  return hidden >= LEAST_KEYBOARD ? hidden : 0
}

const covered = () => hiddenHeight(viewport()?.offsetTop ?? 0)
const keyboardHeight = () => hiddenHeight(0)

/**
 * How much of the page's bottom a phone browser's keyboard covers. The page
 * keeps its height under the keyboard, and React Native Web's
 * KeyboardAvoidingView does nothing. 0 on native.
 */
export function useWebKeyboardInset(): number {
  return useSyncExternalStore(subscribe, covered, () => 0)
}

/**
 * How tall that keyboard is. Unlike the inset it holds still when the browser
 * slides the page up to show the focused field. 0 on native.
 */
export function useWebKeyboardHeight(): number {
  return useSyncExternalStore(subscribe, keyboardHeight, () => 0)
}
