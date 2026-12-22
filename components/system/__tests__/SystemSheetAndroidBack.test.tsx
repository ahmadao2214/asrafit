import React from 'react'
import { BackHandler } from 'react-native'
import { render } from '@testing-library/react-native'
import { TamaguiProvider, Text } from 'tamagui'
import config from '../../../tamagui.config'
import { mockAndroidBack } from '../../../jest/androidBack'
import { SystemSheet } from '../SystemSheet'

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

describe('SystemSheet and Android Back', () => {
  beforeEach(() => onOpenChange.mockReset())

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
