import React from 'react'
import { Dimensions, Keyboard, Platform, StyleSheet, TextInput } from 'react-native'
import { act, fireEvent, render } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../../tamagui.config'
import { SystemSheet } from '../SystemSheet'

let mockBottomInset = 34

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: mockBottomInset, left: 0, right: 0 }),
}))

jest.mock('../../../hooks/useReducedMotion', () => ({
  useReducedMotion: () => true,
}))

jest.setTimeout(20000)

const Providers = ({ children }: { children: React.ReactNode }) => (
  <TamaguiProvider config={config}>{children}</TamaguiProvider>
)

const SCREEN = 900
/** React Native leaves the navigation bar out of `height`. `screenY` is the keyboard's top edge. */
const shown = (height: number, bar = mockBottomInset) => ({
  endCoordinates: { height, screenY: SCREEN - height - bar, screenX: 0, width: 400 },
})

type Listener = (event?: unknown) => void

function captureKeyboard() {
  const listeners: Record<string, Listener[]> = {}
  jest.spyOn(Keyboard, 'addListener').mockImplementation(((name: string, cb: Listener) => {
    ;(listeners[name] ??= []).push(cb)
    return {
      remove: () => {
        listeners[name] = (listeners[name] ?? []).filter((l) => l !== cb)
      },
    }
  }) as never)
  return (name: string, event?: unknown) => (listeners[name] ?? []).forEach((cb) => cb(event))
}

function renderSheet(revealFocusedInput: boolean) {
  return render(
    <SystemSheet
      open
      onOpenChange={jest.fn()}
      sport="basketball"
      scheme="chalkboard"
      title="Report a bug"
      revealFocusedInput={revealFocusedInput}
      testID="sheet"
    >
      <TextInput testID="feedback-note" multiline />
    </SystemSheet>,
    { wrapper: Providers }
  )
}

