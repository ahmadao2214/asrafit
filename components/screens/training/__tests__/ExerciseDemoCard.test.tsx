import React from 'react'
import { StyleSheet, Text } from 'react-native'
import { act, fireEvent, render } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../../../tamagui.config'
import * as workout from '../../../../stories/workbench/fixtures/workout'
import { setFigureInWorkout } from '../../../exercise-figure/figureSwitch'
import { ExecuteScreen } from '../ExecuteScreen'
import { ExecuteDemoFigure, ExerciseDemoCard, useExecuteDemoFigure } from '../ExerciseDemoCard'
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
    expect(card('unmapped_placeholder_lift').toJSON()).toBeNull()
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
    expect(detail('unmapped_placeholder_lift').queryByTestId('exercise-detail-figure')).toBeNull()
  })
})

describe('the live demo on Execute', () => {
  afterEach(() => act(() => setFigureInWorkout(false)))
  const figure = (slug: string | null) =>
    render(<ExecuteDemoFigure slug={slug} sport="basketball" scheme="chalkboard" />, {
      wrapper: AllTheProviders,
    })

  it('draws nothing while the switch is off or the lift has no motion', () => {
    expect(figure('goblet_squat').toJSON()).toBeNull()
    act(() => setFigureInWorkout(true))
    expect(figure('unmapped_placeholder_lift').toJSON()).toBeNull()
    expect(figure(null).toJSON()).toBeNull()
  })

  it('renders nothing at all where the figure cannot be drawn, so Execute keeps its spacing', () => {
    setFigureInWorkout(true)
    // Jest has no WebGPU, as a device without it
    expect(figure('plank').toJSON()).toBeNull()
    const view = render(
      <ExecuteScreen
        sport="basketball"
        scheme="chalkboard"
        data={workout.EXECUTE}
        figure={<ExecuteDemoFigure slug="goblet_squat" sport="basketball" scheme="chalkboard" />}
      />,
      { wrapper: AllTheProviders }
    )
    // no stage: the figure's room is empty, and only as tall as the room Execute keeps
    // open without a figure (ExecuteFigureRoom.test.tsx has the sum)
    expect(view.queryByTestId('execute-demo-room')).toBeNull()
    const room = view.getByTestId('execute-figure-room')
    expect(StyleSheet.flatten(room.props.style).minHeight).toBe(32)
  })

  it('reads the arrow as the label it is given, "Coaching cues" by default', () => {
    const titleButton = (liftInfoLabel?: string) =>
      render(
        <ExecuteScreen
          sport="basketball"
          scheme="chalkboard"
          data={workout.EXECUTE}
          onOpenLiftInfo={() => {}}
          liftInfoLabel={liftInfoLabel}
        />,
        { wrapper: AllTheProviders }
      ).getByTestId('execute-title-button').props.accessibilityLabel as string
    expect(titleButton()).toMatch(/\. Coaching cues\.$/)
    expect(titleButton('Form demo')).toMatch(/\. Form demo\.$/)
  })

  it('sits under the lift name and above the sets on Execute', () => {
    const view = render(
      <ExecuteScreen
        sport="basketball"
        scheme="chalkboard"
        data={workout.EXECUTE}
        figure={<Text testID="the-figure">figure</Text>}
      />,
      { wrapper: AllTheProviders }
    )
    const tree = JSON.stringify(view.toJSON())
    const at = (id: string) => tree.indexOf(`"${id}"`)
    expect(at('execute-title')).toBeGreaterThan(-1)
    expect(at('the-figure')).toBeGreaterThan(at('execute-title'))
    expect(at('execute-sets')).toBeGreaterThan(at('the-figure'))
  })

  it('leaves Execute as it was when the lift has no live demo', () => {
    function Screen({ slug }: { slug: string | null }) {
      // as the route does
      const demo = useExecuteDemoFigure(slug, 'basketball', 'chalkboard')
      return (
        <ExecuteScreen
          sport="basketball"
          scheme="chalkboard"
          data={workout.EXECUTE}
          figure={demo}
        />
      )
    }
    const tree = (node: React.ReactElement) =>
      JSON.stringify(render(node, { wrapper: AllTheProviders }).toJSON())
    const untouched = tree(
      <ExecuteScreen sport="basketball" scheme="chalkboard" data={workout.EXECUTE} />
    )
    // the switch is off, as in every release build
    expect(tree(<Screen slug="goblet_squat" />)).toBe(untouched)
    // the switch is on, and the lift has no motion
    act(() => setFigureInWorkout(true))
    expect(tree(<Screen slug="unmapped_placeholder_lift" />)).toBe(untouched)
    expect(tree(<Screen slug={null} />)).toBe(untouched)
    // a lift with a motion gets the figure's room
    expect(tree(<Screen slug="goblet_squat" />)).not.toBe(untouched)
  })
})
