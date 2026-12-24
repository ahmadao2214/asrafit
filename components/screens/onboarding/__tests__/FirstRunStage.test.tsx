import React from 'react'
import { StyleSheet, Text } from 'react-native'
import { fireEvent, render, screen, within } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../../../tamagui.config'
import { TextScalePreview } from '../../../system'
import { FirstRunShell, type FirstRunShellProps } from '../FirstRunShell'
import { FirstRunStageProvider } from '../FirstRunStage'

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
jest.mock('../../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => false }))
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
}))

const Page = ({ name = 'a', ...props }: { name?: string } & Partial<FirstRunShellProps>) => (
  <mockPage.Provider value={name}>
    <FirstRunShell
      sport="basketball"
      scheme="chalkboard"
      primaryLabel="Continue"
      step="sport"
      title={name}
      testID={name}
      {...props}
    >
      <Text>{name}</Text>
    </FirstRunShell>
  </mockPage.Provider>
)
const wrapper = ({ children }: { children: React.ReactNode }) => (
  <TamaguiProvider config={config}>
    <FirstRunStageProvider>{children}</FirstRunStageProvider>
  </TamaguiProvider>
)
const answers = {
  seasonStart: '2027-03-16',
  trainingDays: [1, 3, 5],
  equipmentPreset: 'gym',
  now: new Date(2026, 11, 22, 9),
} as const

beforeEach(() => {
  jest.clearAllMocks()
  mockFront.current = 'a'
})

it('keeps one stage up while the pages change under it', () => {
  const { rerender } = render(<Page step="season" />, { wrapper })
  mockFront.current = 'b'
  rerender(
    <>
      <Page step="season" />
      <Page name="b" step="days" />
    </>
  )
  expect(screen.getByTestId('a')).toBeTruthy()
  expect(screen.getAllByTestId('first-run-progress')).toHaveLength(1)
  expect(screen.getByTestId('first-run-step')).toHaveTextContent('3/6')
})

describe('the scorebug', () => {
  it('goes back from the step tile', () => {
    const onBack = jest.fn()
    render(<Page step="season" onBack={onBack} />, { wrapper })
    fireEvent.press(screen.getByText('2/6'))
    expect(onBack).toHaveBeenCalledTimes(1)
  })

  it('keeps every cell its width, whatever the sport and answers', () => {
    const cells = ['sport', 'season', 'days', 'equipment', 'about']
    const widths = () =>
      cells.map(
        (key) =>
          StyleSheet.flatten(
            screen.getByTestId(`first-run-progress-cell-${key}`, { includeHiddenElements: true })
              .props.style
          ).width
      )
    const { rerender } = render(<Page step="sport" sport="golf" />, { wrapper })
    const before = widths()
    expect(before.reduce((sum, width) => sum + parseFloat(width), 0)).toBeCloseTo(100)
    rerender(<Page step="sport" sport="volleyball" scorebug={{ ...answers, ageGroup: '18-35' }} />)
    expect(widths()).toEqual(before)
  })

  it('opens each answered question from its cell, and no other', () => {
    const onOpenQuestion = jest.fn()
    render(<Page step="season" scorebug={{ ...answers, onOpenQuestion }} />, { wrapper })
    const bar = within(screen.getByTestId('first-run-progress'))
    // Not the question in front, nor the one with no answer yet.
    expect(bar.getAllByRole('button').map(({ props }) => props.accessibilityLabel)).toEqual([
      expect.stringMatching(/^Back\. /),
      'Sport, Basketball. Edit',
      'Training days, 3 a week. Edit',
      'Equipment, Full gym. Edit',
    ])
    fireEvent.press(bar.getByLabelText('Equipment, Full gym. Edit'))
    expect(onOpenQuestion).toHaveBeenCalledWith('equipment')
  })

  it('puts the position under the sport once it is asked, and counts its step', () => {
    const onOpenQuestion = jest.fn()
    const soccer = { ...answers, asksPosition: true, onOpenQuestion }
    const bar = () => within(screen.getByTestId('first-run-progress'))
    const cell = () =>
      screen.getByTestId('first-run-progress-cell-sport', { includeHiddenElements: true })
    const { rerender } = render(<Page step="position" sport="soccer" scorebug={soccer} />, {
      wrapper,
    })
    expect(screen.getByTestId('first-run-step')).toHaveTextContent('2/7')
    expect(cell()).toHaveTextContent('SOCCER—')

    const striker = { ...soccer, position: 'striker' }
    rerender(<Page step="season" sport="soccer" scorebug={striker} />)
    expect(screen.getByTestId('first-run-step')).toHaveTextContent('3/7')
    expect(cell()).toHaveTextContent('SOCCERSTRIKER')
    fireEvent.press(bar().getByLabelText('Sport, Soccer, Striker. Edit'))
    expect(onOpenQuestion).toHaveBeenLastCalledWith('position')

    // "Not sure yet" reads as the sport, and its cell still opens the position
    rerender(<Page step="season" sport="soccer" scorebug={{ ...soccer, position: null }} />)
    expect(cell()).toHaveTextContent('SPORTSOCCER')
    fireEvent.press(bar().getByLabelText('Sport, Soccer. Edit'))
    expect(onOpenQuestion).toHaveBeenLastCalledWith('position')

    // Back on the sport, the sport is the answer
    rerender(<Page step="sport" sport="soccer" scorebug={striker} />)
    expect(cell()).toHaveTextContent('SPORTSOCCER')
  })

  it.each([
    [1, answers.seasonStart, 'First game, in 12 weeks'],
    [1, '2026-12-23', 'First game, in 1 day'],
    [1, null, 'First game, No set season'],
    [1.5, undefined, 'First game, not answered'],
  ])(
    'says Back, then the whole bar, at %f×, with a first game on %s',
    (scale, seasonStart, season) => {
      render(
        <TextScalePreview scale={scale}>
          <Page step="season" scorebug={{ ...answers, seasonStart, ageGroup: '18-35' }} />
        </TextScalePreview>,
        { wrapper }
      )
      expect(screen.getByTestId('first-run-back').props.accessibilityLabel).toBe(
        `Back. Step 2 of 6. Sport, Basketball. ${season}. Training days, 3 a week. Equipment, Full gym. Age, 18 to 35.`
      )
    }
  )
})
