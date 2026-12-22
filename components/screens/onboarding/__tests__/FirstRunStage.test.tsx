import React from 'react'
import { Dimensions, StyleSheet, Text, View, type ViewStyle } from 'react-native'
import { act, render, screen, within } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../../../tamagui.config'
import { stageLayout } from '../../../../lib/firstRunStage'
import { FirstRunShell, type FirstRunShellProps } from '../FirstRunShell'
import { TextScalePreview } from '../../../system'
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

  it('gives the scorebug a taller bar at large text, and the page starts below it', () => {
    const at = (scale: number) => {
      const view = render(
        <TextScalePreview scale={scale}>
          <App>
            <Page name="a" />
          </App>
        </TextScalePreview>
      )
      const text = StyleSheet.flatten(
        screen.getByTestId('first-run-progress-val-sport').props.style
      )
      const label = StyleSheet.flatten(screen.getByText('SPORT').props.style)
      const cap = screen.getByTestId('first-run-progress-val-sport').props.maxFontSizeMultiplier
      const bar = height(screen.getByTestId('first-run-progress')) as number
      const sizes = {
        bar,
        lines: text.lineHeight + label.lineHeight,
        cap,
        clear: height(screen.getByTestId('a-stage-room')) as number,
      }
      view.unmount()
      return sizes
    }
    const standard = at(1)
    const large = at(1.5)
    expect(standard.bar).toBe(44)
    expect(large.lines).toBeGreaterThan(standard.lines)
    // Room for both lines, the 3pt marker and the border, at any size.
    for (const { bar, lines } of [standard, large, at(3)])
      expect(bar - lines).toBeGreaterThanOrEqual(11)
    expect(large.cap).toBe(1.25)
    // The page starts where the taller bar and its court end.
    const { width, height: tall } = Dimensions.get('window')
    for (const [sizes, fontScale] of [
      [standard, 1],
      [large, 1.5],
    ] as const) {
      const { court, total } = stageLayout({ width, height: tall, fontScale }, 1)
      expect(sizes.clear).toBe(44 + total)
      expect(sizes.clear).toBe(44 + 12 + sizes.bar + 8 + court + 8)
    }
  })

  it('puts the answers on two rows on a phone too narrow for one at large text', () => {
    const windowModule = require('react-native/Libraries/Utilities/useWindowDimensions')
    const spy = jest
      .spyOn(windowModule, 'default')
      .mockReturnValue({ width: 360, height: 640, scale: 2, fontScale: 1 })
    const draw = (scale: number) =>
      render(
        <TextScalePreview scale={scale}>
          <App>
            <Page name="a" />
          </App>
        </TextScalePreview>
      )
    try {
      const standard = draw(1)
      expect(screen.queryByTestId('first-run-progress-row-2')).toBeNull()
      expect(height(screen.getByTestId('first-run-progress'))).toBe(44)
      standard.unmount()

      draw(1.5)
      const second = within(screen.getByTestId('first-run-progress-row-2'))
      for (const cell of ['days', 'gear', 'age'])
        expect(second.getByTestId(`first-run-progress-val-${cell}`)).toBeTruthy()
      expect(second.queryByTestId('first-run-progress-val-sport')).toBeNull()
      // Both rows' lines, each with its room.
      expect(height(screen.getByTestId('first-run-progress'))).toBe(102)
    } finally {
      spy.mockRestore()
    }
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
