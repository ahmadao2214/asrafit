import React from 'react'
import { StyleSheet, Text } from 'react-native'
import { act, fireEvent, render } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../../../tamagui.config'
import * as workout from './fixtures/workout'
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
// Whether this device can run WebGPU. Jest has none, so each test says which device it is.
const mockGpu = { available: false }
jest.mock('../../../exercise-figure/loadWebGPU', () => ({
  loadWebGPU: () => (mockGpu.available ? {} : null),
}))
beforeEach(() => {
  mockGpu.available = true
})
// The live figure stands in for the GPU here: it draws a line of text, or stops on a GPU error
const mockFigure = { fails: false, athlete: undefined as string | undefined }
jest.mock('../../../exercise-figure/LiveExerciseFigure', () => {
  const ReactActual = jest.requireActual<typeof import('react')>('react')
  const { Text: MockText } = jest.requireActual<typeof import('react-native')>('react-native')
  return {
    LiveExerciseFigure: ({
      clip,
      athlete,
      onUnavailable,
    }: {
      clip: string
      athlete?: string
      onUnavailable?: () => void
    }) => {
      mockFigure.athlete = athlete
      ReactActual.useEffect(() => {
        if (mockFigure.fails) onUnavailable?.()
      }, [onUnavailable])
      return ReactActual.createElement(MockText, null, `live ${clip}`)
    },
  }
})
beforeEach(() => {
  mockFigure.athlete = undefined
})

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
  // the switch is on by default; a test that turns it off puts it back
  afterEach(() => act(() => setFigureInWorkout(true)))

  it('shows the demo card by default for an exercise with a motion', () => {
    const view = card('goblet_squat')
    expect(view.getByTestId('exercise-demo')).toBeTruthy()
    // the figure needs no caption, and nothing claims the demo is playing
    expect(view.queryByText('Form demo')).toBeNull()
    expect(view.queryByText('Live')).toBeNull()
  })

  it('draws nothing for an unknown exercise or one without a motion', () => {
    expect(card('unmapped_placeholder_lift').toJSON()).toBeNull()
    expect(card(null).toJSON()).toBeNull()
  })

  it('draws nothing on a device without WebGPU, rather than a card it cannot fill', () => {
    mockGpu.available = false
    expect(card('goblet_squat').toJSON()).toBeNull()
  })

  it('draws the figure once it knows its room, and drops the card on a GPU error', () => {
    const view = card('goblet_squat')
    layOut(view, 'exercise-demo', 326)
    expect(view.getByText('live goblet')).toBeTruthy()
    view.unmount()

    mockFigure.fails = true
    try {
      const failing = card('goblet_squat')
      layOut(failing, 'exercise-demo', 326)
      expect(failing.queryByTestId('exercise-demo')).toBeNull()
      // another exercise tries again
      failing.rerender(<ExerciseDemoCard slug="plank" sport="basketball" scheme="chalkboard" />)
      expect(failing.getByTestId('exercise-demo')).toBeTruthy()
    } finally {
      mockFigure.fails = false
    }
  })

  it('draws nothing while a developer has the switch off, and follows it on screen', () => {
    setFigureInWorkout(false)
    const view = card('plank')
    expect(view.toJSON()).toBeNull()
    act(() => setFigureInWorkout(true))
    expect(view.getByTestId('exercise-demo')).toBeTruthy()
  })
})

describe('ExerciseDetailScreen with the live demo', () => {
  // the switch is on by default; a test that turns it off puts it back
  afterEach(() => act(() => setFigureInWorkout(true)))

  it('is unchanged where the demo cannot be drawn, whatever the exercise', () => {
    const plain = JSON.stringify(detail(null).toJSON())
    // a device without WebGPU
    mockGpu.available = false
    expect(JSON.stringify(detail('goblet_squat').toJSON())).toBe(plain)
    // a developer turned the switch off
    mockGpu.available = true
    act(() => setFigureInWorkout(false))
    expect(JSON.stringify(detail('goblet_squat').toJSON())).toBe(plain)
  })

  it('adds the demo card above the prescription by default', () => {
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
  // the switch is on by default; a test that turns it off puts it back
  afterEach(() => act(() => setFigureInWorkout(true)))
  const figure = (slug: string | null) =>
    render(<ExecuteDemoFigure slug={slug} sport="basketball" scheme="chalkboard" />, {
      wrapper: AllTheProviders,
    })

  it('draws nothing while the switch is off or the lift has no motion', () => {
    expect(figure('unmapped_placeholder_lift').toJSON()).toBeNull()
    expect(figure(null).toJSON()).toBeNull()
    act(() => setFigureInWorkout(false))
    expect(figure('goblet_squat').toJSON()).toBeNull()
  })

  it('renders nothing at all where the figure cannot be drawn, so Execute keeps its spacing', () => {
    // a device without WebGPU
    mockGpu.available = false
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
    // an unknown lift, or one with no motion
    expect(tree(<Screen slug="unmapped_placeholder_lift" />)).toBe(untouched)
    expect(tree(<Screen slug={null} />)).toBe(untouched)
    // a device without WebGPU
    mockGpu.available = false
    expect(tree(<Screen slug="goblet_squat" />)).toBe(untouched)
    // a developer turned the switch off
    mockGpu.available = true
    act(() => setFigureInWorkout(false))
    expect(tree(<Screen slug="goblet_squat" />)).toBe(untouched)
    // by default, a lift with a motion gets the figure's room
    act(() => setFigureInWorkout(true))
    expect(tree(<Screen slug="goblet_squat" />)).not.toBe(untouched)
  })
})

describe('the athlete the live demo draws', () => {
  it('reaches the figure on Exercise detail, and defaults to the standard athlete', () => {
    const view = render(
      <ExerciseDetailScreen
        sport="basketball"
        scheme="chalkboard"
        data={workout.EXERCISE_DETAIL}
        demoSlug="goblet_squat"
        athlete="female"
      />,
      { wrapper: AllTheProviders }
    )
    layOut(view, 'exercise-detail-figure', 326)
    expect(view.getByText('live goblet')).toBeTruthy()
    expect(mockFigure.athlete).toBe('female')

    view.rerender(
      <ExerciseDetailScreen
        sport="basketball"
        scheme="chalkboard"
        data={workout.EXERCISE_DETAIL}
        demoSlug="goblet_squat"
      />
    )
    expect(mockFigure.athlete).toBe('standard')
  })

  it('reaches the figure on Execute through the hook the route uses', () => {
    function Stage({ athlete }: { athlete?: 'standard' | 'female' }) {
      return (
        <>{useExecuteDemoFigure('goblet_squat', 'basketball', 'chalkboard', undefined, athlete)}</>
      )
    }
    const view = render(<Stage athlete="female" />, { wrapper: AllTheProviders })
    layOut(view, 'execute-demo', 326)
    expect(view.getByText('live goblet')).toBeTruthy()
    expect(mockFigure.athlete).toBe('female')
    view.rerender(<Stage athlete="standard" />)
    expect(mockFigure.athlete).toBe('standard')
  })
})
