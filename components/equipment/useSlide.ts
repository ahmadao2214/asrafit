import { useMemo, useRef, type ComponentRef } from 'react'
import { PanResponder, type View } from 'react-native'
import type { TamaguiElement } from 'tamagui'
import { SLIDE_SLOP, type Point, type SlideOptions } from './slide'

/** Follows a finger over a view. `useSlide.web.ts` is the browser's. */
export function useSlide(options: SlideOptions) {
  const ref = useRef<TamaguiElement>(null)
  // The responder is made once; it always calls the latest of these
  const live = useRef(options)
  live.current = options
  const corner = useRef<Point | null>(null)
  // Where the finger came down. The responder's own start is where it took over.
  const from = useRef<Point>({ x: 0, y: 0 })
  const { takes } = options

  const handlers = useMemo(() => {
    const inside = ({ x, y }: Point, at: Point) => ({ x: x - at.x, y: y - at.y })
    const measure = (then?: () => void) =>
      (ref.current as unknown as ComponentRef<typeof View> | null)?.measure(
        (_x, _y, _w, _h, x, y) => {
          corner.current = { x, y }
          then?.()
        }
      )
    return PanResponder.create({
      onStartShouldSetPanResponderCapture: ({ nativeEvent: { pageX, pageY } }) => {
        from.current = { x: pageX, y: pageY }
        corner.current = null
        measure()
        return takes === 'any'
      },
      onMoveShouldSetPanResponderCapture: (_, g) =>
        takes === 'any' || (Math.abs(g.dx) > SLIDE_SLOP && Math.abs(g.dx) > Math.abs(g.dy)),
      onPanResponderGrant: () => {
        const start = () =>
          corner.current && live.current.onStart(inside(from.current, corner.current))
        if (corner.current) start()
        else measure(start)
      },
      onPanResponderMove: ({ nativeEvent: { pageX, pageY } }) => {
        if (corner.current) live.current.onMove(inside({ x: pageX, y: pageY }, corner.current))
      },
      onPanResponderRelease: () => live.current.onEnd?.(),
      onPanResponderTerminate: () => live.current.onEnd?.(),
      onPanResponderTerminationRequest: () => false,
    }).panHandlers
  }, [takes])

  return { ref, ...handlers }
}
