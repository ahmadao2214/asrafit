import React from 'react'
import { Text } from 'react-native'
import { act, render } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../../tamagui.config'
import { ExerciseDemoFigure } from '../ExerciseDemoFigure'
import type { ExerciseFigureProps } from '../ExerciseFigure'
import { isFigureInWorkoutOn, setFigureInWorkout } from '../figureSwitch'

jest.mock('expo-router', () => ({ useIsFocused: () => true }))

const mockReducedMotion = { value: false as boolean | null }
jest.mock('../../../hooks/useReducedMotion', () => ({
  useReducedMotion: () => mockReducedMotion.value,
}))

// The host is tested on its own. Here it records what the card asks of it, and can stand in
// for a device that cannot draw.
const mockHost = { props: null as ExerciseFigureProps | null, canDraw: true }
jest.mock('../ExerciseFigure', () => {
  const { View: MockView } = jest.requireActual<typeof import('react-native')>('react-native')
  const ReactActual = jest.requireActual<typeof import('react')>('react')
  return {
    ExerciseFigure: (props: ExerciseFigureProps) => {
      mockHost.props = props
      if (!mockHost.canDraw) return props.fallback
      return ReactActual.createElement(MockView, { testID: 'mock-figure-host' })
    },
  }
})

const AllTheProviders = ({ children }: { children: React.ReactNode }) => (
  <TamaguiProvider config={config}>{children}</TamaguiProvider>
)
const card = (slug: string | undefined, showMeter = false) => (
  <ExerciseDemoFigure
    slug={slug}
    width={240}
    showMeter={showMeter}
    fallback={<Text>icon tile</Text>}
  />
)
const show = (slug: string | undefined, showMeter = false) =>
  render(card(slug, showMeter), { wrapper: AllTheProviders })

beforeEach(() => {
  mockHost.props = null
  mockHost.canDraw = true
  mockReducedMotion.value = false
  setFigureInWorkout(false)
})

describe('ExerciseDemoFigure', () => {
  it('shows the card as before while the development switch is off', () => {
    const view = show('goblet_squat')
    expect(view.getByText('icon tile')).toBeTruthy()
    expect(view.queryByTestId('exercise-demo-figure')).toBeNull()
    expect(mockHost.props).toBeNull()
  })

  it('draws the figure for an exercise with a motion once the switch is on', () => {
    setFigureInWorkout(true)
    const view = show('goblet_squat')
    expect(view.getByTestId('mock-figure-host')).toBeTruthy()
    expect(view.queryByText('icon tile')).toBeNull()
    const props = mockHost.props
    if (!props) throw new Error('the host was not rendered')
    expect([props.width, props.height]).toEqual([240, 240])
    expect(props.paused).toBe(false)
    expect(props.propSdf).toBeDefined() // the kettlebell's grid
    expect(props.getPacked(0.5).length).toBe(2440)
  })

  it('follows the switch while the card is on screen', () => {
    const view = show('reverse_lunge')
    expect(view.getByText('icon tile')).toBeTruthy()
    act(() => setFigureInWorkout(true))
    expect(view.getByTestId('mock-figure-host')).toBeTruthy()
    act(() => setFigureInWorkout(false))
    expect(view.getByText('icon tile')).toBeTruthy()
  })

  it("takes the motion's frame shape: the plank is half as tall", () => {
    setFigureInWorkout(true)
    show('plank')
    expect([mockHost.props?.width, mockHost.props?.height]).toEqual([240, 120])
    expect(mockHost.props?.propSdf).toBeUndefined()
  })

  it('shows the card as before for an exercise without a motion', () => {
    setFigureInWorkout(true)
    for (const slug of ['back_squat', 'toString', '', undefined]) {
      const view = show(slug)
      expect(view.getByText('icon tile')).toBeTruthy()
      expect(view.queryByTestId('exercise-demo-figure')).toBeNull()
      view.unmount()
    }
  })

  it('shows the card as before where the figure cannot be drawn', () => {
    setFigureInWorkout(true)
    mockHost.canDraw = false
    const view = show('romanian_deadlift')
    expect(view.getByText('icon tile')).toBeTruthy()
    expect(view.queryByTestId('mock-figure-host')).toBeNull()
  })

  it.each([true, null])('holds a still frame when Reduce Motion is %s', (value) => {
    setFigureInWorkout(true)
    mockReducedMotion.value = value
    show('worlds_greatest_stretch')
    expect(mockHost.props?.paused).toBe(true)
  })

  it('shows the frame-time readout only when asked', () => {
    setFigureInWorkout(true)
    expect(show('goblet_squat').queryByTestId('frame-time-meter')).toBeNull()
    expect(mockHost.props?.meter).toBeUndefined()
    expect(show('goblet_squat', true).getByTestId('frame-time-meter')).toBeTruthy()
    expect(mockHost.props?.meter).toBeDefined()
  })
})

describe('the figure-in-workout switch', () => {
  const dev = globalThis as unknown as { __DEV__: boolean }
  afterEach(() => {
    dev.__DEV__ = true
  })

  it('is off until turned on', () => {
    expect(isFigureInWorkoutOn()).toBe(false)
    setFigureInWorkout(true)
    expect(isFigureInWorkoutOn()).toBe(true)
  })

  it('stays off in a release build, whatever it was set to', () => {
    setFigureInWorkout(true)
    dev.__DEV__ = false
    expect(isFigureInWorkoutOn()).toBe(false)
    const view = show('goblet_squat')
    expect(view.getByText('icon tile')).toBeTruthy()
    expect(mockHost.props).toBeNull()
  })
})
