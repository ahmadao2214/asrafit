import React from 'react'
import { StyleSheet } from 'react-native'
import { fireEvent, render } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../../../tamagui.config'
import { sportTheme } from '../../../../lib/sportTokens'
import { WarmupScreen } from '../WarmupScreen'

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
}))
jest.mock('../../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }))

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <TamaguiProvider config={config}>{children}</TamaguiProvider>
)

const step = (
  exerciseId: string,
  name: string,
  warmupPhase: string | undefined,
  orderIndex: number,
  sets = 1,
  reps = '60s'
) => ({
  exerciseId,
  name,
  sets,
  reps,
  restSeconds: 0,
  warmupPhase,
  section: 'warmup' as const,
  orderIndex,
})

const STEPS = [
  step('w1', 'Foam Roll Quads', 'foam_rolling', 0),
  step('w2', 'World Greatest Stretch', 'mobility', 1, 2, '5 each side'),
  step('w3', 'Hip Circles', 'mobility', 2),
]

function renderWarmup(props: Partial<React.ComponentProps<typeof WarmupScreen>> = {}) {
  const onComplete = jest.fn()
  const onBack = jest.fn()
  const utils = render(
    <WarmupScreen
      sport="basketball"
      scheme="chalkboard"
      steps={STEPS}
      minutes={8}
      onComplete={onComplete}
      onBack={onBack}
      {...props}
    />,
    { wrapper }
  )
  return { ...utils, onComplete, onBack }
}

describe('WarmupScreen', () => {
  it.each(['chalkboard', 'whiteboard'] as const)(
    'paints on instrumentBackground with phases, steps, Skip and Continue Workout on %s',
    (scheme) => {
      const { getByTestId, getByText, queryByText, onComplete, onBack } = renderWarmup({ scheme })

      const theme = sportTheme('basketball', scheme)
      expect(StyleSheet.flatten(getByTestId('warmup-screen').props.style).backgroundColor).toBe(
        theme.instrumentBackground.hex
      )
      expect(getByText('Warm-up')).toBeTruthy()
      expect(getByText('~8 min · 3 exercises')).toBeTruthy()
      expect(getByText('0 of 2 done')).toBeTruthy()
      // Phase names head each card; no captions under them.
      expect(getByText('Foam Rolling')).toBeTruthy()
      expect(getByText('Mobility')).toBeTruthy()
      expect(queryByText('Roll & Release')).toBeNull()
      expect(getByText('Foam Roll Quads')).toBeTruthy()
      expect(getByText('World Greatest Stretch')).toBeTruthy()
      expect(getByText('2 × 5 each side')).toBeTruthy()

      fireEvent.press(getByTestId('warmup-skip'))
      expect(onComplete).toHaveBeenLastCalledWith({
        skipped: true,
        completedPhases: 0,
        totalPhases: 2,
      })

      fireEvent.press(getByTestId('warmup-complete'))
      expect(onComplete).toHaveBeenLastCalledWith({
        skipped: false,
        completedPhases: 0,
        totalPhases: 2,
      })

      fireEvent.press(getByTestId('warmup-screen-back'))
      expect(onBack).toHaveBeenCalledTimes(1)
    }
  )

  it('labels each phase header as a checkbox that says what a tap does', () => {
    const { getByTestId } = renderWarmup()
    const header = getByTestId('warmup-screen-phase-1-toggle')
    // A checkbox, so web and assistive tech announce the checked state
    expect(header.props.accessibilityRole).toBe('checkbox')
    expect(header.props.accessibilityState).toEqual(expect.objectContaining({ checked: false }))
    expect(header.props.accessibilityLabel).toBe('Mobility, 2 exercises. Mark done.')
    expect(getByTestId('warmup-screen-phase-0-toggle').props.accessibilityLabel).toBe(
      'Foam Rolling, 1 exercise. Mark done.'
    )
  })

  it('ticks a phase off, collapses it to its name, and undoes on a second tap', () => {
    const { getByTestId, queryByTestId, getByText, queryByText, onComplete } = renderWarmup()

    fireEvent.press(getByTestId('warmup-screen-phase-1-toggle'))

    const header = getByTestId('warmup-screen-phase-1-toggle')
    expect(header.props.accessibilityState).toEqual(expect.objectContaining({ checked: true }))
    expect(header.props.accessibilityLabel).toBe('Mobility, done. Mark not done.')
    expect(getByTestId('warmup-screen-phase-1-status')).toHaveTextContent('Done')
    expect(queryByTestId('warmup-screen-step-1')).toBeNull()
    expect(queryByText('Hip Circles')).toBeNull()
    expect(getByText('Mobility')).toBeTruthy()
    // The other phase stays open.
    expect(getByText('Foam Roll Quads')).toBeTruthy()
    expect(getByText('1 of 2 done')).toBeTruthy()

    fireEvent.press(getByTestId('warmup-complete'))
    expect(onComplete).toHaveBeenLastCalledWith({
      skipped: false,
      completedPhases: 1,
      totalPhases: 2,
    })

    fireEvent.press(getByTestId('warmup-screen-phase-1-toggle'))
    expect(getByTestId('warmup-screen-phase-1-toggle').props.accessibilityState).toEqual(
      expect.objectContaining({ checked: false })
    )
    expect(getByText('Hip Circles')).toBeTruthy()
    expect(getByText('0 of 2 done')).toBeTruthy()
  })

  it('hides Skip once every phase is ticked and reports them all on Continue Workout', () => {
    const { getByTestId, queryByTestId, getByText, onComplete } = renderWarmup()

    fireEvent.press(getByTestId('warmup-screen-phase-0-toggle'))
    expect(queryByTestId('warmup-skip')).toBeTruthy()
    fireEvent.press(getByTestId('warmup-screen-phase-1-toggle'))

    expect(queryByTestId('warmup-skip')).toBeNull()
    expect(getByText('2 of 2 done')).toBeTruthy()
    expect(getByTestId('warmup-complete').props.accessibilityLabel).toBe(
      'Continue Workout, warm-up 2 of 2 done'
    )

    fireEvent.press(getByTestId('warmup-complete'))
    expect(onComplete).toHaveBeenLastCalledWith({
      skipped: false,
      completedPhases: 2,
      totalPhases: 2,
    })
  })

  it('reports ticked phases when the athlete skips part-way', () => {
    const { getByTestId, onComplete } = renderWarmup()
    fireEvent.press(getByTestId('warmup-screen-phase-0-toggle'))
    fireEvent.press(getByTestId('warmup-skip'))
    expect(onComplete).toHaveBeenLastCalledWith({
      skipped: true,
      completedPhases: 1,
      totalPhases: 2,
    })
  })

  it('gathers steps without a phase into one Prep phase', () => {
    const { getByTestId, getByText } = renderWarmup({
      steps: [step('a', 'Jumping Jacks', undefined, 0), step('b', 'Arm Circles', undefined, 1)],
    })
    expect(getByText('Prep')).toBeTruthy()
    expect(getByText('0 of 1 done')).toBeTruthy()
    fireEvent.press(getByTestId('warmup-screen-phase-0-toggle'))
    expect(getByText('1 of 1 done')).toBeTruthy()
  })
})
