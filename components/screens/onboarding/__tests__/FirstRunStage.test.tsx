import React from 'react'
import { StyleSheet, Text, View, type ViewStyle } from 'react-native'
import { act, render, screen } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../../../tamagui.config'
import { FirstRunShell, type FirstRunShellProps } from '../FirstRunShell'
import { ClearFirstRunStage, FirstRunStageProvider } from '../FirstRunStage'

// The page in front runs its focus effect; a page behind doesn't.
const mockFront = { current: 'a' }
const mockPage = require('react').createContext('a')
jest.mock('expo-router', () => ({
  useFocusEffect: (effect: () => void) => {
    const { useContext, useEffect } = jest.requireActual('react')
    const focused = useContext(mockPage) === mockFront.current
    useEffect(() => (focused ? effect() : undefined), [effect, focused])
  },
}))
jest.mock('react-native-reanimated', () => jest.requireActual('../../../../jest/reanimatedMock'))
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
}))
jest.mock('../../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }))

const base: Omit<FirstRunShellProps, 'step' | 'title' | 'children'> = {
  sport: 'basketball',
  scheme: 'chalkboard',
  primaryLabel: 'Continue',
}
const Page = ({ name, ...props }: { name: string } & Partial<FirstRunShellProps>) => (
  <mockPage.Provider value={name}>
    <FirstRunShell {...base} step={1} title={name} testID={name} {...props}>
      <Text>{name}</Text>
    </FirstRunShell>
  </mockPage.Provider>
)
function App({ children }: { children: React.ReactNode }) {
  return (
    <TamaguiProvider config={config}>
      <FirstRunStageProvider>{children}</FirstRunStageProvider>
    </TamaguiProvider>
  )
}

const step = () => screen.getByTestId('first-run-step').props.children
const height = (node: { props: { style?: unknown } }) =>
  (StyleSheet.flatten(node.props.style as ViewStyle) as ViewStyle).height

describe('the First Run stage', () => {
  beforeEach(() => {
    mockFront.current = 'a'
  })

  it('keeps one court up while the pages change under it', () => {
    const { rerender } = render(
      <App>
        <Page name="a" step={2} />
      </App>
    )
    expect(step()).toBe('2/6')
    const board = screen.getAllByTestId('first-run-board')
    expect(board).toHaveLength(1)

    mockFront.current = 'b'
    rerender(
      <App>
        <Page name="a" step={2} />
        <Page name="b" step={3} />
      </App>
    )
    // Two pages mounted, still one court, and it is the same one.
    expect(screen.getByTestId('a')).toBeTruthy()
    expect(screen.getAllByTestId('first-run-board')).toHaveLength(1)
    expect(screen.getAllByTestId('first-run-progress')).toHaveLength(1)
    expect(step()).toBe('3/6')
  })

  it('folds the court away while a field is edited, and hides it from screen readers', () => {
    const { rerender } = render(
      <App>
        <Page name="a" />
      </App>
    )
    expect(screen.getByTestId('first-run-board')).toBeTruthy()
    rerender(
      <App>
        <Page name="a" collapsed />
      </App>
    )
    expect(screen.queryByTestId('first-run-board')).toBeNull()
    expect(screen.getByTestId('first-run-board', { includeHiddenElements: true })).toBeTruthy()
    // The scorebug stays.
    expect(step()).toBe('1/6')
  })

  it('leaves the opening screen without a stage', async () => {
    mockFront.current = 'opening'
    render(
      <App>
        <mockPage.Provider value="opening">
          <View testID="opening" />
          <ClearFirstRunStage />
        </mockPage.Provider>
      </App>
    )
    await act(async () => {})
    expect(screen.queryByTestId('first-run-stage')).toBeNull()
  })

  it('draws the court in place without a provider', () => {
    render(
      <TamaguiProvider config={config}>
        <Page name="a" step={4} />
      </TamaguiProvider>
    )
    expect(screen.getAllByTestId('first-run-board')).toHaveLength(1)
    expect(height(screen.getByTestId('first-run-board'))).toBeGreaterThan(100)
  })
})
