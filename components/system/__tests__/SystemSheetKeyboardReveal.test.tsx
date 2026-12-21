import React from 'react'
import { Dimensions, Keyboard, Platform, StyleSheet } from 'react-native'
import { act, render } from '@testing-library/react-native'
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
    Object.defineProperty(Platform, 'OS', { configurable: true, value: originalOS })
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
    const { height } = Dimensions.get('window')
    const bars = Dimensions.get('screen').height - height
    expect(margin()).toBe(0)
    act(() => emit('keyboardDidShow', { endCoordinates: { screenY: height - 280 } }))
    expect(margin()).toBe(292 + bars)
    expect(StyleSheet.flatten(getByTestId('sheet-content').props.style).paddingBottom).toBe(16)
    act(() => emit('keyboardDidShow', { endCoordinates: { screenY: height } }))
    expect(margin()).toBe(0)
    act(() => emit('keyboardDidShow', { endCoordinates: { screenY: height - 200 } }))
    expect(margin()).toBe(212 + bars)
    act(() => emit('keyboardDidHide'))
    expect(margin()).toBe(0)
  })

  it.each([
    ['ios', true],
    ['android', false],
  ] as const)('preserves the existing %s sheet with opt-in %s', (os, optIn) => {
    setOS(os)
    const emit = captureKeyboard()
    const { getByTestId } = renderSheet(optIn)
    act(() => emit('keyboardDidShow', { endCoordinates: { screenY: 400 } }))
    const style = StyleSheet.flatten(getByTestId('sheet-scroll').props.style)
    expect(style?.marginBottom ?? 0).toBe(0)
  })
})
