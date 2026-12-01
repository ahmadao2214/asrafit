import React from 'react'
import { act, fireEvent, render } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../../../tamagui.config'
import * as workout from '../../../../stories/workbench/fixtures/workout'
import { setFigureInWorkout } from '../../../exercise-figure/figureSwitch'
import { ExerciseDemoCard } from '../ExerciseDemoCard'
import { ExerciseDetailScreen } from '../ExerciseDetailScreen'

jest.mock('expo-router', () => ({ useIsFocused: () => true }))
jest.mock('react-native-reanimated', () => jest.requireActual('../../../../jest/reanimatedMock'))
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
}))
jest.mock('../../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => false }))

const AllTheProviders = ({ children }: { children: React.ReactNode }) => (
  <TamaguiProvider config={config}>{children}</TamaguiProvider>
)
const card = (slug: string | null) =>
  render(<ExerciseDemoCard slug={slug} sport="basketball" scheme="chalkboard" />, {
    wrapper: AllTheProviders,
  })
const detail = (demoSlug: string | null) =>
  render(
    <ExerciseDetailScreen
      sport="basketball"
      scheme="chalkboard"
      data={workout.EXERCISE_DETAIL}
      demoSlug={demoSlug}
    />,
    { wrapper: AllTheProviders }
  )

/** The card measures its room before it draws: report a layout of this width. */
function layOut(view: ReturnType<typeof render>, testID: string, width: number) {
  fireEvent(view.getByTestId(`${testID}-room`), 'layout', {
    nativeEvent: { layout: { x: 0, y: 0, width, height: 0 } },
  })
}

describe('ExerciseDemoCard', () => {
  afterEach(() => act(() => setFigureInWorkout(false)))

  it('draws nothing while the development switch is off', () => {
    expect(card('goblet_squat').toJSON()).toBeNull()
  })

  it('draws nothing for an exercise without a motion', () => {
    setFigureInWorkout(true)
    expect(card('back_squat').toJSON()).toBeNull()
    expect(card(null).toJSON()).toBeNull()
  })

  it('shows the demo card for an exercise with a motion, and says so where it cannot draw', () => {
    setFigureInWorkout(true)
    const view = card('goblet_squat')
    expect(view.getByTestId('exercise-demo')).toBeTruthy()
    expect(view.getByText('Form demo')).toBeTruthy()
    layOut(view, 'exercise-demo', 326)
    // Jest has no WebGPU, as a device without it
    expect(view.getByText('This device cannot draw the demo.')).toBeTruthy()
    // and nothing on the card claims the demo is playing
    expect(view.queryByText('Live')).toBeNull()
  })

  it('follows the switch while on screen', () => {
    const view = card('plank')
    expect(view.queryByTestId('exercise-demo')).toBeNull()
    act(() => setFigureInWorkout(true))
    expect(view.getByTestId('exercise-demo')).toBeTruthy()
  })
})

describe('ExerciseDetailScreen with the live demo', () => {
  afterEach(() => act(() => setFigureInWorkout(false)))

  it('is unchanged while the switch is off, whatever the exercise', () => {
    const plain = JSON.stringify(detail(null).toJSON())
    expect(JSON.stringify(detail('goblet_squat').toJSON())).toBe(plain)
  })

  it('adds the demo card above the prescription once the switch is on', () => {
    setFigureInWorkout(true)
    const view = detail('reverse_lunge')
    expect(view.getByTestId('exercise-detail-figure')).toBeTruthy()
    expect(view.getByTestId('exercise-detail-prescription')).toBeTruthy()
    const tree = JSON.stringify(view.toJSON())
    expect(tree.indexOf('"exercise-detail-figure"')).toBeLessThan(
      tree.indexOf('"exercise-detail-prescription"')
    )
    expect(detail('back_squat').queryByTestId('exercise-detail-figure')).toBeNull()
  })
})
