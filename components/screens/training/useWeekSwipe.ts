import { useMemo, useRef } from 'react'
import { PanResponder, type GestureResponderEvent } from 'react-native'

/** Claimed past this many points sideways. */
const SLOP = 12
/** A swipe this far from touch-down steps a week… */
const SWIPE_MIN = 40
/** …and so does a shorter flick, this far at this speed (points per ms). */
const FLICK_MIN = 24
const FLICK_SPEED = 0.3

/**
 * What a sideways swipe does: left goes a week later, right a week earlier.
 * `dx` is from touch-down, not from when the list took the touch.
 */
export function swipeStep(dx: number, speed: number): -1 | 0 | 1 {
  const far = Math.abs(dx) >= SWIPE_MIN
  const flick = Math.abs(dx) >= FLICK_MIN && Math.abs(speed) >= FLICK_SPEED
  if (!far && !flick) return 0
  return dx < 0 ? 1 : -1
}

/** Steps a week with a sideways swipe on the days. The rows keep their taps, and a held row its drag. */
export function useWeekSwipe({
  onPrevious,
  onNext,
  enabled,
}: {
  onPrevious?: () => void
  onNext?: () => void
  enabled: boolean
}) {
  const live = useRef({
    onPrevious,
    onNext,
    enabled,
    startX: Number.NaN,
    startT: 0,
  })
  Object.assign(live.current, { onPrevious, onNext, enabled })
  return useMemo(() => {
    // The responder resets dx when it takes the touch, which would lose the
    // first points of a short flick.
    const fromStart = (e: GestureResponderEvent, fallback: number) => {
      const dx = e.nativeEvent.pageX - live.current.startX
      return Number.isFinite(dx) ? dx : fallback
    }
    return PanResponder.create({
      // Only notes where the finger went down
      onStartShouldSetPanResponderCapture: (e) => {
        live.current.startX = e.nativeEvent.pageX
        live.current.startT = Date.now()
        return false
      },
      onMoveShouldSetPanResponder: (e, g) => {
        const dx = fromStart(e, g.dx)
        return live.current.enabled && Math.abs(dx) > SLOP && Math.abs(dx) > Math.abs(g.dy) * 1.5
      },
      onPanResponderRelease: (e, g) => {
        const dx = fromStart(e, g.dx)
        // With one move event the responder's vx understates a quick flick:
        // the average speed since touch-down backs it up.
        const average = Math.abs(dx) / Math.max(1, Date.now() - live.current.startT)
        const step = swipeStep(dx, Math.max(Math.abs(g.vx), average))
        if (step === 1) live.current.onNext?.()
        if (step === -1) live.current.onPrevious?.()
      },
    }).panHandlers
  }, [])
}
