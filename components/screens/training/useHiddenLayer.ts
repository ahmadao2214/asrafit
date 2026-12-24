import { useEffect, useRef } from 'react'
import { Platform } from 'react-native'

/**
 * Props for the layer under a dialog: while `hidden`, a screen reader skips it,
 * it takes no press, and on web the Tab key can't reach its buttons.
 */
export function useHiddenLayer(hidden: boolean) {
  const ref = useRef<unknown>(null)
  useEffect(() => {
    if (Platform.OS !== 'web') return
    const node = ref.current as HTMLElement | null
    if (typeof node?.setAttribute !== 'function') return
    if (hidden) node.setAttribute('inert', '')
    else node.removeAttribute('inert')
  }, [hidden])

  return {
    ref: ref as never,
    // Always a native view. Otherwise hiding it adds one, native moves everything inside to
    // it, and on Android a canvas (the exercise figure, the finish) loses its picture (#466).
    collapsable: false,
    'aria-hidden': hidden || undefined,
    importantForAccessibility: hidden ? 'no-hide-descendants' : 'auto',
    accessibilityElementsHidden: hidden,
    pointerEvents: hidden ? 'none' : 'auto',
  } as const
}
