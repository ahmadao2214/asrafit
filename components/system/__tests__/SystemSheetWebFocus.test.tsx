import React from 'react'
import { Platform, View } from 'react-native'
import { act, render, screen } from '@testing-library/react-native'
import { TamaguiProvider, Text } from 'tamagui'
import config from '../../../tamagui.config'
import { SystemSheet } from '../SystemSheet'

// The rest timer redraws Execute once a second. A redraw while a tap was moving focus to the
// Set edit sheet's load field put the focus on Close, and the weight typed was lost. The real
// sheet runs here on stand-ins for the page's elements, as this renderer has no DOM.

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}))
jest.mock('../../../hooks/useReducedMotion', () => ({
  useReducedMotion: () => true,
}))

type KeyListener = (event: Record<string, unknown>) => void

class Element {
  tabIndex = 0
  constructor(readonly name: string) {}
  focus() {
    page.active = this
  }
  hasAttribute = () => false
  getAttribute = () => null
}
const body = new Element('body')
const opener = new Element('set row')
const close = new Element('Close')
const plus = new Element('+')
const load = new Element('load')
const controls = [close, plus, load]
const page = { active: body, keydown: new Set<KeyListener>() }

const stubs = {
  HTMLElement: class {
    static [Symbol.hasInstance](value: unknown) {
      return value instanceof Element || value instanceof (View as unknown as typeof Element)
    }
  },
  document: {
    get activeElement() {
      return page.active
    },
    contains: () => true,
    addEventListener: (_type: string, listener: KeyListener) => page.keydown.add(listener),
    removeEventListener: (_type: string, listener: KeyListener) => page.keydown.delete(listener),
  },
}
/** What the sheet asks of its dialog, which is a View here. */
const dialogMethods = {
  contains: (element: Element) => controls.includes(element),
  querySelectorAll: () => controls,
}

const press = (key: string) =>
  act(() => {
    for (const listener of page.keydown)
      listener({ key, preventDefault: jest.fn(), stopPropagation: jest.fn() })
  })

/** Like the Set edit sheet, it gets a new `onOpenChange` each time the screen redraws. */
const sheet = (open: boolean, onOpenChange: (open: boolean) => void) => (
  <TamaguiProvider config={config}>
    <SystemSheet
      open={open}
      onOpenChange={(next) => onOpenChange(next)}
      sport="basketball"
      scheme="whiteboard"
      testID="sheet"
    >
      <Text>Fields</Text>
    </SystemSheet>
  </TamaguiProvider>
)

function openFrom(element: Element) {
  const view = render(sheet(false, jest.fn()))
  element.focus()
  view.rerender(sheet(true, jest.fn()))
  act(() => jest.advanceTimersByTime(100))
  return view
}

describe('SystemSheet focus on web', () => {
  const prototype = (View as unknown as { prototype: object }).prototype

  beforeEach(() => {
    jest.useFakeTimers()
    jest.replaceProperty(Platform, 'OS', 'web')
    Object.assign(globalThis, stubs)
    Object.assign(prototype, dialogMethods)
    page.active = body
    page.keydown.clear()
  })
  afterEach(() => {
    // The sheet lets go of the page as it unmounts, so before the page goes
    screen.unmount()
    for (const name of Object.keys(stubs)) Reflect.deleteProperty(globalThis, name)
    for (const name of Object.keys(dialogMethods)) Reflect.deleteProperty(prototype, name)
    jest.restoreAllMocks()
    jest.useRealTimers()
  })

  it('moves focus in when it opens, and back to what opened it', () => {
    const view = openFrom(opener)
    expect(page.active.name).toBe('Close')
    view.rerender(sheet(false, jest.fn()))
    expect(page.active.name).toBe('set row')
  })

  it('leaves the focus alone when the screen redraws halfway through a tap', () => {
    const view = openFrom(opener)
    plus.focus()
    // The browser has taken focus from + and not yet given it to the load field
    page.active = body
    view.rerender(sheet(true, jest.fn()))
    expect(page.active.name).toBe('body')
    load.focus()
    act(() => jest.advanceTimersByTime(100))
    expect(page.active.name).toBe('load')
    view.rerender(sheet(false, jest.fn()))
    expect(page.active.name).toBe('set row')
  })

  it('takes the focus back when a redraw removes the control that had it', () => {
    const view = openFrom(opener)
    page.active = body
    view.rerender(sheet(true, jest.fn()))
    act(() => jest.advanceTimersByTime(100))
    expect(page.active.name).toBe('Close')
  })

  it('keeps Tab inside, and closes on Escape through the newest handler', () => {
    const first = jest.fn()
    const newest = jest.fn()
    const view = render(sheet(true, first))
    view.rerender(sheet(true, newest))
    page.active = body
    press('Tab')
    expect(page.active.name).toBe('Close')
    press('Escape')
    expect(first).not.toHaveBeenCalled()
    expect(newest).toHaveBeenCalledWith(false)
  })
})
