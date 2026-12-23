import React from 'react'
import { Text } from 'react-native'
import { fireEvent, render, screen, within } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../../../tamagui.config'
import { LOADING_LOOP_MS } from '../../../../lib/loadingMark'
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
const mockTiming = jest.fn()
const mockRepeat = jest.fn()
jest.mock('react-native-reanimated', () => {
  const settled = jest.requireActual('../../../../jest/reanimatedMock')
  return {
    __esModule: true,
    ...settled,
    withTiming: (to: number, timing?: { duration: number }) => {
      mockTiming(timing?.duration)
      return to
    },
    withRepeat: (to: number) => {
      mockRepeat()
      return to
    },
  }
})
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
}))
let mockReduced = false
jest.mock('../../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => mockReduced }))

const HIDDEN = { includeHiddenElements: true }
const Page = ({ name = 'a', ...props }: { name?: string } & Partial<FirstRunShellProps>) => (
  <mockPage.Provider value={name}>
    <FirstRunShell
      sport="basketball"
      scheme="chalkboard"
      primaryLabel="Continue"
      step={1}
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
  mockReduced = false
})

it('keeps one stage up while the pages change under it', () => {
  const { rerender } = render(<Page step={2} />, { wrapper })
  mockFront.current = 'b'
  rerender(
    <>
      <Page step={2} />
      <Page name="b" step={3} />
    </>
  )
  expect(screen.getByTestId('a')).toBeTruthy()
  expect(screen.getAllByTestId('first-run-progress')).toHaveLength(1)
  expect(screen.getByTestId('first-run-step')).toHaveTextContent('3/6')
})

describe('the scorebug', () => {
  it('opens each answered question from its cell, and no other', () => {
    const onOpenQuestion = jest.fn()
    render(<Page step={2} scorebug={{ ...answers, onOpenQuestion }} />, { wrapper })
    const bar = within(screen.getByTestId('first-run-progress'))
    // Not the question in front, nor the one with no answer yet.
    expect(bar.getAllByRole('button').map(({ props }) => props.accessibilityLabel)).toEqual([
      'Sport, Basketball. Edit',
      'Training days, 3 a week. Edit',
      'Equipment, Full gym. Edit',
    ])
    fireEvent.press(bar.getByLabelText('Equipment, Full gym. Edit'))
    expect(onOpenQuestion).toHaveBeenCalledWith('equipment')
  })

  it.each([
    [1, answers.seasonStart, 'First game, in 12 weeks'],
    [1, '2026-12-23', 'First game, in 1 day'],
    [1, null, 'First game, No set season'],
    [1.5, undefined, 'First game, not answered'],
  ])('reads as one summary at %f×, with a first game on %s', (scale, seasonStart, season) => {
    render(
      <TextScalePreview scale={scale}>
        <Page step={2} scorebug={{ ...answers, seasonStart, ageGroup: '18-35' }} />
      </TextScalePreview>,
      { wrapper }
    )
    expect(screen.getByTestId('first-run-progress-tile').props.accessibilityLabel).toBe(
      `Step 2 of 6. Sport, Basketball. ${season}. Training days, 3 a week. Equipment, Full gym. Age, 18 to 35.`
    )
  })
})

describe('the mark', () => {
  const hopsPlayed = () =>
    mockTiming.mock.calls.filter(([duration]) => duration === LOADING_LOOP_MS.hop).length

  it('is the logo, then the athlete’s sport, and says nothing', () => {
    const { rerender } = render(<Page step={1} />, { wrapper })
    expect(screen.getByTestId('first-run-mark-logo', HIDDEN)).toBeTruthy()
    rerender(<Page step={2} sport="soccer" />)
    expect(screen.queryByTestId('first-run-mark-logo', HIDDEN)).toBeNull()
    expect(screen.getByTestId('first-run-mark-soccer', HIDDEN)).toBeTruthy()
    expect(screen.queryByTestId('first-run-mark-soccer')).toBeNull()
  })

  it('hops once for each answer, never for a new page, and never loops', () => {
    const { rerender } = render(<Page step={2} />, { wrapper })
    expect(hopsPlayed()).toBe(0)
    rerender(<Page step={2} hops={1} />)
    rerender(<Page step={2} hops={1} title="again" />)
    expect(hopsPlayed()).toBe(1)
    rerender(<Page step={2} hops={2} />)
    expect(hopsPlayed()).toBe(2)
    rerender(<Page step={3} hops={0} />)
    expect(hopsPlayed()).toBe(2)
    expect(mockRepeat).not.toHaveBeenCalled()
  })

  it('stays still with Reduce Motion', () => {
    mockReduced = true
    const { rerender } = render(<Page step={1} />, { wrapper })
    rerender(<Page step={2} />)
    rerender(<Page step={2} hops={1} />)
    expect(mockTiming).not.toHaveBeenCalled()
  })
})
