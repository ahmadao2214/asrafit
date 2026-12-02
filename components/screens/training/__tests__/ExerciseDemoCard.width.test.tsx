import React from 'react'
import { act, fireEvent, render } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../../../tamagui.config'
import { setFigureInWorkout, setFigureTiming } from '../../../exercise-figure/figureSwitch'
import { ExecuteDemoFigure, ExerciseDemoCard } from '../ExerciseDemoCard'

// The figure itself is tested on its own; here it reports the width the card gives it, and
// lets a test stop it as a GPU error would.
const mockFigure = {
  onUnavailable: undefined as (() => void) | undefined,
  board: undefined as { sport: string; scheme: string } | undefined,
  showMeter: undefined as boolean | undefined,
  hideCanvasFromAccessibility: undefined as boolean | undefined,
}
jest.mock('../../../exercise-figure/ExerciseDemoFigure', () => {
  const { Text: MockText, View: MockView } =
    jest.requireActual<typeof import('react-native')>('react-native')
  const ReactActual = jest.requireActual<typeof import('react')>('react')
  return {
    ExerciseDemoFigure: (props: {
      slug: string
      sport: string
      scheme: string
      width: number
      maxHeight?: number
      showMeter?: boolean
      hideCanvasFromAccessibility?: boolean
      onUnavailable?: () => void
    }) => {
      mockFigure.onUnavailable = props.onUnavailable
      mockFigure.board = { sport: props.sport, scheme: props.scheme }
      mockFigure.showMeter = props.showMeter
      mockFigure.hideCanvasFromAccessibility = props.hideCanvasFromAccessibility
      const limit = props.maxHeight === undefined ? '' : ` up to ${props.maxHeight} tall`
      return ReactActual.createElement(
        MockView,
        null,
        ReactActual.createElement(
          MockView,
          {
            'aria-hidden': props.hideCanvasFromAccessibility || undefined,
            testID: 'exercise-demo-canvas',
          },
          ReactActual.createElement(MockText, null, `figure ${props.slug} ${props.width}${limit}`)
        ),
        props.showMeter
          ? ReactActual.createElement(MockText, null, '0.0 fps · avg 0.0 ms · worst 0.0 ms')
          : null
      )
    },
  }
})
// a device that has WebGPU
jest.mock('../../../exercise-figure/loadWebGPU', () => ({ loadWebGPU: () => ({}) }))

const AllTheProviders = ({ children }: { children: React.ReactNode }) => (
  <TamaguiProvider config={config}>{children}</TamaguiProvider>
)
// the decorative figure inside the Execute stage is hidden from assistive tech
const HIDDEN = { includeHiddenElements: true }
const layOut = (view: ReturnType<typeof render>, testID: string, width: number) =>
  fireEvent(view.getByTestId(`${testID}-room`), 'layout', {
    nativeEvent: { layout: { x: 0, y: 0, width, height: 0 } },
  })

beforeEach(() => setFigureInWorkout(true))
afterEach(() =>
  act(() => {
    setFigureInWorkout(false)
    setFigureTiming(false)
  })
)

describe('ExerciseDemoCard width', () => {
  it('fits the figure to the card: 280 pt at most, narrower on a narrow phone', () => {
    const view = render(<ExerciseDemoCard slug="plank" sport="basketball" scheme="chalkboard" />, {
      wrapper: AllTheProviders,
    })
    // nothing is drawn before the card knows its room
    expect(view.queryByText(/figure/)).toBeNull()
    layOut(view, 'exercise-demo', 326.5)
    expect(view.getByText('figure plank 280')).toBeTruthy()
    // a 320 pt phone leaves 254 pt inside the card
    layOut(view, 'exercise-demo', 254)
    expect(view.getByText('figure plank 254')).toBeTruthy()
  })
})

