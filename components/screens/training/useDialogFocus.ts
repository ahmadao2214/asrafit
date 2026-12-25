import { useEffect, useRef, type RefObject } from 'react'
import { Platform } from 'react-native'

/** On the web: focus moves into a layer over Execute, Escape leaves it, and focus goes back after. */
export function useDialogFocus(ref: RefObject<unknown>, onEscape?: () => void) {
  const leave = useRef(onEscape)
  useEffect(() => {
    leave.current = onEscape
  })
  useEffect(() => {
    if (Platform.OS !== 'web') return
    const previous = document.activeElement as HTMLElement | null
    const container = ref.current as HTMLElement | null
    container
      ?.querySelector<HTMLElement>('button, [role="button"], [tabindex]:not([tabindex="-1"])')
      ?.focus()
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return
      event.preventDefault()
      leave.current?.()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      previous?.focus?.()
    }
  }, [ref])
}