describe('SystemSheet focused-field reveal', () => {
  const originalOS = Platform.OS
  const originalWindow = Dimensions.get('window')
  const screen = Dimensions.get('screen')

  function resizePane(height: number) {
    act(() =>
      Dimensions.set({
        window: { ...originalWindow, height },
        screen: { ...screen, height: SCREEN },
      })
    )
  }

  beforeEach(() => resizePane(450))

  afterEach(() => {
    Object.defineProperty(Platform, 'OS', {
      configurable: true,
      value: originalOS,
    })
    act(() => Dimensions.set({ window: originalWindow, screen }))
    mockBottomInset = 34
    jest.restoreAllMocks()
    jest.useRealTimers()
  })

  function setOS(os: typeof Platform.OS) {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: os })
  }

  it('leaves the keyboard outside the Android scroll area until it hides', () => {
    setOS('android')
    const emit = captureKeyboard()
    const { getByTestId } = renderSheet(true)
    const margin = () =>
      StyleSheet.flatten(getByTestId('sheet-scroll').props.style)?.marginBottom ?? 0
    expect(margin()).toBe(0)
    act(() => emit('keyboardDidShow', shown(280)))
    expect(margin()).toBe(314)
    act(() => emit('keyboardDidShow', shown(200)))
    expect(margin()).toBe(234)
    act(() => emit('keyboardDidHide'))
    expect(margin()).toBe(0)
  })

  it('adds a tall navigation inset to the keyboard height', () => {
    setOS('android')
    const emit = captureKeyboard()
    mockBottomInset = 72
    resizePane(900)
    const { getByTestId } = renderSheet(true)
    act(() => emit('keyboardDidShow', shown(228)))
    expect(StyleSheet.flatten(getByTestId('sheet-scroll').props.style).marginBottom).toBe(312)
  })

  // The pane and the safe area reach JS as separate events, in either order.
  it.each([
    ['pane first', false],
    ['inset first', false],
    ['pane first', true],
    ['inset first', true],
  ] as const)(
    'picks up the navigation bar when an upper pane becomes full screen (%s, keyboard open: %s)',
    (order, keyboardOpen) => {
      setOS('android')
      const emit = captureKeyboard()
      mockBottomInset = 0
      const { getByTestId } = renderSheet(true)
      const layout = (height: number) =>
        fireEvent(getByTestId('sheet-overlay'), 'layout', { nativeEvent: { layout: { height } } })
      const show = () => act(() => emit('keyboardDidShow', shown(252)))
      const margin = () => StyleSheet.flatten(getByTestId('sheet-scroll').props.style).marginBottom
      layout(450)
      if (keyboardOpen) {
        show()
        expect(margin()).toBe(252)
      }
      if (order === 'inset first') {
        mockBottomInset = 48
        layout(451)
      }
      resizePane(900)
      layout(900)
      if (order === 'pane first') {
        mockBottomInset = 48
        layout(899)
        layout(900)
      }
      if (!keyboardOpen) show()
      expect(margin()).toBe(312)
    }
  )

  it('uses the overlap in a lower split-screen pane and discounts any portal resize', () => {
    setOS('android')
    const emit = captureKeyboard()
    const { getByTestId } = renderSheet(true)
    const layout = (height: number) =>
      fireEvent(getByTestId('sheet-overlay'), 'layout', {
        nativeEvent: { layout: { height } },
      })
    const margin = () =>
      StyleSheet.flatten(getByTestId('sheet-scroll').props.style)?.marginBottom ?? 0

    // The pane starts at y=450 and ends at y=900. The keyboard covers its bottom 300.
    layout(450)
    act(() => emit('keyboardDidShow', shown(266)))
    expect(margin()).toBe(300)
    layout(350)
    expect(margin()).toBe(200)
    layout(150)
    expect(margin()).toBe(0)
    act(() => emit('keyboardDidHide'))
    layout(450)
    expect(margin()).toBe(0)
  })

  it('keeps the resting height when Android resizes the portal before keyboardDidShow', () => {
    setOS('android')
    const emit = captureKeyboard()
    const { getByTestId } = renderSheet(true)
    const layout = (height: number) =>
      fireEvent(getByTestId('sheet-overlay'), 'layout', {
        nativeEvent: { layout: { height } },
      })
    layout(450)
    layout(150)
    act(() => emit('keyboardDidShow', shown(266)))
    const style = StyleSheet.flatten(getByTestId('sheet-scroll').props.style)
    expect(style?.marginBottom ?? 0).toBe(0)
  })

  it.each([
    [150, 0],
    [350, 200],
  ])('ignores a second tap while Gboard opens with %i dp left', (height, expected) => {
    setOS('android')
    const emit = captureKeyboard()
    const { getByTestId } = renderSheet(true)
    const layout = (height: number) =>
      fireEvent(getByTestId('sheet-overlay'), 'layout', {
        nativeEvent: { layout: { height } },
      })
    layout(450)
    fireEvent(getByTestId('feedback-note'), 'touchStart', { nativeEvent: {} })
    fireEvent(getByTestId('feedback-note'), 'focus', { nativeEvent: {} })
    layout(height)
    fireEvent(getByTestId('sheet-scroll'), 'touchStart', { nativeEvent: {} })
    act(() => emit('keyboardDidShow', shown(266)))
    const style = StyleSheet.flatten(getByTestId('sheet-scroll').props.style)
    expect(style?.marginBottom ?? 0).toBe(expected)
  })

  it.each([
    ['focus', 'resize first', 450, 300],
    ['focus', 'resize first', 150, 0],
    ['focus', 'resize first', 350, 200],
    ['focus', 'show first', 350, 200],
    ['touchStart', 'resize first', 350, 200],
    ['touchStart', 'show first', 150, 0],
  ] as const)(
    'remeasures a smaller pane on %s (%s, %i dp remaining)',
    (event, order, height, expected) => {
      setOS('android')
      const emit = captureKeyboard()
      const { getByTestId } = renderSheet(true)
      const layout = (height: number) =>
        fireEvent(getByTestId('sheet-overlay'), 'layout', { nativeEvent: { layout: { height } } })
      const margin = () =>
        StyleSheet.flatten(getByTestId('sheet-scroll').props.style)?.marginBottom ?? 0

      // Resize the pane before editing. Only the later resize is due to the IME.
      resizePane(750)
      layout(750)
      if (event === 'touchStart') {
        // Back hides Gboard but leaves Android's input focused.
        fireEvent(getByTestId('feedback-note'), 'focus', { nativeEvent: {} })
        act(() => emit('keyboardDidShow', shown(266)))
        act(() => emit('keyboardDidHide'))
      }
      resizePane(450)
      layout(450)
      fireEvent(getByTestId('feedback-note'), event, { nativeEvent: {} })
      if (order === 'resize first') layout(height)
      act(() => emit('keyboardDidShow', shown(266)))
      if (order === 'show first') layout(height)
      expect(margin()).toBe(expected)
      fireEvent(getByTestId('feedback-note'), 'focus', { nativeEvent: {} })
      expect(margin()).toBe(expected)
      act(() => emit('keyboardDidHide'))
      expect(margin()).toBe(0)
    }
  )

  it.each([
    ['ios', true],
    ['android', false],
  ] as const)('preserves the existing %s sheet with opt-in %s', (os, optIn) => {
    setOS(os)
    const emit = captureKeyboard()
    const metrics = jest.spyOn(Keyboard, 'metrics')
    const { getByTestId } = renderSheet(optIn)
    expect(metrics).not.toHaveBeenCalled()
    act(() => emit('keyboardDidShow', shown(250)))
    const style = StyleSheet.flatten(getByTestId('sheet-scroll').props.style)
    expect(style?.marginBottom ?? 0).toBe(0)
  })
})