describe('the demo on Execute', () => {
  it('draws on a stage as wide as its room and always the same height', () => {
    const view = render(<ExecuteDemoFigure slug="plank" sport="basketball" scheme="chalkboard" />, {
      wrapper: AllTheProviders,
    })
    // nothing is drawn before the stage knows its width, but the stage holds its height
    expect(view.queryByText(/figure/, HIDDEN)).toBeNull()
    expect(view.getByTestId('execute-demo-room').props.style).toMatchObject({ height: 200 })
    layOut(view, 'execute-demo', 330)
    // only the decorative canvas is hidden from assistive tech, not the stage or dev timing readout
    expect(mockFigure.hideCanvasFromAccessibility).toBe(true)
    expect(view.getByTestId('exercise-demo-canvas', HIDDEN).props).toMatchObject({
      'aria-hidden': true,
    })
    expect(view.queryByText(/figure/)).toBeNull()
    expect(view.getByText('figure plank 330 up to 200 tall', HIDDEN)).toBeTruthy()
    // another lift, a narrower phone: the same stage
    view.rerender(<ExecuteDemoFigure slug="goblet_squat" sport="basketball" scheme="chalkboard" />)
    layOut(view, 'execute-demo', 260.4)
    expect(view.getByText('figure goblet_squat 260 up to 200 tall', HIDDEN)).toBeTruthy()
    expect(view.getByTestId('execute-demo-room').props.style).toMatchObject({ height: 200 })
  })

  it('exposes the dev GPU timing switch and revealed timing text to assistive tech', () => {
    const view = render(<ExecuteDemoFigure slug="plank" sport="basketball" scheme="chalkboard" />, {
      wrapper: AllTheProviders,
    })
    layOut(view, 'execute-demo', 330)
    // normal role query (not includeHiddenElements): reachable by VoiceOver and TalkBack
    const toggle = view.getByRole('switch')
    expect(toggle.props.accessibilityState).toEqual({ checked: false })
    expect(mockFigure.showMeter).toBe(false)
    expect(view.queryByText(/0\.0 fps/)).toBeNull()

    fireEvent.press(toggle)
    expect(view.getByRole('switch').props.accessibilityState).toEqual({ checked: true })
    expect(mockFigure.showMeter).toBe(true)
    // revealed timing text is reachable by normal accessibility queries
    expect(view.getByText(/0\.0 fps · avg 0\.0 ms/)).toBeTruthy()

    fireEvent.press(view.getByRole('switch'))
    expect(view.getByRole('switch').props.accessibilityState).toEqual({ checked: false })
    expect(mockFigure.showMeter).toBe(false)
    expect(view.queryByText(/0\.0 fps/)).toBeNull()
  })

  it('takes its stage away after a GPU error, and tries again on the next lift and on a return visit', () => {
    const view = render(<ExecuteDemoFigure slug="plank" sport="basketball" scheme="chalkboard" />, {
      wrapper: AllTheProviders,
    })
    layOut(view, 'execute-demo', 300)
    expect(view.getByText('figure plank 300 up to 200 tall', HIDDEN)).toBeTruthy()

    act(() => mockFigure.onUnavailable?.())
    expect(view.toJSON()).toBeNull()
    // still the same lift: no retry storm
    view.rerender(<ExecuteDemoFigure slug="plank" sport="basketball" scheme="chalkboard" />)
    expect(view.toJSON()).toBeNull()

    view.rerender(<ExecuteDemoFigure slug="goblet_squat" sport="basketball" scheme="chalkboard" />)
    layOut(view, 'execute-demo', 300)
    expect(view.getByText('figure goblet_squat 300 up to 200 tall', HIDDEN)).toBeTruthy()

    view.rerender(<ExecuteDemoFigure slug="plank" sport="basketball" scheme="chalkboard" />)
    expect(view.getByText('figure plank 300 up to 200 tall', HIDDEN)).toBeTruthy()
  })

  it("sits on the athlete's board colour and passes the sport and scheme to the figure", () => {
    const view = render(
      <ExecuteDemoFigure slug="plank" sport="track-sprints-jumps" scheme="chalkboard" />,
      { wrapper: AllTheProviders }
    )
    layOut(view, 'execute-demo', 300)
    expect(view.getByTestId('execute-demo-room').props.style).toMatchObject({
      backgroundColor: '#110c08',
    })
    expect(mockFigure.board).toEqual({ sport: 'track-sprints-jumps', scheme: 'chalkboard' })
    view.rerender(<ExecuteDemoFigure slug="plank" sport="soccer" scheme="whiteboard" />)
    expect(view.getByTestId('execute-demo-room').props.style).toMatchObject({
      backgroundColor: '#fdf7f1',
    })
    expect(mockFigure.board).toEqual({ sport: 'soccer', scheme: 'whiteboard' })
  })
})

describe('the demo card tile', () => {
  it("sits on the athlete's board colour (no fixed paper)", () => {
    const view = render(<ExerciseDemoCard slug="plank" sport="soccer" scheme="whiteboard" />, {
      wrapper: AllTheProviders,
    })
    layOut(view, 'exercise-demo', 300)
    expect(view.getByTestId('exercise-demo-tile').props.style).toMatchObject({
      backgroundColor: '#fdf7f1',
    })
    expect(mockFigure.board).toEqual({ sport: 'soccer', scheme: 'whiteboard' })
  })
})
