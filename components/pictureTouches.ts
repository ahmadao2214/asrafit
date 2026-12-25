import {
  Platform,
  type GestureResponderEvent,
  type NativeTouchEvent,
  type ViewProps,
  type ViewStyle,
} from 'react-native'

/** What fingers play with. `at` is the time of the touch, in milliseconds. */
export interface Fingers {
  down(id: number, x: number, y: number, at: number): void
  move(id: number, x: number, y: number, at: number): void
  up(id: number): void
  /** The system took the finger away: not a tap. */
  cancel(): void
}

/** Drags on a picture play with it, so the browser must not scroll the page or select words. */
export const NO_SCROLL =
  Platform.OS === 'web' ? ({ touchAction: 'none', userSelect: 'none' } as ViewStyle) : null

/**
 * The touches of a picture that can be played with. `fingers` is null while it can't be, and
 * `touched` runs after each touch.
 */
export function pictureTouches(fingers: () => Fingers | null, touched: () => void): ViewProps {
  const pass =
    (use: (on: Fingers, touch: NativeTouchEvent) => void) => (event: GestureResponderEvent) => {
      const on = fingers()
      if (!on) return
      for (const touch of event.nativeEvent.changedTouches) use(on, touch)
      touched()
    }
  const down = pass((on, t) => on.down(t.identifier, t.locationX, t.locationY, t.timestamp))
  const up = pass((on, t) => on.up(t.identifier))
  return {
    onStartShouldSetResponder: () => true,
    onMoveShouldSetResponder: () => true,
    onResponderTerminationRequest: () => false,
    onResponderGrant: (event) => {
      down(event)
      // Keeps a list it is in from scrolling away under the finger
      return true
    },
    onResponderStart: down,
    onResponderMove: pass((on, t) => on.move(t.identifier, t.locationX, t.locationY, t.timestamp)),
    onResponderEnd: up,
    onResponderRelease: up,
    onResponderTerminate: () => {
      fingers()?.cancel()
      touched()
    },
  }
}
