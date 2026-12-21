import React from 'react'
import { Keyboard, Platform, StyleSheet } from 'react-native'
import { act, fireEvent, render } from '@testing-library/react-native'
import { TamaguiProvider, Text } from 'tamagui'
import config from '../../../tamagui.config'
import { SystemSheet } from '../SystemSheet'

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
}))

jest.mock('../../../hooks/useReducedMotion', () => ({
  useReducedMotion: () => true,
}))

jest.setTimeout(20000)

const Providers = ({ children }: { children: React.ReactNode }) => (
  <TamaguiProvider config={config}>{children}</TamaguiProvider>
)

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
      <Text>Feedback</Text>
    </SystemSheet>,
    { wrapper: Providers }
  )
}

describe('SystemSheet focused-field reveal', () => {
  const originalOS = Platform.OS

  afterEach(() => {
    Object.defineProperty(Platform, 'OS', {
      configurable: true,
      value: originalOS,
    })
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
    act(() => emit('keyboardDidShow', { endCoordinates: { height: 280 } }))
    expect(margin()).toBe(326)
    expect(StyleSheet.flatten(getByTestId('sheet-content').props.style).paddingBottom).toBe(16)
    act(() => emit('keyboardDidShow', { endCoordinates: { height: 200 } }))
    expect(margin()).toBe(246)
    act(() => emit('keyboardDidHide'))
    expect(margin()).toBe(0)
  })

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
    act(() =>
      emit('keyboardDidShow', {
        endCoordinates: { screenY: 600, height: 266 },
      })
    )
    expect(margin()).toBe(312)
    layout(350)
    expect(margin()).toBe(212)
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
    act(() => emit('keyboardDidShow', { endCoordinates: { screenY: 600, height: 266 } }))
    const style = StyleSheet.flatten(getByTestId('sheet-scroll').props.style)
    expect(style?.marginBottom ?? 0).toBe(0)
  })

  it.each([
    ['ios', true],
    ['android', false],
  ] as const)('preserves the existing %s sheet with opt-in %s', (os, optIn) => {
    setOS(os)
    const emit = captureKeyboard()
    const { getByTestId } = renderSheet(optIn)
    act(() =>
      emit('keyboardDidShow', {
        endCoordinates: { screenY: 400, height: 250 },
      })
    )
    const style = StyleSheet.flatten(getByTestId('sheet-scroll').props.style)
    expect(style?.marginBottom ?? 0).toBe(0)
  })
})
