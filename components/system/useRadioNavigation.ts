import { useEffect, useRef } from 'react'
import { Platform } from 'react-native'

/**
 * Marks a radio that opens a sheet instead of answering at once. An arrow key
 * only moves to it; Space or Enter opens it. Passing a choice on the way to
 * another must not put a dialog in front of the athlete.
 */
export const OPENS_SHEET = { dataSet: { opensSheet: 'true' } } as Record<string, unknown>

export function useRadioNavigation(selected: boolean, onPress: () => void, disabled = false) {
  const rowRef = useRef<unknown>(null)
  // On web, keep roving tabIndex across sibling radios inside a [role="radiogroup"]:
  // only the checked radio (or first enabled radio when none is checked) has tabIndex=0.
  // A row outside any group is its own tab stop, checked or not.
  useEffect(() => {
    if (Platform.OS !== 'web') return
    const node = rowRef.current
    if (!(node instanceof HTMLElement)) return
    const group = node.closest('[role="radiogroup"]')
    if (!group) {
      node.tabIndex = disabled ? -1 : 0
      return
    }
    const radios = Array.from(group.querySelectorAll<HTMLElement>('[role="radio"]'))
    const enabled = radios.filter((el) => el.getAttribute('aria-disabled') !== 'true')
    const active = enabled.find((el) => el.getAttribute('aria-checked') === 'true') ?? enabled[0]
    for (const el of radios) {
      el.tabIndex = el === active ? 0 : -1
    }
  }, [selected, disabled])

  const webProps =
    Platform.OS === 'web'
      ? ({
          tabIndex: disabled ? -1 : selected ? 0 : -1,
          onKeyDown: (event: {
            key: string
            repeat?: boolean
            preventDefault: () => void
            currentTarget: unknown
          }) => {
            if (disabled) return
            if (event.key === ' ') {
              event.preventDefault()
              if (!event.repeat) onPress()
              return
            }
            const isNext = event.key === 'ArrowDown' || event.key === 'ArrowRight'
            const isPrev = event.key === 'ArrowUp' || event.key === 'ArrowLeft'
            if (!isNext && !isPrev) return

            const current =
              event.currentTarget instanceof HTMLElement
                ? event.currentTarget
                : rowRef.current instanceof HTMLElement
                  ? rowRef.current
                  : null
            const group = current?.closest('[role="radiogroup"]')
            if (!current || !group) return

            const enabled = Array.from(
              group.querySelectorAll<HTMLElement>('[role="radio"]:not([aria-disabled="true"])')
            )
            const index = enabled.indexOf(current)
            if (index === -1 || enabled.length === 0) return

            event.preventDefault()
            const target = enabled[(index + (isNext ? 1 : -1) + enabled.length) % enabled.length]
            target.focus()
            if (target.dataset.opensSheet !== 'true') target.click()
          },
        } as Record<string, unknown>)
      : null

  return { rowRef, webProps }
}
