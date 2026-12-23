import React from 'react'
import { fireEvent, render } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../tamagui.config'

jest.mock('expo-router', () => {
  const { createElement } = jest.requireActual('react')
  const { Text } = jest.requireActual('react-native')
  const Stack = () => createElement(Text, null, 'first run screens')
  Stack.Screen = () => null
  return { Stack, Redirect: () => null, useRouter: () => ({ replace: jest.fn() }) }
})
jest.mock('expo-status-bar', () => ({ StatusBar: () => null }))
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
}))
jest.mock('../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }))
jest.mock('../../hooks/useSportScheme', () => ({ useSportScheme: () => 'whiteboard' }))
const mockReport = jest.fn()
jest.mock('../../lib/sentry', () => ({
  captureBoundaryError: (...args: unknown[]) => mockReport(...args),
}))
let mockProgramFails = false
jest.mock('../../hooks/useFirstRunEntryGuard', () => ({
  useFirstRunEntryGuard: () => {
    if (mockProgramFails) throw new Error('Server Error')
    return 'stay'
  },
}))

// eslint-disable-next-line import/first
import FirstRunLayout from '../(first-run)/_layout'

// An account that finished the intake and is here to rebuild its plan has its program read
it('shows the First Run’s own error when the program can’t be read, and recovers', () => {
  jest.spyOn(console, 'error').mockImplementation(() => {})
  mockProgramFails = true
  const view = render(
    <TamaguiProvider config={config}>
      <FirstRunLayout />
    </TamaguiProvider>
  )
  expect(view.getByText('Something went wrong')).toBeTruthy()
  expect(mockReport).toHaveBeenCalledWith(
    expect.any(Error),
    expect.objectContaining({ boundary: 'first-run' })
  )
  mockProgramFails = false
  fireEvent.press(view.getByText('Try again'))
  expect(view.getByText('first run screens')).toBeTruthy()
  jest.restoreAllMocks()
})
