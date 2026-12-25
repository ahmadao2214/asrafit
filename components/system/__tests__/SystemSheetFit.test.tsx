import React from 'react'
import { Dimensions, Keyboard, Platform } from 'react-native'
import { act, fireEvent, render } from '@testing-library/react-native'
import { Sheet, TamaguiProvider, Text } from 'tamagui'
import config from '../../../tamagui.config'
import { SystemSheet } from '../SystemSheet'

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
}))
jest.mock('../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }))

const layout = (height: number) => ({ nativeEvent: { layout: { height, width: 390, x: 0, y: 0 } } })

describe('SystemSheet that fits its content', () => {
  const window = Dimensions.get('window')
  const screen = Dimensions.get('screen')
  beforeEach(() => act(() => Dimensions.set({ window: { ...window, height: 1000 }, screen })))
  afterEach(() => {
    act(() => Dimensions.set({ window, screen }))
    jest.restoreAllMocks()
  })

  function open(fitContentUpTo: number) {
    const view = render(
      <TamaguiProvider config={config}>
        <SystemSheet
          open
          onOpenChange={jest.fn()}
          sport="basketball"
          scheme="chalkboard"
          title="Save your plan"
          snapPoints={[45]}
          keyboardSnapPoints={[88]}
          fitContentUpTo={fitContentUpTo}
          testID="sheet"
        >
          <Text>Continue with Google</Text>
        </SystemSheet>
      </TamaguiProvider>
    )
    const measure = (header: number, content: number) => {
      fireEvent(view.getByTestId('sheet-title'), 'layout', layout(header))
      fireEvent(view.getByTestId('sheet-content'), 'layout', layout(content))
    }
    const height = () => view.UNSAFE_getByType(Sheet).props.snapPoints
    const mode = () => view.UNSAFE_getByType(Sheet).props.snapPointsMode
    return { ...view, measure, height, mode }
  }

  it('is as tall as its header and content, up to its limit', () => {
    const { measure, height, mode } = open(92)
    // In percent, a change of height puts the sheet below the screen (see SystemSheet).
    expect(mode()).toBe('constant')
    expect(height()).toEqual([450])
    // 9 above the header, on a screen 1000 tall.
    measure(66, 225)
    expect(height()).toEqual([300])
    measure(66, 325)
    expect(height()).toEqual([400])
    measure(66, 2000)
    expect(height()).toEqual([920])
  })

  // A short sheet sits behind the iPhone's keyboard, so it can't wait for it to finish opening.
  it('rises as soon as the iPhone announces its keyboard', () => {
    jest.replaceProperty(Platform, 'OS', 'ios')
    const listeners: Record<string, () => void> = {}
    jest.spyOn(Keyboard, 'addListener').mockImplementation(((name: string, cb: () => void) => {
      listeners[name] = cb
      return { remove: jest.fn() }
    }) as never)
    const { measure, height } = open(92)
    measure(66, 225)
    act(() => listeners.keyboardWillShow())
    expect(height()).toEqual([880])
    act(() => listeners.keyboardWillHide())
    expect(height()).toEqual([300])
  })
})
