import { useMemo, useRef } from 'react'
import type { GestureResponderEvent, ViewProps } from 'react-native'
import { SLIDE_SLOP, type Inside, type Point, type SlideOptions } from './slide'

type Touch = GestureResponderEvent['nativeEvent']

/** The first finger down. Any other is ignored until this one lifts. */
interface Finger {
  id: Touch['identifier']
  /** When it came down, which tells one touch from the next. */
  time: number
  /** Where it came down on the page: moves count from here. */
  page: Point
  /** Where it came down in the view. Null until the thing under it has said so. */
  from: Point | null
  step: 'undecided' | 'sliding'
}

/** Follows one finger over a view. `useSlide.web.ts` is the browser's. */
export function useSlide(options: SlideOptions) {
  // The handlers are made once; they always call the latest of these
  const live = useRef(options)
  live.current = options
  const held = useRef<Finger | null>(null)
  const { takes } = options

  return useMemo(() => {
    const down = ({ identifier, timestamp, touches, pageX, pageY }: Touch) => {
      if (touches.length !== 1 || held.current?.time === timestamp) return
      const page = { x: pageX, y: pageY }
      held.current = { id: identifier, time: timestamp, page, from: null, step: 'undecided' }
    }
    /** How far the first finger has gone, whichever finger this event is about. */
    const gone = ({ touches }: Touch): Point | null => {
      const touch =
        held.current && touches.find(({ identifier }) => identifier === held.current?.id)
      return held.current && touch
        ? { x: touch.pageX - held.current.page.x, y: touch.pageY - held.current.page.y }
        : null
    }
    const end = () => {
      const wasSliding = held.current?.step === 'sliding' && held.current.from
      held.current = null
      if (wasSliding) live.current.onEnd?.()
    }
    const lift = ({ nativeEvent }: GestureResponderEvent) => {
      if (nativeEvent.changedTouches.some(({ identifier }) => identifier === held.current?.id))
        end()
    }

    const surface: ViewProps = {
      onStartShouldSetResponderCapture: ({ nativeEvent }) => {
        down(nativeEvent)
        return takes === 'any' && nativeEvent.touches.length === 1
      },
      onMoveShouldSetResponderCapture: ({ nativeEvent }) => {
        const by = held.current?.from ? gone(nativeEvent) : null
        if (!by) return false
        return takes === 'any' || (Math.abs(by.x) > SLIDE_SLOP && Math.abs(by.x) > Math.abs(by.y))
      },
      onResponderGrant: () => {
        if (held.current) {
          held.current.step = 'sliding'
          if (held.current.from) live.current.onStart(held.current.from)
        }
        // Keeps Android's own scrolling out of it
        return true
      },
      onResponderMove: ({ nativeEvent }) => {
        const by = gone(nativeEvent)
        if (!by || !held.current?.from) return
        live.current.onMove({ x: held.current.from.x + by.x, y: held.current.from.y + by.y })
      },
      onResponderTerminationRequest: () => false,
      onResponderRelease: end,
      onResponderTerminate: end,
      onTouchEnd: lift,
      onTouchCancel: lift,
    }
    const inside: Inside = (corner) => ({
      onTouchStart: ({ nativeEvent }) => {
        down(nativeEvent)
        // The deepest thing under the finger hears of it first, and it is the one measured from
        if (!held.current || held.current.id !== nativeEvent.identifier || held.current.from) return
        held.current.from = {
          x: corner.x + nativeEvent.locationX,
          y: corner.y + nativeEvent.locationY,
        }
        if (held.current.step === 'sliding') live.current.onStart(held.current.from)
      },
    })
    return { surface, inside }
  }, [takes])
}
