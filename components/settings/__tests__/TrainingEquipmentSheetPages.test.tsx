import React from 'react'
import { Platform, View } from 'react-native'
import { act, fireEvent, render, screen } from '@testing-library/react-native'
import { Sheet, TamaguiProvider } from 'tamagui'
import { mockAndroidBack } from '../../../jest/androidBack'
import { dragSheet, webConfig } from '../../../jest/webSheet'
import config from '../../../tamagui.config'
import { TrainingEquipmentSheet } from '../TrainingEquipmentSheet'

// The real sheet and the real finger: what closes it, what only goes back a page, and which
// weights a finger on a phone takes.

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}))
jest.mock('../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }))
const mockFocusOn = jest.fn()
jest.mock('../../system/focusOn', () => ({
  focusOn: (node: { props: { testID?: string } } | null) => mockFocusOn(node?.props.testID),
}))
jest.setTimeout(20000)

const onClose = jest.fn()
const openSheet = (settings = config) => {
  const view = render(
    <TamaguiProvider config={settings}>
      <TrainingEquipmentSheet
        open
        value={{ mode: 'home', gear: ['dumbbell'] }}
        weights={{}}
        onClose={onClose}
        onSaveSetup={jest.fn()}
        onSaveWeights={jest.fn()}
        sport="basketball"
        scheme="chalkboard"
      />
    </TamaguiProvider>
  )
  const press = (id: string) => fireEvent.press(view.getByTestId(id))
  return {
    ...view,
    press,
    openRack: () => press('profile-weights-dumbbell'),
    page: () =>
      view.queryByTestId('profile-weights-adjustable')
        ? 'adjustable'
        : view.queryByTestId('profile-weights-rack')
          ? 'rack'
          : 'equipment',
  }
}

beforeEach(() => onClose.mockReset())

describe('leaving a rack page', () => {
  it('goes back one page at a time on Android Back, and closes from the first', () => {
    const back = mockAndroidBack()
    const press = () => act(() => void back.press())
    try {
      const view = openSheet()
      view.openRack()
      view.press('profile-weights-rack-adjustable')
      press()
      expect(view.page()).toBe('rack')
      press()
      expect(view.page()).toBe('equipment')
      expect(onClose).not.toHaveBeenCalled()
      press()
      expect(onClose).toHaveBeenCalledTimes(1)
    } finally {
      back.restore()
    }
  })

  afterEach(() => {
    screen.unmount()
    jest.restoreAllMocks()
    jest.useRealTimers()
  })

  it('stays open when it is swiped down on a rack page, and closes on the first', () => {
    jest.useFakeTimers()
    jest.replaceProperty(Platform, 'OS', 'web')
    const view = openSheet(webConfig)
    const finger = dragSheet(view, 'profile-equipment-sheet')
    const swipe = () => {
      finger.drag(500)
      finger.release()
    }
    view.openRack()
    swipe()
    expect(onClose).not.toHaveBeenCalled()
    expect(view.page()).toBe('rack')
    view.press('profile-weights-back')
    swipe()
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  describe('on the web', () => {
    type KeyListener = (event: Record<string, unknown>) => void
    const keydown = new Set<KeyListener>()
    const escape = () => {
      const event = { key: 'Escape', preventDefault: jest.fn(), stopPropagation: jest.fn() }
      act(() => [...keydown].forEach((listener) => listener(event)))
    }
    // This renderer has no page. Any view stands in for the dialog's element.
    const stubs = {
      HTMLElement: class {
        static [Symbol.hasInstance] = () => true
      },
      document: {
        activeElement: null,
        contains: () => false,
        addEventListener: (_type: string, listener: KeyListener) => keydown.add(listener),
        removeEventListener: (_type: string, listener: KeyListener) => keydown.delete(listener),
      },
    }
    const prototype = (View as unknown as { prototype: Record<string, unknown> }).prototype
    beforeEach(() => {
      jest.useFakeTimers()
      jest.replaceProperty(Platform, 'OS', 'web')
      Object.assign(globalThis, stubs)
      Object.assign(prototype, { contains: () => true, querySelectorAll: () => [] })
    })
    afterEach(() => {
      screen.unmount()
      for (const name of Object.keys(stubs)) Reflect.deleteProperty(globalThis, name)
      for (const name of ['contains', 'querySelectorAll']) Reflect.deleteProperty(prototype, name)
      jest.restoreAllMocks()
      jest.useRealTimers()
    })

    it('leaves the keyboard on Other weight after Add, and where it is after a wrong weight', () => {
      const view = openSheet(webConfig)
      view.openRack()
      const type = (text: string) => {
        view.press('profile-weights-rack-other')
        fireEvent.changeText(view.getByTestId('profile-weights-rack-other-field'), text)
        mockFocusOn.mockReset()
        view.press('profile-weights-rack-other-add')
      }
      type('12')
      expect(mockFocusOn.mock.calls).toEqual([['profile-weights-rack-other']])
      type('22.3')
      fireEvent.changeText(view.getByTestId('profile-weights-rack-other-field'), '')
      view.press('profile-weights-rack-25')
      expect(view.getByTestId('profile-weights-rack-other')).toBeTruthy()
      expect(mockFocusOn).not.toHaveBeenCalled()
    })

    it.each([
      ['Escape', () => escape()],
      [
        // This renderer doesn't draw Tamagui's overlay, which hides the sheet by itself if it may
        'a tap outside',
        (view: ReturnType<typeof openSheet>) =>
          act(() => {
            expect(view.UNSAFE_getByType(Sheet).props.dismissOnOverlayPress).toBe(false)
            const [overlay] = view.UNSAFE_getAllByProps({
              testID: 'profile-equipment-sheet-overlay',
            })
            overlay.props.onPress()
          }),
      ],
    ])('goes back one page at a time on %s, and closes from the first', (_way, leave) => {
      const view = openSheet(webConfig)
      view.openRack()
      view.press('profile-weights-rack-adjustable')
      leave(view)
      expect(view.page()).toBe('rack')
      leave(view)
      expect(view.page()).toBe('equipment')
      expect(onClose).not.toHaveBeenCalled()
      leave(view)
      expect(onClose).toHaveBeenCalledTimes(1)
    })
  })
})

describe('a finger on a phone', () => {
  /** Where a finger is on the page, and in the weight it came down on. */
  const touch = (id: string, pageX: number, pageY = 500) => ({
    identifier: id,
    pageX,
    pageY,
    locationX: 30,
    locationY: 30,
  })
  type Touch = ReturnType<typeof touch>
  const event = (touches: Touch[], changed: Touch, timestamp: number) => ({
    nativeEvent: { ...changed, touches, changedTouches: [changed], timestamp },
  })

  it('takes the weights from the one it came down on, while the sheet is still rising', () => {
    const view = openSheet()
    view.openRack()
    const shelves = view.getByTestId('profile-weights-rack-shelves')
    const owned = () =>
      view
        .getAllByRole('checkbox', { checked: true })
        .map(({ props }) => props.accessibilityLabel as string)
    const first = touch('1', 300)
    // The page says nothing about where the rack is, and nothing asks it to
    fireEvent(view.getByTestId('profile-weights-rack-35'), 'touchStart', event([first], first, 1))
    const to = touch('1', 430)
    const move = event([to], to, 2)
    expect(shelves.props.onMoveShouldSetResponderCapture(move)).toBe(true)
    act(() => {
      shelves.props.onResponderGrant(move)
      shelves.props.onResponderMove(move)
    })
    const reached = ['35 pounds, pair', '40 pounds, pair', '45 pounds, pair']
    const onRack = owned()
    expect(onRack.slice(0, 2)).toEqual(reached.slice(0, 2))
    // A second finger far away takes nothing
    const other = touch('2', 20, 100)
    act(() => shelves.props.onResponderMove(event([to, other], other, 3)))
    expect(owned()).toEqual(onRack)
    act(() => shelves.props.onTouchEnd(event([other], to, 4)))
    act(() => shelves.props.onResponderMove(event([other], other, 5)))
    expect(owned()).toEqual(onRack)
  })
})
