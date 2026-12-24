import { Platform } from 'react-native'

/**
 * On the web, pressing the mouse button moves the keyboard's focus to what is
 * under it, or takes it away. A layer that only catches taps leaves it alone.
 */
export const keepFocus: object =
  Platform.OS === 'web' ? { onMouseDown: (event: Event) => event.preventDefault() } : {}
