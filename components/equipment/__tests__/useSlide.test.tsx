import type { GestureResponderEvent } from 'react-native'
import { renderHook } from '@testing-library/react-native'
import type { Point, SlideOptions } from '../slide'
import { useSlide as useNativeSlide } from '../useSlide'
import { useSlide as useWebSlide } from '../useSlide.web'

/** Where the view is on the page. */
const CORNER = { x: 16, y: 300 }

function follow() {
  const seen: string[] = []
  const say = (what: string) => (at: Point) => void seen.push(`${what} ${at.x},${at.y}`)
  const options = { onStart: say('start'), onMove: say('move'), onEnd: () => void seen.push('end') }
  return { seen, options }
}

/** A finger on the browser's view. `kept` are the moves the page's own listeners never hear. */
function onWeb(takes: SlideOptions['takes']) {
  const { seen, options } = follow()
  const node = Object.assign(new EventTarget(), {
    getBoundingClientRect: () => ({ left: CORNER.x, top: CORNER.y }),
    setPointerCapture: jest.fn(),
  })
  renderHook(() => {
    const slide = useWebSlide({ takes, ...options })
    slide.ref.current = node as never
  })
  const fire = (type: string, x: number, y: number, more = {}) => {
    const event = { clientX: CORNER.x + x, clientY: CORNER.y + y, isPrimary: true, button: 0 }
    node.dispatchEvent(Object.assign(new Event(type), { ...event, pointerId: 1, ...more }))
    const move = new Event('touchmove', { bubbles: true })
    const stop = jest.spyOn(move, 'stopPropagation')
    if (type === 'pointermove') node.dispatchEvent(move)
    return stop.mock.calls.length > 0
  }
  return { seen, fire }
}

/** A finger on a phone's view, as React Native's responder system reports it. */
function onNative(takes: SlideOptions['takes']) {
  const { seen, options } = follow()
  const { result } = renderHook(() => useNativeSlide({ takes, ...options }))
  const view = result.current
  view.ref.current = {
    measure: (tell: (...sizes: number[]) => void) => tell(0, 0, 300, 200, CORNER.x, CORNER.y),
  } as never
  let time = 0
  let start = { x: 0, y: 0 }
  let last = start
  const event = (x: number, y: number) => {
    const at = { x: CORNER.x + x, y: CORNER.y + y }
    if (time === 0) start = last = at
    time += 16
    const touch = {
      touchActive: true,
      startPageX: start.x,
      startPageY: start.y,
      startTimeStamp: 1,
      previousPageX: last.x,
      previousPageY: last.y,
      previousTimeStamp: time - 16,
      currentPageX: at.x,
      currentPageY: at.y,
      currentTimeStamp: time,
    }
    last = at
    return {
      nativeEvent: { pageX: at.x, pageY: at.y, touches: [touch] },
      touchHistory: {
        touchBank: [touch],
        numberActiveTouches: 1,
        indexOfSingleActiveTouch: 0,
        mostRecentTimeStamp: time,
      },
    } as unknown as GestureResponderEvent
  }
  return { seen, view, event }
}

describe('a slide on the web', () => {
  it('starts where the finger came down, and keeps its moves from the sheet', () => {
    const { seen, fire } = onWeb('sideways')
    fire('pointerdown', 20, 30)
    expect(fire('pointermove', 26, 30)).toBe(false)
    expect(seen).toEqual([])
    expect(fire('pointermove', 40, 34)).toBe(true)
    expect(fire('pointermove', 90, 80)).toBe(true)
    fire('pointerup', 90, 80)
    expect(seen).toEqual(['start 20,30', 'move 40,34', 'move 90,80', 'end'])
    expect(fire('pointermove', 95, 80)).toBe(false)
    expect(seen).toHaveLength(4)
  })

  it('leaves up and down to the sheet for good, also when the finger then goes sideways', () => {
    const { seen, fire } = onWeb('sideways')
    fire('pointerdown', 20, 30)
    fire('pointermove', 22, 60)
    expect(fire('pointermove', 120, 60)).toBe(false)
    expect(seen).toEqual([])
  })

  it('ignores a second finger and the right mouse button, and ends when the browser takes over', () => {
    const { seen, fire } = onWeb('any')
    fire('pointerdown', 1, 1, { button: 2 })
    fire('pointerdown', 1, 1, { isPrimary: false, pointerId: 2 })
    expect(seen).toEqual([])
    fire('pointerdown', 5, 5)
    fire('pointermove', 60, 60, { pointerId: 2 })
    fire('pointercancel', 5, 5)
    expect(seen).toEqual(['start 5,5', 'end'])
  })
})

describe('a slide on a phone', () => {
  it('starts where the finger came down, not where it became a slide', () => {
    const { seen, view, event } = onNative('sideways')
    expect(view.onStartShouldSetResponderCapture?.(event(20, 30))).toBe(false)
    expect(view.onMoveShouldSetResponderCapture?.(event(26, 30))).toBe(false)
    const over = event(40, 34)
    expect(view.onMoveShouldSetResponderCapture?.(over)).toBe(true)
    view.onResponderGrant?.(over)
    view.onResponderMove?.(event(90, 80))
    view.onResponderRelease?.(event(90, 80))
    expect(seen).toEqual(['start 20,30', 'move 90,80', 'end'])
    // The sheet can't take it back halfway
    expect(view.onResponderTerminationRequest?.(over)).toBe(false)
  })

  it('leaves up and down to the sheet', () => {
    const { view, event } = onNative('sideways')
    view.onStartShouldSetResponderCapture?.(event(20, 30))
    expect(view.onMoveShouldSetResponderCapture?.(event(24, 60))).toBe(false)
  })

  it('takes any touch when asked to', () => {
    const { seen, view, event } = onNative('any')
    const down = event(20, 30)
    expect(view.onStartShouldSetResponderCapture?.(down)).toBe(true)
    view.onResponderGrant?.(down)
    expect(seen).toEqual(['start 20,30'])
  })
})
