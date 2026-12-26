import { useEffect, useRef } from 'react'
import type { ViewInstance, ViewProps } from 'react-native'
import { SLIDE_SLOP, type Inside, type Point, type SlideOptions } from './slide'

type Finger =
  | { step: 'up' }
  | { step: 'undecided'; from: Point; pointerId: number }
  | { step: 'sliding'; pointerId: number }
const UP: Finger = { step: 'up' }

/**
 * Follows a finger or a mouse over a view. React Native Web and Tamagui each have their own copy
 * of the responder system and neither sees the other's, so a PanResponder here would let the sheet
 * move along. The browser's own events can be kept from both.
 */
export function useSlide(options: SlideOptions) {
  const ref = useRef<ViewInstance>(null)
  const live = useRef(options)
  live.current = options
  const { takes } = options

  useEffect(() => {
    const node = ref.current as unknown as HTMLElement | null
    if (!node) return
    let finger: Finger = UP
    const inside = (event: PointerEvent): Point => {
      const { left, top } = node.getBoundingClientRect()
      return { x: event.clientX - left, y: event.clientY - top }
    }
    const start = (from: Point, pointerId: number) => {
      finger = { step: 'sliding', pointerId }
      node.setPointerCapture(pointerId)
      live.current.onStart(from)
    }
    const down = (event: PointerEvent) => {
      if (!event.isPrimary || event.button !== 0) return
      const from = inside(event)
      if (takes === 'any') start(from, event.pointerId)
      else finger = { step: 'undecided', from, pointerId: event.pointerId }
    }
    const move = (event: PointerEvent) => {
      if (finger.step === 'up' || finger.pointerId !== event.pointerId) return
      const at = inside(event)
      if (finger.step === 'undecided') {
        const across = Math.abs(at.x - finger.from.x)
        const along = Math.abs(at.y - finger.from.y)
        if (Math.max(across, along) <= SLIDE_SLOP) return
        if (across <= along) {
          finger = UP
          return
        }
        start(finger.from, event.pointerId)
      }
      live.current.onMove(at)
    }
    const end = (event: PointerEvent) => {
      if (finger.step === 'up' || finger.pointerId !== event.pointerId) return
      const wasSliding = finger.step === 'sliding'
      finger = UP
      if (wasSliding) live.current.onEnd?.()
    }
    // Both responder systems listen on the document. Each of these follows its pointer event.
    const keep = (event: Event) => {
      if (finger.step === 'sliding') event.stopPropagation()
    }
    const listeners = { pointerdown: down, pointermove: move, pointerup: end, pointercancel: end }
    const entries = Object.entries(listeners) as [string, EventListener][]
    for (const [name, listener] of entries) node.addEventListener(name, listener)
    for (const name of ['touchmove', 'mousemove']) node.addEventListener(name, keep)
    return () => {
      for (const [name, listener] of entries) node.removeEventListener(name, listener)
      for (const name of ['touchmove', 'mousemove']) node.removeEventListener(name, keep)
    }
  }, [takes])

  const surface: ViewProps & { ref: typeof ref } = {
    ref,
    style: {
      touchAction: takes === 'any' ? 'none' : 'pan-y',
      userSelect: 'none',
      cursor: 'pointer',
    } as object,
  }
  // The browser always knows where the view is
  const inside: Inside = () => ({})
  return { surface, inside }
}
