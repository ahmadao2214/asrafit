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
    slide.surface.ref.current = node as never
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

/**
 * Fingers on a phone's view, as React Native reports them. They come down on a thing 60 to the
 * right and 10 down in the view; `event` takes where each finger is in the view.
 */
const THING = { x: 60, y: 10 }
function onNative(takes: SlideOptions['takes']) {
  const { seen, options } = follow()
  const { surface, inside } = renderHook(() => useNativeSlide({ takes, ...options })).result.current
  let time = 0
  const event = (at: Record<string, Point>, changed = Object.keys(at)) => {
    const touch = ([identifier, { x, y }]: [string, Point]) => ({
      identifier,
      pageX: CORNER.x + x,
      pageY: CORNER.y + y,
      locationX: x - THING.x,
      locationY: y - THING.y,
    })
    const touches = Object.entries(at).map(touch)
    const changedTouches = changed.map((id) => touch([id, at[id] ?? { x: 0, y: 0 }]))
    time += 16
    return {
      nativeEvent: { ...changedTouches[0], touches, changedTouches, timestamp: time },
    } as unknown as GestureResponderEvent
  }
  /** A finger comes down: the view hears first, then the thing under it. */
  const down = (at: Record<string, Point>, changed?: string[]) => {
    const touch = event(at, changed)
    const taken = surface.onStartShouldSetResponderCapture?.(touch)
    if (taken) surface.onResponderGrant?.(touch)
    inside(THING).onTouchStart?.(touch)
    return taken
  }
  const move = (at: Record<string, Point>, changed?: string[]) => {
    const touch = event(at, changed)
    const taken = surface.onMoveShouldSetResponderCapture?.(touch)
    if (taken) surface.onResponderGrant?.(touch)
    return taken
  }
  const goOn = (at: Record<string, Point>, changed?: string[]) =>
    surface.onResponderMove?.(event(at, changed))
  /** `left` are the fingers still down. */
  const lift = (id: string, left: Record<string, Point> = {}) => {
    const touch = event(left, [id])
    surface.onTouchEnd?.(touch)
    if (Object.keys(left).length === 0) surface.onResponderRelease?.(touch)
  }
  return { seen, surface, down, move, goOn, lift }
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
    const { seen, surface, down, move, goOn, lift } = onNative('sideways')
    expect(down({ a: { x: 70, y: 30 } })).toBe(false)
    expect(move({ a: { x: 76, y: 30 } })).toBe(false)
    expect(move({ a: { x: 90, y: 34 } })).toBe(true)
    goOn({ a: { x: 140, y: 80 } })
    lift('a')
    expect(seen).toEqual(['start 70,30', 'move 140,80', 'end'])
    // The sheet can't take it back halfway, and Android's scrolling is kept out
    expect(surface.onResponderTerminationRequest?.({} as never)).toBe(false)
    expect(surface.onResponderGrant?.({} as never)).toBe(true)
  })

  it('counts from the thing under the finger, wherever the sheet has moved to', () => {
    const { seen, down, move, goOn } = onNative('sideways')
    // The sheet is still rising: the page says 400 lower than where the view will be
    CORNER.y += 400
    down({ a: { x: 70, y: 30 } })
    move({ a: { x: 90, y: 30 } })
    goOn({ a: { x: 130, y: 30 } })
    CORNER.y -= 400
    expect(seen).toEqual(['start 70,30', 'move 130,30'])
  })

  it('follows the first finger only, and ends when that one lifts', () => {
    const { seen, down, move, goOn, lift } = onNative('sideways')
    const second = { x: 280, y: 150 }
    down({ a: { x: 70, y: 30 } })
    // A second finger before the slide, during it and after it
    down({ a: { x: 70, y: 30 }, b: second }, ['b'])
    expect(move({ a: { x: 72, y: 30 }, b: { x: 240, y: 150 } }, ['b'])).toBe(false)
    expect(move({ a: { x: 90, y: 30 }, b: second }, ['a'])).toBe(true)
    goOn({ a: { x: 95, y: 30 }, b: { x: 200, y: 150 } }, ['b'])
    lift('a', { b: second })
    goOn({ b: { x: 100, y: 150 } })
    lift('b')
    expect(seen).toEqual(['start 70,30', 'move 95,30', 'end'])
  })

  it('leaves up and down to the sheet', () => {
    const { down, move } = onNative('sideways')
    down({ a: { x: 70, y: 30 } })
    expect(move({ a: { x: 74, y: 60 } })).toBe(false)
  })

  it('takes any touch when asked to, but not a second finger', () => {
    const { seen, down, lift } = onNative('any')
    expect(down({ a: { x: 70, y: 30 } })).toBe(true)
    expect(down({ a: { x: 70, y: 30 }, b: { x: 200, y: 30 } }, ['b'])).toBe(false)
    lift('b', { a: { x: 70, y: 30 } })
    expect(seen).toEqual(['start 70,30'])
    lift('a')
    expect(seen).toEqual(['start 70,30', 'end'])
  })
})
