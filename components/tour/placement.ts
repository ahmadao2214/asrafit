import { type ScrollViewInstance, type HostInstance } from 'react-native'
import type { EdgeInsets } from 'react-native-safe-area-context'

export type Screen = { width: number; height: number; insets: EdgeInsets }
export type Rect = { top: number; left: number; width: number; height: number }
const GAP = 12
const MIN_HINT_HEIGHT = 140

/**
 * Both Fabric and react-native-web expose the ScrollView methods on its host.
 * Use its viewport, not the window, so a tab bar or footer can't clip a target.
 */
export function enclosingScroll(node: HostInstance) {
  for (let parent = node.parentElement; parent; parent = parent.parentElement) {
    if ('getScrollResponder' in parent && 'scrollTo' in parent) return parent as ScrollViewInstance
  }
  return null
}

export function locate(node: HostInstance, { width, height, insets }: Screen, reveal: boolean) {
  const box = node.getBoundingClientRect?.()
  if (!box) return null
  if (!box.width || !box.height || box.left < 0 || box.right > width + 1) return null
  const scroll = enclosingScroll(node)
  const viewport = scroll?.getBoundingClientRect()
  const top = Math.max(viewport?.top ?? 0, insets.top)
  const bottom = Math.min(viewport?.bottom ?? height, height - insets.bottom)
  const above = box.top - insets.top - 2 * GAP
  const below = height - insets.bottom - box.bottom - 2 * GAP
  const fits = box.top >= top - 1 && box.bottom <= bottom + 1
  if (!fits || Math.max(above, below) < MIN_HINT_HEIGHT) {
    if (reveal && scroll && bottom - top >= box.height) {
      const y = scroll.scrollTop + box.top - top - GAP
      scroll.scrollTo({ y: Math.max(0, y), animated: false })
    }
    return null
  }

  const target: Rect = { top: box.top, left: box.left, width: box.width, height: box.height }
  const position =
    above > below
      ? { bottom: height - box.top + GAP, maxHeight: above }
      : { top: box.bottom + GAP, maxHeight: below }
  return { target, position }
}
