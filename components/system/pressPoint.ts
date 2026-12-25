import { useCallback, useEffect, useRef } from 'react'
import { AccessibilityInfo, Platform, type GestureResponderEvent } from 'react-native'

/** Where the finger landed inside the pressed view. None for a key press or a screen reader. */
export function pressPoint(
  event: GestureResponderEvent | undefined
): { x: number; y: number } | null {
  const native = event?.nativeEvent as
    | {
        locationX?: number
        locationY?: number
        offsetX?: number
        offsetY?: number
        detail?: number
      }
    | undefined
  if (!native) return null
  // A web click is a mouse event, with no `detail` from a key press. Everything else is a touch.
  const clicked = Platform.OS === 'web' && !!native.detail
  const [x, y] = clicked ? [native.offsetX, native.offsetY] : [native.locationX, native.locationY]
  return Number.isFinite(x) && Number.isFinite(y) ? { x: x!, y: y! } : null
}

/**
 * Whether a press came from a finger or a mouse, and so may move something on
 * its way. A key press never does. VoiceOver sends a press at the control's
 * middle that looks like a finger, so nothing moves while a screen reader is on.
 */
export function useByTouch(): (event: GestureResponderEvent | undefined) => boolean {
  const spoken = useRef(false)
  useEffect(() => {
    // A browser can't tell, and react-native-web answers yes to everyone.
    if (Platform.OS === 'web') return
    let active = true
    const heard = (on: boolean) => {
      if (active) spoken.current = on
    }
    AccessibilityInfo.isScreenReaderEnabled().then(heard, () => {})
    const listener = AccessibilityInfo.addEventListener('screenReaderChanged', heard)
    return () => {
      active = false
      listener?.remove()
    }
  }, [])
  return useCallback((event) => !spoken.current && pressPoint(event) !== null, [])
}
