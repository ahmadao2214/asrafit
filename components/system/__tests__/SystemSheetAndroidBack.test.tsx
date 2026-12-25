import React from 'react'
import { BackHandler } from 'react-native'
import { render } from '@testing-library/react-native'
import { TamaguiProvider, Text } from 'tamagui'
import config from '../../../tamagui.config'
import { mockAndroidBack } from '../../../jest/androidBack'
import { useAndroidBack } from '../../../hooks/useAndroidBack'
import { SystemSheet } from '../SystemSheet'

let mockFocused = true
jest.mock('expo-router', () => ({ useIsFocused: () => mockFocused }))

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
}))
jest.mock('../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }))

const onOpenChange = jest.fn()
const sheet = (open: boolean) => (
  <TamaguiProvider config={config}>
    <SystemSheet open={open} onOpenChange={onOpenChange} sport="basketball" scheme="chalkboard">
      <Text>Goblet Squat</Text>
    </SystemSheet>
  </TamaguiProvider>
)

const leave = jest.fn()
function Screen({ open }: { open: boolean }) {
  useAndroidBack(leave)
  return sheet(open)
}

describe('SystemSheet and Android Back', () => {
  beforeEach(() => {
    mockFocused = true
    onOpenChange.mockReset()
    leave.mockReset()
  })

  it('asks to close while open, and lets Back through once closed', () => {
    const back = mockAndroidBack()
    try {
      const { rerender } = render(sheet(true))
      expect(back.press()).toBe(true)
      expect(onOpenChange.mock.calls).toEqual([[false]])

      rerender(sheet(false))
      expect(back.press()).toBe(false)
      expect(onOpenChange).toHaveBeenCalledTimes(1)
    } finally {
      back.restore()
    }
  })

  it('does what the sheet says instead of closing, while it says so', () => {
    const back = mockAndroidBack()
    const onBack = jest.fn()
    const step = (goesBack: boolean) => (
      <TamaguiProvider config={config}>
        <SystemSheet
          open
          onOpenChange={onOpenChange}
          onBack={goesBack ? onBack : undefined}
          sport="basketball"
          scheme="chalkboard"
        >
          <Text>What's your email?</Text>
        </SystemSheet>
      </TamaguiProvider>
    )
    try {
      const { rerender } = render(step(true))
      expect(back.press()).toBe(true)
      expect([onBack.mock.calls.length, onOpenChange.mock.calls.length]).toEqual([1, 0])
      rerender(step(false))
      expect(back.press()).toBe(true)
      expect([onBack.mock.calls.length, onOpenChange.mock.calls.length]).toEqual([1, 1])
    } finally {
      back.restore()
    }
  })

  // A deep link can change the screen under a sheet, and the new screen listens last
  it('closes before the screen is left, also when the screen gains focus under it', () => {
    const back = mockAndroidBack()
    try {
      const { rerender } = render(<Screen open />)
      mockFocused = false
      rerender(<Screen open />)
      expect(back.press()).toBe(true)
      mockFocused = true
      rerender(<Screen open />)
      expect(back.press()).toBe(true)
      expect(onOpenChange).toHaveBeenCalledTimes(2)
      expect(leave).not.toHaveBeenCalled()

      rerender(<Screen open={false} />)
      expect(back.press()).toBe(true)
      expect(leave).toHaveBeenCalledTimes(1)
    } finally {
      back.restore()
    }
  })

  // A sheet that is saving ignores the request; the screen must not go back under it
  it('keeps Back from the screen when the sheet stays open', () => {
    const back = mockAndroidBack()
    try {
      render(<Screen open />)
      expect([back.press(), back.press()]).toEqual([true, true])
      expect(leave).not.toHaveBeenCalled()
    } finally {
      back.restore()
    }
  })

  // On the web, asking for a Back listener logs an error
  it('asks for no listener off Android', () => {
    const listener = jest.spyOn(BackHandler, 'addEventListener')
    try {
      render(sheet(true))
      expect(listener).not.toHaveBeenCalled()
    } finally {
      listener.mockRestore()
    }
  })
})
