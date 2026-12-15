import { Platform, type PressableProps } from 'react-native'

// On web the handler gets the DOM keyboard event, which React Native's types don't describe.
interface WebKeyEvent {
  key?: string
  repeat?: boolean
  preventDefault: () => void
}

/**
 * Web only: Space presses a Pressable whose role is a switch, checkbox or
 * radio. React Native Web presses any role on Enter, but on Space only for
 * buttons, so these roles need their own Space handler. Held keys don't
 * repeat the press, and preventDefault keeps Space from scrolling the page.
 * Pass `undefined` while the control is disabled. Native gets no props.
 */
export function spaceActivates(
  onPress: (() => void) | undefined
): Pick<PressableProps, 'onKeyDown'> {
  if (Platform.OS !== 'web' || !onPress) return {}
  const onKeyDown = (event: WebKeyEvent) => {
    if (event.key !== ' ' && event.key !== 'Spacebar') return
    event.preventDefault()
    if (event.repeat) return
    onPress()
  }
  return { onKeyDown: onKeyDown as unknown as PressableProps['onKeyDown'] }
}
